import "./utils/gestureHandler"
import { useEffect, useState } from "react"
import { loadAsync } from "expo-font"
import { KeyboardProvider } from "react-native-keyboard-controller"
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context"

import { initI18n } from "./i18n"
import { AppNavigator } from "./navigators/AppNavigator"
import { ErrorBoundary } from "./screens/ErrorScreen/ErrorBoundary"
import { RecoveryScreen } from "./screens/ErrorScreen/ErrorDetails"
import { ThemeProvider } from "./theme/context"
import { customFontsToLoad } from "./theme/typography"

export function App() {
  const [attempt, setAttempt] = useState(0)
  const [startup, setStartup] = useState<"loading" | "ready" | "failed">("loading")
  useEffect(() => {
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        setStartup("failed")
      }
    }, 15000)
    // Bundled fonts and local translations require no network. A failed attempt is
    // only retried deliberately; stale completions must not replace the retry screen.
    void Promise.all([loadAsync(customFontsToLoad), initI18n()])
      .then(() => {
        if (!settled) setStartup("ready")
      })
      .catch(() => {
        if (!settled) setStartup("failed")
      })
      .finally(() => {
        settled = true
        clearTimeout(timer)
      })
    return () => {
      settled = true
      clearTimeout(timer)
    }
  }, [attempt])
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      {startup === "ready" ? (
        <KeyboardProvider>
          <ThemeProvider>
            <ErrorBoundary catchErrors="always">
              <AppNavigator />
            </ErrorBoundary>
          </ThemeProvider>
        </KeyboardProvider>
      ) : (
        <RecoveryScreen
          title={startup === "failed" ? "Couldn’t open Sarvathra" : "Opening Sarvathra"}
          message={
            startup === "failed"
              ? "Some app resources didn’t load. Try again."
              : "Preparing your app."
          }
          busy={startup === "loading"}
          onRetry={
            startup === "failed"
              ? () => {
                  setStartup("loading")
                  setAttempt((value) => value + 1)
                }
              : undefined
          }
        />
      )}
    </SafeAreaProvider>
  )
}
