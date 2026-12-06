import { requireOptionalNativeModule } from "expo-modules-core"

import type { ChatTurn } from "./chatTypes"
import type { ProcessingState, RecorderState } from "./types"

export interface LibraryChatState {
  turns: ChatTurn[]
  pendingQuestion: string | null
  failedQuestion: string | null
  accepted: boolean
  error: string | null
  offline: boolean
}
interface RecorderModule {
  workflowRequest?(path: string, method: string, body: string): Promise<string>
  beginLibraryChat?(question: string, selectionJSON: string): Promise<LibraryChatState>
  startNewLibraryChat?(): Promise<LibraryChatState>
  refreshLibraryChat?(): Promise<LibraryChatState>
  enableAskNotifications?(): Promise<string>
  syncAskNotifications?(): Promise<{ status: string }>
  consumeSkillNotification?(): Promise<string | null>
  consumeAgentNotification?(): Promise<boolean>
  consumeAskNotification?(): Promise<boolean>
  consumeImportNotification?(): Promise<string | null>
  copyChatAnswer?(text: string): Promise<void>
  getLibraryChat?(): Promise<ChatTurn[]>
  askLibrary?(question: string, selectionJSON: string): Promise<ChatTurn[]>
  retrySkillDispatch?(): Promise<void>
  getProcessingState(): Promise<ProcessingState>
  processRecordingWithCategories?(
    id: string,
    language: string | null,
    categoriesJSON: string,
  ): Promise<void>
  processRecording(id: string, language: string | null): Promise<void>
  importProcessingConfiguration(uri: string): Promise<void>
  syncKnowledge(id: string, title: string | null, tags: string[] | null): Promise<void>
  preparePlayback(id: string): Promise<{ uri: string; duration: number }>
  getState(): Promise<RecorderState>
  scan(): Promise<void>
  stopScan(): Promise<void>
  connect(id: string): Promise<void>
  disconnect(): Promise<void>
  refreshRecordings(): Promise<void>
  download(id: number): Promise<void>
  cancelDownload(): Promise<void>
  startLive(): Promise<void>
  stopLive(): Promise<void>
  importCredentials(uri: string): Promise<void>
  diagnostics(): Promise<string>
  addListener(event: "onState", listener: (state: RecorderState) => void): { remove(): void }
}
export const recorder = requireOptionalNativeModule<RecorderModule>("SarvathraRecorder")
export const initialRecorderState: RecorderState = {
  simulator: !recorder,
  phase: "idle",
  status: "Recorder disconnected",
  detail: "Connect your Note Pro to import recordings.",
  bluetoothStatus: "Not connected",
  authentication: "Not attempted",
  credentials: "No credentials imported.",
  canScan: true,
  canDisconnect: false,
  transferBusy: false,
  selectedName: "Note Pro",
  battery: null,
  devices: [],
  recordings: [],
  savedAudio: [],
  recordingStatus: "Connect to list recordings.",
  refreshing: false,
  downloadingID: null,
  downloadProgress: 0,
  savingAudio: false,
  liveActive: false,
  liveBytes: 0,
  liveStatus: "Ready for a 45-second live capture test.",
}
