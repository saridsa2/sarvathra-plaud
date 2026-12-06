import { useCallback, useEffect, useRef, useState } from "react"
import { Pressable, Switch, View } from "react-native"

import { SkillEditor } from "./SkillEditor"
import { Skill, skillAPI, skillID, skillMessage } from "./skills"
import { useCompanion } from "./state"
import { Action, Glyph, IconButton, ScrollPage, s, T } from "./ui"

/** Skills configuration. Outputs belong to their recording, not this directory. */
export function Agents({ active = true, back }: { active?: boolean; back?: () => void }) {
  const { colors, prefs } = useCompanion()
  const [skills, setSkills] = useState<Skill[]>([])
  const [disabled, setDisabled] = useState<Skill[]>([])
  const [editing, setEditing] = useState<Skill | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const refresh = useCallback(async () => {
    try {
      const data = await skillAPI<{ skills: Skill[]; archived: Skill[] }>("/v1/skills")
      setSkills(data.skills)
      setDisabled(data.archived)
      setError("")
    } catch (e) {
      setError(skillMessage(e))
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    if (active) void refresh()
  }, [active, refresh])
  const toggle = async (skill: Skill, enabled: boolean) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      await skillAPI(`/v1/skills/${skill.id}/${enabled ? "restore" : "archive"}`, {
        revision: skill.revision,
      })
      await refresh()
    } catch (e) {
      setError(skillMessage(e))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  return (
    <>
      <ScrollPage
        title="Skills"
        back={back}
        contentWidth={700}
        right={
          <IconButton
            name="faPlus"
            label="New skill"
            disabled={loading || busy}
            onPress={() => setEditing({ id: skillID(), name: "", instructions: "", revision: 0 })}
          />
        }
      >
        <View style={[s.pad, { paddingTop: 0, gap: 12 }]}>
          <T size={14} muted>
            Run automatically after each transcription.
          </T>
          {loading && <T muted>Loading skills…</T>}
          {!!error && (
            <>
              <T size={14}>{error}</T>
              <Action onPress={() => void refresh()}>Retry</Action>
            </>
          )}
          {!loading && !error && !skills.length && !disabled.length && (
            <T>Add instructions for the notes you want from each recording.</T>
          )}
          {[...skills, ...disabled]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((skill) => {
              const enabled = skills.some((s) => s.id === skill.id)
              return (
                <View
                  key={skill.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    paddingVertical: 18,
                    borderBottomWidth: 1,
                    borderColor: colors.line,
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${skill.name}`}
                    disabled={busy}
                    onPress={() => setEditing(skill)}
                    style={{ flex: 1, flexDirection: "row", gap: 12 }}
                  >
                    <Glyph name="faBolt" size={18} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <T size={16} weight="medium">
                        {skill.name}
                      </T>
                      <T size={13} muted lines={2}>
                        {skill.instructions}
                      </T>
                    </View>
                  </Pressable>
                  <Switch
                    accessibilityLabel={`${skill.name} enabled`}
                    value={enabled}
                    disabled={busy}
                    onValueChange={(value) => void toggle(skill, value)}
                    trackColor={{ false: colors.line, true: colors.ink }}
                    thumbColor={colors.surface}
                  />
                </View>
              )
            })}
          {!!prefs.agents?.length && (
            <>
              <T size={13} muted>
                Saved drafts
              </T>
              {prefs.agents.map((d) => (
                <Action
                  key={d.id}
                  onPress={() =>
                    setEditing({
                      id: skillID(),
                      name: d.name,
                      instructions: d.instructions,
                      revision: 0,
                    })
                  }
                >{`Set up ${d.name}`}</Action>
              ))}
            </>
          )}
        </View>
      </ScrollPage>
      {editing && (
        <SkillEditor
          initial={editing}
          disabledSkill={disabled.some((s) => s.id === editing.id)}
          close={() => setEditing(null)}
          saved={() => {
            setEditing(null)
            void refresh()
          }}
        />
      )}
    </>
  )
}
