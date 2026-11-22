import Foundation
import Observation

/// Wealth mode's Overview: net worth now (`net_worth`) and over time (`net_worth_series`), the bank
/// accounts (`cash_position`), the gold and silver (`holdings_valuation`), this month's cash flow and
/// the bank-account insights. Net worth is
/// the screen; the rest are extras, so one of them failing leaves its card out (or says so)
/// rather than failing the screen.
@MainActor
@Observable
public final class WealthOverviewModel {
    public struct Content: Sendable {
        public let netWorth: NetWorth
        /// Month by month, oldest first, ending with today; empty when it failed.
        public let series: [NetWorthPoint]
        /// Nil when `cash_position` failed.
        public let position: CashPosition?
        /// This month's flows; nil when `cash_flow` failed.
        public let thisMonth: CashFlowMonth?
        /// The Wealth insights (`InsightArea.wealth`), alerts first.
        public let insights: [Insight]
        /// Gold and silver; nil when `holdings_valuation` failed.
        public let investments: HoldingsValuation?

        public init(netWorth: NetWorth, series: [NetWorthPoint] = [], position: CashPosition? = nil,
                    thisMonth: CashFlowMonth? = nil, insights: [Insight] = [], investments: HoldingsValuation? = nil) {
            self.netWorth = netWorth
            self.series = series
            self.position = position
            self.thisMonth = thisMonth
            self.insights = insights
            self.investments = investments
        }

        /// The chart, with its footnote, once there are two points to join.
        public var showsChart: Bool { NetWorthHistory.showsChart(series) }
        public var historyNote: String { NetWorthHistory.note(series) }
        /// The cards that owe something or can't say; a paid-off card is left out of the list.
        public var owingCards: [NetWorthCard] { netWorth.cards.filter { ($0.outstandingAed ?? 1) != 0 } }

        func withInsights(_ insights: [Insight]) -> Content {
            Content(netWorth: netWorth, series: series, position: position, thisMonth: thisMonth,
                    insights: insights, investments: investments)
        }
    }

    /// How many months the chart asks for.
    public static let seriesMonths = 12

    public private(set) var state: LoadState<Content> = .idle
    private let api: any LedgerAPI
    private let today: @Sendable () -> CalendarDay
    private var gate = RequestGate<String>()

    public init(api: any LedgerAPI, today: @escaping @Sendable () -> CalendarDay = { LedgerDates.today() }) {
        self.api = api
        self.today = today
    }

    /// `"October 2026"`: the cash flow card's month.
    public var monthTitle: String { LedgerDates.monthTitle(today()) }

    public func load(profileCode: String) async {
        let (ticket, sameKey) = gate.begin(profileCode)
        state = sameKey ? state.startLoading() : .loading(previous: nil)
        let month = today().startOfMonth
        let api = self.api
        do {
            async let worth = api.netWorth(profileCode: profileCode)
            async let series = try? api.netWorthSeries(profileCode: profileCode, months: Self.seriesMonths)
            async let position = try? api.cashPosition(profileCode: profileCode)
            async let flow = try? api.cashFlow(profileCode: profileCode, from: month, to: month.endOfMonth)
            async let insights = try? api.insights(profileCode: profileCode)
            async let holdings = try? api.holdingsValuation(profileCode: profileCode)
            let (w, s, p, f, i, h) = try await (worth, series, position, flow, insights, holdings)
            guard gate.isCurrent(ticket) else { return }
            gate.finish(profileCode)
            state = .loaded(Content(
                netWorth: w,
                series: (s ?? []).sorted { $0.month < $1.month },
                position: p,
                thisMonth: f.map { CashFlow.month(month, in: CashFlow.months($0)) },
                insights: InsightFeed.sorted((i ?? []).in(.wealth)),
                investments: h))
        } catch {
            guard gate.isCurrent(ticket) else { return }
            state = state.fail(error)
        }
    }

    public func loadIfNeeded(profileCode: String) async {
        guard gate.requested != profileCode || state.value == nil && !state.isLoading else { return }
        await load(profileCode: profileCode)
    }

    /// Realtime, the foreground and writes elsewhere, once opened for this ledger.
    public func refresh(profileCode: String) async {
        guard gate.requested == profileCode else { return }
        await load(profileCode: profileCode)
    }

    /// Owners only (RLS `insights_owner_dismiss`). The card leaves at once, then only the
    /// insights are re-read: a dismissal moves no balance, so net worth and the rest stay.
    public func dismiss(_ insight: Insight, profileCode: String) async {
        state = state.mapValue { content in
            content.withInsights(content.insights.filter { $0.insightCode != insight.insightCode })
        }
        try? await api.dismissInsight(insightCode: insight.insightCode)
        await refreshInsights(profileCode: profileCode)
    }

    /// Re-reads only the Wealth insights, once opened for this ledger: a dismissal here or in
    /// the feed, a Realtime change to `insights`. A failed read leaves the card as it is.
    public func refreshInsights(profileCode: String) async {
        guard gate.requested == profileCode, state.value != nil,
              let rows = try? await api.insights(profileCode: profileCode),
              gate.requested == profileCode   // not if the reader switched ledger meanwhile
        else { return }
        state = state.mapValue { $0.withInsights(InsightFeed.sorted(rows.in(.wealth))) }
    }

    public func reset() {
        gate.reset()
        state = .idle
    }
}
