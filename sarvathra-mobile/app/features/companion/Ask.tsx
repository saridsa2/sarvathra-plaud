import { useEffect, useRef, useState } from "react"
import {
  ActivityIndicator,
  AppState,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native"
import { KeyboardAvoidingView } from "react-native-keyboard-controller"

import { loadString, remove, saveString } from "@/utils/storage"

import { AskSources } from "./AskSources"
import { BrandMark } from "./BrandMark"
import type { ChatSource, ChatTurn } from "./chatTypes"
import { ContinuousSurface } from "./ContinuousSurface"
import { usePane } from "./layout"
import { libraryChatContext } from "./libraryChatContext"
import { recorder, type LibraryChatState } from "./recorder"
import { useCompanion } from "./state"
import { Action, Field, Glyph, IconButton, Sheet, T } from "./ui"

const pendingKey = "sarvathra.ask.pending.v1"
interface InterruptedQuestion {
  question: string
  previousTurnID: string | null
}

function interruptedQuestion(): InterruptedQuestion | null {
  try {
    const value = JSON.parse(loadString(pendingKey) ?? "null")
    return value &&
      typeof value.question === "string" &&
      value.question.trim() &&
      (value.previousTurnID === null || typeof value.previousTurnID === "string")
      ? value
      : null
  } catch {
    return null
  }
}

export function Ask({
  onSource,
  onLibrary,
  onDevices,
  onSettings,
  active = true,
  keyboardOffset = 0,
}: {
  onSource: (recordingID: string, time: number) => void
  onLibrary?: () => void
  onDevices?: () => void
  onSettings?: () => void
  onIntegrations?: () => void
  active?: boolean
  keyboardOffset?: number
}) {
  const { colors, device, conversations } = useCompanion()
  const { width } = usePane()
  const [sources, setSources] = useState<ChatSource[] | null>(null)
  const sideSources = width >= 1000
  const [copied, setCopied] = useState<string | null>(null)
  const [question, setQuestion] = useState("")
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [pending, setPending] = useState("")
  const [slow, setSlow] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [notifications, setNotifications] = useState(false)
  const [offline, setOffline] = useState(false)
  const [error, setError] = useState("")
  const [historyError, setHistoryError] = useState(false)
  const [historyAttempt, setHistoryAttempt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [focused, setFocused] = useState(false)
  const questionInput = useRef<import("react-native").TextInput>(null)
  const scroll = useRef<ScrollView>(null)
  const alive = useRef(true)
  const inFlight = useRef(false)
  const chatGeneration = useRef(0)
  const following = useRef(true)
  const supported =
    !!(recorder?.beginLibraryChat || recorder?.askLibrary) &&
    !!recorder?.getLibraryChat &&
    !device.simulator
  const ready = conversations.some(
    (c) => c.processing?.phase === "complete" && c.transcript.length > 0,
  )
  const editable = ready && !pending && !loading && !historyError
  const canSend = supported && !!editable && !!question.trim()
  const applyChatState = (value: LibraryChatState) => {
    setTurns(value.turns)
    setPending(value.pendingQuestion ?? "")
    setAccepted(value.accepted)
    setOffline(value.offline)
    setError(value.error ?? "")
    if (value.failedQuestion) setQuestion(value.failedQuestion)
    if (!value.pendingQuestion) remove(pendingKey)
  }
  useEffect(() => {
    alive.current = true
    let cancelled = false
    const generation = chatGeneration.current
    const current = () => !cancelled && generation === chatGeneration.current
    setLoading(true)
    setHistoryError(false)
    if (recorder?.refreshLibraryChat) {
      void recorder
        .refreshLibraryChat()
        .then((value) => {
          if (current()) applyChatState(value)
        })
        .catch(() => {
          if (current()) setHistoryError(true)
        })
        .finally(() => {
          if (current()) setLoading(false)
        })
    } else if (recorder?.getLibraryChat) {
      void recorder
        .getLibraryChat()
        .then((value) => {
          if (!current()) return
          setTurns(value)
          const interrupted = interruptedQuestion()
          if (interrupted) {
            const latest = value.at(-1)
            if (
              latest &&
              latest.id !== interrupted.previousTurnID &&
              latest.question === interrupted.question
            ) {
              // The native client may have saved the answer before JS was terminated.
              // Restore that answer instead of silently submitting the same question again.
              remove(pendingKey)
            } else {
              setQuestion(interrupted.question)
              setError("Your last question was interrupted. Retry when you’re ready.")
            }
          }
        })
        .catch(() => {
          if (current()) setHistoryError(true)
        })
        .finally(() => {
          if (current()) setLoading(false)
        })
    } else setLoading(false)
    return () => {
      cancelled = true
    }
  }, [historyAttempt])
  useEffect(
    () => () => {
      alive.current = false
    },
    [],
  )
  useEffect(() => {
    setSlow(false)
    if (!pending) return
    const timer = setTimeout(() => setSlow(true), 20000)
    return () => clearTimeout(timer)
  }, [pending])

  useEffect(() => {
    if (!recorder?.refreshLibraryChat) return
    let cancelled = false
    let refreshing = false
    const refresh = async () => {
      if (AppState.currentState !== "active" || inFlight.current || refreshing) return
      refreshing = true
      const generation = chatGeneration.current
      try {
        const value = await recorder!.refreshLibraryChat!()
        if (!cancelled && alive.current && generation === chatGeneration.current) {
          applyChatState(value)
          setHistoryError(false)
        }
      } catch {
        /* Keep saved answers and pending state during a network interruption. */
      } finally {
        refreshing = false
      }
    }
    const syncNotifications = () => {
      void recorder
        ?.syncAskNotifications?.()
        .then((value) => {
          if (!cancelled) setNotifications(value.status === "enabled")
        })
        .catch(() => undefined)
    }
    syncNotifications()
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refresh()
        syncNotifications()
      }
    })
    const timer = setInterval(() => {
      if (pending) void refresh()
    }, 5000)
    if (active) void refresh()
    return () => {
      cancelled = true
      clearInterval(timer)
      subscription.remove()
    }
  }, [active, pending])

  const startNewChat = async () => {
    if (inFlight.current || pending || loading || historyError) return
    inFlight.current = true
    chatGeneration.current += 1
    setLoading(true)
    try {
      if (!recorder?.startNewLibraryChat) throw new Error("Update the app to start a new chat.")
      const state = await recorder.startNewLibraryChat()
      if (!alive.current) return
      applyChatState(state)
      setQuestion("")
      setSources(null)
      setCopied(null)
      setSlow(false)
      following.current = true
      scroll.current?.scrollTo({ y: 0, animated: false })
      Keyboard.dismiss()
    } catch (failure) {
      if (alive.current)
        setError(
          failure instanceof Error ? failure.message : "Could not start a new chat. Try again.",
        )
    } finally {
      inFlight.current = false
      if (alive.current) setLoading(false)
    }
  }

  const ask = async (text = question) => {
    const value = text.trim()
    if (!value || inFlight.current || !supported || !ready || loading || historyError) return
    inFlight.current = true
    setPending(value)
    setAccepted(false)
    setOffline(false)
    setError("")
    setQuestion("")
    following.current = true
    Keyboard.dismiss()
    try {
      const selection = libraryChatContext(conversations, value, turns.at(-1)?.question)
      if (!selection.passages.length)
        throw new Error("No transcript passages are available for this question.")
      if (
        !saveString(
          pendingKey,
          JSON.stringify({ question: value, previousTurnID: turns.at(-1)?.id ?? null }),
        )
      )
        throw new Error("Could not save your question on this device. Try again.")
      if (recorder?.beginLibraryChat) {
        await recorder.enableAskNotifications?.().catch(() => undefined)
        const state = await recorder.beginLibraryChat(value, JSON.stringify(selection))
        if (alive.current) applyChatState(state)
        void recorder
          .syncAskNotifications?.()
          .then((value) => {
            if (alive.current) setNotifications(value.status === "enabled")
          })
          .catch(() => undefined)
        return
      }
      const result = await recorder!.askLibrary!(value, JSON.stringify(selection))
      remove(pendingKey)
      if (alive.current) {
        setTurns(result)
        setQuestion("")
      }
    } catch (failure) {
      if (alive.current) {
        setPending("")
        setQuestion(value)
        setError(failure instanceof Error ? failure.message : "Could not answer. Try again.")
      }
    } finally {
      inFlight.current = false
      if (alive.current && !recorder?.beginLibraryChat) setPending("")
    }
  }
  const sourceAvailable = (source: ChatSource) => {
    const record = conversations.find((c) => c.id === source.recording_id)
    const line = record?.transcript[source.segment_id]
    return (
      !!line &&
      Number.isFinite(source.start) &&
      Math.abs(line.t - source.start) < 0.05 &&
      line.text.includes(source.quote)
    )
  }

  const openSource = (source: ChatSource) => {
    if (!sourceAvailable(source)) return
    setSources(null)
    onSource(source.recording_id, source.start)
  }
  const showSources = (items: ChatSource[]) => {
    Keyboard.dismiss()
    setSources(items)
  }
  const copyAnswer = async (turn: ChatTurn) => {
    try {
      await recorder?.copyChatAnswer?.(turn.answer)
      if (alive.current) setCopied(turn.id)
    } catch {
      if (alive.current) setError("Could not copy the answer. Try again.")
    }
  }
  const questionBubble = (text: string) => (
    <ContinuousSurface
      fill={colors.chatBubble}
      radius={16}
      style={{ alignSelf: "flex-end", maxWidth: "88%", paddingHorizontal: 16, paddingVertical: 12 }}
    >
      <T selectable size={16}>
        {text}
      </T>
    </ContinuousSurface>
  )

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={keyboardOffset}
      enabled={active}
      style={{ flex: 1 }}
    >
      <View style={{ flex: 1, flexDirection: "row" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View
            style={{
              paddingHorizontal: 20,
              paddingTop: 8,
              paddingBottom: 8,
              width: "100%",
              maxWidth: 674,
              alignSelf: "center",
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
          >
            <T size={24} weight="semibold" style={{ flex: 1 }}>
              Ask
            </T>
            {onSettings && <IconButton name="faGear" label="Settings" onPress={onSettings} />}
            {!!turns.length && (
              <IconButton
                name="faPenToSquare"
                label="New chat"
                disabled={!!pending || loading || historyError}
                onPress={() => void startNewChat()}
              />
            )}
          </View>
          <ScrollView
            ref={scroll}
            testID="ask-conversation"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onScrollBeginDrag={() => {
              following.current = false
            }}
            onScroll={(e) => {
              const n = e.nativeEvent
              following.current =
                n.contentSize.height - n.layoutMeasurement.height - n.contentOffset.y < 48
            }}
            scrollEventThrottle={32}
            onContentSizeChange={() => {
              if (following.current && active) scroll.current?.scrollToEnd({ animated: true })
            }}
            onLayout={() => {
              if (following.current && active && (turns.length > 0 || pending))
                scroll.current?.scrollToEnd({ animated: false })
            }}
            contentContainerStyle={{
              flexGrow: 1,
              paddingHorizontal: 20,
              paddingTop: 24,
              paddingBottom: 24,
              gap: 32,
              width: "100%",
              maxWidth: 674,
              alignSelf: "center",
            }}
          >
            {loading && <ActivityIndicator color={colors.ink} accessibilityLabel="Loading chat" />}
            {historyError && (
              <View style={{ gap: 12 }}>
                <T>Could not load your conversation.</T>
                <Action onPress={() => setHistoryAttempt((n) => n + 1)}>Retry loading chat</Action>
              </View>
            )}
            {!loading && !historyError && !ready && (
              <View
                style={{
                  flex: turns.length ? undefined : 1,
                  justifyContent: "center",
                  gap: 16,
                  paddingBottom: 32,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                  <BrandMark size={36} color={colors.ink} />
                  <T size={25} weight="medium" style={{ flex: 1 }}>
                    {conversations.length
                      ? "Transcribe a recording to begin"
                      : "Start with a conversation"}
                  </T>
                </View>
                <T size={15} muted>
                  {conversations.length
                    ? "Ask uses the transcripts in your library."
                    : "Import a recording to ask questions about it."}
                </T>
                {(conversations.length ? onLibrary : onDevices) && (
                  <View style={{ alignItems: "flex-start" }}>
                    <Action
                      primary
                      onPress={() => (conversations.length ? onLibrary?.() : onDevices?.())}
                    >
                      {conversations.length ? "Open library" : "Connect recorder"}
                    </Action>
                  </View>
                )}
              </View>
            )}
            {!loading && !historyError && ready && !supported && (
              <T size={14} muted>
                {device.simulator
                  ? "Asking questions is unavailable in the simulator."
                  : "Asking questions is unavailable in this installation."}
              </T>
            )}
            {!loading && !historyError && ready && supported && !turns.length && !pending && (
              <View style={{ flex: 1, justifyContent: "center", paddingBottom: 40, gap: 16 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                  <BrandMark size={36} color={colors.ink} />
                  <T size={25} weight="medium" style={{ flex: 1 }}>
                    What’s on your mind?
                  </T>
                </View>
                <T size={15} muted>
                  Answers from your recordings.
                </T>
                <View style={{ marginTop: 12 }}>
                  {["What decisions have I made?", "What are the next steps?"].map((prompt) => (
                    <Pressable
                      key={prompt}
                      accessibilityRole="button"
                      onPress={() => {
                        setQuestion(prompt)
                        questionInput.current?.focus()
                      }}
                      style={({ pressed }) => ({
                        minHeight: 56,
                        paddingVertical: 12,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 16,
                        borderBottomWidth: 1,
                        borderColor: colors.line,
                        backgroundColor: pressed ? colors.wash : "transparent",
                      })}
                    >
                      <T size={15} style={{ flex: 1 }}>
                        {prompt}
                      </T>
                      <Glyph name="faArrowUpRight" size={14} />
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            {turns.map((turn) => (
              <View key={turn.id} style={{ gap: 20 }}>
                {questionBubble(turn.question)}
                <View style={{ gap: 12 }}>
                  <T selectable size={16} style={{ lineHeight: 25 }}>
                    {turn.answer}
                  </T>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    {turn.sources.length > 0 && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`View sources for answer to ${turn.question}`}
                        onPress={() => showSources(turn.sources)}
                        style={{
                          flex: 1,
                          minHeight: 44,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Glyph name="faFileLines" size={14} color={colors.muted} />
                        <T size={13} muted weight="medium">
                          {new Set(turn.sources.map((source) => source.recording_id)).size}{" "}
                          {new Set(turn.sources.map((source) => source.recording_id)).size === 1
                            ? "recording"
                            : "recordings"}
                        </T>
                        <Glyph name="faChevronDown" size={11} color={colors.muted} />
                      </Pressable>
                    )}
                    {recorder?.copyChatAnswer && (
                      <IconButton
                        name={copied === turn.id ? "faCircleCheck" : "faCopy"}
                        label={copied === turn.id ? "Answer copied" : "Copy answer"}
                        onPress={() => void copyAnswer(turn)}
                      />
                    )}
                    <IconButton
                      name="faArrowRotateLeft"
                      label={`Ask again: ${turn.question}`}
                      disabled={!supported || !editable}
                      onPress={() => void ask(turn.question)}
                    />
                  </View>
                </View>
              </View>
            ))}
            {!!pending && (
              <View style={{ gap: 20 }}>
                {questionBubble(pending)}
                <View
                  accessibilityLiveRegion="polite"
                  style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
                >
                  <BrandMark size={22} color={colors.ink} />
                  <T size={14} muted style={{ flex: 1 }}>
                    {recorder?.beginLibraryChat
                      ? !accepted
                        ? offline
                          ? "Waiting for a connection…"
                          : "Sending question…"
                        : notifications
                          ? "We’ll notify you when it’s ready."
                          : "You can leave and return for your answer."
                      : slow
                        ? "Still working…"
                        : "Generating answer…"}
                  </T>
                  <ActivityIndicator color={colors.ink} size="small" />
                </View>
              </View>
            )}
            {!!error && (
              <View accessibilityLiveRegion="polite" style={{ gap: 12, alignItems: "flex-start" }}>
                <T size={14}>{error}</T>
                <Action onPress={() => void ask()}>Retry answer</Action>
              </View>
            )}
          </ScrollView>
          <View
            style={{
              paddingHorizontal: 16,
              paddingTop: 8,
              paddingBottom: 12,
              width: "100%",
              maxWidth: 674,
              alignSelf: "center",
            }}
          >
            <ContinuousSurface
              testID="ask-composer"
              fill={colors.chatPanel}
              stroke={focused ? colors.muted : colors.line}
              radius={20}
              style={{ paddingTop: 12, paddingHorizontal: 14, paddingBottom: 8 }}
            >
              <Field
                ref={questionInput}
                accessibilityLabel="Question about your recordings"
                placeholder={turns.length ? "Ask a follow-up…" : "Ask anything…"}
                value={question}
                onChangeText={setQuestion}
                multiline
                maxLength={2000}
                editable={!!editable}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                style={{
                  maxHeight: 120,
                  minHeight: 38,
                  fontSize: 16,
                  borderBottomWidth: 0,
                  paddingHorizontal: 4,
                  paddingTop: 0,
                  paddingBottom: 8,
                }}
              />
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Glyph name="faLayerGroup" size={13} color={colors.muted} />
                  <T size={11} muted>
                    Your recordings
                  </T>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Send question"
                  accessibilityState={{ disabled: !canSend }}
                  disabled={!canSend}
                  onPress={() => void ask()}
                  style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
                >
                  <ContinuousSurface
                    radius={12}
                    fill={canSend ? colors.ink : colors.wash}
                    style={{
                      width: 44,
                      height: 44,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Glyph
                      name="faPaperPlaneTop"
                      size={20}
                      color={canSend ? colors.inverse : colors.muted}
                    />
                  </ContinuousSurface>
                </Pressable>
              </View>
            </ContinuousSurface>
          </View>
        </View>
        {sources && sideSources && (
          <View
            testID="ask-source-panel"
            style={{ width: 300, backgroundColor: colors.surface, padding: 20 }}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <T size={20} weight="semibold" style={{ flex: 1 }}>
                Recordings
              </T>
              <IconButton name="faXmark" label="Close sources" onPress={() => setSources(null)} />
            </View>
            <ScrollView>
              <AskSources sources={sources} available={sourceAvailable} open={openSource} />
            </ScrollView>
          </View>
        )}
      </View>
      {sources && !sideSources && active && (
        <Sheet title="Recordings" close={() => setSources(null)}>
          <AskSources sources={sources} available={sourceAvailable} open={openSource} />
        </Sheet>
      )}
    </KeyboardAvoidingView>
  )
}
