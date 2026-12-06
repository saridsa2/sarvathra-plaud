import type { Conversation } from "./types"

const stopWords = new Set(
  "a an and are as at be been by can could did do does for from had has have how i in is it me my of on or our please tell that the their them there these they this to us was we were what when where which who why will with would you your about recording recordings".split(
    " ",
  ),
)
const bytes = (text: string) =>
  Array.from(text).reduce(
    (n, c) =>
      n +
      ((c.codePointAt(0) ?? 0) > 0xffff
        ? 4
        : c.charCodeAt(0) > 0x7ff
          ? 3
          : c.charCodeAt(0) > 0x7f
            ? 2
            : 1),
    0,
  )
export interface ChatPassageRef {
  recordingID: string
  segmentID: number
  title: string
}
export interface LibraryChatSelection {
  passages: ChatPassageRef[]
  excerpts: boolean
  totalRecords: number
}

/** Searches every completed transcript locally; only selected evidence leaves the phone. */
export function libraryChatContext(
  recordings: Conversation[],
  question: string,
  previousQuestion = "",
): LibraryChatSelection {
  const ready = recordings.filter(
    (r) => r.processing?.phase === "complete" && r.transcript.length > 0,
  )
  const tokens = [
    ...new Set(
      `${question} ${previousQuestion}`
        .toLocaleLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((word) => word.length > 1 && !stopWords.has(word)),
    ),
  ]
  const candidates = ready.flatMap((recording, recordingIndex) =>
    recording.transcript.map((segment, segmentID) => {
      const title = recording.title.slice(0, 80)
      const text = segment.text.toLocaleLowerCase()
      const titleText = title.toLocaleLowerCase()
      const score = tokens.reduce(
        (sum, word) => sum + (text.includes(word) ? 2 : 0) + (titleText.includes(word) ? 1 : 0),
        0,
      )
      return {
        recordingID: recording.id,
        segmentID,
        title,
        score,
        recordingIndex,
        cost: bytes(segment.text + title),
      }
    }),
  )
  const totalBytes = candidates.reduce((sum, c) => sum + c.cost, 0)
  if (totalBytes <= 8000 && candidates.length <= 120)
    return {
      passages: candidates.map(({ recordingID, segmentID, title }) => ({
        recordingID,
        segmentID,
        title,
      })),
      excerpts: false,
      totalRecords: ready.length,
    }
  // For broad questions, round-robin across recordings instead of taking one file's beginning.
  candidates.sort(
    (a, b) => b.score - a.score || a.segmentID - b.segmentID || a.recordingIndex - b.recordingIndex,
  )
  let remaining = 8000
  const chosen = []
  for (const candidate of candidates) {
    if (candidate.cost > remaining) continue
    chosen.push(candidate)
    remaining -= candidate.cost
    if (chosen.length >= 120) break
  }
  chosen.sort((a, b) => a.recordingIndex - b.recordingIndex || a.segmentID - b.segmentID)
  return {
    passages: chosen.map(({ recordingID, segmentID, title }) => ({
      recordingID,
      segmentID,
      title,
    })),
    excerpts: chosen.length < candidates.length,
    totalRecords: ready.length,
  }
}
