import { useEffect, useState } from "react"
import { AppState, BackHandler, Keyboard, Platform, Pressable, StatusBar, View } from "react-native"
import { KeyboardToolbar } from "react-native-keyboard-controller"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { Ask } from "./Ask"
import { BrandMark } from "./BrandMark"
import { Conversation } from "./Conversation"
import { Devices } from "./Devices"
import { Integrations } from "./Integrations"
import { AdaptiveProvider, PaneProvider, useWindowLayout } from "./layout"
import { Library } from "./Library"
import { recorder } from "./recorder"
import { Settings } from "./Settings"
import { skillAPI } from "./skills"
import { CompanionProvider, useCompanion } from "./state"
import type { Conversation as ConversationType, TabID } from "./types"
import { Action, Background, curve, Glyph, Sheet, T, useKeyboard } from "./ui"
import type { WorkflowRun } from "./workflows"

const tabs: [TabID, string, string][] = [
  ["library", "faLayerGroup", "Library"],
  ["ask", "faSparkles", "Ask"],
  ["devices", "faLink", "Devices"],
]

export function Main() {
  const { colors, conversations, error, setError } = useCompanion()
  const insets = useSafeAreaInsets()
  const layout = useWindowLayout(insets)
  const keyboard = useKeyboard()
  const [settingsOrigin, setSettingsOrigin] = useState<TabID>("ask")
  const [skillsRequest, setSkillsRequest] = useState(0)
  const [tab, setTab] = useState<TabID>("ask")
  const [visited, setVisited] = useState<Partial<Record<TabID, boolean>>>({ ask: true })
  const [detail, setDetail] = useState<{
    id: string
    t: number
    transcript: boolean
    origin: TabID
  } | null>(null)
  const [detailVisible, setDetailVisible] = useState(false)
  const [dockHeight, setDockHeight] = useState(62)
  const [integrationsOrigin, setIntegrationsOrigin] = useState<TabID | null>(null)
  const [setupOrigin, setSetupOrigin] = useState<{ tab: TabID; detailVisible: boolean }>({
    tab: "devices",
    detailVisible: false,
  })
  const [setupRequest, setSetupRequest] = useState<{
    id: number
    kind: "recorder" | "processing"
  }>()
  const openIntegrations = () => {
    Keyboard.dismiss()
    setIntegrationsOrigin(tab)
  }
  const closeIntegrations = () => {
    if (integrationsOrigin) setTab(integrationsOrigin)
    setIntegrationsOrigin(null)
  }
  const openSetup = (kind: "recorder" | "processing") => {
    setSetupOrigin({ tab, detailVisible })
    navigate("settings")
    setSetupRequest((previous) => ({ id: (previous?.id ?? 0) + 1, kind }))
  }
  const closeDetail = () => {
    setDetailVisible(false)
    setTab(detail?.origin ?? "library")
  }
  const navigate = (next: TabID) => {
    Keyboard.dismiss()
    setIntegrationsOrigin(null)
    setVisited((v) => ({ ...v, [next]: true }))
    if (next === "library") {
      setDetailVisible(false)
    }
    if (next === "settings" && tab !== "settings") setSettingsOrigin(tab)
    setTab(next)
  }
  useEffect(() => {
    const check = () => {
      void recorder
        ?.consumeImportNotification?.()
        .then((id) => {
          if (id) {
            setIntegrationsOrigin(null)
            setDetail({ id, t: 0, transcript: false, origin: "library" })
            setDetailVisible(true)
            setTab("library")
          }
        })
        .catch(() => undefined)
      void recorder
        ?.consumeSkillNotification?.()
        .then(async (tapped) => {
          if (tapped) {
            const result = await skillAPI<WorkflowRun>(`/v1/skills/runs/${tapped}`)
            setIntegrationsOrigin(null)
            setDetail({ id: result.recordingID, t: 0, transcript: false, origin: "library" })
            setDetailVisible(true)
            setTab("library")
          }
        })
        .catch(() => undefined)
      void recorder
        ?.consumeAskNotification?.()
        .then((tapped) => {
          if (tapped) {
            setIntegrationsOrigin(null)
            setDetailVisible(false)
            setTab("ask")
          }
        })
        .catch(() => undefined)
    }
    check()
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") check()
    })
    // The notification callback can arrive just after the foreground event.
    const timer = setInterval(() => {
      if (AppState.currentState === "active") check()
    }, 1000)
    return () => {
      subscription.remove()
      clearInterval(timer)
    }
  }, [])
  const open = (c: ConversationType, t?: number, origin: TabID = "library") => {
    Keyboard.dismiss()
    setDetail({ id: c.id, t: t ?? 0, transcript: t !== undefined, origin })
    setDetailVisible(true)
    setTab("library")
  }
  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      if (integrationsOrigin) {
        setTab(integrationsOrigin)
        setIntegrationsOrigin(null)
        return true
      }
      if (tab === "settings") {
        setTab(settingsOrigin)
        return true
      }
      // Ask is the initial destination; ordinary Back can exit.
      if (tab === "ask") return false
      if (tab === "library" && detailVisible && (!layout.split || detail?.origin !== "library")) {
        setDetailVisible(false)
        setTab(detail?.origin ?? "library")
        return true
      }
      if (tab !== "library") {
        setTab("library")
        return true
      }
      return false
    })
    return () => handler.remove()
  }, [tab, detailVisible, layout.split, detail?.origin, integrationsOrigin, settingsOrigin])
  const item = detail ? conversations.find((c) => c.id === detail.id) : undefined
  const showDetail = !!item && (layout.split || detailVisible)
  const dockVisible = layout.rail || !keyboard
  const contentWidth = layout.width - layout.railWidth
  const detailWidth = layout.split ? contentWidth - layout.libraryWidth : contentWidth
  const pane = { width: contentWidth, surface: false }
  return (
    <AdaptiveProvider value={layout}>
      <Background>
        <StatusBar barStyle={colors.dark ? "light-content" : "dark-content"} />
        <View
          style={{
            flex: 1,
            paddingTop: insets.top,
            paddingBottom: Math.max(insets.bottom, 8),
            paddingLeft: insets.left,
            paddingRight: insets.right,
          }}
        >
          <View
            style={{
              width: layout.width,
              height: layout.height,
              marginLeft: layout.x - insets.left,
              marginTop: layout.y - insets.top,
            }}
          >
            <View
              style={{
                flex: 1,
                marginLeft: layout.railWidth,
                paddingBottom: dockVisible && !layout.rail ? dockHeight : 0,
              }}
            >
              <View
                testID="library-workspace"
                style={{
                  flex: 1,
                  flexDirection: "row",
                  display: tab === "library" && !integrationsOrigin ? "flex" : "none",
                }}
              >
                <View
                  testID="library-pane"
                  style={{
                    width: layout.split ? layout.libraryWidth : "100%",
                    display: layout.split || !showDetail ? "flex" : "none",
                  }}
                >
                  <PaneProvider
                    value={{
                      width: layout.split ? layout.libraryWidth : contentWidth,
                      surface: false,
                    }}
                  >
                    <Library
                      open={open}
                      devices={() => navigate("devices")}
                      onSettings={() => navigate("settings")}
                      selectedID={layout.split ? item?.id : undefined}
                    />
                  </PaneProvider>
                </View>
                <View
                  testID="conversation-pane"
                  style={[
                    {
                      flex: 1,
                      minWidth: 0,
                      display: layout.split || showDetail ? "flex" : "none",
                      margin: 0,
                      marginLeft: 0,
                      backgroundColor: "transparent",
                      borderLeftWidth: layout.split ? 1 : 0,
                      borderColor: colors.line,
                      overflow: "hidden",
                    },
                    curve(0),
                  ]}
                >
                  <PaneProvider value={{ width: detailWidth, surface: false }}>
                    {item ? (
                      <Conversation
                        key={`${item.id}:${detail!.t}:${detail!.transcript}`}
                        item={item}
                        back={
                          layout.split && detail?.origin === "library" ? undefined : closeDetail
                        }
                        backLabel={
                          detail?.origin === "ask"
                            ? "Back to Ask"
                            : detail?.origin === "devices"
                              ? "Back to devices"
                              : "Back to library"
                        }
                        initialTime={detail!.t}
                        initialTranscript={detail!.transcript}
                        onSetup={() => openSetup("processing")}
                        onManageSkills={() => {
                          navigate("settings")
                          setSkillsRequest((v) => v + 1)
                        }}
                        active={tab === "library" && showDetail && !integrationsOrigin}
                      />
                    ) : (
                      <View
                        style={{
                          flex: 1,
                          justifyContent: "center",
                          alignItems: "center",
                          padding: 32,
                          gap: 16,
                        }}
                      >
                        <Glyph name="faFileLines" size={28} />
                        <T size={24} weight="medium">
                          Select a recording
                        </T>
                        <T muted>Its transcript and notes appear here.</T>
                      </View>
                    )}
                  </PaneProvider>
                </View>
              </View>
              {/* Stable hosts preserve drafts and scroll across navigation and resizing. */}
              {(["ask", "devices", "settings"] as TabID[]).map((id) => (
                <View
                  key={id}
                  testID={`${id}-page`}
                  style={{ flex: 1, display: tab === id && !integrationsOrigin ? "flex" : "none" }}
                >
                  <PaneProvider value={pane}>
                    {visited[id] &&
                      (id === "devices" ? (
                        <Devices
                          onSettings={() => navigate("settings")}
                          onSetup={() => openSetup("recorder")}
                          onOpenRecording={(id) => {
                            const record = conversations.find((c) => c.id === id)
                            if (record) open(record, undefined, "devices")
                          }}
                        />
                      ) : id === "settings" ? (
                        <Settings
                          back={() => navigate(settingsOrigin)}
                          active={tab === "settings"}
                          skillsRequest={skillsRequest}
                          onIntegrations={openIntegrations}
                          setupRequest={setupRequest}
                          onSetupComplete={() => {
                            setTab(setupOrigin.tab)
                            setDetailVisible(setupOrigin.detailVisible)
                          }}
                        />
                      ) : (
                        <Ask
                          onSettings={() => navigate("settings")}
                          active={tab === "ask" && !integrationsOrigin}
                          keyboardOffset={layout.y ?? insets.top}
                          onLibrary={() => navigate("library")}
                          onDevices={() => navigate("devices")}
                          onIntegrations={openIntegrations}
                          onSource={(id, time) => {
                            const source = conversations.find((c) => c.id === id)
                            if (source) open(source, time, "ask")
                            else setError("This recording is no longer available.")
                          }}
                        />
                      ))}
                  </PaneProvider>
                </View>
              ))}
              {integrationsOrigin && (
                <View testID="integrations-page" style={{ flex: 1 }}>
                  <PaneProvider value={pane}>
                    <Integrations back={closeIntegrations} />
                  </PaneProvider>
                </View>
              )}
            </View>
            <View
              testID={layout.rail ? "navigation-rail" : "navigation-dock"}
              onLayout={(e) => {
                if (!layout.rail) setDockHeight(e.nativeEvent.layout.height)
              }}
              style={{
                position: "absolute",
                left: 0,
                bottom: 0,
                top: layout.rail ? 0 : undefined,
                right: layout.rail ? undefined : 0,
                width: layout.rail ? 88 : undefined,
                backgroundColor: "transparent",
                borderTopWidth: 0,
                borderRightWidth: 0,
                borderColor: colors.line,
                display: dockVisible ? "flex" : "none",
              }}
            >
              <View style={{ flex: layout.rail ? 1 : undefined }}>
                <View
                  accessibilityRole="tablist"
                  style={{
                    flex: layout.rail ? 1 : undefined,
                    flexDirection: layout.rail ? "column" : "row",
                    paddingVertical: layout.rail ? 16 : 4,
                    gap: layout.rail ? 18 : 0,
                    paddingHorizontal: 4,
                  }}
                >
                  {(layout.rail
                    ? [...tabs, ["settings", "faGear", "Settings"] as [TabID, string, string]]
                    : tabs
                  ).map(([id, icon, label]) => (
                    <Pressable
                      key={id}
                      accessibilityRole="tab"
                      accessibilityLabel={label}
                      accessibilityState={{
                        selected: id === tab,
                      }}
                      onPress={() => navigate(id)}
                      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                        {
                          flex: layout.rail ? undefined : 1,
                          marginTop: layout.rail && id === "settings" ? "auto" : 0,
                          minHeight: 64,
                          minWidth: 44,
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 3,
                          paddingVertical: 6,
                          backgroundColor: pressed || hovered ? colors.wash : "transparent",
                        },
                        curve(8),
                      ]}
                    >
                      <View style={{ height: 28, justifyContent: "center" }}>
                        {id === "ask" ? (
                          <BrandMark size={28} color={colors.ink} />
                        ) : (
                          <Glyph
                            name={icon}
                            size={22}
                            color={id === tab ? colors.ink : colors.muted}
                          />
                        )}
                      </View>
                      <T size={11} weight={id === tab ? "semibold" : "regular"} muted={id !== tab}>
                        {label}
                      </T>
                      <View
                        style={{
                          height: 2,
                          width: 16,
                          marginTop: 2,
                          backgroundColor: id === tab ? colors.ink : "transparent",
                        }}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
          </View>
        </View>
        {Platform.OS !== "web" && (tab !== "ask" || !!integrationsOrigin) && <KeyboardToolbar />}
        {!!error && (
          <Sheet title="Needs attention" close={() => setError("")}>
            <T>{error}</T>
            <Action onPress={() => setError("")}>Dismiss</Action>
          </Sheet>
        )}
      </Background>
    </AdaptiveProvider>
  )
}
export function CompanionScreen() {
  return (
    <CompanionProvider>
      <Main />
    </CompanionProvider>
  )
}
