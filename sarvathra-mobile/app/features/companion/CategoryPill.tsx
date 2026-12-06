import { Pressable } from "react-native"

import { ContinuousSurface } from "./ContinuousSurface"
import { useCompanion } from "./state"
import { Glyph, T } from "./ui"

const categoryIcons = {
  all: "faGrid2",
  work: "faBriefcase",
  personal: "faUser",
  health: "faHeart",
  ideas: "faLightbulb",
} as const

export function CategoryPill({
  category,
  onPress,
  selected = false,
}: {
  category: string
  onPress?: () => void
  selected?: boolean
}) {
  const { colors, categoryDefinitions } = useCompanion()
  const definition = categoryDefinitions.find((c) => c.id === category)
  const label =
    category === "all"
      ? "All"
      : category === "new" || category === "other"
        ? "Uncategorized"
        : definition?.name
  if (!label) return null
  const style = {
    minHeight: onPress ? 44 : 26,
    paddingHorizontal: 12,
    flexDirection: "row" as const,
    gap: 6,
    paddingVertical: 4,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    alignSelf: "flex-start" as const,
  }
  const text = (
    <ContinuousSurface
      radius={24}
      style={style}
      fill={selected ? colors.ink : colors.chatBubble}
      stroke={selected ? colors.ink : colors.line}
    >
      <Glyph
        name={
          definition?.icon ??
          categoryIcons[category as keyof typeof categoryIcons] ??
          "faLayerGroup"
        }
        size={12}
        color={selected ? colors.inverse : colors.ink}
      />
      <T size={12} weight="medium" style={{ color: selected ? colors.inverse : colors.ink }}>
        {label}
      </T>
    </ContinuousSurface>
  )
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{ alignSelf: "flex-start" }}
    >
      {text}
    </Pressable>
  ) : (
    text
  )
}
