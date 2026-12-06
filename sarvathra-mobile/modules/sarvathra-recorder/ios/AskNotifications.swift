import ExpoModulesCore
import UIKit
import UserNotifications

/// APNs only signals availability. The authenticated API supplies the answer.
@MainActor final class AskNotifications: NSObject, UNUserNotificationCenterDelegate {
    static let shared = AskNotifications()
    private var deviceToken: String?
    private var tapped = false
    private var agentTapped = false
    private var skillRunID: String?
    private var uploadedToken: String?
    private var status = "notRequested" { didSet { UserDefaults.standard.set(status, forKey: "sarvathra.push.status") } }
    var deviceID: String {
        let defaults = UserDefaults.standard
        if let id = defaults.string(forKey: "sarvathra.push.device") { return id }
        let id = UUID().uuidString.lowercased()
        defaults.set(id, forKey: "sarvathra.push.device")
        return id
    }
    func install() { UNUserNotificationCenter.current().delegate = self }
    func enable() async -> String {
        install()
        do {
            let allowed = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
            if allowed { status = "registering"; UIApplication.shared.registerForRemoteNotifications() }
            else { status = "denied"; await sync() }
        } catch { status = "unavailable" }
        return status
    }
    func registered(_ data: Data) {
        deviceToken = data.map { String(format: "%02x", $0) }.joined()
        Task { await sync() }
    }
    func registrationFailed() { status = "unavailable" }
    func sync() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        let allowed = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional
        let value = allowed ? deviceToken : nil
        if !allowed { status = settings.authorizationStatus == .denied ? "denied" : "notRequested" }
        guard let config = try? ProcessingConfiguration.load() else { return }
        if allowed && value == nil { UIApplication.shared.registerForRemoteNotifications(); return }
        if allowed && value == uploadedToken { status = "enabled"; return }
        do {
            let data = try JSONSerialization.data(withJSONObject: ["device_id": deviceID, "token": value as Any? ?? NSNull()])
            _ = try await ProcessingTransport().send(URL(string: ProcessingConfiguration.origin + "/v1/ask/devices")!, token: config.clientToken, data: data, type: "application/json", timeout: 20)
            uploadedToken = value
            if allowed { status = "enabled" }
        } catch { if allowed { status = "unavailable" } }
    }
    func snapshot() -> [String: Any] { ["status": status] }
    func consumeSkillTap() -> String? { let value = skillRunID; skillRunID = nil; return value }
    func consumeAgentTap() -> Bool { let value = agentTapped; agentTapped = false; return value }
    func consumeTap() -> Bool { let value = tapped; tapped = false; return value }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        // Foreground Ask refreshes from the API; avoid a redundant system banner.
        completionHandler([])
    }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        if response.notification.request.content.userInfo["destination"] as? String == "ask" {
            Task { @MainActor in self.tapped = true }
        }
        if response.notification.request.content.userInfo["destination"] as? String == "agents" {
            let runID = response.notification.request.content.userInfo["job_id"] as? String
            Task { @MainActor in self.agentTapped = true; self.skillRunID = runID }
        }
        completionHandler()
    }
}
public final class AskNotificationSubscriber: ExpoAppDelegateSubscriber {
    public func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        MainActor.assumeIsolated { AskNotifications.shared.install() }
        return true
    }
    public func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        Task { @MainActor in AskNotifications.shared.registered(token) }
    }
    public func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Task { @MainActor in AskNotifications.shared.registrationFailed() }
    }
}
