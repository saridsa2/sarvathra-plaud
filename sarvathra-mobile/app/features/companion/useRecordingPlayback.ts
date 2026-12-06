import { useCallback, useEffect, useRef, useState } from "react"
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio"

import { recorder } from "./recorder"

export function useRecordingPlayback(id: string, originalURI?: string) {
  const [source, setSource] = useState<string | null>(null)
  const [duration, setDuration] = useState(0)
  const [preparing, setPreparing] = useState(!!originalURI)
  const [error, setError] = useState("")
  const [attempt, setAttempt] = useState(0)
  const mounted = useRef(true)
  // Expo owns this shared object's release. Calling pause/remove from a later
  // cleanup accesses an already-released native player and crashes navigation.
  const player = useAudioPlayer(source)
  const audio = useAudioPlayerStatus(player)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setSource(null)
    setDuration(0)
    setError("")
    setPreparing(!!originalURI)
    if (!originalURI) return
    const prepare = async () => {
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false })
      const result = recorder
        ? await recorder.preparePlayback(id)
        : { uri: originalURI, duration: 0 }
      if (!cancelled) {
        setDuration(result.duration)
        setSource(result.uri)
      }
    }
    void prepare()
      .catch((e) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Could not prepare this recording.")
      })
      .finally(() => {
        if (!cancelled) setPreparing(false)
      })
    return () => {
      cancelled = true
    }
  }, [id, originalURI, attempt])

  const seek = async (seconds: number) => {
    try {
      await player.seekTo(seconds)
    } catch {
      if (mounted.current) setError("Could not seek this recording. Try again.")
    }
  }
  const pause = useCallback(() => {
    if (!mounted.current) return
    try {
      player.pause()
    } catch {
      /* The source may still be loading. */
    }
  }, [player])
  const toggle = async () => {
    if (!audio.isLoaded || preparing) return
    try {
      if (audio.playing) player.pause()
      else {
        if (audio.didJustFinish || (audio.duration > 0 && audio.currentTime >= audio.duration)) {
          await player.seekTo(0)
        }
        if (mounted.current) player.play()
      }
    } catch {
      if (mounted.current) setError("Could not play this recording. Try again.")
    }
  }
  return {
    audio,
    duration,
    preparing,
    error,
    seek,
    toggle,
    pause,
    retry: () => setAttempt((n) => n + 1),
  }
}
