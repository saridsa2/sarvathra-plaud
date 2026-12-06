import { Alert, Share } from "react-native"
import { act, fireEvent, render, waitFor } from "@testing-library/react-native"

import { Conversation } from "./Conversation"
import type { Conversation as Recording } from "./types"

const mockUpdate = jest.fn()
const mockSeek = jest.fn()
const mockPause = jest.fn()
let mockAudio: any
let mockScroll: any
const recording: Recording = {
  id: "recording-1",
  title: "Planning",
  cat: "work",
  group: "",
  date: "",
  time: "",
  dur: 30,
  voices: [],
  state: "",
  snippet: "",
  uri: "file:///synthetic.wav",
  transcript: [
    { t: 0, end: 10, who: "Alex", text: "The first passage." },
    { t: 10, end: 30, who: "Alex", text: "The second passage." },
  ],
  suggestedTitles: ["Release planning"],
  summary: {
    lead: "We agreed the release scope.",
    points: ["Testing is required."],
    next: [
      ["Alex", "Run the tests."],
      ["", "Review results."],
    ],
  },
}
jest.mock("expo-sharing", () => ({ shareAsync: jest.fn() }))
jest.mock("./AudioSeekControl", () => ({ AudioSeekControl: () => null }))
jest.mock("./CategoryPill", () => ({ CategoryPill: () => null }))
jest.mock("./state", () => ({
  categories: { all: "All", work: "Work", personal: "Personal" },
  formatTime: (value: number) => `00:${String(value).padStart(2, "0")}`,
  useCompanion: () => ({
    prefs: { titles: { other: "Unchanged" }, recordCategories: { other: "health" } },
    update: mockUpdate,
    categoryDefinitions: [
      { id: "work", name: "Work", icon: "faBriefcase" },
      { id: "health", name: "Health", icon: "faHeart" },
    ],
    colors: { ink: "black", line: "gray", wash: "white", dock: "white", inverse: "white" },
    isMarked: () => false,
    mark: jest.fn(),
    processing: { configured: true },
    processingBusy: false,
    processAudio: jest.fn(),
  }),
}))
jest.mock("./useRecordingPlayback", () => ({
  useRecordingPlayback: () => ({
    audio: mockAudio,
    pause: mockPause,
    seek: mockSeek,
    preparing: false,
    duration: 30,
    toggle: jest.fn(),
  }),
}))
jest.mock("./ui", () => {
  const { Text, View, Pressable, TextInput } = require("react-native")
  return {
    T: Text,
    Field: TextInput,
    Glyph: () => null,
    s: {},
    ScrollPage: (props: any) => {
      mockScroll = props
      return (
        <View>
          {props.right}
          {props.tabs}
          {props.children}
        </View>
      )
    },
    Sheet: ({ children, close }: any) => (
      <View>
        <Pressable accessibilityLabel="Close sheet" onPress={close}>
          <Text>Close</Text>
        </Pressable>
        {children}
      </View>
    ),
    Action: ({ children, onPress, disabled }: any) => (
      <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}>
        <Text>{children}</Text>
      </Pressable>
    ),
    IconButton: ({ label, onPress }: any) => (
      <Pressable accessibilityLabel={label} onPress={onPress}>
        <Text>{label}</Text>
      </Pressable>
    ),
    MenuRow: ({ label, onPress }: any) => (
      <Pressable accessibilityLabel={label} onPress={onPress}>
        <Text>{label}</Text>
      </Pressable>
    ),
    Tabs: ({ options, onChange }: any) => (
      <View>
        {options.map(([key, label]: string[]) => (
          <Pressable key={key} onPress={() => onChange(key)}>
            <Text>{label}</Text>
          </Pressable>
        ))}
      </View>
    ),
  }
})
beforeEach(() => {
  jest.clearAllMocks()
  mockAudio = { isLoaded: true, playing: false, currentTime: 0, duration: 30 }
})
function measurePassages(ui: ReturnType<typeof render>) {
  for (const [text, y] of [
    ["The first passage.", 0],
    ["The second passage.", 200],
  ] as const) {
    let node = ui.getByText(text).parent
    while (node && !node.props.onLayout) node = node.parent
    expect(node).not.toBeNull()
    act(() => node!.props.onLayout({ nativeEvent: { layout: { y } } }))
  }
}

test("choosing a suggested title only edits the draft until Save", () => {
  const ui = render(<Conversation item={recording} />)
  fireEvent.press(ui.getByLabelText("Recording actions"))
  fireEvent.press(ui.getByLabelText("Edit details"))
  fireEvent.press(ui.getByLabelText("Release planning"))
  expect(ui.getByLabelText("Recording title").props.value).toBe("Release planning")
  expect(mockUpdate).not.toHaveBeenCalled()
  fireEvent.press(ui.getByText("Save changes"))
  expect(mockUpdate).toHaveBeenCalledWith({
    titles: { "other": "Unchanged", "recording-1": "Release planning" },
    recordCategories: { "other": "health", "recording-1": "work" },
  })
})

test("discarding an edited title requires confirmation and never commits the suggestion", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
  const ui = render(<Conversation item={recording} />)
  fireEvent.press(ui.getByLabelText("Recording actions"))
  fireEvent.press(ui.getByLabelText("Edit details"))
  fireEvent.press(ui.getByLabelText("Release planning"))
  fireEvent.press(ui.getByLabelText("Close sheet"))
  expect(ui.getByLabelText("Recording title")).toBeTruthy()
  act(() => alert.mock.calls[0][2]!.find((button) => button.text === "Discard")!.onPress!())
  expect(mockUpdate).not.toHaveBeenCalled()
  expect(ui.queryByLabelText("Recording title")).toBeNull()
  alert.mockRestore()
})

test("Share summary includes lead, key points, owners, and next steps", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction })
  const ui = render(<Conversation item={recording} />)
  fireEvent.press(ui.getByLabelText("Recording actions"))
  fireEvent.press(ui.getByLabelText("Share summary"))
  await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
  expect(share).toHaveBeenCalledWith({
    title: "Planning",
    message:
      "Planning\n\nWe agreed the release scope.\n\nKey points\n- Testing is required.\n\nNext steps\n- Alex: Run the tests.\n- Review results.",
  })
  share.mockRestore()
})

test("recording actions contain editing and sharing without a transcript search entry", () => {
  const ui = render(<Conversation item={recording} />)
  fireEvent.press(ui.getByLabelText("Recording actions"))
  expect(ui.getByLabelText("Edit details")).toBeTruthy()
  expect(ui.getByLabelText("Share transcript")).toBeTruthy()
  expect(ui.queryByLabelText("Find in recording")).toBeNull()
  expect(ui.queryByLabelText(/search/i)).toBeNull()
})

test("a completed user scroll seeks the passage and restores transcript following", () => {
  const ui = render(<Conversation item={recording} initialTranscript />)
  measurePassages(ui)
  mockSeek.mockClear()
  expect(mockScroll.followOffset).toBe(0)
  act(() => mockScroll.onScrollBeginDrag())
  expect(mockScroll.followOffset).toBeUndefined()
  act(() => mockScroll.onUserScrollEnd(210, false))
  expect(mockSeek).toHaveBeenCalledTimes(1)
  expect(mockSeek).toHaveBeenCalledWith(10)
  expect(mockScroll.followOffset).toBe(200)
})

test("playback-driven follow offsets change without requesting another audio seek", () => {
  mockAudio.playing = true
  const ui = render(<Conversation item={recording} initialTranscript />)
  measurePassages(ui)
  mockSeek.mockClear()
  expect(mockScroll.followOffset).toBe(0)
  mockAudio = { ...mockAudio, currentTime: 11 }
  ui.rerender(<Conversation item={recording} initialTranscript />)
  expect(mockScroll.followOffset).toBe(200)
  expect(mockSeek).not.toHaveBeenCalled()
})

test("leaving a recording pauses playback and ignores stale scroll seek events", () => {
  const ui = render(<Conversation item={recording} initialTranscript />)
  measurePassages(ui)
  mockSeek.mockClear()
  ui.rerender(<Conversation item={recording} initialTranscript active={false} />)
  expect(mockPause).toHaveBeenCalled()
  act(() => mockScroll.onUserScrollEnd(210, false))
  expect(mockSeek).not.toHaveBeenCalled()
  expect(mockScroll.followOffset).toBeUndefined()
})
