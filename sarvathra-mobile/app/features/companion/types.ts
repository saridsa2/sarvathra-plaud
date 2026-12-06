export interface TranscriptLine {
  id?: string
  t: number
  end?: number
  who: string
  text: string
  hl?: boolean
}
export interface Conversation {
  id: string
  title: string
  cat: string
  group: string
  date: string
  time: string
  recordedAt?: string
  importedAt?: string
  dur: number
  voices: string[]
  state: string
  snippet: string
  pinned?: boolean
  summary?: { lead: string; points: string[]; next: string[][] } | null
  transcript: TranscriptLine[]
  uri?: string
  tags?: string[]
  suggestedTitles?: string[]
  processing?: RecordingJob
}
export interface RecordingJob {
  id: string
  sessionID: string
  phase: string
  message: string
  duration: number
  chunkCount: number
  chunks: { text: string; segments: { start: number; end: number; text: string }[] }[]
  segments: { start: number; end: number; text: string }[]
  metadata?: {
    titles: string[]
    tags: string[]
    category: string
    summary: string
    excerpts: boolean
  }
  skillDispatchStatus?: "pending" | "submitted" | "no_speech"
  skillDispatchError?: string
  graphSynced: boolean
  graphMessage: string
}
export interface ProcessingState {
  durable?: boolean
  supported?: boolean
  configured: boolean
  knowledgeConfigured: boolean
  activeID: string | null
  jobs: RecordingJob[]
}
export type ThemeID = "india" | "italy" | "sunlit" | "reef" | "light" | "dark"
export type TabID = "ask" | "library" | "agents" | "devices" | "settings"
export interface RecorderState {
  simulator: boolean
  phase: string
  status: string
  detail: string
  bluetoothStatus: string
  authentication: string
  credentials: string
  canScan: boolean
  canDisconnect: boolean
  reconnecting?: boolean
  scanning?: boolean
  switchingID?: string | null
  canSwitchRecorder?: boolean
  connectionNotice?: string | null
  transferBusy: boolean
  selectedName: string
  selectedID?: string | null
  battery: number | null
  devices: {
    id: string
    name: string
    rssi: number
    hasCredentials?: boolean
    supported?: boolean
    saved?: boolean
  }[]
  recordings: {
    id: number
    size: number
    date: string
    supported: boolean
    importedID?: string
    downloaded?: boolean
  }[]
  savedAudio: SavedAudio[]
  recordingStatus: string
  refreshing: boolean
  downloadingID: number | null
  downloadProgress: number
  savingAudio: boolean
  liveActive: boolean
  liveBytes: number
  liveStatus: string
}

export interface SavedAudio {
  id: string
  uri: string
  size: number
  recordedAt?: string
  importedAt?: string
  recordedAtSource?: "recorder-file-id"
  sourceRecorderID?: string
  sourceRecordingID?: number
  sourceSize?: number
}
