import { newestRecordings, recordingDates } from "./recordingMetadata"
import type { Conversation, SavedAudio } from "./types"

const audio: SavedAudio = { id: "1700000000-legacy.ogg", uri: "file:///recording.ogg", size: 5000 }
const conversation = (id: string, metadata = {}): Conversation => ({
  id,
  title: id,
  cat: "new",
  group: "",
  date: "",
  time: "",
  dur: 0,
  voices: [],
  state: "audio",
  snippet: "",
  transcript: [],
  ...metadata,
})

test("legacy filenames and unverified timestamp fields never become recording dates", () => {
  expect(recordingDates(audio)).toEqual({ date: "", time: "" })
  expect(recordingDates({ ...audio, recordedAt: "2026-12-01T10:00:00Z" })).toEqual({
    date: "",
    time: "",
  })
})

test("genuine recording and import dates are distinct and invalid timestamps stay unknown", () => {
  const recordedAt = "2026-12-01T10:00:00Z"
  const importedAt = "2026-12-04T10:00:00Z"
  const verified = recordingDates({
    ...audio,
    recordedAt,
    importedAt,
    recordedAtSource: "recorder-file-id",
  })
  expect(verified.recordedAt).toBe(recordedAt)
  expect(verified.date).not.toMatch(/^Imported/)
  expect(verified.time).not.toBe("")
  const imported = recordingDates({
    ...audio,
    recordedAt: "invalid",
    importedAt,
    recordedAtSource: "recorder-file-id",
  })
  expect(imported.date).toMatch(/^Imported /)
  expect(imported.recordedAt).toBeUndefined()
  expect(recordingDates({ ...audio, importedAt: "invalid" })).toEqual({ date: "", time: "" })
})

test("sorts real timestamps newest first, uses import fallback, and keeps unknowns stable", () => {
  const items = [
    conversation("unknown-a"),
    conversation("old-recording", {
      recordedAt: "2026-01-01T00:00:00Z",
      importedAt: "2026-12-04T00:00:00Z",
    }),
    conversation("new-recording", { recordedAt: "2026-12-02T00:00:00Z" }),
    conversation("known-import", { importedAt: "2026-12-03T00:00:00Z" }),
    conversation("unknown-b"),
  ]
  expect(items.sort(newestRecordings).map(({ id }) => id)).toEqual([
    "known-import",
    "new-recording",
    "old-recording",
    "unknown-a",
    "unknown-b",
  ])
})
