import { useCallback, useEffect, useState } from "react"
import { Alert, AppState, Linking, View } from "react-native"

import { useCompanion } from "./state"
import { Action, Glyph, ScrollPage, s, T } from "./ui"
import { Connection, workflowAPI, workflowMessage } from "./workflows"

export function Integrations({ back }: { back: () => void }) {
  const { colors } = useCompanion()
  const [connections, setConnections] = useState<Connection[]>([])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState("")
  const refresh = useCallback(async () => {
    try {
      const value = await workflowAPI<{ connectors: Connection[] }>("/v1/integrations")
      setConnections(value.connectors)
      setError("")
    } catch (e) {
      setError(workflowMessage(e))
    }
  }, [])
  useEffect(() => {
    void refresh()
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh()
    })
    return () => subscription.remove()
  }, [refresh])
  const connect = async (id: string) => {
    setBusy(id)
    setError("")
    try {
      const result = await workflowAPI<{ url: string }>(`/v1/integrations/${id}/connect`, {})
      const url = new URL(result.url)
      if (
        url.protocol !== "https:" ||
        !connections.some((c) => c.id === id && c.authorizationHost === url.hostname)
      )
        throw new Error("Could not verify the connection link.")
      await Linking.openURL(result.url)
    } catch (e) {
      setError(workflowMessage(e))
    } finally {
      setBusy("")
    }
  }
  const disconnect = (item: Connection) =>
    Alert.alert(
      `Disconnect ${item.name}?`,
      "Agents will lose access. Existing notes and calendar events will remain.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: () => {
            setBusy(item.id)
            void workflowAPI(`/v1/integrations/${item.id}/disconnect`, {})
              .then(refresh)
              .catch((e) => setError(workflowMessage(e)))
              .finally(() => setBusy(""))
          },
        },
      ],
    )
  return (
    <ScrollPage title="Integrations" contentWidth={680} back={back} backLabel="Back">
      <View style={[s.pad, { gap: 16 }]}>
        {!!error && <T size={14}>{error}</T>}
        {!connections.length && !error && <T muted>Loading connections…</T>}
        {connections.map((item) => (
          <View
            key={item.id}
            style={{ paddingVertical: 18, borderBottomWidth: 1, borderColor: colors.line, gap: 14 }}
          >
            <View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
              <Glyph name={item.icon} size={24} />
              <View style={{ flex: 1, gap: 4 }}>
                <T size={18} weight="semibold">
                  {item.name}
                </T>
                <T size={14} muted>
                  {item.description}
                </T>
              </View>
            </View>
            {item.status === "not_configured" ? (
              <T size={13} muted>
                Provider setup required on the backend.
              </T>
            ) : item.status === "connected" ? (
              <>
                <T size={14}>{item.account || "Connected"}</T>
                <Action disabled={!!busy} onPress={() => disconnect(item)}>
                  Disconnect
                </Action>
              </>
            ) : (
              <Action primary disabled={!!busy} onPress={() => void connect(item.id)}>
                {busy === item.id
                  ? "Opening…"
                  : item.status === "needs_attention"
                    ? "Reconnect"
                    : "Connect"}
              </Action>
            )}
            {item.status === "needs_attention" && (
              <Action disabled={!!busy} onPress={() => disconnect(item)}>
                Disconnect
              </Action>
            )}
          </View>
        ))}
        <Action onPress={() => void refresh()} disabled={!!busy}>
          Refresh connections
        </Action>
      </View>
    </ScrollPage>
  )
}
