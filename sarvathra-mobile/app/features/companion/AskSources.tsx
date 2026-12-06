import { Pressable, View } from "react-native"

import type { ChatSource } from "./chatTypes"
import { ContinuousSurface } from "./ContinuousSurface"
import { formatTime, useCompanion } from "./state"
import { Glyph, T } from "./ui"

export function AskSources({
  sources,
  available,
  open,
}: {
  sources: ChatSource[]
  available: (source: ChatSource) => boolean
  open: (source: ChatSource) => void
}) {
  const { colors } = useCompanion()
  return (
    <View>
      {sources.map((source, index) => {
        const valid = available(source)
        return (
          <Pressable
            key={`${source.recording_id}:${source.segment_id}:${index}`}
            accessibilityRole="button"
            accessibilityLabel={
              valid
                ? `Open ${source.title} at ${formatTime(source.start)}. ${source.quote}`
                : `${source.title}. Source unavailable`
            }
            accessibilityState={{ disabled: !valid }}
            disabled={!valid}
            onPress={() => open(source)}
            style={({ pressed }) => ({
              paddingVertical: 18,
              borderTopWidth: 1,
              borderColor: colors.line,
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 12,
              backgroundColor: pressed ? colors.wash : "transparent",
            })}
          >
            <ContinuousSurface
              radius={5}
              fill={colors.chatBubble}
              style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}
            >
              <T size={11} weight="semibold">
                {index + 1}
              </T>
            </ContinuousSurface>
            <View style={{ flex: 1, gap: 8 }}>
              <T size={14} weight="semibold">
                {source.title}
              </T>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Glyph name="faPlay" size={9} color={colors.muted} />
                <T size={12} muted>
                  {valid ? `${formatTime(source.start)} in recording` : "Source unavailable"}
                </T>
              </View>
              <T size={14} style={{ lineHeight: 22 }}>
                {source.quote}
              </T>
            </View>
            <Glyph name="faArrowUpRight" size={12} />
          </Pressable>
        )
      })}
    </View>
  )
}
