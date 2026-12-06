import type { Conversation, SavedAudio } from "./types"

function timestamp(value?: string): number | undefined {
  if (!value) return undefined
  const result = Date.parse(value)
  return Number.isFinite(result) ? result : undefined
}

// Legacy filenames and filesystem timestamps cannot establish a recording date.
export function recordingDates(audio: SavedAudio) {
  const recorded =
    audio.recordedAtSource === "recorder-file-id" ? timestamp(audio.recordedAt) : undefined
  const imported = timestamp(audio.importedAt)
  const value = recorded ?? imported
  if (value === undefined) return { date: "", time: "" }
  const date = new Date(value)
  const label = date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  return {
    recordedAt: recorded === undefined ? undefined : audio.recordedAt,
    importedAt: imported === undefined ? undefined : audio.importedAt,
    date: recorded === undefined ? `Imported ${label}` : label,
    time: date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
  }
}

export function newestRecordings(first: Conversation, second: Conversation) {
  const a = timestamp(first.recordedAt) ?? timestamp(first.importedAt)
  const b = timestamp(second.recordedAt) ?? timestamp(second.importedAt)
  // Unknown-date items retain native order after dated items, without inventing a date.
  if (a === undefined) return b === undefined ? 0 : 1
  if (b === undefined) return -1
  return b - a
}
