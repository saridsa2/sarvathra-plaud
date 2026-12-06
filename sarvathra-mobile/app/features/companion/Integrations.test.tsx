import { fireEvent, render, waitFor } from "@testing-library/react-native"

import { Integrations } from "./Integrations"
import { Settings } from "./Settings"
import { workflowAPI } from "./workflows"

jest.mock("./workflows", () => ({
  workflowAPI: jest.fn(),
  workflowMessage: (e: Error) => e.message,
}))

jest.mock("./recorder", () => ({ recorder: null }))
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }))
jest.mock("expo-linear-gradient", () => ({ LinearGradient: require("react-native").View }))
jest.mock("./state", () => ({
  useCompanion: () => ({
    colors: { ink: "black", line: "gray", wash: "white" },
    prefs: { theme: "italy", language: "auto" },
    device: { simulator: true },
  }),
  themeNames: { italy: "Italy Midday" },
  themeIDs: [],
}))
jest.mock("./ui", () => {
  const { Text, View, Pressable } = require("react-native")
  return {
    T: Text,
    Action: ({ children, onPress, disabled }: any) => (
      <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}>
        <Text>{children}</Text>
      </Pressable>
    ),
    Glyph: () => null,
    s: {},
    ScrollPage: ({ children, back, backLabel }: any) => (
      <View>
        {back && (
          <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={back}>
            <Text>{backLabel}</Text>
          </Pressable>
        )}
        {children}
      </View>
    ),
  }
})

beforeEach(() => {
  jest.clearAllMocks()
  ;(workflowAPI as jest.Mock).mockResolvedValue({
    connectors: [
      {
        id: "google-calendar",
        name: "Google Calendar",
        description: "Read meeting context.",
        icon: "faCalendar",
        status: "not_configured",
      },
      {
        id: "notion",
        name: "Notion",
        description: "Publish notes.",
        icon: "faFileLines",
        status: "disconnected",
      },
    ],
  })
})
test("provider status comes from the backend and unavailable providers cannot connect", async () => {
  const ui = render(<Integrations back={jest.fn()} />)
  await waitFor(() => expect(ui.getByText("Google Calendar")).toBeTruthy())
  expect(ui.getByText("Provider setup required on the backend.")).toBeTruthy()
  expect(ui.getAllByText("Connect")).toHaveLength(1)
  expect(ui.queryByText("Connections aren’t available yet.")).toBeNull()
})
test("connection failures remain actionable without inventing a connected state", async () => {
  ;(workflowAPI as jest.Mock).mockRejectedValue(new Error("Offline"))
  const ui = render(<Integrations back={jest.fn()} />)
  await waitFor(() => expect(ui.getByText("Offline")).toBeTruthy())
  expect(ui.getByText("Refresh connections")).toBeTruthy()
  expect(ui.queryByText("Connected")).toBeNull()
})
test("Back retains its caller destination", async () => {
  const back = jest.fn()
  const ui = render(<Integrations back={back} />)
  await waitFor(() => expect(ui.getByText("Notion")).toBeTruthy())
  fireEvent.press(ui.getByLabelText("Back"))
  expect(back).toHaveBeenCalledTimes(1)
})

test("Settings opens the shared Integrations surface through its route callback", () => {
  const open = jest.fn()
  const ui = render(<Settings onIntegrations={open} />)
  fireEvent.press(ui.getByLabelText("Integrations"))
  expect(open).toHaveBeenCalledTimes(1)
})
