import { ErrorInfo, ReactNode, useState } from "react"
// Recovery must render even when the app's translated/themed Text component failed.
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  // eslint-disable-next-line no-restricted-imports
  Text,
  useColorScheme,
  View,
} from "react-native"
import { isLoaded } from "expo-font"
import { LinearGradient } from "expo-linear-gradient"
import { SafeAreaView } from "react-native-safe-area-context"

import { defaultPalette, paletteInk, palettes, paletteStops, PaletteName } from "@/theme/palettes"
import { loadString } from "@/utils/storage"

export interface ErrorDetailsProps {
  error: Error
  errorInfo: ErrorInfo | null
  onReset(): void
}

function savedAppearance() {
  try {
    const value = JSON.parse(loadString("sarvathra.mobile.preferences.v1") ?? "null")
    return typeof value?.theme === "string" ? value.theme : null
  } catch {
    return null
  }
}

/** Kept independent of app contexts and localization so recovery can itself render safely. */
export function RecoveryScreen({
  title,
  message,
  onRetry,
  busy = false,
  children,
}: {
  title: string
  message: string
  onRetry?: () => void
  busy?: boolean
  children?: ReactNode
}) {
  const [appearance] = useState(savedAppearance)
  const scheme = useColorScheme()
  const dark = appearance === "dark" || (!appearance && scheme === "dark")
  const palette =
    appearance && Object.prototype.hasOwnProperty.call(palettes, appearance)
      ? palettes[appearance as PaletteName]
      : palettes[defaultPalette]
  const solid = dark ? "#141413" : appearance === "light" ? "#F4F1EA" : null
  const gradient = solid ? ([solid, solid, solid, solid] as const) : palette.gradient
  const ink = dark ? "#F2EEE6" : paletteInk
  const fontFamily = isLoaded("GeistRegular") ? "GeistRegular" : undefined
  const inverse = dark ? "#141413" : "#FFFFFF"
  const headingFont = isLoaded("GeistSemiBold") ? "GeistSemiBold" : fontFamily
  return (
    <LinearGradient colors={gradient} locations={paletteStops} style={styles.fill}>
      <SafeAreaView style={styles.fill}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.column}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: ink, fontFamily: headingFont }]}
            >
              {title}
            </Text>
            <Text style={[styles.message, { color: ink, fontFamily }]}>{message}</Text>
            {busy && <ActivityIndicator color={ink} accessibilityLabel="Opening Sarvathra" />}
            {onRetry && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Try again"
                onPress={onRetry}
                style={({ pressed }) => ({
                  minHeight: 48,
                  alignSelf: "flex-start",
                  justifyContent: "center",
                  paddingHorizontal: 24,
                  paddingVertical: 12,
                  borderRadius: 8,
                  borderCurve: "continuous",
                  backgroundColor: ink,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <Text style={[styles.buttonText, { color: inverse, fontFamily }]}>Try again</Text>
              </Pressable>
            )}
            {children}
          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  )
}

export function ErrorDetails({ error, errorInfo, onReset }: ErrorDetailsProps) {
  const [showDetails, setShowDetails] = useState(false)
  const fontFamily = isLoaded("GeistRegular") ? "GeistRegular" : undefined
  return (
    <RecoveryScreen
      title="Couldn’t open this screen"
      message="Try again to reopen Sarvathra."
      onRetry={onReset}
    >
      {__DEV__ && (
        <View style={styles.developerPanel}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showDetails }}
            onPress={() => setShowDetails((value) => !value)}
            style={styles.developerButton}
          >
            <Text
              style={{
                fontFamily,
                color: paletteInk,
              }}
            >
              {showDetails ? "Hide developer details" : "Show developer details"}
            </Text>
          </Pressable>
          {showDetails && (
            <Text selectable style={styles.trace}>
              {`${error}\n${error.stack ?? ""}\n${errorInfo?.componentStack ?? ""}`.trim()}
            </Text>
          )}
        </View>
      )}
    </RecoveryScreen>
  )
}

const technicalSurface = "#F4F1EA"
const styles = StyleSheet.create({
  buttonText: { fontSize: 16 },
  column: { alignSelf: "center", gap: 20, maxWidth: 480, width: "100%" },
  content: { flexGrow: 1, justifyContent: "center", padding: 24 },
  developerButton: { justifyContent: "center", minHeight: 48 },
  developerPanel: { backgroundColor: technicalSurface, borderRadius: 8, gap: 12, padding: 12 },
  fill: { flex: 1 },
  message: { fontSize: 16, lineHeight: 24 },
  title: { fontSize: 26, lineHeight: 34 },
  trace: { color: paletteInk, fontSize: 12, lineHeight: 18 },
})
