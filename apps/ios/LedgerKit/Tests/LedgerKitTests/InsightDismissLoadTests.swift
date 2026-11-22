import Foundation
import Testing
@testable import LedgerKit

private func day(_ iso: String) -> CalendarDay { CalendarDay(iso: iso)! }

/// Dismissing an insight re-reads the insights, never the screens' figures. A whole `overview`
/// per dismissal, plus Realtime reloading every money screen for the `insights` row, piled up
/// past the 8 s statement timeout and failed `rpc/overview` with a 500.
@Suite("Dismissing an insight re-reads only the insights")
@MainActor
struct InsightDismissLoadTests {
    static func api() throws -> StubAPI {
        let api = try WealthScreensTests.api()
        api.overviewFixture = try LedgerJSON.decode(Overview.self, from: try fixture("overview"))
        return api
    }

    @Test("Overview: the card leaves at once and `overview` is not called again")
    func overview() async throws {
        let api = try Self.api()
        let model = OverviewModel(api: api)
        await model.load(profileCode: "prf_a")
        #expect(model.state.value?.insights.map(\.insightCode) == ["ins_b"])
        let (overviews, reads) = (api.calls("overview"), api.calls("insights"))

        await model.dismiss(try #require(model.state.value?.insights.first), profileCode: "prf_a")
        #expect(api.dismissedInsights == ["ins_b"])
        #expect(model.state.value?.insights.isEmpty == true)
        #expect(model.state.value?.overview != nil)
        #expect(api.calls("overview") == overviews)
        #expect(api.calls("insights") == reads + 1)
    }

    @Test("Overview: a failed re-read keeps the card without the dismissed insight")
    func failedReread() async throws {
        let api = try Self.api()
        let model = OverviewModel(api: api)
        await model.load(profileCode: "prf_a")
        api.insightsError = .network("-1009")
        await model.dismiss(try #require(model.state.value?.insights.first), profileCode: "prf_a")
        #expect(model.state.value?.insights.isEmpty == true)
        #expect(model.state.errorMessage == nil)
    }

    @Test("Overview: an insights re-read for another ledger, or before a load, changes nothing")
    func otherLedger() async throws {
        let api = try Self.api()
        let model = OverviewModel(api: api)
        await model.refreshInsights(profileCode: "prf_a")
        #expect(api.calls("insights") == 0 && model.state.value == nil)
        await model.load(profileCode: "prf_a")
        let reads = api.calls("insights")
        await model.refreshInsights(profileCode: "prf_b")
        #expect(api.calls("insights") == reads)
    }

    @Test("Wealth's Overview: the card leaves at once and net worth is not read again")
    func wealth() async throws {
        let api = try Self.api()
        let model = WealthOverviewModel(api: api, today: { day("2026-10-20") })
        await model.load(profileCode: "prf_a")
        #expect(model.state.value?.insights.map(\.insightCode) == ["ins_a"])
        let worth = api.calls("netWorth")

        await model.dismiss(try #require(model.state.value?.insights.first), profileCode: "prf_a")
        #expect(api.dismissedInsights == ["ins_a"])
        #expect(model.state.value?.insights.isEmpty == true)
        #expect(model.state.value?.netWorth != nil)
        #expect(api.calls("netWorth") == worth)
    }

    @Test("ledger screens: Realtime on `insights` alone re-reads the insights, not the money screens")
    func realtime() async throws {
        let api = try Self.api()
        let s = LedgerScreens(api: api, today: { day("2026-10-20") })
        await s.select("prf_a")
        await s.wealthOverview.loadIfNeeded(profileCode: "prf_a")
        await s.feed.loadIfNeeded(profileCode: "prf_a")
        let (overviews, worth, reads) = (api.calls("overview"), api.calls("netWorth"), api.calls("insights"))

        await s.refresh(after: ["insights"])
        #expect(api.calls("overview") == overviews)
        #expect(api.calls("netWorth") == worth)
        #expect(api.calls("insights") == reads + 3)        // Overview's card, Wealth's card, the feed

        await s.refresh(after: ["transactions", "insights"])
        #expect(api.calls("overview") == overviews + 1)    // money moved: the figures re-read
        #expect(api.calls("netWorth") == worth + 1)
        s.stop()
    }

    @Test("ledger screens: a dismissal in the feed leaves Overview's card without reloading Overview")
    func feedDismissal() async throws {
        let api = try Self.api()
        let s = LedgerScreens(api: api, today: { day("2026-10-20") })
        await s.select("prf_a")
        await s.feed.loadIfNeeded(profileCode: "prf_a")
        let overviews = api.calls("overview")
        let pace = try #require(s.feed.state.value?.first(where: { $0.insightCode == "ins_b" }))

        await s.feed.dismiss(pace, profileCode: "prf_a")
        #expect(s.overview.state.value?.insights.isEmpty == true)
        #expect(api.calls("overview") == overviews)
        s.stop()
    }
}
