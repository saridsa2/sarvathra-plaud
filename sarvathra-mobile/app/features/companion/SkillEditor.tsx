import { useRef, useState } from "react"
import { Alert } from "react-native"

import { recorder } from "./recorder"
import { Skill, skillAPI, skillMessage } from "./skills"
import { Action, Field, Sheet, T } from "./ui"

export function SkillEditor({
  initial,
  close,
  saved,
  disabledSkill = false,
}: {
  disabledSkill?: boolean
  initial: Skill
  close: () => void
  saved: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const submitting = useRef(false)
  const dismiss = () => {
    if (submitting.current) return
    if (draft.name === initial.name && draft.instructions === initial.instructions) close()
    else
      Alert.alert("Discard changes?", "Your saved skill will stay unchanged.", [
        { text: "Keep editing", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: close },
      ])
  }
  const save = async () => {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError("")
    try {
      await skillAPI("/v1/skills", {
        id: draft.id,
        revision: draft.revision,
        name: draft.name.trim(),
        instructions: draft.instructions.trim(),
      })
      // Notification permission never gates saving or automatic execution.
      void recorder?.enableAskNotifications?.().catch(() => {})
      saved()
    } catch (e) {
      setError(skillMessage(e))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }
  return (
    <Sheet title={initial.revision ? "Edit skill" : "New skill"} close={dismiss}>
      <T size={13} weight="medium">
        Name
      </T>
      <Field
        accessibilityLabel="Skill name"
        value={draft.name}
        maxLength={60}
        onChangeText={(name) => setDraft((d) => ({ ...d, name }))}
        placeholder="Decisions and next steps"
        editable={!busy}
      />
      <T size={13} weight="medium">
        Instructions
      </T>
      <Field
        accessibilityLabel="Skill instructions"
        value={draft.instructions}
        maxLength={2000}
        onChangeText={(instructions) => setDraft((d) => ({ ...d, instructions }))}
        placeholder="Find decisions, owners, and deadlines. Cite the supporting passages."
        multiline
        style={{ minHeight: 180, textAlignVertical: "top" }}
        editable={!busy}
      />
      <T size={13} muted>
        {disabledSkill
          ? "This skill is off. Saving keeps it off."
          : "Runs after transcription. Existing results stay unchanged."}
      </T>
      {draft.instructions.length > 2000 && (
        <T size={14}>Shorten these instructions to 2,000 characters before saving.</T>
      )}
      {!!error && <T size={14}>{error}</T>}
      <Action
        disabled={
          busy ||
          !draft.name.trim() ||
          !draft.instructions.trim() ||
          draft.instructions.length > 2000
        }
        icon="faCircleCheck"
        onPress={() => void save()}
      >
        {busy ? "Saving…" : "Save skill"}
      </Action>
    </Sheet>
  )
}
