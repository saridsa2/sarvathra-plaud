import {
  createTranscriptScrollTracker,
  lineAtScrollPosition,
  playingLine,
} from "./transcriptPlayback"

const lines = [
  { t: 0, end: 2, who: "", text: "First sentence" },
  { t: 3, end: 5, who: "", text: "Second sentence" },
]

test("highlights spoken segments without filling silence or the end of playback", () => {
  expect(playingLine(lines, 1, 6, true)).toBe(lines[0])
  expect(playingLine(lines, 2, 6, true)).toBeUndefined()
  expect(playingLine(lines, 3, 6, true)).toBe(lines[1])
  expect(playingLine(lines, 5.5, 6, true)).toBeUndefined()
  expect(playingLine(lines, 6, 6, true)).toBeUndefined()
})

test("seek follows the actual playhead and pause clears the playing highlight", () => {
  expect(playingLine(lines, 4, 6, true)).toBe(lines[1])
  expect(playingLine(lines, 0.5, 6, true)).toBe(lines[0])
  expect(playingLine(lines, 0.5, 6, false)).toBeUndefined()
  expect(playingLine(lines, NaN, 6, true)).toBeUndefined()
})

test("legacy start-only segments and overlapping segments have deterministic boundaries", () => {
  const legacy = lines.map(({ end: _end, ...line }) => line)
  expect(playingLine(legacy, 2.5, 6, true)).toBe(legacy[0])
  expect(playingLine(legacy, 3, 6, true)).toBe(legacy[1])
  const overlap = [lines[0], { ...lines[1], t: 1 }]
  expect(playingLine(overlap, 1.5, 6, true)).toBe(overlap[1])
})

test("scroll selects the passage under the reading edge, including the last passage", () => {
  const positions = { 0: 24, 3: 180 }
  expect(lineAtScrollPosition(lines, positions, -10)).toBe(lines[0])
  expect(lineAtScrollPosition(lines, positions, 120)).toBe(lines[0])
  expect(lineAtScrollPosition(lines, positions, 181)).toBe(lines[1])
  expect(lineAtScrollPosition(lines, positions, 100, true)).toBe(lines[1])
  expect(lineAtScrollPosition(lines, {}, 100)).toBeUndefined()
})

describe("transcript scroll seeking", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  test("programmatic playback following and taps never seek", () => {
    const seek = jest.fn()
    const scroll = createTranscriptScrollTracker(seek)
    scroll.move(200, 500)
    scroll.momentumEnd()
    scroll.begin(200)
    scroll.move(202, 500)
    scroll.end()
    jest.runAllTimers()
    expect(seek).not.toHaveBeenCalled()
  })

  test("a drag without momentum seeks once after release, forwards or backwards", () => {
    const seek = jest.fn()
    const scroll = createTranscriptScrollTracker(seek)
    scroll.begin(0)
    scroll.move(200, 500)
    expect(seek).not.toHaveBeenCalled()
    scroll.end()
    jest.runAllTimers()
    expect(seek).toHaveBeenLastCalledWith(200, false)
    scroll.momentumEnd()
    expect(seek).toHaveBeenCalledTimes(1)
    scroll.begin(200)
    scroll.move(40, 500)
    scroll.end()
    jest.runAllTimers()
    expect(seek).toHaveBeenLastCalledWith(40, false)
  })

  test("a fling waits for momentum to end; cancellation discards pending seeks", () => {
    const seek = jest.fn()
    const scroll = createTranscriptScrollTracker(seek)
    scroll.begin(0)
    scroll.move(100, 500)
    scroll.end()
    scroll.momentumBegin()
    jest.runAllTimers()
    expect(seek).not.toHaveBeenCalled()
    scroll.move(500, 500)
    scroll.momentumEnd()
    expect(seek).toHaveBeenCalledWith(500, true)
    scroll.begin(500)
    scroll.move(200, 500)
    scroll.end()
    scroll.cancel()
    jest.runAllTimers()
    expect(seek).toHaveBeenCalledTimes(1)
  })
})
