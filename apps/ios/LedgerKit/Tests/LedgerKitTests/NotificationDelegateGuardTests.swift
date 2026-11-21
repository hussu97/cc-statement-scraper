import Foundation
import Testing

/// A notification delegate written with the `async` forms of
/// `UNUserNotificationCenterDelegate` returns on a background executor, so iOS's
/// completion for a tapped notification runs off the main thread and UIKit
/// aborts the app ("Call must be made on main thread"). The app implements the
/// completion-handler forms and calls each completion on the main queue.
@Suite("The notification delegate completes on the main thread")
struct NotificationDelegateGuardTests {
    static let path = "apps/ios/Ledger/App/LocalNotifications.swift"

    @Test("no async UNUserNotificationCenterDelegate methods")
    func noAsyncDelegateMethods() throws {
        let source = try String(contentsOf: AnalysisContractTests.repoRoot.appendingPathComponent(Self.path),
                                encoding: .utf8)
        #expect(source.contains("UNUserNotificationCenterDelegate"), "the delegate moved out of \(Self.path)")
        // Each delegate method's signature, joined across lines, up to its body.
        let flat = source.components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }.joined(separator: " ")
        var offenders: [String] = []
        var rest = flat[...]
        while let start = rest.range(of: "func userNotificationCenter(") {
            let tail = rest[start.lowerBound...]
            let signature = tail[..<(tail.firstIndex(of: "{") ?? tail.endIndex)]
            if signature.contains(" async") { offenders.append(String(signature)) }
            #expect(signature.contains("withCompletionHandler"), "use the completion-handler form: \(signature)")
            rest = tail[start.upperBound...]
        }
        #expect(offenders.isEmpty, "async delegate methods complete off the main thread: \(offenders)")
        #expect(source.contains("DispatchQueue.main.async"), "call iOS's completion handler on the main queue")
    }
}
