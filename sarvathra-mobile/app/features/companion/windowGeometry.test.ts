import { usableFrame, WindowFeature } from "./windowGeometry"

const frame = { x: 0, y: 24, width: 816, height: 568 }
const fold: WindowFeature = {
  x: 408,
  y: 0,
  width: 0,
  height: 616,
  vertical: true,
  separating: false,
  occluding: false,
  halfOpened: false,
}
test("a flat continuous Fold display keeps its full canvas", () => {
  expect(usableFrame(frame, [fold])).toEqual(frame)
})
test("an occluding hinge never falls inside the content or a sheet", () => {
  const result = usableFrame(frame, [{ ...fold, x: 390, width: 20, occluding: true }])
  expect(result).toEqual({ x: 410, y: 24, width: 406, height: 568 })
})
test("tabletop posture stays in a panel and respects system insets", () => {
  expect(
    usableFrame(frame, [
      {
        ...fold,
        x: 0,
        y: 300,
        width: 816,
        height: 8,
        vertical: false,
        separating: true,
        halfOpened: true,
      },
    ]),
  ).toEqual({ x: 0, y: 308, width: 816, height: 284 })
})
test("stale, outside-window, and non-spanning features do not shrink a split window", () => {
  expect(usableFrame({ ...frame, width: 320 }, [{ ...fold, separating: true }])).toEqual({
    ...frame,
    width: 320,
  })
  expect(usableFrame(frame, [{ ...fold, height: 100, separating: true }])).toEqual(frame)
  expect(usableFrame(frame, [{ ...fold, x: NaN, separating: true }])).toEqual(frame)
})
