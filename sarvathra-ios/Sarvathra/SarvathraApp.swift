import SwiftUI

@main
struct SarvathraApp: App {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var store = AppStore()
    @StateObject private var bluetooth = RecorderBluetooth()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .environmentObject(bluetooth)
                .onChange(of: scenePhase) { _, phase in
                    if phase == .background { bluetooth.enteredBackground() }
                }
                .tint(Palette.accent)
                .preferredColorScheme(.light)
        }
    }
}
