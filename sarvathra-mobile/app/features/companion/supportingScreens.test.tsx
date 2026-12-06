import { Alert } from "react-native"
import * as DocumentPicker from "expo-document-picker"
import { act, fireEvent, render, waitFor } from "@testing-library/react-native"

import { Agents } from "./Agents"
import { Categories } from "./CategorySettings"
import { Devices } from "./Devices"
import { recorder } from "./recorder"
import { Settings } from "./Settings"
import { SkillEditor } from "./SkillEditor"
import { SkillResults } from "./SkillResults"
import { workflowAPI } from "./workflows"

jest.mock("./workflows", () => ({ ...jest.requireActual("./workflows"), workflowAPI: jest.fn() }))
const initial: any = {
  id: "agent-1",
  name: "Decisions",
  revision: 3,
  instructions: "List decisions.",
}

const mockUpdate = jest.fn()
const mockRefresh = jest.fn()
let mockDevice: any
let mockAgents: any[]
let mockProcessing: any
jest.mock("./recorder", () => ({
  recorder: {
    scan: jest.fn(),
    stopScan: jest.fn(),
    connect: jest.fn(),
    disconnect: jest.fn(),
    refreshRecordings: jest.fn(),
    download: jest.fn(),
    cancelDownload: jest.fn(),
    importCredentials: jest.fn(),
    importProcessingConfiguration: jest.fn(),
    retrySkillDispatch: jest.fn(),
    workflowRequest: jest.fn(),
  },
}))
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }))
jest.mock("expo-linear-gradient", () => ({ LinearGradient: require("react-native").View }))
jest.mock("./layout", () => ({ ContentColumns: require("react-native").View }))
jest.mock("./state", () => ({
  useCompanion: () => ({
    prefs: { agents: mockAgents, theme: "italy", language: "auto" },
    processing: mockProcessing,
    conversations: [],
    categoryDefinitions: [
      { id: "work", name: "Work", description: "Team projects", icon: "faBriefcase", revision: 2 },
    ],
    refreshCategories: mockRefresh,
    update: mockUpdate,
    refreshProcessing: mockRefresh,
    device: mockDevice,
    colors: { ink: "black", line: "gray", wash: "white" },
    run: (fn: () => Promise<unknown>) => fn(),
  }),
  bytes: (n: number) => `${n} bytes`,
  themeIDs: ["india", "italy", "sunlit", "reef", "light", "dark"],
  themeNames: {
    india: "India Sunrise",
    italy: "Italy Midday",
    sunlit: "Sunlit",
    reef: "Coral Reef",
    light: "Original Light",
    dark: "Original Dark",
  },
  colorsFor: () => ({ gradient: ["white", "white", "white", "white"] }),
}))
jest.mock("./ui", () => {
  const { Text, View, Pressable, TextInput } = require("react-native")
  return {
    T: Text,
    Eyebrow: Text,
    Field: TextInput,
    Glyph: () => null,
    IconButton: ({ label, onPress, disabled }: any) => (
      <Pressable accessibilityLabel={label} onPress={onPress} disabled={disabled} />
    ),
    s: {},
    curve: () => ({}),
    ScrollPage: ({ children, right }: any) => (
      <View>
        {right}
        {children}
      </View>
    ),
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
  }
})
beforeEach(() => {
  jest.clearAllMocks()
  mockProcessing = { jobs: [] }
  mockAgents = [
    { id: "a1", name: "Decisions", instructions: "List decisions.", updatedAt: "2026-12-04" },
    { id: "a2", name: "Follow-up", instructions: "List follow-ups.", updatedAt: "2026-12-04" },
  ]
  mockDevice = {
    simulator: false,
    phase: "idle",
    canScan: true,
    canDisconnect: false,
    selectedID: null,
    selectedName: "Note Pro",
    credentials: "No recorder credentials imported.",
    detail: "",
    bluetoothStatus: "Bluetooth is on",
    devices: [],
    recordings: [],
    battery: null,
    downloadProgress: 0,
    recordingStatus: "Connect to list recordings.",
  }
})

test("skill edits are discarded only after confirmation", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {})
  const close = jest.fn()
  const ui = render(<SkillEditor initial={initial} close={close} saved={jest.fn()} />)
  fireEvent.changeText(ui.getByLabelText("Skill instructions"), "Changed")
  fireEvent.press(ui.getByLabelText("Close sheet"))
  expect(close).not.toHaveBeenCalled()
  act(() => alert.mock.calls[0][2]!.find((b) => b.text === "Discard")!.onPress!())
  expect(close).toHaveBeenCalledTimes(1)
  alert.mockRestore()
})
test("saving preserves skill identity and revision, and does not touch local drafts", async () => {
  ;(workflowAPI as jest.Mock).mockResolvedValue({ ...initial, revision: 4 })
  const saved = jest.fn()
  const ui = render(<SkillEditor initial={initial} close={jest.fn()} saved={saved} />)
  fireEvent.changeText(ui.getByLabelText("Skill name"), "Decisions and owners")
  fireEvent.press(ui.getByText("Save skill"))
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
  expect(workflowAPI).toHaveBeenCalledWith(
    "/v1/skills",
    expect.objectContaining({ id: "agent-1", revision: 3, name: "Decisions and owners" }),
  )
  expect(mockUpdate).not.toHaveBeenCalled()
})
test("failed saves preserve the editor and instructions", async () => {
  ;(workflowAPI as jest.Mock).mockRejectedValue(
    new Error("This agent changed. Reload before saving."),
  )
  const saved = jest.fn()
  const ui = render(<SkillEditor initial={initial} close={jest.fn()} saved={saved} />)
  fireEvent.press(ui.getByText("Save skill"))
  await waitFor(() =>
    expect(ui.getByText("This agent changed. Reload before saving.")).toBeTruthy(),
  )
  expect(ui.getByLabelText("Skill instructions").props.value).toBe("List decisions.")
  expect(saved).not.toHaveBeenCalled()
})

test("an unselected device has no invented Note Pro identity", () => {
  const setup = jest.fn()
  const ui = render(<Devices onSetup={setup} />)
  expect(ui.queryByText("Note Pro")).toBeNull()
  fireEvent.press(ui.getByText("Set up recorder access"))
  expect(setup).toHaveBeenCalledTimes(1)
})

test("failure details stay visible after disconnect and the user can scan again", () => {
  mockDevice = {
    ...mockDevice,
    phase: "failed",
    selectedID: "device-id",
    detail: "The connection timed out unexpectedly.",
  }
  const ui = render(<Devices />)
  expect(ui.getByText("The connection timed out unexpectedly.")).toBeTruthy()
  fireEvent.press(ui.getByText("Find recorder again"))
  expect(recorder!.scan).toHaveBeenCalledTimes(1)
})

test("finishing a scan without candidates offers an explicit no-results recovery", () => {
  mockDevice.phase = "scanning"
  const ui = render(<Devices />)
  mockDevice = { ...mockDevice, phase: "idle" }
  ui.rerender(<Devices />)
  expect(ui.getByText(/No recorders found/)).toBeTruthy()
})

test("a library timeout keeps the authenticated recorder connected and offers refresh", () => {
  mockDevice = {
    ...mockDevice,
    phase: "authenticated",
    selectedID: "pin-id",
    selectedName: "Plaud NotePin S",
    canDisconnect: true,
    transferBusy: false,
    refreshing: false,
    recordingStatus: "The recording list timed out. Tap Refresh to retry.",
    devices: [{ id: "pin-id", name: "Plaud NotePin S", rssi: -50, hasCredentials: true }],
  }
  const ui = render(<Devices />)
  expect(ui.getByText("Connected")).toBeTruthy()
  expect(ui.getByText("Disconnect")).toBeTruthy()
  expect(ui.queryByText("Connect")).toBeNull()
  expect(ui.getByText(mockDevice.recordingStatus)).toBeTruthy()
  fireEvent.press(ui.getByText("Refresh"))
  expect(recorder!.refreshRecordings).toHaveBeenCalledTimes(1)
})

test("all saved recorders remain visible while connected and switch uses the selected identity", () => {
  mockDevice = {
    ...mockDevice,
    phase: "authenticated",
    selectedID: "pro",
    selectedName: "Plaud Note Pro",
    canDisconnect: true,
    canSwitchRecorder: true,
    battery: 86,
    devices: [
      { id: "pro", name: "Plaud Note Pro", saved: true, hasCredentials: true },
      { id: "pin", name: "Plaud NotePin S", saved: true, hasCredentials: true },
    ],
  }
  const ui = render(<Devices />)
  expect(ui.getByText("Plaud Note Pro")).toBeTruthy()
  expect(ui.getByText("Plaud NotePin S")).toBeTruthy()
  expect(ui.getByText("Connected · 86%")).toBeTruthy()
  expect(ui.getByText("Disconnected")).toBeTruthy()
  fireEvent.press(ui.getByText("Switch"))
  expect(recorder!.connect).toHaveBeenCalledWith("pin")
  expect(recorder!.disconnect).not.toHaveBeenCalled()
})

test("switching cannot interrupt an import and searching keeps the active device visible", () => {
  mockDevice = {
    ...mockDevice,
    phase: "authenticated",
    selectedID: "pro",
    selectedName: "Plaud Note Pro",
    canDisconnect: true,
    canSwitchRecorder: true,
    transferBusy: true,
    devices: [
      { id: "pro", name: "Plaud Note Pro", saved: true, hasCredentials: true },
      { id: "pin", name: "Plaud NotePin S", saved: true, hasCredentials: true },
    ],
  }
  const ui = render(<Devices />)
  fireEvent.press(ui.getByText("Switch"))
  fireEvent.press(ui.getByText("Disconnect"))
  expect(recorder!.connect).not.toHaveBeenCalled()
  expect(recorder!.disconnect).not.toHaveBeenCalled()
  mockDevice = { ...mockDevice, transferBusy: false, scanning: true, switchingID: "pin" }
  ui.rerender(<Devices />)
  expect(ui.getByText("Connected")).toBeTruthy()
  expect(ui.getByText("Looking for recorder…")).toBeTruthy()
  expect(ui.getByText("Stop scan")).toBeTruthy()
  fireEvent.press(ui.getByText("Connecting…"))
  expect(recorder!.connect).not.toHaveBeenCalled()
})

test("saved devices remain actionable without a scan result after app restart", () => {
  mockDevice = {
    ...mockDevice,
    devices: [
      { id: "pro", name: "Plaud Note Pro", rssi: 0, saved: true, hasCredentials: true },
      { id: "pin", name: "Plaud NotePin S", rssi: 0, saved: true, hasCredentials: true },
    ],
  }
  const ui = render(<Devices />)
  expect(ui.getAllByText("Disconnected")).toHaveLength(2)
  fireEvent.press(ui.getAllByText("Connect")[1])
  expect(recorder!.connect).toHaveBeenCalledWith("pin")
})

test("only native verified imported identity opens an existing recording", () => {
  mockDevice = {
    ...mockDevice,
    phase: "authenticated",
    selectedID: "device-id",
    canDisconnect: true,
    recordings: [
      { id: 1, date: "2026-12-04T12:00:00Z", size: 10, supported: true, importedID: "saved-1" },
      { id: 2, date: "2026-12-04T12:00:00Z", size: 10, supported: true },
    ],
  }
  const open = jest.fn()
  const ui = render(<Devices onOpenRecording={open} />)
  fireEvent.press(ui.getByText("Open"))
  expect(open).toHaveBeenCalledWith("saved-1")
  fireEvent.press(ui.getByText("Import"))
  expect(recorder!.download).toHaveBeenCalledWith(2)
})

test("import progress has one visible percentage", () => {
  mockDevice = {
    ...mockDevice,
    phase: "authenticated",
    transferBusy: true,
    downloadingID: 1,
    downloadProgress: 0.5,
    recordingStatus: "Downloading… 50%",
    recordings: [{ id: 1, date: "2026-12-04T12:00:00Z", size: 10, supported: true }],
  }
  const ui = render(<Devices />)
  expect(ui.getAllByText(/50%/)).toHaveLength(1)
})

test("a retained download offers retry, then only verified audio offers open", () => {
  mockDevice = {
    ...mockDevice,
    phase: "authenticated",
    recordings: [
      { id: 1, date: "2026-12-04T12:00:00Z", size: 10, supported: true, downloaded: true },
    ],
  }
  const open = jest.fn()
  const ui = render(<Devices onOpenRecording={open} />)
  expect(ui.queryByText("Import")).toBeNull()
  expect(ui.queryByText("Open")).toBeNull()
  fireEvent.press(ui.getByText("Retry"))
  expect(recorder!.download).toHaveBeenCalledWith(1)
  mockDevice = {
    ...mockDevice,
    recordings: [{ ...mockDevice.recordings[0], importedID: "verified" }],
  }
  ui.rerender(<Devices onOpenRecording={open} />)
  expect(ui.queryByText("Retry")).toBeNull()
  fireEvent.press(ui.getByText("Open"))
  expect(open).toHaveBeenCalledWith("verified")
})

test("verification keeps its recording busy without offering another import", () => {
  mockDevice = {
    ...mockDevice,
    phase: "authenticated",
    transferBusy: true,
    savingAudio: true,
    downloadingID: 1,
    downloadProgress: 1,
    recordings: [{ id: 1, date: "2026-12-04T12:00:00Z", size: 10, supported: true }],
  }
  const ui = render(<Devices />)
  expect(ui.getByText("Verifying and saving…")).toBeTruthy()
  expect(ui.queryByText("Import")).toBeNull()
  expect(ui.queryByText("Open")).toBeNull()
  expect(ui.queryByText("Cancel import")).toBeNull()
})

test("settings starts with compact rows and reveals all six appearance choices on demand", () => {
  const ui = render(<Settings />)
  expect(ui.queryByText("India Sunrise")).toBeNull()
  fireEvent.press(ui.getByLabelText("Appearance, Italy Midday"))
  expect(ui.getAllByRole("radio")).toHaveLength(6)
  fireEvent.press(ui.getByLabelText("Sunlit"))
  expect(mockUpdate).toHaveBeenCalledWith({ theme: "sunlit" })
})

test("contextual setup does not launch a picker automatically and cancellation leaves setup unchanged", async () => {
  ;(DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({ canceled: true })
  const complete = jest.fn()
  const ui = render(
    <Settings setupRequest={{ id: 1, kind: "processing" }} onSetupComplete={complete} />,
  )
  expect(DocumentPicker.getDocumentAsync).not.toHaveBeenCalled()
  fireEvent.press(ui.getByText("Import setup file"))
  await waitFor(() => expect(ui.getByText("Import setup file")).toBeTruthy())
  expect(recorder!.importProcessingConfiguration).not.toHaveBeenCalled()
  expect(complete).not.toHaveBeenCalled()
})

test("a failed setup import remains in its sheet and does not navigate away", async () => {
  ;(DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: "file:///test.json" }],
  })
  ;(recorder!.importProcessingConfiguration as jest.Mock).mockRejectedValue(
    new Error("Invalid setup file."),
  )
  const complete = jest.fn()
  const ui = render(
    <Settings setupRequest={{ id: 2, kind: "processing" }} onSetupComplete={complete} />,
  )
  fireEvent.press(ui.getByText("Import setup file"))
  await waitFor(() => expect(ui.getByText("Invalid setup file.")).toBeTruthy())
  expect(complete).not.toHaveBeenCalled()
  expect(mockRefresh).not.toHaveBeenCalled()
})

test("skill editor has no workflow actions or recording picker", () => {
  const ui = render(<SkillEditor initial={initial} close={jest.fn()} saved={jest.fn()} />)
  expect(ui.queryByText("Add step")).toBeNull()
  expect(ui.queryByText("Choose a recording")).toBeNull()
  expect(ui.getByText(/Runs after transcription/)).toBeTruthy()
})

test("successful contextual setup refreshes configuration before returning to its origin", async () => {
  ;(DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: "file:///test.json" }],
  })
  ;(recorder!.importProcessingConfiguration as jest.Mock).mockResolvedValue(undefined)
  mockRefresh.mockResolvedValue(undefined)
  const complete = jest.fn()
  const ui = render(
    <Settings setupRequest={{ id: 3, kind: "processing" }} onSetupComplete={complete} />,
  )
  fireEvent.press(ui.getByText("Import setup file"))
  await waitFor(() => expect(complete).toHaveBeenCalledTimes(1))
  expect(mockRefresh).toHaveBeenCalledTimes(1)
  expect(ui.queryByText("Import setup file")).toBeNull()
})

test("skills have enable switches and no results feed or Run controls", async () => {
  mockAgents = []
  ;(workflowAPI as jest.Mock).mockImplementation(async (path) =>
    path === "/v1/skills" ? { skills: [initial], archived: [] } : { runs: [] },
  )
  const ui = render(<Agents />)
  await waitFor(() => expect(ui.getByText("Decisions")).toBeTruthy())
  expect(ui.getByLabelText("Decisions enabled").props.value).toBe(true)
  expect(ui.queryByText("Recent results")).toBeNull()
  expect(ui.queryByText("Run")).toBeNull()
  expect(ui.queryByText("Manage integrations")).toBeNull()
  fireEvent.press(ui.getByLabelText("Edit Decisions"))
  expect(ui.getByLabelText("Skill instructions").props.value).toBe("List decisions.")
  expect(ui.queryByText("Add step")).toBeNull()
})

test("pending native completion is recoverable without choosing a recording", async () => {
  mockAgents = []
  mockProcessing = { jobs: [{ id: "one", skillDispatchStatus: "pending" }] }
  ;(workflowAPI as jest.Mock).mockImplementation(async (path) =>
    path === "/v1/skills" ? { skills: [], archived: [] } : { runs: [] },
  )
  ;(recorder!.retrySkillDispatch as jest.Mock).mockResolvedValue(undefined)
  const ui = render(
    <SkillResults
      item={
        {
          id: "one",
          processing: { phase: "complete", skillDispatchStatus: "pending" },
          transcript: [],
        } as any
      }
      active
      onSource={jest.fn()}
    />,
  )
  await waitFor(() => expect(ui.getByText("Retry submission")).toBeTruthy())
  fireEvent.press(ui.getByText("Retry submission"))
  await waitFor(() => expect(recorder!.retrySkillDispatch).toHaveBeenCalledTimes(1))
  expect(mockRefresh).toHaveBeenCalled()
  expect(ui.queryByText("Choose a recording")).toBeNull()
})

test("turning a skill off preserves its definition and revision", async () => {
  mockAgents = []
  let off = false
  ;(workflowAPI as jest.Mock).mockImplementation(async (path) => {
    if (path.endsWith("/archive")) {
      off = true
      return {}
    }
    return { skills: off ? [] : [initial], archived: off ? [{ ...initial, revision: 4 }] : [] }
  })
  const ui = render(<Agents />)
  await waitFor(() => expect(ui.getByLabelText("Decisions enabled").props.value).toBe(true))
  fireEvent(ui.getByLabelText("Decisions enabled"), "valueChange", false)
  await waitFor(() => expect(ui.getByLabelText("Decisions enabled").props.value).toBe(false))
  expect(workflowAPI).toHaveBeenCalledWith("/v1/skills/agent-1/archive", { revision: 3 })
  fireEvent.press(ui.getByLabelText("Edit Decisions"))
  expect(ui.getByLabelText("Skill instructions").props.value).toBe("List decisions.")
})

test("recording Summary only shows its own skill results and retains completed output", async () => {
  const output = { text: "Launch Friday." }
  const makeRun = (id: string, recordingID: string, name: string) => ({
    id,
    recordingID,
    phase: "complete",
    createdAt: "2026-12-05",
    workflow: { name },
    steps: [{ output }],
  })
  ;(workflowAPI as jest.Mock).mockResolvedValue({
    runs: [
      makeRun("r1", "one", "Launch decisions"),
      makeRun("r2", "another", "Private other result"),
    ],
  })
  const props = {
    item: { id: "one", processing: { phase: "complete" }, transcript: [] } as any,
    active: true,
    onSource: jest.fn(),
  }
  const ui = render(<SkillResults {...props} />)
  await waitFor(() => expect(ui.getByText("Launch Friday.")).toBeTruthy())
  expect(ui.queryByText("Private other result")).toBeNull()
  fireEvent.press(ui.getByLabelText("Launch decisions"))
  expect(ui.queryByText("Launch Friday.")).toBeNull()
  ui.unmount()
  const cached = render(<SkillResults {...props} active={false} />)
  expect(cached.getByText("Launch Friday.")).toBeTruthy()
})

test("category editing sends name, classification description and revision", async () => {
  mockRefresh.mockResolvedValue(undefined)
  ;(workflowAPI as jest.Mock).mockResolvedValue({})
  const ui = render(<Categories back={jest.fn()} />)
  fireEvent.press(ui.getByLabelText("Edit Work"))
  fireEvent.changeText(
    ui.getByLabelText("Category description"),
    "Project deadlines; exclude personal plans.",
  )
  fireEvent.press(ui.getByText("Save category"))
  await waitFor(() => expect(ui.queryByLabelText("Category description")).toBeNull())
  expect(workflowAPI).toHaveBeenCalledWith(
    "/v1/categories",
    expect.objectContaining({
      id: "work",
      name: "Work",
      revision: 2,
      description: "Project deadlines; exclude personal plans.",
    }),
  )
})

test("failed category saves retain the description for correction", async () => {
  mockRefresh.mockResolvedValue(undefined)
  ;(workflowAPI as jest.Mock).mockRejectedValue(
    new Error("This category changed. Reload before saving."),
  )
  const ui = render(<Categories back={jest.fn()} />)
  fireEvent.press(ui.getByLabelText("Edit Work"))
  fireEvent.changeText(ui.getByLabelText("Category description"), "Keep this description")
  fireEvent.press(ui.getByText("Save category"))
  await waitFor(() =>
    expect(ui.getByText("This category changed. Reload before saving.")).toBeTruthy(),
  )
  expect(ui.getByLabelText("Category description").props.value).toBe("Keep this description")
})
