import { resolveLayout } from "./layout"

test("cover, rotated Fold, unfolded Fold, split-window and iPad select usable layouts", () => {
  expect(resolveLayout(416, 657)).toMatchObject({ rail: false, split: false })
  expect(resolveLayout(616, 816)).toMatchObject({ rail: true, split: false })
  expect(resolveLayout(816, 616)).toMatchObject({ rail: true, split: true, wide: false })
  expect(resolveLayout(683, 1024)).toMatchObject({ rail: true, split: false })
  expect(resolveLayout(1366, 1024)).toMatchObject({ rail: true, split: true, wide: true })
})
test("large text switches to one readable pane instead of shrinking columns", () => {
  expect(resolveLayout(816, 616, 1.5)).toMatchObject({ rail: false, split: false })
  expect(resolveLayout(1366, 1024, 1.8)).toMatchObject({ rail: true, split: false })
})
test("short window adapts header size without changing horizontal navigation", () => {
  expect(resolveLayout(657, 416)).toMatchObject({ rail: true, short: true, split: false })
})
