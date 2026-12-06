import type { ViewStyle } from "react-native"

/** Shared corner scale from the approved browser prototype, in density-independent pixels. */
export const radius = {
  small: 3,
  medium: 6,
  large: 12,
  dock: 16,
  tab: 10,
} as const

/** iOS continuous border profile. Android retains its circular native fallback. */
export const continuousCorners = { borderCurve: "continuous" } satisfies ViewStyle

/** Apply the same profile to the background, border and clipping of a native View. */
export function cornerStyle(size: keyof typeof radius): ViewStyle {
  return { ...continuousCorners, borderRadius: radius[size] }
}
