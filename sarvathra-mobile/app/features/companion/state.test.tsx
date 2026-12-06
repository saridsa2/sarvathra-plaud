import { act, renderHook } from "@testing-library/react-native"

import { CompanionProvider, useCompanion } from "./state"

const mockStored = new Map<string, unknown>()
jest.mock("./recorder", () => ({
  recorder: null,
  initialRecorderState: { simulator: true, savedAudio: [] },
}))
jest.mock("@/utils/storage", () => ({
  load: (key: string) => mockStored.get(key),
  save: (key: string, value: unknown) => {
    mockStored.set(key, value)
    return true
  },
}))
beforeEach(() => mockStored.clear())

test("a browser or simulator starts with an empty library instead of fictional recordings", () => {
  const { result } = renderHook(() => useCompanion(), { wrapper: CompanionProvider })
  expect(result.current.conversations).toEqual([])
  expect(result.current.prefs.agents).toEqual([])
})

test("creating and editing an agent survives restarting the provider", () => {
  const agent = {
    id: "a1",
    name: "Decisions",
    instructions: "List decisions with evidence.",
    updatedAt: "2026-12-04",
  }
  const first = renderHook(() => useCompanion(), { wrapper: CompanionProvider })
  act(() => first.result.current.update({ agents: [agent] }))
  first.unmount()
  const second = renderHook(() => useCompanion(), { wrapper: CompanionProvider })
  expect(second.result.current.prefs.agents).toEqual([agent])
  act(() =>
    second.result.current.update({
      agents: [{ ...agent, instructions: "List decisions and owners." }],
    }),
  )
  second.unmount()
  const third = renderHook(() => useCompanion(), { wrapper: CompanionProvider })
  expect(third.result.current.prefs.agents).toHaveLength(1)
  expect(third.result.current.prefs.agents[0].instructions).toBe("List decisions and owners.")
})

test("existing preferences retain the theme while getting an empty agent collection", () => {
  mockStored.set("sarvathra.mobile.preferences.v1", {
    theme: "italy",
    titles: { real: "Saved title" },
    drafts: {},
  })
  const { result } = renderHook(() => useCompanion(), { wrapper: CompanionProvider })
  expect(result.current.prefs.theme).toBe("italy")
  expect(result.current.prefs.titles.real).toBe("Saved title")
  expect(result.current.prefs.agents).toEqual([])
})
