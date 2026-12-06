import { useEffect, useState } from "react"
import { BackHandler, Linking, Platform, Pressable, Share, View } from "react-native"
import * as DocumentPicker from "expo-document-picker"
import { LinearGradient } from "expo-linear-gradient"

import { Agents } from "./Agents"
import { Categories } from "./CategorySettings"
import { recorder } from "./recorder"
import { colorsFor, themeIDs, themeNames, useCompanion } from "./state"
import { Action, curve, Eyebrow, Glyph, ScrollPage, Sheet, s, T } from "./ui"

export type SetupKind = "recorder" | "processing"
export interface SetupRequest {
  id: number
  kind: SetupKind
}
const languages = [
  ["auto", "Detect automatically"],
  ["en", "English"],
  ["hi", "Hindi"],
] as const

type SettingsSheet = "appearance" | "language" | "advanced" | SetupKind | null

function SettingRow({
  label,
  value,
  onPress,
}: {
  label: string
  value?: string
  onPress: () => void
}) {
  const { colors } = useCompanion()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 72,
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderColor: colors.line,
        flexDirection: "row",
        alignItems: "center",
        gap: 16,
        backgroundColor: pressed ? colors.wash : "transparent",
      })}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <T size={16} weight="medium">
          {label}
        </T>
        {!!value && (
          <T size={13} muted>
            {value}
          </T>
        )}
      </View>
      <View style={{ transform: [{ scaleX: -1 }] }}>
        <Glyph name="faChevronLeft" size={12} />
      </View>
    </Pressable>
  )
}

export function Settings({
  setupRequest,
  onSetupComplete,
  onIntegrations,
  back,
  active = true,
  skillsRequest,
}: {
  back?: () => void
  active?: boolean
  skillsRequest?: number
  setupRequest?: SetupRequest
  onSetupComplete?: () => void
  onIntegrations?: () => void
} = {}) {
  const { prefs, update, device, colors, processing, refreshProcessing } = useCompanion()
  const [page, setPage] = useState<"skills" | "categories" | null>(null)
  useEffect(() => {
    if (skillsRequest) setPage("skills")
  }, [skillsRequest])
  useEffect(() => {
    if (!active || !page) return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setPage(null)
      return true
    })
    return () => sub.remove()
  }, [active, page])
  const [sheet, setSheet] = useState<SettingsSheet>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const supported = !!recorder && !device.simulator
  const open = (next: SettingsSheet) => {
    setError("")
    setSheet(next)
  }
  useEffect(() => {
    if (setupRequest) {
      setPage(null)
      setError("")
      setSheet(setupRequest.kind)
    }
  }, [setupRequest])
  const importSetup = async (kind: SetupKind) => {
    if (!supported || busy) return
    setError("")
    setBusy(true)
    try {
      const selected = await DocumentPicker.getDocumentAsync({
        type: "application/json",
        copyToCacheDirectory: false,
      })
      if (selected.canceled) return
      if (kind === "recorder") await recorder!.importCredentials(selected.assets[0].uri)
      else {
        await recorder!.importProcessingConfiguration(selected.assets[0].uri)
        await refreshProcessing()
      }
      setSheet(null)
      onSetupComplete?.()
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not import this setup. Your previous setup is unchanged.",
      )
    } finally {
      setBusy(false)
    }
  }
  const diagnostics = async () => {
    if (!recorder) return
    setError("")
    try {
      await Share.share({ message: await recorder.diagnostics(), title: "Sarvathra diagnostics" })
    } catch {
      setError("Could not share diagnostics. Try again.")
    }
  }
  const systemSettings = async () => {
    try {
      await Linking.openSettings()
    } catch {
      setError("Could not open system settings.")
    }
  }
  if (page === "skills") return <Agents active={active} back={() => setPage(null)} />
  if (page === "categories") return <Categories back={() => setPage(null)} />
  return (
    <>
      <ScrollPage title="Settings" back={back} contentWidth={680}>
        <View style={[s.pad, { paddingTop: 0 }]}>
          <SettingRow label="Skills" onPress={() => setPage("skills")} />
          <SettingRow label="Categories" onPress={() => setPage("categories")} />
          <SettingRow
            label="Appearance"
            value={themeNames[prefs.theme]}
            onPress={() => open("appearance")}
          />
          <SettingRow
            label="Transcription language"
            value={languages.find(([id]) => id === prefs.language)?.[1] ?? "Detect automatically"}
            onPress={() => open("language")}
          />
          {onIntegrations && <SettingRow label="Integrations" onPress={onIntegrations} />}
          <SettingRow label="Advanced" onPress={() => open("advanced")} />
        </View>
      </ScrollPage>
      {sheet && (
        <Sheet
          title={
            sheet === "appearance"
              ? "Appearance"
              : sheet === "language"
                ? "Transcription language"
                : sheet === "advanced"
                  ? "Advanced"
                  : sheet === "recorder"
                    ? "Recorder access"
                    : "Transcription setup"
          }
          close={() => {
            if (!busy) open(null)
          }}
        >
          {sheet === "appearance" &&
            themeIDs.map((id) => (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityLabel={themeNames[id]}
                accessibilityState={{ checked: prefs.theme === id }}
                onPress={() => update({ theme: id })}
                style={({ pressed }) => [
                  {
                    minHeight: 64,
                    padding: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 16,
                    backgroundColor: pressed || prefs.theme === id ? colors.wash : "transparent",
                  },
                  curve(8),
                ]}
              >
                <LinearGradient
                  colors={colorsFor(id).gradient}
                  locations={[0, 0.33, 0.67, 1]}
                  style={[
                    { width: 64, height: 44, borderWidth: 1, borderColor: colors.line },
                    curve(6),
                  ]}
                />
                <T size={15} style={{ flex: 1 }}>
                  {themeNames[id]}
                </T>
                {prefs.theme === id && <Glyph name="faCircleCheck" size={18} />}
              </Pressable>
            ))}
          {sheet === "language" && (
            <>
              <T size={13} muted>
                Applies to your next transcription.
              </T>
              {languages.map(([language, label]) => (
                <Pressable
                  key={language}
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ checked: prefs.language === language }}
                  onPress={() => {
                    update({ language })
                    open(null)
                  }}
                  style={({ pressed }) => ({
                    minHeight: 52,
                    paddingVertical: 12,
                    paddingHorizontal: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    backgroundColor: pressed ? colors.wash : "transparent",
                  })}
                >
                  <T size={16} style={{ flex: 1 }}>
                    {label}
                  </T>
                  {prefs.language === language && <Glyph name="faCircleCheck" size={18} />}
                </Pressable>
              ))}
            </>
          )}
          {sheet === "advanced" && (
            <>
              <Eyebrow>Setup</Eyebrow>
              <SettingRow label="Recorder access" onPress={() => open("recorder")} />
              {processing?.supported !== false && (
                <SettingRow label="Transcription setup" onPress={() => open("processing")} />
              )}
              <Eyebrow>Troubleshooting</Eyebrow>
              <Action disabled={!recorder} onPress={() => void diagnostics()}>
                Share diagnostics
              </Action>
              <Action disabled={Platform.OS === "web"} onPress={() => void systemSettings()}>
                Open system settings
              </Action>
            </>
          )}
          {(sheet === "recorder" || sheet === "processing") && (
            <>
              <T size={15}>
                {sheet === "recorder"
                  ? "Choose the access file for your recorder to connect securely."
                  : "Choose the setup file for your processing service. It contains the secure connection used to send recordings for transcription."}
              </T>
              {!supported ? (
                <T size={13} muted>
                  {device.simulator
                    ? "Import setup on your physical iPhone."
                    : "Setup import is available in the iPhone app."}
                </T>
              ) : sheet === "recorder" && (device.canDisconnect || device.phase === "scanning") ? (
                <T size={13} muted>
                  Disconnect your recorder and stop scanning before changing access.
                </T>
              ) : null}
              <Action
                primary
                disabled={
                  !supported ||
                  busy ||
                  (sheet === "recorder" && (device.canDisconnect || device.phase === "scanning"))
                }
                onPress={() => void importSetup(sheet)}
              >
                {busy
                  ? "Importing…"
                  : sheet === "recorder"
                    ? "Import access file"
                    : "Import setup file"}
              </Action>
            </>
          )}
          {!!error && <T size={13}>{error}</T>}
        </Sheet>
      )}
    </>
  )
}
