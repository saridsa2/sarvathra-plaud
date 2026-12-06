import { useState } from "react"
import { Pressable, View } from "react-native"

import { CategoryPill } from "./CategoryPill"
import { formatTime, useCompanion } from "./state"
import type { Conversation } from "./types"
import { curve, Glyph, T } from "./ui"

export function RecordingCard({
  item,
  selected = false,
  onPress,
}: {
  item: Conversation
  selected?: boolean
  onPress: () => void
}) {
  const { colors, categoryDefinitions } = useCompanion()
  const [focused, setFocused] = useState(false)
  const category = categoryDefinitions.find((c) => c.id === item.cat)?.name
  const phase = item.processing?.phase
  const status =
    phase === "failed" || phase === "paused"
      ? "Processing interrupted"
      : phase && phase !== "complete"
        ? item.processing?.message
        : undefined
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        item.title,
        item.date,
        item.time,
        item.dur > 0 ? formatTime(item.dur) : undefined,
        category,
        status,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityHint="Open recording"
      accessibilityState={{ selected }}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        {
          minHeight: 76,
          paddingVertical: 16,
          paddingLeft: 14,
          paddingRight: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderBottomWidth: 1,
          borderColor: focused ? colors.ink : colors.line,
          backgroundColor:
            selected || pressed ? colors.active : focused || hovered ? colors.wash : "transparent",
        },
        curve(4),
      ]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <T size={17} weight="semibold" lines={2} style={{ lineHeight: 22, letterSpacing: -0.25 }}>
          {item.title}
        </T>
        {(!!item.date || item.dur > 0 || !!category || item.pinned) && (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 8,
              minHeight: 20,
            }}
          >
            {!!item.date && (
              <T size={12} muted>
                {[item.date, item.time].filter(Boolean).join(" · ")}
              </T>
            )}
            {item.dur > 0 && (
              <T size={12} weight="medium" muted style={{ fontVariant: ["tabular-nums"] }}>
                {formatTime(item.dur)}
              </T>
            )}
            <CategoryPill category={item.cat} />
            <View style={{ flex: 1 }} />
            {item.pinned && <Glyph name="faBookmark" size={12} />}
          </View>
        )}
        {!!status && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Glyph
              name={
                phase === "failed" || phase === "paused" ? "faCircleExclamation" : "faWaveformLines"
              }
              size={12}
            />
            <T size={12} muted style={{ flex: 1 }} lines={2}>
              {status}
            </T>
          </View>
        )}
      </View>
      <View style={{ transform: [{ scaleX: -1 }] }}>
        <Glyph name="faChevronLeft" size={11} color={colors.muted} />
      </View>
    </Pressable>
  )
}
