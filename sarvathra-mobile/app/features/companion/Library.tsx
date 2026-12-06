import { useMemo, useState } from "react"
import { Pressable, ScrollView, View } from "react-native"

import { RecordingCard } from "./RecordingCard"
import { useCompanion } from "./state"
import type { Conversation } from "./types"
import { Action, Glyph, IconButton, ScrollPage, s, T } from "./ui"

export function Library({
  open,
  devices,
  onSettings,
  selectedID,
}: {
  open: (c: Conversation) => void
  devices: () => void
  onSettings?: () => void
  selectedID?: string
}) {
  const { conversations, colors, categoryDefinitions } = useCompanion()
  const [filter, setFilter] = useState("all")
  const filtered = useMemo(
    () => conversations.filter((c) => filter === "all" || c.cat === filter),
    [conversations, filter],
  )
  return (
    <ScrollPage
      title="Library"
      right={onSettings && <IconButton name="faGear" label="Settings" onPress={onSettings} />}
    >
      {
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 8, gap: 22 }}
        >
          {[{ id: "all", name: "All", icon: "" }, ...categoryDefinitions].map((category) => (
            <Pressable
              key={category.id}
              accessibilityRole="button"
              accessibilityLabel={category.name}
              accessibilityState={{ selected: filter === category.id }}
              onPress={() => setFilter(category.id)}
              style={{
                minHeight: 44,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderBottomWidth: 2,
                borderBottomColor: filter === category.id ? colors.ink : "transparent",
              }}
            >
              {!!category.icon && <Glyph name={category.icon} size={13} />}
              <T
                size={14}
                weight={filter === category.id ? "semibold" : "regular"}
                muted={filter !== category.id}
              >
                {category.name}
              </T>
            </Pressable>
          ))}
        </ScrollView>
      }
      <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 6 }}>
        {filtered.map((item) => (
          <RecordingCard
            key={item.id}
            item={item}
            selected={selectedID === item.id}
            onPress={() => open(item)}
          />
        ))}
      </View>
      {!filtered.length && (
        <View style={[s.pad, { paddingTop: 32, gap: 12 }]}>
          <T size={24} weight="medium">
            {conversations.length && filter !== "all"
              ? `No ${categoryDefinitions.find((c) => c.id === filter)?.name ?? "matching"} recordings.`
              : "No recordings yet."}
          </T>
          <Action
            onPress={() => {
              if (conversations.length && filter !== "all") {
                setFilter("all")
              } else devices()
            }}
          >
            {conversations.length && filter !== "all" ? "Show all recordings" : "Connect recorder"}
          </Action>
        </View>
      )}
    </ScrollPage>
  )
}
