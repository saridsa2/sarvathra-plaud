import { BackHandler, StyleSheet } from "react-native"
import { act, fireEvent, render, waitFor } from "@testing-library/react-native"

import { Main } from "./CompanionScreen"

const mockConsumeImport = jest.fn()
jest.mock("./recorder", () => ({
  recorder: { consumeImportNotification: () => mockConsumeImport() },
}))

const mockRecording = {
  id: "recording-1",
  title: "Planning",
  cat: "work",
  group: "",
  date: "",
  time: "",
  dur: 60,
  voices: [],
  state: "",
  snippet: "",
  transcript: [{ t: 5, text: "Ship on Friday.", who: "" }],
}
let mockLayout: any
jest.mock("./state", () => ({
  useCompanion: () => ({
    colors: { ink: "black", line: "gray", dock: "white", muted: "gray", wash: "white" },
    conversations: [mockRecording],
    error: "",
    setError: jest.fn(),
  }),
  CompanionProvider: require("react-native").View,
}))
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }),
}))
jest.mock("react-native-keyboard-controller", () => ({ KeyboardToolbar: () => null }))
jest.mock("./layout", () => ({
  AdaptiveProvider: ({ children }: any) => children,
  PaneProvider: ({ children }: any) => children,
  useWindowLayout: () => mockLayout,
}))
jest.mock("./BrandMark", () => ({ BrandMark: () => null }))
jest.mock("./Agents", () => ({ Agents: () => null }))
jest.mock("./ui", () => {
  const { Text, View } = require("react-native")
  return {
    T: Text,
    Background: View,
    Glyph: () => null,
    curve: () => ({}),
    useKeyboard: () => false,
    Action: () => null,
    Sheet: () => null,
  }
})
jest.mock("./Library", () => {
  const { Pressable, Text } = require("react-native")
  return {
    Library: ({ open }: any) => (
      <Pressable accessibilityLabel="Open library recording" onPress={() => open(mockRecording)}>
        <Text>Planning</Text>
      </Pressable>
    ),
  }
})
jest.mock("./Conversation", () => {
  const { Pressable, Text, View, TextInput } = require("react-native")
  const { useState } = require("react")
  return {
    Conversation: ({
      item,
      back,
      backLabel,
      onSetup,
      initialTime,
      initialTranscript,
      active,
    }: any) => {
      const [note, setNote] = useState("")
      return (
        <View>
          <Text testID="recording-state">{`${item.id}:${initialTime}:${initialTranscript}:${active}`}</Text>
          <TextInput accessibilityLabel="Recording draft" value={note} onChangeText={setNote} />
          <Pressable accessibilityLabel={backLabel} onPress={back}>
            <Text>Back</Text>
          </Pressable>
          <Pressable accessibilityLabel="Set up transcription" onPress={onSetup}>
            <Text>Set up</Text>
          </Pressable>
        </View>
      )
    },
  }
})
jest.mock("./Ask", () => {
  const { Pressable, Text, TextInput, View } = require("react-native")
  const { useState } = require("react")
  return {
    Ask: ({ onSource, onIntegrations, onSettings, active }: any) => {
      const [draft, setDraft] = useState("")
      return (
        <View>
          <Pressable accessibilityLabel="Open settings" onPress={onSettings}>
            <Text>Settings</Text>
          </Pressable>
          <Text testID="ask-active">{String(active)}</Text>
          <TextInput accessibilityLabel="Ask draft" value={draft} onChangeText={setDraft} />
          <Pressable accessibilityLabel="Ask integrations" onPress={onIntegrations}>
            <Text>Integrations</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Open answer source"
            onPress={() => onSource("recording-1", 5)}
          >
            <Text>Source</Text>
          </Pressable>
        </View>
      )
    },
  }
})
jest.mock("./Devices", () => {
  const { Pressable, Text } = require("react-native")
  return {
    Devices: ({ onOpenRecording }: any) => (
      <Pressable
        accessibilityLabel="Open imported recording"
        onPress={() => onOpenRecording("recording-1")}
      >
        <Text>Open</Text>
      </Pressable>
    ),
  }
})
jest.mock("./Settings", () => {
  const { Pressable, Text, View } = require("react-native")
  return {
    Settings: ({ setupRequest, onSetupComplete, onIntegrations }: any) => (
      <View>
        <Text testID="setup-kind">{setupRequest?.kind}</Text>
        <Pressable accessibilityLabel="Settings integrations" onPress={onIntegrations}>
          <Text>Integrations</Text>
        </Pressable>
        <Pressable accessibilityLabel="Complete setup" onPress={onSetupComplete}>
          <Text>Complete</Text>
        </Pressable>
      </View>
    ),
  }
})
jest.mock("./Integrations", () => {
  const { Pressable, Text } = require("react-native")
  return {
    Integrations: ({ back }: any) => (
      <Pressable accessibilityLabel="Back from integrations" onPress={back}>
        <Text>Back</Text>
      </Pressable>
    ),
  }
})
beforeEach(() => {
  mockConsumeImport.mockReset().mockResolvedValue(null)
  mockLayout = {
    width: 390,
    height: 800,
    x: 0,
    y: 0,
    split: false,
    rail: false,
    railWidth: 0,
    libraryWidth: 300,
  }
})
function display(ui: ReturnType<typeof render>, id: string) {
  return StyleSheet.flatten(ui.getByTestId(id, { includeHiddenElements: true }).props.style).display
}

test("an import notification opens the saved recording in Library", async () => {
  mockConsumeImport.mockResolvedValueOnce("recording-1")
  const ui = render(<Main />)
  await waitFor(() =>
    expect(ui.getByTestId("recording-state").props.children).toBe("recording-1:0:false:true"),
  )
  expect(display(ui, "conversation-pane")).toBe("flex")
  expect(ui.getByRole("tab", { name: "Library" }).props.accessibilityState.selected).toBe(true)
})

test("reselecting Library after another tab shows the library rather than its last recording", () => {
  const ui = render(<Main />)
  fireEvent.press(ui.getByRole("tab", { name: "Library" }))
  fireEvent.press(ui.getByLabelText("Open library recording"))
  expect(display(ui, "conversation-pane")).toBe("flex")
  fireEvent.press(ui.getByRole("tab", { name: "Devices" }))
  fireEvent.press(ui.getByRole("tab", { name: "Library" }))
  expect(display(ui, "library-pane")).toBe("flex")
  expect(display(ui, "conversation-pane")).toBe("none")
})

test("an Ask source opens its timestamp and Back returns to the retained Ask draft", () => {
  const ui = render(<Main />)
  fireEvent.changeText(ui.getByLabelText("Ask draft"), "What happens next?")
  fireEvent.press(ui.getByLabelText("Open answer source"))
  expect(ui.getByTestId("recording-state").props.children).toBe("recording-1:5:true:true")
  fireEvent.press(ui.getByLabelText("Back to Ask"))
  expect(display(ui, "ask-page")).toBe("flex")
  expect(ui.getByLabelText("Ask draft").props.value).toBe("What happens next?")
})

test("successful transcription setup returns to the exact recording workspace", () => {
  const ui = render(<Main />)
  fireEvent.press(ui.getByLabelText("Open answer source"))
  fireEvent.changeText(ui.getByLabelText("Recording draft"), "Retain this")
  fireEvent.press(ui.getByLabelText("Set up transcription"))
  expect(display(ui, "settings-page")).toBe("flex")
  expect(ui.getByTestId("setup-kind").props.children).toBe("processing")
  fireEvent.press(ui.getByLabelText("Complete setup"))
  expect(display(ui, "conversation-pane")).toBe("flex")
  expect(display(ui, "library-workspace")).toBe("flex")
  expect(ui.getByLabelText("Recording draft").props.value).toBe("Retain this")
  expect(ui.getByLabelText("Back to Ask")).toBeTruthy()
})

test("opening an imported recording preserves Devices as its return destination", () => {
  const ui = render(<Main />)
  fireEvent.press(ui.getByRole("tab", { name: "Devices" }))
  fireEvent.press(ui.getByLabelText("Open imported recording"))
  fireEvent.press(ui.getByLabelText("Back to devices"))
  expect(display(ui, "devices-page")).toBe("flex")
})

test("hardware Back from a source in split view returns to Ask", () => {
  mockLayout = { ...mockLayout, width: 1200, split: true, rail: true, railWidth: 88 }
  const listener = jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation(() => ({ remove: jest.fn() }))
  const ui = render(<Main />)
  fireEvent.press(ui.getByLabelText("Open answer source"))
  act(() => {
    expect(listener.mock.calls.at(-1)![1]()).toBe(true)
  })
  expect(display(ui, "ask-page")).toBe("flex")
  listener.mockRestore()
})

test("resizing the recording into split view preserves its mounted local state", () => {
  const ui = render(<Main />)
  fireEvent.press(ui.getByLabelText("Open answer source"))
  fireEvent.changeText(ui.getByLabelText("Recording draft"), "Still editing")
  mockLayout = { ...mockLayout, width: 1200, split: true, rail: true, railWidth: 88 }
  ui.rerender(<Main />)
  expect(ui.getByLabelText("Recording draft").props.value).toBe("Still editing")
  expect(ui.getByTestId("recording-state").props.children).toBe("recording-1:5:true:true")
})

test("Integrations returns to Ask with its draft intact and does not add a tab", () => {
  const ui = render(<Main />)
  fireEvent.changeText(ui.getByLabelText("Ask draft"), "Keep my question")
  fireEvent.press(ui.getByLabelText("Ask integrations"))
  expect(ui.getByTestId("integrations-page")).toBeTruthy()
  expect(display(ui, "ask-page")).toBe("none")
  expect(display(ui, "library-workspace")).toBe("none")
  expect(ui.getByTestId("ask-active", { includeHiddenElements: true }).props.children).toBe("false")
  expect(ui.getAllByRole("tab")).toHaveLength(3)
  fireEvent.press(ui.getByLabelText("Back from integrations"))
  expect(ui.queryByTestId("integrations-page")).toBeNull()
  expect(display(ui, "ask-page")).toBe("flex")
  expect(ui.getByLabelText("Ask draft").props.value).toBe("Keep my question")
})

test("Integrations returns to Settings and explicit tab selection closes the subroute", () => {
  const ui = render(<Main />)
  fireEvent.press(ui.getByLabelText("Open settings"))
  fireEvent.press(ui.getByLabelText("Settings integrations"))
  expect(display(ui, "settings-page")).toBe("none")
  fireEvent.press(ui.getByLabelText("Back from integrations"))
  expect(display(ui, "settings-page")).toBe("flex")
  fireEvent.press(ui.getByLabelText("Settings integrations"))
  fireEvent.press(ui.getByRole("tab", { name: "Library" }))
  expect(ui.queryByTestId("integrations-page")).toBeNull()
  expect(display(ui, "library-workspace")).toBe("flex")
})

test("hardware Back closes Integrations to its origin; root Ask leaves Back to the OS", () => {
  const listener = jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation(() => ({ remove: jest.fn() }))
  const ui = render(<Main />)
  act(() => {
    expect(listener.mock.calls.at(-1)![1]()).toBe(false)
  })
  fireEvent.press(ui.getByLabelText("Ask integrations"))
  act(() => {
    expect(listener.mock.calls.at(-1)![1]()).toBe(true)
  })
  expect(display(ui, "ask-page")).toBe("flex")
  expect(ui.queryByTestId("integrations-page")).toBeNull()
  listener.mockRestore()
})
