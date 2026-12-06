import { act, renderHook } from "@testing-library/react-native"

import { recorder } from "./recorder"
import { CompanionProvider, useCompanion } from "./state"

jest.mock("./recorder", () => {
  const device = {
    simulator: false,
    savedAudio: [{ id: "original.ogg", uri: "file:///original.ogg", size: 1000 }],
  }
  return {
    initialRecorderState: device,
    recorder: {
      getState: jest.fn().mockResolvedValue(device),
      addListener: jest.fn(() => ({ remove: jest.fn() })),
      processRecording: jest.fn().mockResolvedValue(undefined),
      syncKnowledge: jest.fn().mockRejectedValue(new Error("Mac is offline")),
      getProcessingState: jest.fn().mockResolvedValue({
        configured: true,
        knowledgeConfigured: true,
        activeID: null,
        jobs: [
          {
            id: "original.ogg",
            phase: "complete",
            duration: 47,
            segments: [{ start: 0, end: 4, text: "A complete transcript." }],
            graphSynced: false,
            graphMessage: "Mac is offline",
          },
        ],
      }),
    },
  }
})
jest.mock("@/utils/storage", () => ({ load: () => undefined, save: () => true }))

test("an optional Mac sync failure preserves successful processing without a processing error", async () => {
  const hook = renderHook(() => useCompanion(), { wrapper: CompanionProvider })
  await act(async () => {
    await Promise.resolve()
  })
  await act(async () => {
    await hook.result.current.processAudio("original.ogg")
  })
  expect(recorder?.syncKnowledge).toHaveBeenCalledWith("original.ogg", null, null)
  expect(hook.result.current.error).toBe("")
  expect(hook.result.current.conversations[0].state).toBe("complete")
  expect(hook.result.current.conversations[0].transcript[0].text).toBe("A complete transcript.")
  expect(hook.result.current.conversations[0].date).toBe("")
  expect(hook.result.current.conversations[0].voices).toEqual([])
  expect(hook.result.current.processingBusy).toBeNull()
  hook.unmount()
})

test("Android receives a snapshot of the saved category descriptions", async () => {
  recorder!.processRecordingWithCategories = jest.fn().mockResolvedValue(undefined)
  const hook = renderHook(() => useCompanion(), { wrapper: CompanionProvider })
  try {
    await act(async () => {
      await Promise.resolve()
    })
    await act(async () => {
      await hook.result.current.processAudio("original.ogg")
    })
    const args = (recorder!.processRecordingWithCategories as jest.Mock).mock.calls[0]
    expect(args[0]).toBe("original.ogg")
    expect(JSON.parse(args[2])).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "work",
          description: expect.stringContaining("Work meetings"),
        }),
      ]),
    )
  } finally {
    hook.unmount()
    recorder!.processRecordingWithCategories = undefined
  }
})
