import { useEffect, useRef, useState } from "react"
import { Alert, Pressable, Share, View } from "react-native"
import * as Sharing from "expo-sharing"

import { AudioSeekControl } from "./AudioSeekControl"
import { CategoryPill } from "./CategoryPill"
import { missingSummaryMessage, summaryText } from "./recordingContent"
import { SkillResults } from "./SkillResults"
import { formatTime, useCompanion } from "./state"
import { lineAtScrollPosition, playingLine } from "./transcriptPlayback"
import type { Conversation as ConversationType, TranscriptLine } from "./types"
import { Action, Field, Glyph, IconButton, MenuRow, ScrollPage, Sheet, s, T, Tabs } from "./ui"
import { useRecordingPlayback } from "./useRecordingPlayback"

export function Conversation({
  item,
  back,
  backLabel = "Back to library",
  initialTime = 0,
  initialTranscript = false,
  active = true,
  onSetup,
  onManageSkills,
}: {
  item: ConversationType
  back?: () => void
  backLabel?: string
  initialTime?: number
  initialTranscript?: boolean
  active?: boolean
  onSetup?: () => void
  onManageSkills?: () => void
}) {
  const {
    prefs,
    update,
    colors,
    isMarked,
    mark,
    processing,
    processingBusy,
    processAudio,
    categoryDefinitions,
  } = useCompanion()
  const [tab, setTab] = useState(initialTranscript || initialTime ? "transcript" : "summary")
  const [sourceTime, setSourceTime] = useState<number | null>(
    initialTranscript ? initialTime : null,
  )
  const [sheet, setSheet] = useState<"actions" | "edit" | "passage" | null>(null)
  const [passage, setPassage] = useState<TranscriptLine | null>(null)
  const [title, setTitle] = useState(item.title)
  const [category, setCategory] = useState(item.cat)
  const [formError, setFormError] = useState("")
  const [following, setFollowing] = useState(true)
  const [bodyY, setBodyY] = useState(0)
  const [linePositions, setLinePositions] = useState<Record<number, number>>({})
  const playback = useRecordingPlayback(item.id, item.uri)
  const { audio, pause, seek: seekPlayback } = playback
  const sourceSeeked = useRef(false)
  useEffect(() => {
    if (initialTranscript && item.uri && audio.isLoaded && !sourceSeeked.current) {
      sourceSeeked.current = true
      void seekPlayback(initialTime)
    }
  }, [initialTranscript, initialTime, item.uri, audio.isLoaded, seekPlayback])
  useEffect(() => {
    if (!active) pause()
  }, [active, pause])
  useEffect(() => {
    if (active && tab === "transcript" && audio.playing) setFollowing(true)
  }, [active, tab, audio.playing])
  const current = audio.currentTime
  const total = item.uri ? audio.duration || playback.duration || item.dur : item.dur
  const spokenLine = playingLine(item.transcript, current, total, audio.playing)
  const sourceLine =
    sourceTime === null
      ? undefined
      : [...item.transcript].reverse().find((line) => line.t <= sourceTime)
  const followLine = spokenLine ?? sourceLine
  const canPlay = !!item.uri && !playback.preparing && audio.isLoaded
  useEffect(() => {
    if (audio.playing) setSourceTime(null)
  }, [audio.playing])
  // Highlights and transcript share passages but have different vertical positions.
  useEffect(() => {
    setLinePositions({})
  }, [tab, item.id])
  const seek = (value: number) => {
    const bounded = Math.max(0, Math.min(total || value, value))
    setSourceTime(audio.playing ? null : bounded)
    setFollowing(true)
    if (item.uri && audio.isLoaded) void playback.seek(bounded)
  }
  const edit = () => {
    setTitle(item.title)
    setCategory(item.cat)
    setFormError("")
    setSheet("edit")
  }
  const closeSheet = () => {
    if (sheet === "edit" && (title !== item.title || category !== item.cat)) {
      Alert.alert("Discard changes?", "Your saved recording won't change.", [
        { text: "Keep editing", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: () => setSheet(null) },
      ])
    } else setSheet(null)
  }
  const shareText = async (kind: "Summary" | "Transcript") => {
    const body =
      kind === "Summary"
        ? summaryText(item.summary)
        : item.transcript
            .map((l) => `${formatTime(l.t)} ${l.who ? l.who + ": " : ""}${l.text}`)
            .join("\n\n")
    try {
      if (!body) throw new Error(`No ${kind.toLowerCase()} is available to share.`)
      await Share.share({ title: item.title, message: `${item.title}\n\n${body}` })
      setSheet(null)
    } catch {
      setFormError(`Could not share the ${kind.toLowerCase()}. Try again.`)
    }
  }
  const markedCount = item.transcript.filter((l) => isMarked(item, l.t)).length
  const tabs =
    item.transcript.length > 0 ? (
      <Tabs
        options={[
          ["summary", "Summary"],
          ["transcript", "Transcript"],
          ["highlights", `Highlights${markedCount ? ` ${markedCount}` : ""}`],
        ]}
        value={tab}
        onChange={setTab}
      />
    ) : undefined
  const needsProcessing = !!item.uri && item.processing?.phase !== "complete"
  const visibleLines = item.transcript.filter(
    (line) => tab !== "highlights" || isMarked(item, line.t),
  )
  return (
    <>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ScrollPage
          title={item.title}
          headingSize={20}
          headingLines={1}
          back={back}
          backLabel={backLabel}
          right={
            <IconButton
              name="faEllipsis"
              label="Recording actions"
              onPress={() => {
                setFormError("")
                setSheet("actions")
              }}
            />
          }
          tabs={tabs}
          followOffset={
            active &&
            following &&
            tab === "transcript" &&
            followLine &&
            linePositions[followLine.t] !== undefined
              ? bodyY + linePositions[followLine.t]
              : undefined
          }
          onScrollBeginDrag={() => {
            if (tab === "transcript") {
              setFollowing(false)
              setSourceTime(null)
            }
          }}
          onUserScrollEnd={(readingOffset, atEnd) => {
            if (!active || tab !== "transcript" || (item.uri && !audio.isLoaded)) return
            const line = lineAtScrollPosition(
              item.transcript,
              linePositions,
              readingOffset - bodyY,
              atEnd,
            )
            if (line) seek(line.t)
          }}
          headerChildren={
            <View style={{ gap: 12, marginTop: 10 }}>
              <View
                style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}
              >
                {!!item.date && item.date !== "Imported" && (
                  <T size={12} muted>
                    {[item.date, item.time].filter(Boolean).join(" · ")}
                  </T>
                )}
                {total > 0 && (
                  <T size={12} muted>
                    {formatTime(total)}
                  </T>
                )}
                <CategoryPill category={item.cat} />
              </View>
              {needsProcessing && processing.supported === false && (
                <T size={13} muted>
                  Transcription is not available on Android yet.
                </T>
              )}
              {needsProcessing && processing.supported !== false && (
                <View style={{ gap: 8, paddingVertical: 8 }}>
                  {!!item.processing?.message && <T size={13}>{item.processing.message}</T>}
                  <Action
                    primary
                    disabled={!!processingBusy}
                    onPress={() =>
                      processing.configured ? void processAudio(item.id) : onSetup?.()
                    }
                  >
                    {!processing.configured
                      ? "Set up transcription"
                      : processingBusy === item.id
                        ? "Processing…"
                        : item.processing
                          ? "Resume processing"
                          : "Transcribe audio"}
                  </Action>
                  <T size={12} muted>
                    {processing.configured
                      ? processing.durable
                        ? "Processing continues on your computer after upload."
                        : "Cloud processing. Keep the app open until finished."
                      : "Connect your processing service to transcribe this audio."}
                  </T>
                </View>
              )}
            </View>
          }
        >
          <View
            onLayout={(e) => setBodyY(e.nativeEvent.layout.y)}
            style={[s.pad, { paddingTop: 12, gap: 18 }]}
          >
            {tab === "summary" ? (
              item.summary ? (
                <>
                  <T selectable style={{ lineHeight: 24 }}>
                    {item.summary.lead}
                  </T>
                  {item.summary.points.length > 0 && (
                    <View style={{ gap: 12 }}>
                      <T size={15} weight="semibold">
                        Key points
                      </T>
                      {item.summary.points.map((point, i) => (
                        <T selectable key={i}>
                          {point}
                        </T>
                      ))}
                    </View>
                  )}
                  {item.summary.next.length > 0 && (
                    <View style={{ gap: 12 }}>
                      <T size={15} weight="semibold">
                        Next steps
                      </T>
                      {item.summary.next.map(([who, text], i) => (
                        <View key={i} style={{ gap: 4 }}>
                          {!!who && (
                            <T size={12} weight="medium">
                              {who}
                            </T>
                          )}
                          <T selectable>{text}</T>
                        </View>
                      ))}
                    </View>
                  )}
                  {item.processing?.metadata?.excerpts && (
                    <T size={12} muted>
                      This summary uses excerpts from the recording.
                    </T>
                  )}
                </>
              ) : (
                <View style={{ gap: 12 }}>
                  <T muted>{missingSummaryMessage(item)}</T>
                  {item.transcript.length > 0 && (
                    <Action onPress={() => setTab("transcript")}>Read transcript</Action>
                  )}
                </View>
              )
            ) : (
              <>
                {visibleLines.map((line, index) => {
                  const saved = isMarked(item, line.t)
                  const playing = line === spokenLine
                  const selected = !audio.playing && line === sourceLine
                  return (
                    <View
                      key={`${line.t}-${index}`}
                      onLayout={(e) => {
                        const y = e.nativeEvent.layout.y
                        setLinePositions((previous) =>
                          previous[line.t] === y ? previous : { ...previous, [line.t]: y },
                        )
                      }}
                      testID={playing ? "playing-transcript-line" : undefined}
                      style={{
                        borderLeftWidth: 3,
                        borderLeftColor: playing
                          ? colors.ink
                          : selected
                            ? colors.line
                            : "transparent",
                        backgroundColor: playing || selected ? colors.wash : "transparent",
                        marginHorizontal: -8,
                        paddingLeft: 5,
                        paddingRight: 8,
                        paddingBottom: 8,
                      }}
                    >
                      <View style={[s.between, { minHeight: 40 }]}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Seek to ${formatTime(line.t)}`}
                          accessibilityState={{ selected: playing || selected }}
                          onPress={() => seek(line.t)}
                          style={{
                            minHeight: 48,
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 10,
                            flex: 1,
                          }}
                        >
                          {!!line.who &&
                            (index === 0 || visibleLines[index - 1].who !== line.who) && (
                              <T size={12} weight="medium">
                                {line.who}
                              </T>
                            )}
                          <T size={12} weight="mono" muted={!playing}>
                            {formatTime(line.t)}
                          </T>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${saved ? "Saved highlight" : "Passage actions"} at ${formatTime(line.t)}`}
                          onPress={() => {
                            setPassage(line)
                            setFormError("")
                            setSheet("passage")
                          }}
                          style={{
                            minWidth: 48,
                            minHeight: 48,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <View
                            style={{
                              backgroundColor: saved ? colors.ink : "transparent",
                              padding: 6,
                              borderRadius: 6,
                            }}
                          >
                            <Glyph
                              name={saved ? "faBookmark" : "faEllipsis"}
                              size={15}
                              color={saved ? colors.inverse : colors.muted}
                            />
                          </View>
                        </Pressable>
                      </View>
                      <T selectable style={{ lineHeight: 23 }}>
                        {line.text}
                      </T>
                    </View>
                  )
                })}
                {tab === "highlights" && !visibleLines.length && (
                  <T muted>Save a passage from the transcript to find it here.</T>
                )}
                {tab === "transcript" && !item.transcript.length && (
                  <T muted>
                    {item.processing?.phase === "complete"
                      ? "No speech was detected."
                      : "Transcribe the audio to read it here."}
                  </T>
                )}
              </>
            )}
            {tab === "summary" && (
              <SkillResults
                item={item}
                active={active}
                onManage={onManageSkills}
                onSource={(time) => {
                  setTab("transcript")
                  seek(time)
                }}
              />
            )}
          </View>
        </ScrollPage>
        <View testID="conversation-player" style={{ borderTopWidth: 1, borderColor: colors.line }}>
          <View
            style={{
              width: "100%",
              maxWidth: 680,
              alignSelf: "center",
              paddingHorizontal: 20,
              paddingVertical: 8,
              gap: 6,
            }}
          >
            {item.uri ? (
              <View style={[s.row, { gap: 16 }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={audio.playing ? "Pause audio" : "Play audio"}
                  accessibilityState={{ disabled: !canPlay }}
                  disabled={!canPlay}
                  onPress={() => {
                    setFollowing(true)
                    void playback.toggle()
                  }}
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 24,
                    backgroundColor: colors.ink,
                    opacity: canPlay ? 1 : 0.4,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Glyph
                    name={audio.playing ? "faPause" : "faPlay"}
                    size={17}
                    color={colors.inverse}
                  />
                </Pressable>
                <AudioSeekControl
                  current={current}
                  duration={total}
                  disabled={!canPlay}
                  onSeek={seek}
                  onScrubStart={() => setFollowing(false)}
                  onScrubCancel={() => setFollowing(true)}
                />
              </View>
            ) : (
              <T size={13} muted>
                Audio is unavailable for this recording.
              </T>
            )}
            {playback.preparing && (
              <T size={12} muted>
                Preparing audio…
              </T>
            )}
            {!!playback.error && (
              <View style={{ gap: 6 }}>
                <T size={12}>{playback.error}</T>
                <Action onPress={playback.retry}>Retry playback</Action>
              </View>
            )}
          </View>
        </View>
      </View>
      {!!sheet && active && (
        <Sheet
          title={
            sheet === "edit"
              ? "Edit recording"
              : sheet === "passage"
                ? "Passage"
                : "Recording actions"
          }
          close={closeSheet}
        >
          {sheet === "edit" ? (
            <>
              <T size={13} weight="medium">
                Title
              </T>
              <Field
                accessibilityLabel="Recording title"
                value={title}
                onChangeText={setTitle}
                maxLength={80}
                autoFocus
                returnKeyType="done"
              />
              <T size={13} weight="medium">
                Category
              </T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {categoryDefinitions
                  .map((c) => c.id)
                  .filter((c) => c !== "all")
                  .map((c) => (
                    <CategoryPill
                      key={c}
                      category={c}
                      selected={category === c}
                      onPress={() => setCategory(c)}
                    />
                  ))}
                <Action onPress={() => setCategory("new")}>Unassigned</Action>
              </View>
              {!!item.suggestedTitles?.length && (
                <View style={{ gap: 4 }}>
                  <T size={13} weight="medium">
                    Suggested titles
                  </T>
                  {item.suggestedTitles.map((suggestion) => (
                    <MenuRow
                      key={suggestion}
                      label={suggestion}
                      icon={title === suggestion ? "faCircleCheck" : undefined}
                      onPress={() => setTitle(suggestion)}
                    />
                  ))}
                </View>
              )}
              <Action
                primary
                disabled={!title.trim()}
                onPress={() => {
                  update({
                    titles: { ...prefs.titles, [item.id]: title.trim() },
                    recordCategories: { ...prefs.recordCategories, [item.id]: category },
                  })
                  setSheet(null)
                }}
              >
                Save changes
              </Action>
            </>
          ) : sheet === "passage" && passage ? (
            <>
              <T size={12} weight="mono" muted>
                {formatTime(passage.t)}
              </T>
              <T selectable>{passage.text}</T>
              <MenuRow
                icon="faBookmark"
                label={isMarked(item, passage.t) ? "Remove highlight" : "Save highlight"}
                onPress={() => {
                  mark(item, passage.t)
                  setSheet(null)
                }}
              />
              <MenuRow
                icon="faPlay"
                label="Go to this passage"
                onPress={() => {
                  setTab("transcript")
                  seek(passage.t)
                  setSheet(null)
                }}
              />
            </>
          ) : (
            <View>
              <MenuRow label="Edit details" icon="faSliders" onPress={edit} />
              {item.transcript.length > 0 && (
                <MenuRow
                  label="Share transcript"
                  icon="faFileLines"
                  onPress={() => void shareText("Transcript")}
                />
              )}
              {!!item.summary && (
                <MenuRow
                  label="Share summary"
                  icon="faLayerGroup"
                  onPress={() => void shareText("Summary")}
                />
              )}
              {!!item.uri && (
                <MenuRow
                  label="Share audio"
                  icon="faHeadphones"
                  onPress={() =>
                    void Sharing.shareAsync(item.uri!)
                      .then(() => setSheet(null))
                      .catch(() => setFormError("Could not share audio. Try again."))
                  }
                />
              )}
            </View>
          )}
          {!!formError && <T size={13}>{formError}</T>}
        </Sheet>
      )}
    </>
  )
}
