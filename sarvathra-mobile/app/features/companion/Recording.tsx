import { useEffect, useState } from "react"
import { ScrollView, View } from "react-native"

import { useAdaptive } from "./layout"
import { recorder } from "./recorder"
import { formatTime, useCompanion } from "./state"
import { Action, Eyebrow, Glyph, IconButton, s, T } from "./ui"

export function Recording({ close, devices }: { close: () => void; devices: () => void }) {
  const layout = useAdaptive()
  const { device, run } = useCompanion()
  const [seconds, setSeconds] = useState(0)
  const active = device.liveActive
  const connected = device.phase === "authenticated"
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [active])
  return (
    <View
      style={{ flex: 1, paddingHorizontal: 24, width: "100%", maxWidth: 560, alignSelf: "center" }}
    >
      <View style={[s.between, { minHeight: 50 }]}>
        <View style={s.row}>
          <Glyph name={active ? "faCircle" : "faMicrophone"} size={12} />
          <Eyebrow>{active ? "Recording" : "Record"}</Eyebrow>
        </View>
        <IconButton name="faXmark" label="Close recording" onPress={close} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 24, paddingVertical: 24 }}>
        <T
          size={layout.short ? 40 : 76}
          weight="medium"
          style={{ letterSpacing: -3, fontVariant: ["tabular-nums"] }}
        >
          {formatTime(seconds)}
        </T>
        <T muted>{connected ? device.liveStatus : "Connect a recorder to start."}</T>
        {active ? (
          <Action primary icon="faStop" onPress={() => void run(() => recorder!.stopLive())}>
            Stop recording
          </Action>
        ) : connected ? (
          <Action
            primary
            icon="faMicrophone"
            disabled={!recorder || device.simulator || device.transferBusy || device.savingAudio}
            onPress={() =>
              void run(async () => {
                setSeconds(0)
                await recorder!.startLive()
              })
            }
          >
            Start 45-second capture
          </Action>
        ) : (
          <Action primary icon="faLink" onPress={devices}>
            Connect recorder
          </Action>
        )}
      </ScrollView>
    </View>
  )
}
