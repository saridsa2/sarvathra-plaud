import { act, renderHook, waitFor } from "@testing-library/react-native"

import { recorder } from "./recorder"
import { useRecordingPlayback } from "./useRecordingPlayback"

const mockPause = jest.fn()
const mockPlay = jest.fn()
const mockStatus = { isLoaded: true, currentTime: 0, duration: 10, playing: false }
const mockSources: (string | null)[] = []

jest.mock("./recorder", () => ({ recorder: { preparePlayback: jest.fn() } }))
jest.mock("expo-audio", () => {
  const React = require("react")
  return {
    setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
    useAudioPlayer: (source: string | null) => {
      mockSources.push(source)
      const player = React.useMemo(() => {
        let released = false
        return {
          source,
          pause: () => {
            if (released) throw new Error("NativeSharedObjectNotFoundException")
            mockPause()
          },
          play: mockPlay,
          seekTo: jest.fn().mockResolvedValue(undefined),
          release: () => {
            released = true
          },
        }
      }, [source])
      React.useEffect(() => () => player.release(), [player])
      return player
    },
    useAudioPlayerStatus: () => mockStatus,
  }
})

const prepare = recorder!.preparePlayback as jest.Mock
beforeEach(() => {
  jest.clearAllMocks()
  mockSources.length = 0
  prepare.mockResolvedValue({ uri: "file:///cache/recording.wav", duration: 10 })
})

test("loads the native WAV derivative and leaves player cleanup to Expo on back navigation", async () => {
  const { result, unmount } = renderHook(() =>
    useRecordingPlayback("recording.ogg", "file:///recording.ogg"),
  )
  await waitFor(() => expect(result.current.preparing).toBe(false))
  expect(mockSources).toContain("file:///cache/recording.wav")
  expect(mockSources).not.toContain("file:///recording.ogg")
  await act(() => result.current.toggle())
  expect(mockPlay).toHaveBeenCalledTimes(1)
  expect(() => unmount()).not.toThrow()
  expect(mockPause).not.toHaveBeenCalled()
})

test("a conversion completing after leaving the screen cannot load or play audio", async () => {
  let finish!: (value: { uri: string; duration: number }) => void
  prepare.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  const { unmount } = renderHook(() =>
    useRecordingPlayback("recording.ogg", "file:///recording.ogg"),
  )
  await waitFor(() => expect(prepare).toHaveBeenCalled())
  unmount()
  await act(async () => {
    finish({ uri: "file:///late.wav", duration: 10 })
  })
  expect(mockSources).not.toContain("file:///late.wav")
  expect(mockPlay).not.toHaveBeenCalled()
})

test("conversion failures are visible and can be retried", async () => {
  prepare.mockRejectedValueOnce(new Error("Damaged recording"))
  const { result } = renderHook(() =>
    useRecordingPlayback("recording.ogg", "file:///recording.ogg"),
  )
  await waitFor(() => expect(result.current.error).toBe("Damaged recording"))
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.preparing).toBe(false))
  expect(result.current.error).toBe("")
  expect(mockSources).toContain("file:///cache/recording.wav")
})
