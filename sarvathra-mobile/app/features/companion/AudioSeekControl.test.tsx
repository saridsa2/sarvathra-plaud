import { fireEvent, render } from "@testing-library/react-native"

import { AudioSeekControl } from "./AudioSeekControl"

jest.mock("./state", () => ({
  useCompanion: () => ({ colors: { ink: "black", line: "gray" } }),
  formatTime: (n: number) => String(n),
}))
jest.mock("./ui", () => ({ T: require("react-native").Text, s: {} }))

test("scrubbing previews continuously, then commits exactly one bounded seek", () => {
  const seek = jest.fn()
  const start = jest.fn()
  const ui = render(
    <AudioSeekControl
      current={10}
      duration={100}
      disabled={false}
      onSeek={seek}
      onScrubStart={start}
    />,
  )
  const slider = ui.getByTestId("audio-seek-control")
  fireEvent(slider, "layout", { nativeEvent: { layout: { width: 200 } } })
  fireEvent(slider, "responderGrant", { nativeEvent: { locationX: 40 } })
  fireEvent(slider, "responderMove", { nativeEvent: { locationX: 150 } })
  expect(start).toHaveBeenCalledTimes(1)
  expect(seek).not.toHaveBeenCalled()
  expect(ui.getByTestId("audio-seek-control").props.accessibilityValue.now).toBe(75)
  fireEvent(slider, "responderMove", { nativeEvent: { locationX: 250 } })
  fireEvent(slider, "responderRelease")
  expect(seek.mock.calls).toEqual([[100]])
  fireEvent(slider, "responderRelease")
  expect(seek).toHaveBeenCalledTimes(1)
})

test("cancelled and disabled gestures never seek; cancellation restores following", () => {
  const seek = jest.fn()
  const cancel = jest.fn()
  const start = jest.fn()
  const ui = render(
    <AudioSeekControl
      current={10}
      duration={100}
      disabled={false}
      onSeek={seek}
      onScrubStart={start}
      onScrubCancel={cancel}
    />,
  )
  const slider = ui.getByTestId("audio-seek-control")
  fireEvent(slider, "responderGrant", { nativeEvent: { locationX: 40 } })
  fireEvent(slider, "responderTerminate")
  fireEvent(slider, "responderRelease")
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(seek).not.toHaveBeenCalled()
  ui.rerender(
    <AudioSeekControl current={10} duration={100} disabled onSeek={seek} onScrubStart={start} />,
  )
  fireEvent(slider, "responderGrant", { nativeEvent: { locationX: 40 } })
  fireEvent(slider, "responderRelease")
  fireEvent(slider, "accessibilityAction", { nativeEvent: { actionName: "increment" } })
  expect(start).toHaveBeenCalledTimes(1)
  expect(seek).not.toHaveBeenCalled()
})

test("screen-reader adjustment clamps at both ends", () => {
  const seek = jest.fn()
  const ui = render(
    <AudioSeekControl
      current={97}
      duration={100}
      disabled={false}
      onSeek={seek}
      onScrubStart={() => {}}
    />,
  )
  fireEvent(ui.getByTestId("audio-seek-control"), "accessibilityAction", {
    nativeEvent: { actionName: "increment" },
  })
  ui.rerender(
    <AudioSeekControl
      current={3}
      duration={100}
      disabled={false}
      onSeek={seek}
      onScrubStart={() => {}}
    />,
  )
  fireEvent(ui.getByTestId("audio-seek-control"), "accessibilityAction", {
    nativeEvent: { actionName: "decrement" },
  })
  expect(seek.mock.calls).toEqual([[100], [0]])
})
