import { useEffect, useRef, useState } from "react"
import { AppState, Pressable, Share, View } from "react-native"

import { load, save } from "@/utils/storage"

import { AskSources } from "./AskSources"
import { recorder } from "./recorder"
import { skillAPI, skillMessage } from "./skills"
import { useCompanion } from "./state"
import type { Conversation } from "./types"
import { Action, Glyph, T } from "./ui"
import type { WorkflowRun } from "./workflows"

export function SkillResults({
  item,
  active,
  onSource,
  onManage,
}: {
  item: Conversation
  active: boolean
  onSource: (time: number) => void
  onManage?: () => void
}) {
  const { colors, refreshProcessing } = useCompanion()
  const key = `sarvathra.skill-results.${item.id}`
  const [runs, setRuns] = useState<WorkflowRun[]>(() => load<WorkflowRun[]>(key) ?? [])
  const [expanded, setExpanded] = useState<string[]>([])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const fetching = useRef(false)
  useEffect(() => {
    if (!active || item.processing?.phase !== "complete" || !recorder?.workflowRequest) return
    let alive = true
    const refresh = async () => {
      if (fetching.current) return
      fetching.current = true
      try {
        const data = await skillAPI<{ runs: WorkflowRun[] }>("/v1/skills/runs")
        if (!alive) return
        const fresh = data.runs.filter((r) => r.recordingID === item.id)
        setRuns((old) => {
          const merged = new Map(old.map((r) => [r.id, r]))
          fresh.forEach((r) => merged.set(r.id, r))
          const all = [...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          // Preserve completed outputs locally after server history expires.
          save(
            key,
            all.filter((r) => r.phase === "complete"),
          )
          return all
        })
        setError("")
      } catch (e) {
        if (alive) setError(skillMessage(e))
      } finally {
        fetching.current = false
      }
    }
    void refresh()
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void refresh()
    }, 5000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [active, item.id, item.processing?.phase, key])
  const retry = async (run?: WorkflowRun) => {
    if (busy) return
    setBusy(true)
    try {
      if (run) {
        const next = await skillAPI<WorkflowRun>(`/v1/skills/runs/${run.id}/retry`, {})
        setRuns((old) => old.map((r) => (r.id === run.id ? next : r)))
      } else {
        await recorder?.retrySkillDispatch?.()
        await refreshProcessing()
      }
      setError("")
    } catch (e) {
      setError(skillMessage(e))
    } finally {
      setBusy(false)
    }
  }
  if (!runs.length && item.processing?.skillDispatchStatus !== "pending" && !error) return null
  return (
    <View style={{ gap: 8, marginTop: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T size={12} muted>
          SKILLS
        </T>
        {onManage && (
          <Action icon="faSliders" onPress={onManage}>
            Manage
          </Action>
        )}
      </View>
      {item.processing?.skillDispatchStatus === "pending" && (
        <View style={{ gap: 8 }}>
          <T size={13} muted>
            Waiting to submit skills.
          </T>
          <Action disabled={busy} onPress={() => void retry()}>
            Retry submission
          </Action>
        </View>
      )}
      {runs.map((run, index) => {
        const open = expanded.includes(run.id) || (!expanded.length && index === 0)
        const output = run.steps[0]?.output
        return (
          <View key={run.id} style={{ borderBottomWidth: 1, borderColor: colors.line }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={run.workflow.name}
              onPress={() =>
                setExpanded(
                  open
                    ? [...expanded.filter((id) => id !== run.id), "collapsed"]
                    : [...expanded, run.id],
                )
              }
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                minHeight: 60,
                paddingVertical: 16,
              }}
            >
              <Glyph name="faBolt" size={16} />
              <T size={16} weight="medium" style={{ flex: 1 }}>
                {run.workflow.name}
              </T>
              <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
                <Glyph name="faChevronDown" size={12} />
              </View>
            </Pressable>
            {open && (
              <View style={{ paddingLeft: 28, paddingBottom: 18, gap: 12 }}>
                {run.phase === "complete" && (
                  <>
                    <T size={15} selectable style={{ lineHeight: 24 }}>
                      {output?.text}
                    </T>
                    {!!output?.sources?.length && (
                      <AskSources
                        sources={output.sources}
                        available={(s) =>
                          s.recording_id === item.id &&
                          item.transcript[s.segment_id]?.t === s.start &&
                          item.transcript[s.segment_id]?.text.includes(s.quote)
                        }
                        open={(s) => onSource(s.start)}
                      />
                    )}
                    {(run.excerpts || output?.excerpts) && (
                      <T size={12} muted>
                        Based on selected transcript passages.
                      </T>
                    )}
                    <Action
                      icon="faArrowUpRight"
                      onPress={() =>
                        void Share.share({
                          message: output?.text ?? "",
                          title: run.workflow.name,
                        }).catch(() => setError("Could not share this result."))
                      }
                    >
                      Share
                    </Action>
                  </>
                )}
                {run.phase === "failed" ? (
                  <>
                    <T size={13} muted>
                      Couldn’t finish this result.
                    </T>
                    <Action
                      icon="faArrowRotateLeft"
                      disabled={busy}
                      onPress={() => void retry(run)}
                    >
                      Try again
                    </Action>
                  </>
                ) : (
                  run.phase !== "complete" && (
                    <T size={13} muted>
                      {run.phase === "cancelled" ? "Stopped" : "Preparing this result…"}
                    </T>
                  )
                )}
              </View>
            )}
          </View>
        )
      })}
      {!!error && (
        <T size={13} muted>
          {error}
        </T>
      )}
    </View>
  )
}
