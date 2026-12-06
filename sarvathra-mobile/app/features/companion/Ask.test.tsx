import { AppState } from "react-native"
import { act, fireEvent, render, waitFor } from "@testing-library/react-native"

import { loadString, remove, saveString } from "@/utils/storage"

import { Ask } from "./Ask"
import { recorder } from "./recorder"
import { useCompanion } from "./state"

let mockPaneWidth = 390
jest.mock("./layout", () => ({ usePane: () => ({ width: mockPaneWidth }) }))
jest.mock("./BrandMark", () => ({ BrandMark: () => null }))
jest.mock("@/utils/storage", () => ({
  loadString: jest.fn(),
  remove: jest.fn(),
  saveString: jest.fn(),
}))
jest.mock("./recorder", () => ({
  recorder: {
    getLibraryChat: jest.fn(),
    askLibrary: jest.fn(),
    copyChatAnswer: jest.fn(),
    startNewLibraryChat: jest.fn(),
  },
}))
jest.mock("./state", () => ({
  useCompanion: jest.fn(),
  formatTime: (n: number) => `00:${String(n).padStart(2, "0")}`,
}))
jest.mock("react-native-keyboard-controller", () => ({
  KeyboardAvoidingView: require("react-native").View,
}))
jest.mock("./ui", () => {
  const { Text, Pressable, TextInput } = require("react-native")
  return {
    T: Text,
    Sheet: ({ children }: any) => children,
    Field: TextInput,
    Glyph: () => null,
    curve: () => ({}),
    Action: ({ children, onPress, disabled }: any) => (
      <Pressable onPress={onPress} disabled={disabled}>
        <Text>{children}</Text>
      </Pressable>
    ),
    IconButton: ({ label, onPress, disabled }: any) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        disabled={disabled}
      />
    ),
  }
})
const emptyChat = {
  turns: [],
  pendingQuestion: null,
  failedQuestion: null,
  accepted: false,
  error: null,
  offline: false,
}
const record = {
  id: "recording-1",
  title: "Launch",
  voices: [],
  cat: "work",
  date: "",
  time: "",
  transcript: [
    { t: 0, who: "", text: "Friday planning." },
    { t: 5, who: "", text: "Launch is Friday." },
  ],
  processing: { phase: "complete" },
}
const turn = {
  id: "r1",
  question: "When?",
  answer: "Friday.",
  sources: [
    {
      recording_id: "recording-1",
      title: "Launch",
      segment_id: 1,
      start: 5,
      quote: "Launch is Friday.",
    },
  ],
}
const companion = () => ({
  colors: {
    ink: "black",
    line: "gray",
    wash: "white",
    active: "gray",
    inverse: "white",
    surface: "white",
  },
  device: { simulator: false },
  conversations: [record],
})
beforeEach(() => {
  mockPaneWidth = 390
  AppState.currentState = "active"
  jest.useFakeTimers()
  jest.clearAllMocks()
  ;(loadString as jest.Mock).mockReturnValue(null)
  ;(saveString as jest.Mock).mockReturnValue(true)
  ;(useCompanion as jest.Mock).mockReturnValue(companion())
  ;(recorder!.startNewLibraryChat as jest.Mock).mockReset().mockResolvedValue(emptyChat)
  ;(recorder!.getLibraryChat as jest.Mock).mockResolvedValue([])
})
afterEach(async () => {
  // Drain delayed scroll/composer updates inside act before restoring real timers.
  await act(async () => {
    await jest.runOnlyPendingTimersAsync()
  })
  jest.useRealTimers()
})
const waitUntilReady = async (ui: ReturnType<typeof render>) => {
  await waitFor(() =>
    expect(ui.getByLabelText("Question about your recordings").props.editable).toBe(true),
  )
}
test("asks across the library and opens a validated answer source", async () => {
  const onSource = jest.fn()
  ;(recorder!.askLibrary as jest.Mock).mockResolvedValue([turn])
  const ui = render(<Ask onSource={onSource} />)
  await waitUntilReady(ui)
  fireEvent.changeText(ui.getByLabelText("Question about your recordings"), "When?")
  fireEvent.press(ui.getByLabelText("Send question"))
  await waitFor(() => expect(ui.getByText("Friday.")).toBeTruthy())
  expect(ui.getByText("Friday.").props.selectable).toBe(true)
  expect(recorder!.askLibrary).toHaveBeenCalledWith("When?", expect.stringContaining("recording-1"))
  fireEvent.press(ui.getByLabelText("View sources for answer to When?"))
  fireEvent.press(ui.getByLabelText("Open Launch at 00:05. Launch is Friday."))
  expect(onSource).toHaveBeenCalledWith("recording-1", 5)
})
test("typing a follow-up keeps chat visible and does not invoke inference", async () => {
  ;(recorder!.getLibraryChat as jest.Mock).mockResolvedValue([turn])
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  fireEvent.changeText(ui.getByLabelText("Question about your recordings"), "Tell me more")
  expect(ui.getByText("Friday.")).toBeTruthy()
  expect(ui.queryByLabelText("Search recordings")).toBeNull()
  expect(ui.queryByLabelText("Search mode")).toBeNull()
  expect(recorder!.askLibrary).not.toHaveBeenCalled()
})
test("a failed answer preserves the draft and retry sends that question", async () => {
  ;(recorder!.askLibrary as jest.Mock)
    .mockRejectedValueOnce(new Error("Service unavailable"))
    .mockResolvedValueOnce([turn])
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  fireEvent.changeText(ui.getByLabelText("Question about your recordings"), "What was decided?")
  fireEvent.press(ui.getByLabelText("Send question"))
  await waitFor(() => expect(ui.getByText("Service unavailable")).toBeTruthy())
  expect(ui.getByLabelText("Question about your recordings").props.value).toBe("What was decided?")
  expect(ui.queryByText("Friday.")).toBeNull()
  fireEvent.press(ui.getByText("Retry answer"))
  await waitFor(() => expect(ui.getByText("Friday.")).toBeTruthy())
  expect(recorder!.askLibrary).toHaveBeenNthCalledWith(2, "What was decided?", expect.any(String))
})
test("history failure has a retry path and never silently starts a new conversation", async () => {
  ;(recorder!.getLibraryChat as jest.Mock)
    .mockRejectedValueOnce(new Error("Unavailable"))
    .mockResolvedValueOnce([turn])
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitFor(() => expect(ui.getByText("Retry loading chat")).toBeTruthy())
  expect(ui.getByLabelText("Question about your recordings").props.editable).toBe(false)
  fireEvent.press(ui.getByText("Retry loading chat"))
  await waitFor(() => expect(ui.getByText("Friday.")).toBeTruthy())
  expect(recorder!.getLibraryChat).toHaveBeenCalledTimes(2)
})
test("only one answer request can be pending", async () => {
  let resolve: (turns: (typeof turn)[]) => void = () => undefined
  ;(recorder!.askLibrary as jest.Mock).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  fireEvent.changeText(ui.getByLabelText("Question about your recordings"), "When?")
  const send = ui.getByLabelText("Send question")
  act(() => {
    fireEvent.press(send)
    fireEvent.press(send)
  })
  expect(recorder!.askLibrary).toHaveBeenCalledTimes(1)
  expect(ui.getByText("Generating answer…")).toBeTruthy()
  expect(ui.getByLabelText("Question about your recordings").props.value).toBe("")
  expect(ui.getByText("When?")).toBeTruthy()
  await act(async () => resolve([turn]))
})
test("missing sources are unavailable and no recordings offers recorder connection", async () => {
  ;(recorder!.getLibraryChat as jest.Mock).mockResolvedValue([turn])
  ;(useCompanion as jest.Mock).mockReturnValue({ ...companion(), conversations: [] })
  const onDevices = jest.fn()
  const onSource = jest.fn()
  const ui = render(<Ask onSource={onSource} onDevices={onDevices} />)
  await waitFor(() => expect(ui.getByText("Connect recorder")).toBeTruthy())
  fireEvent.press(ui.getByText("Connect recorder"))
  expect(onDevices).toHaveBeenCalledTimes(1)
  fireEvent.press(ui.getByLabelText("View sources for answer to When?"))
  fireEvent.press(ui.getByLabelText("Launch. Source unavailable"))
  expect(onSource).not.toHaveBeenCalled()
  expect(ui.getByLabelText("Send question").props.accessibilityState.disabled).toBe(true)
})

test("restores an interrupted question without automatically submitting it", async () => {
  ;(loadString as jest.Mock).mockReturnValue(
    JSON.stringify({ question: "What next?", previousTurnID: null }),
  )
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  expect(ui.getByLabelText("Question about your recordings").props.value).toBe("What next?")
  expect(ui.getByText("Your last question was interrupted. Retry when you’re ready.")).toBeTruthy()
  expect(recorder!.askLibrary).not.toHaveBeenCalled()
})
test("a completed saved answer resolves its pending marker without retrying", async () => {
  ;(loadString as jest.Mock).mockReturnValue(
    JSON.stringify({ question: turn.question, previousTurnID: null }),
  )
  ;(recorder!.getLibraryChat as jest.Mock).mockResolvedValue([turn])
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  expect(ui.getByText("Friday.")).toBeTruthy()
  expect(ui.queryByText("Retry answer")).toBeNull()
  expect(remove).toHaveBeenCalledWith("sarvathra.ask.pending.v1")
  expect(recorder!.askLibrary).not.toHaveBeenCalled()
})
test("does not confuse an older identical question with the interrupted request", async () => {
  ;(loadString as jest.Mock).mockReturnValue(
    JSON.stringify({ question: turn.question, previousTurnID: turn.id }),
  )
  ;(recorder!.getLibraryChat as jest.Mock).mockResolvedValue([turn])
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  expect(ui.getByText("Retry answer")).toBeTruthy()
  expect(remove).not.toHaveBeenCalled()
  expect(recorder!.askLibrary).not.toHaveBeenCalled()
})

test("suggestions prefill the single composer without submitting a question", async () => {
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  expect(ui.queryByLabelText("Search mode")).toBeNull()
  expect(ui.queryByLabelText("Search recordings")).toBeNull()
  for (const suggestion of ["What decisions have I made?", "What are the next steps?"]) {
    fireEvent.press(ui.getByText(suggestion))
    expect(ui.getByLabelText("Question about your recordings").props.value).toBe(suggestion)
  }
  expect(ui.getAllByLabelText("Send question")).toHaveLength(1)
  expect(recorder!.askLibrary).not.toHaveBeenCalled()
})

test("the existing compose action starts a new saved chat and clears draft and answers", async () => {
  ;(recorder!.getLibraryChat as jest.Mock).mockResolvedValue([turn])
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  fireEvent.changeText(ui.getByLabelText("Question about your recordings"), "What next?")
  fireEvent.press(ui.getByLabelText("New chat"))
  await waitFor(() => expect(ui.queryByText("Friday.")).toBeNull())
  expect(recorder!.startNewLibraryChat).toHaveBeenCalledTimes(1)
  expect(ui.getByLabelText("Question about your recordings").props.value).toBe("")
  expect(recorder!.askLibrary).not.toHaveBeenCalled()
})

test("a failed new chat keeps the previous conversation and draft", async () => {
  ;(recorder!.getLibraryChat as jest.Mock).mockResolvedValue([turn])
  ;(recorder!.startNewLibraryChat as jest.Mock).mockRejectedValue(new Error("Could not save chat."))
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  fireEvent.changeText(ui.getByLabelText("Question about your recordings"), "What next?")
  fireEvent.press(ui.getByLabelText("New chat"))
  await waitFor(() => expect(ui.getByText("Could not save chat.")).toBeTruthy())
  expect(ui.getByText("Friday.")).toBeTruthy()
  expect(ui.getByLabelText("Question about your recordings").props.value).toBe("What next?")
})

test("a late refresh cannot put the old conversation back after new chat", async () => {
  let finishRefresh!: (value: any) => void
  recorder!.refreshLibraryChat = jest
    .fn()
    .mockResolvedValueOnce({ ...emptyChat, turns: [turn] })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishRefresh = resolve
        }),
    )
  try {
    const ui = render(<Ask onSource={jest.fn()} />)
    await waitUntilReady(ui)
    fireEvent.press(ui.getByLabelText("New chat"))
    await waitFor(() => expect(ui.queryByText("Friday.")).toBeNull())
    await act(async () => finishRefresh({ ...emptyChat, turns: [turn] }))
    expect(ui.queryByText("Friday.")).toBeNull()
    ui.unmount()
  } finally {
    delete recorder!.refreshLibraryChat
  }
})

test("new chat cannot interrupt an answer in progress", async () => {
  recorder!.refreshLibraryChat = jest.fn().mockResolvedValue({
    ...emptyChat,
    turns: [turn],
    pendingQuestion: "What next?",
    accepted: true,
  })
  try {
    const ui = render(<Ask onSource={jest.fn()} />)
    await waitFor(() => expect(ui.getByText("Friday.")).toBeTruthy())
    fireEvent.press(ui.getByLabelText("New chat"))
    expect(recorder!.startNewLibraryChat).not.toHaveBeenCalled()
    ui.unmount()
  } finally {
    delete recorder!.refreshLibraryChat
  }
})

test("copy uses the saved answer, without making another model request", async () => {
  ;(recorder!.getLibraryChat as jest.Mock).mockResolvedValue([turn])
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  fireEvent.press(ui.getByLabelText("Copy answer"))
  await waitFor(() => expect(ui.getByLabelText("Answer copied")).toBeTruthy())
  expect(recorder!.copyChatAnswer).toHaveBeenCalledWith("Friday.")
  expect(recorder!.askLibrary).not.toHaveBeenCalled()
})

test("wide layouts show sources beside the retained conversation and draft", async () => {
  mockPaneWidth = 1100
  ;(recorder!.getLibraryChat as jest.Mock).mockResolvedValue([turn])
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  fireEvent.changeText(ui.getByLabelText("Question about your recordings"), "Keep this")
  expect(ui.queryByText("Launch is Friday.")).toBeNull()
  fireEvent.press(ui.getByLabelText("View sources for answer to When?"))
  expect(ui.getByTestId("ask-source-panel")).toBeTruthy()
  expect(ui.getByText("Friday.")).toBeTruthy()
  fireEvent.press(ui.getByLabelText("Close sources"))
  expect(ui.queryByTestId("ask-source-panel")).toBeNull()
  expect(ui.getByLabelText("Question about your recordings").props.value).toBe("Keep this")
})

test("durable Ask accepts a short request and retrieves its answer on a later poll", async () => {
  const waiting = {
    turns: [],
    pendingQuestion: "When?",
    failedQuestion: null,
    accepted: true,
    error: null,
    offline: false,
  }
  recorder!.beginLibraryChat = jest.fn().mockResolvedValue(waiting)
  recorder!.refreshLibraryChat = jest.fn().mockResolvedValue({ ...waiting, pendingQuestion: null })
  recorder!.enableAskNotifications = jest.fn().mockResolvedValue("denied")
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitUntilReady(ui)
  fireEvent.changeText(ui.getByLabelText("Question about your recordings"), "When?")
  fireEvent.press(ui.getByLabelText("Send question"))
  await waitFor(() =>
    expect(ui.getByText("You can leave and return for your answer.")).toBeTruthy(),
  )
  expect(recorder!.askLibrary).not.toHaveBeenCalled()
  ;(recorder!.refreshLibraryChat as jest.Mock).mockResolvedValue({
    ...waiting,
    pendingQuestion: null,
    turns: [turn],
  })
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000)
  })
  await waitFor(() => expect(ui.getByText("Friday.")).toBeTruthy())
  ui.unmount()
  delete recorder!.beginLibraryChat
  delete recorder!.refreshLibraryChat
  delete recorder!.enableAskNotifications
})

test("relaunch recovers a server-accepted pending question without resubmitting it", async () => {
  recorder!.beginLibraryChat = jest.fn()
  recorder!.refreshLibraryChat = jest.fn().mockResolvedValue({
    turns: [],
    pendingQuestion: "When?",
    accepted: true,
    error: null,
    failedQuestion: null,
    offline: false,
  })
  recorder!.syncAskNotifications = jest.fn().mockResolvedValue({ status: "enabled" })
  const ui = render(<Ask onSource={jest.fn()} />)
  await waitFor(() => expect(ui.getByText("We’ll notify you when it’s ready.")).toBeTruthy())
  expect(recorder!.beginLibraryChat).not.toHaveBeenCalled()
  expect(ui.getByLabelText("Question about your recordings").props.editable).toBe(false)
  ui.unmount()
  delete recorder!.beginLibraryChat
  delete recorder!.refreshLibraryChat
  delete recorder!.syncAskNotifications
})

test("supports the durable Android chat bridge without the legacy synchronous method", async () => {
  const legacy = recorder!.askLibrary
  recorder!.askLibrary = undefined
  recorder!.beginLibraryChat = jest.fn().mockResolvedValue({
    turns: [],
    pendingQuestion: "When?",
    failedQuestion: null,
    accepted: false,
    error: null,
    offline: false,
  })
  try {
    const ui = render(<Ask onSource={jest.fn()} />)
    await waitUntilReady(ui)
    expect(ui.queryByText("Asking questions is unavailable in this installation.")).toBeNull()
    fireEvent.changeText(ui.getByLabelText("Question about your recordings"), "When?")
    fireEvent.press(ui.getByLabelText("Send question"))
    await waitFor(() => expect(recorder!.beginLibraryChat).toHaveBeenCalled())
    ui.unmount()
  } finally {
    recorder!.askLibrary = legacy
    recorder!.beginLibraryChat = undefined
  }
})
