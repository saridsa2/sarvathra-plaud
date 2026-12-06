import { useEffect, useState } from "react"
import { Linking, View } from "react-native"

import { ContentColumns } from "./layout"
import { recorder } from "./recorder"
import { bytes, useCompanion } from "./state"
import { Action, Eyebrow, Glyph, IconButton, ScrollPage, s, T } from "./ui"

export function Devices({
  onSetup,
  onSettings,
  onOpenRecording,
}: {
  onSetup?: () => void
  onSettings?: () => void
  onOpenRecording?: (id: string) => void
} = {}) {
  const { device, colors, run } = useCompanion()
  const [hasScanned, setHasScanned] = useState(false)
  const supported = !!recorder && !device.simulator
  const authed = device.phase === "authenticated"
  const scanning = device.scanning ?? device.phase === "scanning"
  const busy = device.transferBusy
  const failed = device.phase === "failed"
  const selected = !!device.selectedID
  const connecting = device.canDisconnect && !authed
  const changingRecorder = connecting || !!device.switchingID || !!device.reconnecting
  const devices =
    device.selectedID && !device.devices.some((item) => item.id === device.selectedID)
      ? [
          ...device.devices,
          { id: device.selectedID, name: device.selectedName || "Recorder", rssi: 0 },
        ]
      : device.devices
  const radioNeedsSettings = /allow bluetooth|turn on bluetooth/i.test(device.bluetoothStatus)
  const needsAccess =
    !authed &&
    (/no (recorder )?credentials/i.test(device.credentials) ||
      /credential|ownership|binding|access file/i.test(device.detail))
  const transferIssue =
    !busy &&
    /failed|cancelled|retry|ended before|integrity|interrupted|not be saved/i.test(
      device.recordingStatus,
    )
  const native = (fn: () => Promise<unknown>) => void run(fn)
  useEffect(() => {
    if (scanning) setHasScanned(true)
  }, [scanning])
  const connectionStatus = authed
    ? "Connected"
    : scanning
      ? device.reconnecting
        ? "Reconnecting…"
        : "Looking for your recorder…"
      : device.canDisconnect
        ? device.status
        : selected
          ? "Disconnected"
          : ""
  const noResults =
    hasScanned &&
    !scanning &&
    !device.canDisconnect &&
    !failed &&
    !radioNeedsSettings &&
    !device.devices.length
  const progress = Math.max(0, Math.min(100, Math.round(device.downloadProgress * 100)))
  return (
    <ScrollPage
      contentWidth={1040}
      title="Devices"
      right={onSettings && <IconButton name="faGear" label="Settings" onPress={onSettings} />}
    >
      <View style={[s.pad, { paddingTop: 8 }]}>
        <ContentColumns>
          <View style={{ flex: 1, minWidth: 0, gap: 20 }}>
            {!devices.length && (
              <View style={s.row}>
                <Glyph name="faWaveformLines" size={24} />
                <View style={{ flex: 1, gap: 5 }}>
                  <T size={21} weight="medium">
                    {selected ? device.selectedName || "Recorder" : "Connect your recorder"}
                  </T>
                  {!!connectionStatus && (
                    <T size={13} muted>
                      {connectionStatus}
                    </T>
                  )}
                </View>
                {authed && device.battery !== null && <T size={13}>{device.battery}%</T>}
              </View>
            )}
            {!supported ? (
              <T size={15} muted>
                {device.simulator
                  ? "Connect your recorder using Sarvathra on a physical phone."
                  : "Recorder connection is unavailable in this build."}
              </T>
            ) : radioNeedsSettings ? (
              <>
                <T size={15}>{device.bluetoothStatus}</T>
                <Action onPress={() => native(() => Linking.openSettings())}>
                  Open system settings
                </Action>
              </>
            ) : failed ? (
              <T size={15}>
                {device.detail || "The connection ended. Wake your recorder and try again."}
              </T>
            ) : noResults ? (
              <T size={15} muted>
                No recorders found. Wake your recorder and disconnect it from other apps or phones,
                then try again.
              </T>
            ) : !device.canDisconnect && !scanning && !selected ? (
              <T size={15} muted>
                Keep your recorder nearby and disconnect it from other apps or phones.
              </T>
            ) : null}
            {supported && needsAccess && onSetup && (
              <Action onPress={onSetup}>Set up recorder access</Action>
            )}
            <View style={[s.row, { flexWrap: "wrap" }]}>
              {(!device.canDisconnect || device.canSwitchRecorder) && !scanning && (
                <Action
                  disabled={!supported || !device.canScan || radioNeedsSettings}
                  onPress={() => native(() => recorder!.scan())}
                >
                  {hasScanned || failed ? "Find recorder again" : "Find recorder"}
                </Action>
              )}
              {scanning && (
                <Action onPress={() => native(() => recorder!.stopScan())}>Stop scan</Action>
              )}
            </View>
            {supported &&
              devices.map((candidate) => {
                const current = candidate.id === device.selectedID && device.canDisconnect
                const finding = candidate.id === device.switchingID
                const connected = current && authed
                const label = finding
                  ? "Looking for recorder…"
                  : connected
                    ? "Connected"
                    : current
                      ? device.status
                      : candidate.saved || candidate.hasCredentials
                        ? "Disconnected"
                        : "Nearby"
                return (
                  <View
                    key={candidate.id}
                    style={[
                      s.between,
                      {
                        minHeight: 72,
                        paddingVertical: 12,
                        borderBottomWidth: 1,
                        borderColor: colors.line,
                        gap: 12,
                      },
                    ]}
                  >
                    <Glyph name="faWaveformLines" size={24} />
                    <View style={{ flex: 1, gap: 5 }}>
                      <T size={18} weight="medium">
                        {candidate.name}
                      </T>
                      <T size={13} muted>
                        {label}
                        {connected && device.battery !== null ? ` · ${device.battery}%` : ""}
                      </T>
                    </View>
                    <Action
                      disabled={
                        busy ||
                        radioNeedsSettings ||
                        candidate.supported === false ||
                        (!current &&
                          (changingRecorder ||
                            (device.canDisconnect && !device.canSwitchRecorder))) ||
                        (current && !!device.switchingID)
                      }
                      onPress={() =>
                        current
                          ? native(() => recorder!.disconnect())
                          : candidate.hasCredentials === false && onSetup
                            ? onSetup()
                            : native(() => recorder!.connect(candidate.id))
                      }
                    >
                      {current
                        ? connected
                          ? "Disconnect"
                          : "Cancel"
                        : finding
                          ? "Connecting…"
                          : candidate.supported === false
                            ? "Unsupported"
                            : candidate.hasCredentials === false
                              ? "Set up"
                              : device.canDisconnect
                                ? "Switch"
                                : "Connect"}
                    </Action>
                  </View>
                )
              })}
            {!!device.connectionNotice && <T size={14}>{device.connectionNotice}</T>}
            {transferIssue && !failed && <T size={14}>{device.recordingStatus}</T>}
          </View>
          {authed && (
            <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
              <View style={s.between}>
                <Eyebrow>{device.selectedName} recordings</Eyebrow>
                <Action
                  disabled={busy || device.refreshing || !!device.switchingID}
                  onPress={() => native(() => recorder!.refreshRecordings())}
                >
                  {device.refreshing ? "Loading…" : "Refresh"}
                </Action>
              </View>
              {!device.refreshing && !device.recordings.length && (
                <T size={15} muted>
                  {/^0 recording/.test(device.recordingStatus)
                    ? "No recordings on your recorder."
                    : "Refresh to see your recorder’s recordings."}
                </T>
              )}
              {device.recordings.map((recording) => {
                const importing = device.downloadingID === recording.id
                const imported = !!recording.importedID
                const date = new Date(recording.date)
                return (
                  <View
                    key={recording.id}
                    style={{
                      gap: 12,
                      paddingVertical: 16,
                      borderBottomWidth: 1,
                      borderColor: colors.line,
                    }}
                  >
                    <View style={[s.between, { gap: 12 }]}>
                      <View style={{ flex: 1, gap: 5 }}>
                        <T size={15} weight="medium">
                          {Number.isFinite(date.getTime())
                            ? date.toLocaleString(undefined, {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })
                            : "Recording date unavailable"}
                        </T>
                        <T size={13} muted>
                          {bytes(recording.size)}
                          {imported
                            ? " · Imported"
                            : recording.downloaded && !importing
                              ? " · Not imported"
                              : ""}
                        </T>
                      </View>
                      {imported && onOpenRecording ? (
                        <Action onPress={() => onOpenRecording(recording.importedID!)}>Open</Action>
                      ) : !imported && !importing ? (
                        <Action
                          disabled={busy || !!device.switchingID || !recording.supported}
                          icon="faArrowDownToLine"
                          onPress={() => native(() => recorder!.download(recording.id))}
                        >
                          {recording.downloaded ? "Retry" : "Import"}
                        </Action>
                      ) : null}
                    </View>
                    {!recording.supported && !imported && (
                      <T size={13} muted>
                        This recording can’t be imported yet.
                      </T>
                    )}
                    {importing && (
                      <>
                        <View
                          accessibilityRole="progressbar"
                          accessibilityLabel="Importing recording"
                          accessibilityValue={{ min: 0, max: 100, now: progress }}
                          style={{ height: 3, backgroundColor: colors.line }}
                        >
                          <View
                            style={{
                              height: 3,
                              width: `${progress}%`,
                              backgroundColor: colors.ink,
                            }}
                          />
                        </View>
                        <T size={13}>
                          {device.savingAudio
                            ? "Verifying and saving…"
                            : `Downloading · ${progress}%`}
                        </T>
                        {!device.savingAudio && (
                          <Action onPress={() => native(() => recorder!.cancelDownload())}>
                            Cancel import
                          </Action>
                        )}
                        {!device.savingAudio && (
                          <T size={12} muted>
                            Canceling disconnects your recorder. Reconnect to try again.
                          </T>
                        )}
                      </>
                    )}
                  </View>
                )
              })}
              {device.savingAudio && device.downloadingID === null && (
                <T size={13}>Saving recording…</T>
              )}
            </View>
          )}
        </ContentColumns>
      </View>
    </ScrollPage>
  )
}
