import { loadAsync } from "expo-font"
import { act, fireEvent, render, waitFor } from "@testing-library/react-native"

import { App } from "./app"
import { initI18n } from "./i18n"

jest.mock("./utils/gestureHandler", () => ({}))
jest.mock("expo-font", () => ({ loadAsync: jest.fn() }))
jest.mock("./i18n", () => ({ initI18n: jest.fn() }))
jest.mock("./theme/typography", () => ({ customFontsToLoad: { GeistRegular: 1 } }))
jest.mock("./navigators/AppNavigator", () => ({
  AppNavigator: () => {
    const { Text } = require("react-native")
    return <Text>App ready</Text>
  },
}))
jest.mock("./screens/ErrorScreen/ErrorBoundary", () => ({
  ErrorBoundary: ({ children }: any) => children,
}))
jest.mock("./theme/context", () => ({ ThemeProvider: ({ children }: any) => children }))
jest.mock("react-native-keyboard-controller", () => ({
  KeyboardProvider: ({ children }: any) => children,
}))
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: ({ children }: any) => children,
}))
jest.mock("./screens/ErrorScreen/ErrorDetails", () => ({
  RecoveryScreen: ({ title, busy, onRetry }: any) => {
    const { Text, View, Pressable } = require("react-native")
    return (
      <View>
        <Text>{title}</Text>
        {busy && <Text>Loading</Text>}
        {onRetry && (
          <Pressable onPress={onRetry}>
            <Text>Try again</Text>
          </Pressable>
        )}
      </View>
    )
  },
}))

beforeEach(() => {
  jest.clearAllMocks()
  ;(loadAsync as jest.Mock).mockResolvedValue(undefined)
  ;(initI18n as jest.Mock).mockResolvedValue(undefined)
})
afterEach(() => jest.useRealTimers())

test("renders visible startup then opens only when local resources are ready", async () => {
  const ui = render(<App />)
  expect(ui.getByText("Opening Sarvathra")).toBeTruthy()
  await waitFor(() => expect(ui.getByText("App ready")).toBeTruthy())
  expect(loadAsync).toHaveBeenCalledTimes(1)
  expect(initI18n).toHaveBeenCalledTimes(1)
})
test.each(["fonts", "localization"])(
  "a %s failure offers explicit retry without an automatic loop",
  async (resource) => {
    const operation = resource === "fonts" ? loadAsync : initI18n
    ;(operation as jest.Mock).mockRejectedValueOnce(new Error("Resource unavailable"))
    const ui = render(<App />)
    await waitFor(() => expect(ui.getByText("Couldn’t open Sarvathra")).toBeTruthy())
    expect(ui.queryByText("App ready")).toBeNull()
    expect(operation).toHaveBeenCalledTimes(1)
    fireEvent.press(ui.getByText("Try again"))
    await waitFor(() => expect(ui.getByText("App ready")).toBeTruthy())
    expect(operation).toHaveBeenCalledTimes(2)
  },
)
test("a hung startup times out and late completion cannot dismiss the retry screen", async () => {
  jest.useFakeTimers()
  let complete: () => void = () => undefined
  ;(initI18n as jest.Mock).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        complete = resolve
      }),
  )
  const ui = render(<App />)
  await act(async () => {
    jest.advanceTimersByTime(15000)
  })
  expect(ui.getByText("Couldn’t open Sarvathra")).toBeTruthy()
  await act(async () => complete())
  expect(ui.queryByText("App ready")).toBeNull()
  fireEvent.press(ui.getByText("Try again"))
  await act(async () => undefined)
  expect(ui.getByText("App ready")).toBeTruthy()
})
