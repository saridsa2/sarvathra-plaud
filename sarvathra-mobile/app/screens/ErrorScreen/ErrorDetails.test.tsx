import { StyleSheet } from "react-native"
import { isLoaded } from "expo-font"
import { fireEvent, render } from "@testing-library/react-native"

import { loadString } from "@/utils/storage"

import { ErrorDetails, RecoveryScreen } from "./ErrorDetails"

jest.mock("expo-font", () => ({ isLoaded: jest.fn() }))
jest.mock("@/utils/storage", () => ({ loadString: jest.fn() }))
jest.mock("expo-linear-gradient", () => ({
  LinearGradient: (props: any) => {
    const { View } = require("react-native")
    return <View testID="recovery-gradient" {...props} />
  },
}))
jest.mock("react-native-safe-area-context", () => ({ SafeAreaView: require("react-native").View }))
const originalDev = __DEV__
beforeEach(() => {
  ;(isLoaded as jest.Mock).mockReturnValue(true)
  ;(loadString as jest.Mock).mockReturnValue(JSON.stringify({ theme: "italy" }))
})
afterEach(() => {
  ;(globalThis as any).__DEV__ = originalDev
})

test("release recovery hides technical error data and offers reset without any provider", () => {
  ;(globalThis as any).__DEV__ = false
  const onReset = jest.fn()
  const ui = render(
    <ErrorDetails
      error={new Error("private diagnostic")}
      errorInfo={{ componentStack: "private stack" }}
      onReset={onReset}
    />,
  )
  expect(ui.getByText("Couldn’t open this screen")).toBeTruthy()
  expect(ui.queryByText(/private/)).toBeNull()
  expect(ui.queryByText(/developer details/)).toBeNull()
  fireEvent.press(ui.getByLabelText("Try again"))
  expect(onReset).toHaveBeenCalledTimes(1)
  expect(ui.getByTestId("recovery-gradient").props.colors).toEqual([
    "#7084D7",
    "#8291DA",
    "#A59EDC",
    "#FDC192",
  ])
})
test("development diagnostics require an explicit expand and can be hidden again", () => {
  ;(globalThis as any).__DEV__ = true
  const ui = render(
    <ErrorDetails error={new Error("private diagnostic")} errorInfo={null} onReset={jest.fn()} />,
  )
  expect(ui.queryByText(/private diagnostic/)).toBeNull()
  fireEvent.press(ui.getByText("Show developer details"))
  expect(ui.getByText(/private diagnostic/).props.selectable).toBe(true)
  fireEvent.press(ui.getByText("Hide developer details"))
  expect(ui.queryByText(/private diagnostic/)).toBeNull()
})
test("font failure still renders a readable fallback and honors the dark appearance", () => {
  ;(isLoaded as jest.Mock).mockReturnValue(false)
  ;(loadString as jest.Mock).mockReturnValue(JSON.stringify({ theme: "dark" }))
  const ui = render(
    <RecoveryScreen title="Startup failed" message="Try again." onRetry={jest.fn()} />,
  )
  expect(StyleSheet.flatten(ui.getByText("Startup failed").props.style).fontFamily).toBeUndefined()
  expect(StyleSheet.flatten(ui.getByText("Startup failed").props.style).color).toBe("#F2EEE6")
  expect(ui.getByTestId("recovery-gradient").props.colors).toEqual(Array(4).fill("#141413"))
})
