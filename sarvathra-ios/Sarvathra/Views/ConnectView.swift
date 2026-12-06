import SwiftUI
import UniformTypeIdentifiers

struct ConnectView: View {
    @EnvironmentObject private var bluetooth: RecorderBluetooth
    @ViewState private var showAllDevices = false
    @ViewState private var showCredentialImporter = false
    @ViewState private var confirmRemoveCredentials = false
    @AppStorage("sarvathra.macAddress") private var macAddress = ""

    private var visibleDevices: [NearbyRecorder] {
        bluetooth.devices.filter { showAllDevices || $0.isCandidate }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 28) {
                    VStack(alignment: .leading, spacing: 14) {
                        Eyebrow(text: "Your circle")
                        Text("A small circle.\nYour devices.")
                            .font(.system(size: 36, weight: .regular, design: .serif)).tracking(-1)
                        Text("Find your recorder and check its Bluetooth connection.")
                            .font(.subheadline).foregroundStyle(Palette.secondary)
                    }
                    recorderCard
                    liveProbeCard
                    recordingsCard
                    credentialCard
                    if bluetooth.phase == .scanning || !bluetooth.devices.isEmpty {
                        nearbyDevices
                    }
                    VStack(alignment: .leading, spacing: 16) {
                        Label("Your Mac", systemImage: "desktopcomputer").font(.headline)
                        Text("Transcription & intelligence").font(.subheadline).foregroundStyle(Palette.secondary)
                        TextField("e.g. studio.local", text: $macAddress)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .keyboardType(.URL).submitLabel(.done)
                            .padding(14).background(Palette.background, in: RoundedRectangle(cornerRadius: 14))
                            .accessibilityLabel("Mac address")
                        Text("Address saved on this iPhone. Mac connectivity is not available yet.")
                            .font(.caption).foregroundStyle(Palette.secondary)
                    }.padding(22).background(.white, in: RoundedRectangle(cornerRadius: 24))
                    DisclosureGroup("Connection diagnostics") {
                        VStack(alignment: .leading, spacing: 14) {
                            Text("This report includes device identifiers, service IDs, and transfer progress. A local copy is saved for troubleshooting; audio and credentials are excluded.")
                                .font(.caption).foregroundStyle(Palette.secondary)
                            ShareLink(item: bluetooth.diagnosticReport) {
                                Label("Share diagnostic report", systemImage: "square.and.arrow.up")
                            }.frame(minHeight: 44)
                            Text(bluetooth.diagnosticReport)
                                .font(.system(.caption2, design: .monospaced)).textSelection(.enabled)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }.padding(.top, 12)
                    }.font(.subheadline)
                }.padding(24)
            }.foregroundStyle(Palette.ink).background(Palette.background)
                .toolbar(.hidden, for: .navigationBar)
                .fileImporter(isPresented: $showCredentialImporter, allowedContentTypes: [.json]) { result in
                    if case .success(let url) = result { bluetooth.importCredentials(from: url) }
                }
                .confirmationDialog("Remove saved recorder credentials from this iPhone?", isPresented: $confirmRemoveCredentials, titleVisibility: .visible) {
                    Button("Remove credentials", role: .destructive) { bluetooth.removeCredentials() }
                } message: {
                    Text("This leaves the recorder's binding unchanged. You will need the credential file to connect again.")
                }
        }
    }

    private var credentialCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            Label("Recorder access", systemImage: "key").font(.headline)
            Text(bluetooth.credentialStatus).font(.subheadline)
            Text("Import the credential file prepared on your Mac for your existing Plaud account. Credentials are stored in this iPhone's Keychain. Sarvathra makes no cloud requests.")
                .font(.caption).foregroundStyle(Palette.secondary)
            Button("Import credential file") { showCredentialImporter = true }.frame(minHeight: 44)
            Button("Remove saved credentials", role: .destructive) { confirmRemoveCredentials = true }.frame(minHeight: 44)
        }.padding(22).background(.white, in: RoundedRectangle(cornerRadius: 24))
            .disabled(!bluetooth.canScan)
    }

    private var liveProbeCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            Label("Live-audio experiment", systemImage: "waveform.path").font(.headline)
            Text(bluetooth.liveProbeStatus).font(.subheadline).foregroundStyle(Palette.secondary)
            Text("Starts a normal recording for up to 45 seconds and checks whether audio arrives before it stops. Keep this screen open. This is a capability test, not live transcription.")
                .font(.caption).foregroundStyle(Palette.secondary)
            if bluetooth.liveProbeActive {
                Text("\(bluetooth.liveProbeBytes) bytes received before stop").font(.caption.monospacedDigit())
                Button("Stop test recording", role: .destructive) { bluetooth.stopLiveProbe() }.frame(minHeight: 44)
            } else {
                Button("Start 45-second live test") { bluetooth.startLiveProbe() }
                    .buttonStyle(.borderedProminent)
                    .disabled(bluetooth.phase != .authenticated || bluetooth.transferBusy).frame(minHeight: 44)
                if bluetooth.phase != .authenticated {
                    Text("Connect to your recorder first to enable the test.").font(.caption)
                } else if bluetooth.transferBusy {
                    Text("Wait for the current recording transfer to finish.").font(.caption)
                }
            }
        }.padding(22).background(.white, in: RoundedRectangle(cornerRadius: 24))
    }

    private var recordingsCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            Label("Recorder library", systemImage: "waveform.badge.mic").font(.headline)
            Text(bluetooth.recordingStatus).font(.subheadline).foregroundStyle(Palette.secondary)
            if bluetooth.refreshingRecordings || bluetooth.savingAudio { ProgressView() }
            if bluetooth.downloadingID != nil {
                ProgressView(value: bluetooth.downloadProgress)
                Button("Cancel download", role: .destructive) { bluetooth.cancelDownload() }.frame(minHeight: 44)
            }
            Button("Refresh recordings") { bluetooth.refreshRecordings() }
                .disabled(bluetooth.phase != .authenticated || bluetooth.transferBusy).frame(minHeight: 44)
            Text("Downloads stay on this iPhone. Originals remain on your recorder. Keep Sarvathra open during transfer. This first version supports recordings up to 64 MB.")
                .font(.caption).foregroundStyle(Palette.secondary)
            ForEach(bluetooth.recordings) { recording in
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(recording.date.formatted(date: .abbreviated, time: .shortened)).font(.subheadline.weight(.semibold))
                        Text(ByteCountFormatter.string(fromByteCount: Int64(recording.size), countStyle: .file)).font(.caption)
                        if !recording.supportedSize { Text("Size not supported yet").font(.caption) }
                    }
                    Spacer()
                    Button { bluetooth.downloadRecording(recording) } label: {
                        Image(systemName: "arrow.down.circle").font(.title2).frame(width: 44, height: 44)
                    }.accessibilityLabel("Download recording from \(recording.date.formatted())")
                        .disabled(bluetooth.phase != .authenticated || bluetooth.transferBusy || !recording.supportedSize)
                }
            }
            if !bluetooth.savedAudio.isEmpty {
                Divider()
                Text("Saved on this iPhone").font(.headline)
                ForEach(bluetooth.savedAudio) { audio in
                    HStack {
                        VStack(alignment: .leading, spacing: 4) {
                            if let sessionID = audio.sessionID {
                                Text(Date(timeIntervalSince1970: Double(sessionID)).formatted(date: .abbreviated, time: .shortened)).font(.subheadline)
                            } else { Text("Recorder audio").font(.subheadline) }
                            Text("Ogg Opus · " + ByteCountFormatter.string(fromByteCount: audio.size, countStyle: .file)).font(.caption)
                        }
                        Spacer()
                        ShareLink(item: audio.url) { Label("Share audio", systemImage: "square.and.arrow.up") }.font(.caption).frame(minHeight: 44)
                    }
                }
            }
        }.padding(22).background(.white, in: RoundedRectangle(cornerRadius: 24))
    }

    private var recorderCard: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 14) {
                Image(systemName: "waveform").font(.title2).frame(width: 48, height: 48)
                    .background(Palette.sage, in: RoundedRectangle(cornerRadius: 16))
                VStack(alignment: .leading, spacing: 5) {
                    Text(bluetooth.selected?.name ?? "Your recorder").font(.headline)
                    Text(bluetooth.bluetoothStatus).font(.caption).foregroundStyle(Palette.secondary)
                }
                Spacer(minLength: 0)
                if let battery = bluetooth.battery { Text("\(battery)%").font(.caption.monospacedDigit()) }
            }
            HStack {
                if [.scanning, .connecting, .discovering, .authenticating, .disconnecting].contains(bluetooth.phase) {
                    ProgressView().tint(Palette.accent)
                } else {
                    Image(systemName: bluetooth.phase == .authenticated ? "checkmark.shield" : "dot.radiowaves.left.and.right")
                        .foregroundStyle(Palette.accent)
                }
                Text(bluetooth.phase.title).font(.subheadline.weight(.semibold))
            }.accessibilityElement(children: .combine)
            Text(bluetooth.detail).font(.subheadline).lineSpacing(4).foregroundStyle(Palette.secondary)
            if let ad = bluetooth.selected?.advertisement {
                Text("Serial: \(ad.serial)").font(.caption.monospaced()).textSelection(.enabled)
                Text("Device protocol: \(ad.protocolVersion)").font(.caption)
            }
            ForEach(["Manufacturer", "Model", "Firmware"], id: \.self) { field in
                if let value = bluetooth.deviceInformation[field] {
                    Text("\(field): \(value)").font(.caption).foregroundStyle(Palette.secondary)
                }
            }
            if [.linked, .authenticating, .authenticated].contains(bluetooth.phase) {
                Label(bluetooth.transportSupported ? bluetooth.authenticationStatus : "Device identity unverified · audio unavailable", systemImage: "lock")
                    .font(.caption).foregroundStyle(Palette.accent)
            }
            if bluetooth.canDisconnect {
                PrimaryButton(title: "Disconnect", symbol: "xmark") { bluetooth.disconnect() }
            } else if bluetooth.phase == .scanning {
                PrimaryButton(title: "Stop scanning", symbol: "stop") { bluetooth.stopScan() }
            } else if bluetooth.canScan {
                PrimaryButton(title: "Find recorder", symbol: "magnifyingglass", color: Palette.accent) { bluetooth.startScan() }
            }
            if bluetooth.needsSettings {
                Link("Open Settings", destination: URL(string: UIApplication.openSettingsURLString)!)
                    .font(.subheadline.weight(.semibold)).frame(minHeight: 44)
            }
        }.padding(22).background(.white, in: RoundedRectangle(cornerRadius: 24))
    }

    private var nearbyDevices: some View {
        VStack(alignment: .leading, spacing: 16) {
            Eyebrow(text: "Nearby devices")
            Toggle("Show other Bluetooth devices", isOn: $showAllDevices).font(.subheadline).tint(Palette.ink)
            Text("Use this if your recorder has a custom name. Verify the device before connecting.")
                .font(.caption).foregroundStyle(Palette.secondary)
            if visibleDevices.isEmpty {
                Text("No Plaud candidates found yet. Wake your recorder and disconnect it from the other phone and the official Plaud app.")
                    .font(.subheadline).foregroundStyle(Palette.secondary).padding(.vertical, 12)
            }
            ForEach(visibleDevices) { device in
                Button { bluetooth.connect(device) } label: {
                    HStack(alignment: .center, spacing: 12) {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(device.name).font(.body.weight(.semibold))
                            if let ad = device.advertisement { Text("SN \(ad.serial)").font(.caption.monospaced()) }
                            Text(device.name.localizedCaseInsensitiveContains("plaud") ? "Name matches Plaud · verify device" : "Device identity unverified").font(.caption)
                            Text("ID …\(device.id.uuidString.suffix(8))").font(.caption2.monospaced())
                            if !device.connectable { Text("Not accepting connections").font(.caption) }
                        }
                        Spacer(minLength: 0)
                        if let rssi = device.rssi { Text("\(rssi) dBm").font(.caption.monospacedDigit()) }
                        Image(systemName: "chevron.right").font(.caption)
                    }.foregroundStyle(Palette.ink).padding(18)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(.white, in: RoundedRectangle(cornerRadius: 18))
                }.buttonStyle(.plain)
                    .disabled(!device.connectable || !bluetooth.canScan && bluetooth.phase != .scanning || !bluetooth.radioReady)
            }
        }
    }
}
