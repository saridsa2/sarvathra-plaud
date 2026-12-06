import { createContext, PropsWithChildren, useContext, useEffect, useState } from "react"
import { useWindowDimensions, View } from "react-native"
import { requireOptionalNativeModule } from "expo-modules-core"

import { usableFrame, WindowFeature } from "./windowGeometry"

export function resolveLayout(width: number, height: number, fontScale = 1) {
  // Breakpoints describe usable window space, never a device model or physical pixels.
  const usable = width / Math.max(1, Math.min(fontScale, 1.8))
  const rail = usable >= 600
  const split = usable >= 760
  const wide = usable >= 1200
  return {
    width,
    height,
    rail,
    split,
    wide,
    short: height < 520,
    railWidth: rail ? 88 : 0,
    libraryWidth: split ? Math.min(380, Math.max(300, width * 0.34 - 30)) : width,
  }
}
export type AdaptiveLayout = ReturnType<typeof resolveLayout> & {
  x?: number
  y?: number
  constrained?: boolean
}
const LayoutContext = createContext<AdaptiveLayout>(resolveLayout(390, 844))
const PaneContext = createContext({ width: 390, surface: false })
export const AdaptiveProvider = LayoutContext.Provider
export const PaneProvider = PaneContext.Provider
export const useAdaptive = () => useContext(LayoutContext)
export const usePane = () => useContext(PaneContext)
const windowModule = requireOptionalNativeModule<{
  getLayout(): Promise<{ features: WindowFeature[] }>
  addListener(
    name: "onLayout",
    listener: (value: { features: WindowFeature[] }) => void,
  ): { remove(): void }
}>("SarvathraWindow")
export function useWindowLayout(insets: {
  left: number
  top: number
  right: number
  bottom: number
}) {
  const { width, height, fontScale } = useWindowDimensions()
  const [features, setFeatures] = useState<WindowFeature[]>([])
  useEffect(() => {
    if (!windowModule) return
    let active = true
    let receivedEvent = false
    const subscription = windowModule.addListener("onLayout", (value) => {
      receivedEvent = true
      if (active) setFeatures(value.features)
    })
    void windowModule
      .getLayout()
      .then((value) => {
        if (active && !receivedEvent) setFeatures(value.features)
      })
      .catch(() => {})
    return () => {
      active = false
      subscription.remove()
    }
  }, [])
  const base = {
    x: insets.left,
    y: insets.top,
    width: Math.max(0, width - insets.left - insets.right),
    height: Math.max(0, height - insets.top - Math.max(insets.bottom, 8)),
  }
  const frame = usableFrame(base, features)
  return {
    ...resolveLayout(frame.width, frame.height, fontScale),
    x: frame.x,
    y: frame.y,
    constrained: frame.width !== base.width || frame.height !== base.height,
  }
}

/** Stable wrapper: changing available width never reparents or remounts its children. */
export function ContentColumns({ children }: PropsWithChildren) {
  const { width } = usePane()
  const { fontScale } = useWindowDimensions()
  return (
    <View style={{ flexDirection: width / fontScale >= 740 ? "row" : "column", gap: 32 }}>
      {children}
    </View>
  )
}
