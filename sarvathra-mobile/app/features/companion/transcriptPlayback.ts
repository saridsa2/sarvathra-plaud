import type { TranscriptLine } from "./types"

export function lineAtScrollPosition(
  lines: TranscriptLine[],
  positions: Record<number, number>,
  y: number,
  atEnd = false,
): TranscriptLine | undefined {
  const measured = lines.filter((line) => positions[line.t] !== undefined)
  if (!measured.length || !Number.isFinite(y)) return undefined
  if (atEnd) return measured[measured.length - 1]
  return [...measured].reverse().find((line) => positions[line.t] <= y + 2) ?? measured[0]
}

/** Only a completed user gesture may seek; playback-driven scrolls never do. */
export function createTranscriptScrollTracker(onSettled: (y: number, atEnd: boolean) => void) {
  let gesture = false
  let moved = false
  let start = 0
  let latest = 0
  let atEnd = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const clear = () => {
    if (timer) clearTimeout(timer)
    timer = undefined
  }
  const finish = () => {
    clear()
    const shouldSeek = gesture && moved
    gesture = false
    if (shouldSeek) onSettled(latest, atEnd)
  }
  return {
    begin(y: number) {
      clear()
      gesture = true
      moved = false
      start = latest = y
    },
    move(y: number, maximum: number) {
      latest = y
      atEnd = maximum > 0 && y >= maximum - 2
      if (gesture && Math.abs(y - start) > 6) moved = true
    },
    end() {
      if (gesture) timer = setTimeout(finish, 180)
    },
    momentumBegin: clear,
    momentumEnd: finish,
    cancel() {
      clear()
      gesture = false
    },
  }
}

export function playingLine(
  lines: TranscriptLine[],
  position: number,
  duration: number,
  playing: boolean,
): TranscriptLine | undefined {
  if (!playing || !Number.isFinite(position) || position < 0 || position >= duration)
    return undefined
  // Prefer the latest starting segment when timestamps overlap. Legacy demo
  // transcripts only have start times; real transcripts retain their end times.
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]
    const end = line.end ?? lines[i + 1]?.t ?? duration
    if (position >= line.t && position < Math.min(end, duration)) return line
  }
  return undefined
}
