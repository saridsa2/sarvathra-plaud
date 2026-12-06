import { useEffect, useRef, useState } from "react"
import { Alert, Pressable, View } from "react-native"

import { categoryAPI, RecordingCategory } from "./categories"
import { skillID, skillMessage } from "./skills"
import { useCompanion } from "./state"
import { Action, Field, Glyph, IconButton, ScrollPage, Sheet, s, T } from "./ui"

export function Categories({ back }: { back: () => void }) {
  const { colors, categoryDefinitions, refreshCategories } = useCompanion()
  const [draft, setDraft] = useState<RecordingCategory | null>(null)
  const [initial, setInitial] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)
  useEffect(() => {
    void refreshCategories().catch((e) => setError(skillMessage(e)))
  }, [refreshCategories])
  const edit = (value: RecordingCategory) => {
    setInitial(JSON.stringify(value))
    setDraft(value)
    setError("")
  }
  const close = () => {
    if (submitting.current) return
    if (JSON.stringify(draft) === initial) setDraft(null)
    else
      Alert.alert("Discard changes?", "Your saved category will stay unchanged.", [
        { text: "Keep editing", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: () => setDraft(null) },
      ])
  }
  const save = async () => {
    if (!draft || submitting.current) return
    if (
      ["all", "uncategorized"].includes(draft.name.trim().toLowerCase()) ||
      categoryDefinitions.some(
        (c) => c.id !== draft.id && c.name.toLowerCase() === draft.name.trim().toLowerCase(),
      )
    ) {
      setError("Use a unique category name.")
      return
    }
    submitting.current = true
    setBusy(true)
    setError("")
    try {
      await categoryAPI("/v1/categories", {
        ...draft,
        name: draft.name.trim(),
        description: draft.description.trim(),
      })
      await refreshCategories()
      setDraft(null)
    } catch (e) {
      setError(skillMessage(e))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }
  return (
    <>
      <ScrollPage
        title="Categories"
        back={back}
        contentWidth={700}
        right={
          <IconButton
            name="faPlus"
            label="New category"
            onPress={() =>
              edit({ id: skillID(), name: "", description: "", icon: "faLayerGroup", revision: 0 })
            }
          />
        }
      >
        <View style={[s.pad, { paddingTop: 0, gap: 12 }]}>
          <T size={14} muted>
            Descriptions guide how AI categorizes each transcript.
          </T>
          {categoryDefinitions.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${c.name}`}
              onPress={() => edit(c)}
              style={{
                flexDirection: "row",
                gap: 12,
                paddingVertical: 18,
                borderBottomWidth: 1,
                borderColor: colors.line,
              }}
            >
              <Glyph name={c.icon} size={18} />
              <View style={{ flex: 1, gap: 6 }}>
                <T size={16} weight="medium">
                  {c.name}
                </T>
                <T size={13} muted>
                  {c.description}
                </T>
              </View>
              <Glyph name="faArrowRight" size={12} />
            </Pressable>
          ))}
          {!!error && !draft && (
            <>
              <T size={13}>{error}</T>
              <Action
                onPress={() =>
                  void refreshCategories()
                    .then(() => setError(""))
                    .catch((e) => setError(skillMessage(e)))
                }
              >
                Retry
              </Action>
            </>
          )}
        </View>
      </ScrollPage>
      {draft && (
        <Sheet
          title={
            draft.revision || categoryDefinitions.some((c) => c.id === draft.id)
              ? "Edit category"
              : "New category"
          }
          close={close}
        >
          <T size={13}>Name</T>
          <Field
            accessibilityLabel="Category name"
            value={draft.name}
            maxLength={40}
            editable={!busy}
            onChangeText={(name) => setDraft({ ...draft, name })}
            placeholder="Learning"
          />
          <T size={13}>Description</T>
          <Field
            accessibilityLabel="Category description"
            value={draft.description}
            maxLength={1000}
            editable={!busy}
            onChangeText={(description) => setDraft({ ...draft, description })}
            multiline
            style={{ minHeight: 150, textAlignVertical: "top" }}
            placeholder="Describe which conversations belong here and what to exclude…"
          />
          <T size={13} muted>
            Used for new transcripts. Existing categories stay unchanged.
          </T>
          {!!error && <T size={13}>{error}</T>}
          <Action
            icon="faCircleCheck"
            disabled={busy || !draft.name.trim() || !draft.description.trim()}
            onPress={() => void save()}
          >
            {busy ? "Saving…" : "Save category"}
          </Action>
        </Sheet>
      )}
    </>
  )
}
