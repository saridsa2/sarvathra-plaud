import {
  createContext,
  PropsWithChildren,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react"
import { AppState } from "react-native"

import { palettes } from "@/theme/palettes"
import { load, save } from "@/utils/storage"

import type { AgentDefinition } from "./agentDefinitions"
import { categoryAPI, defaultCategories, RecordingCategory } from "./categories"
import { initialRecorderState, recorder } from "./recorder"
import { newestRecordings, recordingDates } from "./recordingMetadata"
import type { Conversation, ProcessingState, RecorderState, ThemeID } from "./types"

export const categories = {
  all: "All",
  work: "Work",
  personal: "Personal",
  health: "Health",
  ideas: "Ideas",
}
export const themeIDs: ThemeID[] = ["india", "italy", "sunlit", "reef", "light", "dark"]
export const themeNames = {
  india: "India Sunrise",
  italy: "Italy Midday",
  sunlit: "Sunlit",
  reef: "Coral Reef",
  light: "Original Light",
  dark: "Original Dark",
}
export const formatTime = (n: number) =>
  `${Math.floor(Math.max(0, n) / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(Math.max(0, n) % 60)
    .toString()
    .padStart(2, "0")}`
export const duration = (n: number) => (n ? `${Math.round(n / 60)} min` : "Audio only")
export const bytes = (n: number) =>
  n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`
/** Opaque sRGB blend: keeps theme hues without layering translucent panels. */
function tint(color: string, amount: number, paper = "#FAFAF7") {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const base = channels(paper)
  return (
    "#" +
    channels(color)
      .map((v, i) =>
        Math.round(base[i] * (1 - amount) + v * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  )
}
export function colorsFor(id: ThemeID) {
  const dark = id === "dark"
  const p = id === "light" || dark ? null : palettes[id]
  const canvasGradient = p
    ? ([
        tint(p.gradient[0], 0.26),
        tint(p.gradient[1], 0.32),
        tint(p.gradient[2], 0.5),
        tint(p.gradient[3], 0.72),
      ] as const)
    : null
  return {
    canvasGradient:
      canvasGradient ??
      (dark
        ? (["#141413", "#141413", "#141413", "#141413"] as const)
        : (["#F4F1EA", "#F4F1EA", "#F4F1EA", "#F4F1EA"] as const)),
    chatPanel: p ? tint(p.gradient[2], 0.34) : dark ? "#242421" : "#ECEAE3",
    chatBubble: p ? tint(p.gradient[1], 0.25) : dark ? "#292925" : "#E8E6DF",
    gradient: (p?.gradient ??
      (dark
        ? ["#141413", "#141413", "#141413", "#141413"]
        : ["#F4F1EA", "#F4F1EA", "#F4F1EA", "#F4F1EA"])) as readonly [
      string,
      string,
      string,
      string,
    ],
    ink: dark ? "#F2EEE6" : "#101B35",
    muted: dark ? "#B9B3A8" : id === "italy" ? "#101B35" : "#34455D",
    surface: p ? tint(p.gradient[2], 0.22) : dark ? "#1D1C1A" : "#FBF9F4",
    line: dark ? "#FFFFFF24" : "#101B3526",
    wash: dark ? "#FFFFFF12" : "#101B3510",
    active: dark ? "#FFFFFF21" : "#101B3519",
    dock: canvasGradient?.[3] ?? (dark ? "#141413" : "#F4F1EA"),
    inverse: dark ? "#141413" : "#FFFFFF",
    dark,
  }
}
interface Preferences {
  categoryDefinitions: RecordingCategory[]
  theme: ThemeID
  mac: string
  model: string
  language: string
  titles: Record<string, string>
  tags: Record<string, string[]>
  recordCategories: Record<string, string>
  marks: Record<string, boolean>
  agents: AgentDefinition[]
}
const key = "sarvathra.mobile.preferences.v1"
const defaults: Preferences = {
  categoryDefinitions: defaultCategories,
  theme: "india",
  mac: "",
  model: "large-v3-turbo",
  language: "auto",
  titles: {},
  tags: {},
  recordCategories: {},
  marks: {},
  agents: [],
}
function readPreferences(): Preferences {
  const value = load<Preferences>(key)
  return value && themeIDs.includes(value.theme) ? { ...defaults, ...value } : defaults
}
function useCompanionState() {
  const [prefs, setPrefs] = useState(readPreferences)
  const [device, setDevice] = useState<RecorderState>(initialRecorderState)
  const [error, setError] = useState("")
  const [processing, setProcessing] = useState<ProcessingState>({
    configured: false,
    knowledgeConfigured: false,
    activeID: null,
    jobs: [],
  })
  const refreshCategories = useCallback(async () => {
    const result = await categoryAPI<{ categories: RecordingCategory[] }>("/v1/categories")
    setPrefs((old) => ({ ...old, categoryDefinitions: result.categories }))
  }, [])
  useEffect(() => {
    if (!processing.configured) return
    void refreshCategories().catch(() => {})
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void refreshCategories().catch(() => {})
    })
    return () => subscription.remove()
  }, [processing.configured, refreshCategories])
  const [submitting, setSubmitting] = useState<string | null>(null)
  const processingRef = useRef(processing)
  const preferencesRef = useRef(prefs)
  processingRef.current = processing
  preferencesRef.current = prefs
  const refreshProcessing = useCallback(async () => {
    if (!recorder?.getProcessingState) return
    setProcessing(await recorder.getProcessingState())
  }, [])
  const syncKnowledge = useCallback(async () => {
    if (
      AppState.currentState !== "active" ||
      !recorder?.syncKnowledge ||
      !processingRef.current.knowledgeConfigured
    )
      return
    for (const job of processingRef.current.jobs.filter((j) => j.phase === "complete")) {
      await recorder.syncKnowledge(
        job.id,
        preferencesRef.current.titles[job.id] ?? job.metadata?.titles[0] ?? null,
        preferencesRef.current.tags[job.id] ?? job.metadata?.tags ?? null,
      )
    }
    await refreshProcessing()
  }, [refreshProcessing])
  useEffect(() => {
    let mounted = true,
      polling = false
    const poll = async () => {
      if (
        !mounted ||
        polling ||
        AppState.currentState === "background" ||
        !recorder?.getProcessingState
      )
        return
      polling = true
      try {
        const value = await recorder.getProcessingState()
        if (mounted) setProcessing(value)
      } catch {
        /* surfaced on user action */
      } finally {
        polling = false
      }
    }
    void poll()
    const timer = setInterval(() => void poll(), 2000)
    const syncTimer = setInterval(() => void syncKnowledge().catch(() => {}), 60000)
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void poll()
        void syncKnowledge().catch(() => {})
      }
    })
    return () => {
      mounted = false
      clearInterval(timer)
      clearInterval(syncTimer)
      subscription.remove()
    }
  }, [syncKnowledge])
  const processAudio = async (id: string) => {
    if (!recorder || submitting || processing.activeID) return
    setSubmitting(id)
    try {
      const language = prefs.language === "auto" ? null : prefs.language
      if (recorder.processRecordingWithCategories) {
        await recorder.processRecordingWithCategories(
          id,
          language,
          JSON.stringify(prefs.categoryDefinitions),
        )
      } else {
        await recorder.processRecording(id, language)
      }
      await refreshProcessing()
      // Optional local sync cannot turn a completed cloud transcript into a
      // processing error. Native diagnostics and the periodic retry retain it.
      if (processing.knowledgeConfigured) {
        try {
          await recorder.syncKnowledge(id, prefs.titles[id] ?? null, prefs.tags[id] ?? null)
          await refreshProcessing()
        } catch {
          /* independent retry via syncKnowledge */
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not process this recording.")
    } finally {
      setSubmitting(null)
    }
  }
  useEffect(() => {
    save(key, prefs)
  }, [prefs])
  useEffect(() => {
    if (!recorder) return
    let active = true
    const subscription = recorder.addListener("onState", (value) => {
      if (active) setDevice(value)
    })
    recorder
      .getState()
      .then((value) => {
        if (active) {
          setDevice(value)
        }
      })
      .catch(() => setError("Could not initialize the recorder."))
    return () => {
      active = false
      subscription.remove()
    }
  }, [])
  const update = (patch: Partial<Preferences>) => setPrefs((old) => ({ ...old, ...patch }))
  const run = async (operation: () => Promise<unknown>) => {
    try {
      setError("")
      await operation()
      if (recorder) setDevice(await recorder.getState())
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operation failed. Try again.")
    }
  }
  const saved: Conversation[] = device.savedAudio.map((a) => {
    const job = processing.jobs.find((j) => j.id === a.id)
    const meta = job?.metadata
    return {
      id: a.id,
      title: prefs.titles[a.id] || meta?.titles[0] || "Recorder audio",
      group: "",
      cat:
        prefs.recordCategories[a.id] ??
        (meta?.category === "other" ? "new" : (meta?.category ?? "new")),
      ...recordingDates(a),
      dur: job?.duration ?? 0,
      voices: [],
      state: job?.phase ?? "audio",
      snippet: meta?.summary || (job && job.phase !== "complete" ? job.message : bytes(a.size)),
      transcript:
        job?.segments.map((segment, index) => ({
          id: `${a.id}:${index}:${segment.start}:${segment.end}`,
          t: segment.start,
          end: segment.end,
          who: "",
          text: segment.text,
        })) ?? [],
      tags: prefs.tags[a.id] ?? meta?.tags ?? [],
      suggestedTitles: meta?.titles ?? [],
      summary: meta?.summary ? { lead: meta.summary, points: [], next: [] } : null,
      processing: job,
      uri: a.uri,
    }
  })
  const conversations = saved
    .map((c) => ({
      ...c,
      title: prefs.titles[c.id] || c.title,
    }))
    .sort(newestRecordings)
  const isMarked = (c: Conversation, t: number) =>
    prefs.marks[`${c.id}:${t}`] ?? !!c.transcript.find((l) => l.t === t)?.hl
  const mark = (c: Conversation, t: number) =>
    update({ marks: { ...prefs.marks, [`${c.id}:${t}`]: !isMarked(c, t) } })
  return {
    prefs,
    categoryDefinitions: prefs.categoryDefinitions,
    refreshCategories,
    update,
    device,
    conversations,
    colors: colorsFor(prefs.theme),
    error,
    setError,
    run,
    processing,
    processingBusy: submitting ?? processing.activeID,
    processAudio,
    refreshProcessing,
    syncKnowledge,
    isMarked,
    mark,
  }
}
const CompanionContext = createContext<ReturnType<typeof useCompanionState> | null>(null)
export function CompanionProvider({ children }: PropsWithChildren) {
  const value = useCompanionState()
  return <CompanionContext.Provider value={value}>{children}</CompanionContext.Provider>
}
export function useCompanion() {
  const value = useContext(CompanionContext)
  if (!value) throw new Error("Missing CompanionProvider")
  return value
}
