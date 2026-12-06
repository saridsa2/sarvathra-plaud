import { useRef, useState } from "react"
import { View } from "react-native"

import { formatTime, useCompanion } from "./state"
import { s, T } from "./ui"

export const seekTime = (x: number, width: number, duration: number) =>
  Math.max(0, Math.min(1, x / Math.max(1, width))) * Math.max(0, duration)

/** Commit one seek at gesture completion; playback keeps its playing/paused state. */
export function AudioSeekControl({
  current,
  duration,
  disabled,
  onSeek,
  onScrubStart,
  onScrubCancel,
}: {
  current: number
  duration: number
  disabled: boolean
  onSeek: (seconds: number) => void
  onScrubStart: () => void
  onScrubCancel?: () => void
}) {
  const { colors } = useCompanion()
  const [width, setWidth] = useState(1)
  const [preview, setPreview] = useState<number | null>(null)
  const position = useRef(0)
  const dragging = useRef(false)
  const displayed = preview ?? current
  const ratio = duration > 0 ? Math.max(0, Math.min(1, displayed / duration)) : 0
  const move = (x: number) => {
    position.current = seekTime(x, width, duration)
    setPreview(position.current)
  }
  const finish = () => {
    if (!dragging.current) return
    dragging.current = false
    onSeek(position.current)
    setPreview(null)
  }
  return (
    <View style={{ flex: 1, opacity: disabled ? 0.45 : 1 }}>
      <View
        testID="audio-seek-control"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Audio position"
        accessibilityState={{ disabled }}
        accessibilityValue={{
          min: 0,
          max: Math.floor(duration),
          now: Math.floor(displayed),
          text: `${formatTime(displayed)} of ${formatTime(duration)}`,
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          if (!disabled)
            onSeek(
              Math.max(
                0,
                Math.min(duration, current + (e.nativeEvent.actionName === "increment" ? 10 : -10)),
              ),
            )
        }}
        onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
        onStartShouldSetResponder={() => !disabled}
        onMoveShouldSetResponder={() => !disabled}
        onResponderGrant={(e) => {
          if (disabled) return
          dragging.current = true
          onScrubStart()
          move(e.nativeEvent.locationX)
        }}
        onResponderMove={(e) => {
          if (dragging.current) move(e.nativeEvent.locationX)
        }}
        onResponderRelease={finish}
        onResponderTerminationRequest={() => false}
        onResponderTerminate={() => {
          dragging.current = false
          setPreview(null)
          onScrubCancel?.()
        }}
        style={{ height: 48, justifyContent: "center", marginHorizontal: 6 }}
      >
        <View
          pointerEvents="none"
          style={{ height: 3, borderRadius: 2, backgroundColor: colors.line }}
        >
          <View
            style={{
              height: 3,
              borderRadius: 2,
              width: `${ratio * 100}%`,
              backgroundColor: colors.ink,
            }}
          />
          <View
            style={{
              position: "absolute",
              left: `${ratio * 100}%`,
              top: -5,
              marginLeft: -6,
              width: 13,
              height: 13,
              borderRadius: 7,
              backgroundColor: colors.ink,
            }}
          />
        </View>
      </View>
      <View style={[s.between, { marginTop: -7, paddingHorizontal: 6 }]}>
        <T size={11} weight="mono">
          {formatTime(displayed)}
        </T>
        <T size={11} weight="mono" muted>
          {duration > 0 ? formatTime(duration) : "—"}
        </T>
      </View>
    </View>
  )
}
