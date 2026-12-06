/* eslint-disable no-restricted-imports */
import {
  createContext,
  PropsWithChildren,
  ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react"
import {
  Animated,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native"
import { LinearGradient } from "expo-linear-gradient"
import { KeyboardAvoidingView, KeyboardAwareScrollView } from "react-native-keyboard-controller"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Path } from "react-native-svg"

import iconData from "./icons.json"
import { useAdaptive, usePane } from "./layout"
import { useCompanion } from "./state"
import { createTranscriptScrollTracker } from "./transcriptPlayback"

const BackgroundFrame = createContext({ height: 0, top: 0 })

export const curve = (r: number): ViewStyle =>
  ({
    borderRadius: r,
    borderCurve: "continuous",
    ...(Platform.OS === "web" ? { cornerShape: "superellipse(1.5)" } : {}),
  }) as ViewStyle
const fonts = {
  regular: "GeistRegular",
  medium: "GeistMedium",
  semibold: "GeistSemiBold",
  bold: "GeistBold",
  mono: "GeistMonoRegular",
}
export function T({
  children,
  size = 16,
  weight = "regular",
  muted = false,
  style,
  lines,
  selectable = false,
}: PropsWithChildren<{
  size?: number
  weight?: keyof typeof fonts
  muted?: boolean
  style?: StyleProp<TextStyle>
  lines?: number
  selectable?: boolean
}>) {
  const { colors } = useCompanion()
  return (
    <Text
      selectable={selectable}
      numberOfLines={lines}
      style={[
        {
          fontFamily: fonts[weight],
          fontSize: size,
          lineHeight: size * 1.4,
          color: muted ? colors.muted : colors.ink,
        },
        style,
      ]}
    >
      {children}
    </Text>
  )
}
export function Eyebrow({ children }: PropsWithChildren) {
  return (
    <T size={10} weight="medium" muted style={{ letterSpacing: 1, textTransform: "uppercase" }}>
      {children}
    </T>
  )
}
export function Glyph({ name, size = 18, color }: { name: string; size?: number; color?: string }) {
  const { colors } = useCompanion()
  const icon = (iconData as Record<string, { width: number; height: number; paths: string[] }>)[
    name
  ]
  if (!icon) return <Glyph name="faCircleExclamation" size={size} color={color} />
  return (
    <Svg
      width={(size * icon.width) / icon.height}
      height={size}
      viewBox={`0 0 ${icon.width} ${icon.height}`}
      aria-hidden={true}
    >
      <>
        {icon.paths.map((d, i) => (
          <Path key={i} d={d} fill={color || colors.ink} />
        ))}
      </>
    </Svg>
  )
}
export function IconButton({
  name,
  label,
  onPress,
  disabled = false,
}: {
  name: string
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  const { colors } = useCompanion()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        {
          width: 48,
          height: 48,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.4 : 1,
          backgroundColor: pressed ? colors.wash : "transparent",
        },
        curve(6),
      ]}
    >
      <Glyph name={name} />
    </Pressable>
  )
}
export function Action({
  children,
  onPress,
  primary = false,
  disabled = false,
  icon,
  style,
}: PropsWithChildren<{
  onPress: () => void
  primary?: boolean
  disabled?: boolean
  icon?: string
  style?: StyleProp<ViewStyle>
}>) {
  const { colors } = useCompanion()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.action,
        curve(8),
        {
          borderColor: colors.line,
          backgroundColor: primary ? colors.ink : pressed ? colors.wash : "transparent",
          opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {icon && <Glyph name={icon} size={13} color={primary ? colors.inverse : colors.ink} />}
      <T size={14} weight="medium" style={{ color: primary ? colors.inverse : colors.ink }}>
        {children}
      </T>
    </Pressable>
  )
}
export function Field(props: TextInputProps & { ref?: import("react").Ref<TextInput> }) {
  const { colors } = useCompanion()
  return (
    <TextInput
      {...props}
      placeholderTextColor={colors.muted}
      selectionColor={colors.ink}
      style={[
        {
          minHeight: 48,
          fontFamily: fonts.regular,
          fontSize: 16,
          color: colors.ink,
          borderBottomWidth: 1,
          borderBottomColor: colors.ink,
          paddingVertical: 10,
        },
        props.style,
      ]}
    />
  )
}
export function Rule() {
  const { colors } = useCompanion()
  return <View style={{ height: 1, backgroundColor: colors.line }} />
}
export function MenuRow({
  label,
  icon,
  detail,
  onPress,
  disabled = false,
  destructive = false,
}: {
  label: string
  icon?: string
  detail?: string
  onPress: () => void
  disabled?: boolean
  destructive?: boolean
}) {
  const { colors } = useCompanion()
  const color = destructive ? (colors.dark ? "#FFB4AC" : "#862C2C") : colors.ink
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52,
        paddingVertical: 12,
        gap: 12,
        flexDirection: "row",
        alignItems: "center",
        opacity: disabled ? 0.4 : 1,
        backgroundColor: pressed ? colors.wash : "transparent",
      })}
    >
      {icon && <Glyph name={icon} size={20} color={color} />}
      <View style={{ flex: 1, gap: 3 }}>
        <T style={{ color }}>{label}</T>
        {!!detail && (
          <T size={12} muted>
            {detail}
          </T>
        )}
      </View>
    </Pressable>
  )
}
export function Tabs({
  options,
  value,
  onChange,
}: {
  options: [string, string][]
  value: string
  onChange: (id: string) => void
}) {
  const { colors } = useCompanion()
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: 20, gap: 24 }}
    >
      {options.map(([id, label]) => (
        <Pressable
          key={id}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === id }}
          onPress={() => onChange(id)}
          style={{
            minHeight: 48,
            justifyContent: "center",
            borderBottomWidth: 2,
            borderBottomColor: id === value ? colors.ink : "transparent",
          }}
        >
          <T size={14} weight={id === value ? "semibold" : "regular"} muted={id !== value}>
            {label}
          </T>
        </Pressable>
      ))}
    </ScrollView>
  )
}
export function ScrollPage({
  title,
  eyebrow,
  subtitle,
  right,
  back,
  children,
  tabs,
  headerChildren,
  contentWidth = 680,
  followOffset,
  onScrollBeginDrag,
  onUserScrollEnd,
  headingSize,
  headingLines,
  backLabel = "Back",
}: PropsWithChildren<{
  title: string
  eyebrow?: string
  subtitle?: string
  right?: ReactNode
  back?: () => void
  tabs?: ReactNode
  headerChildren?: ReactNode
  contentWidth?: number
  followOffset?: number
  onScrollBeginDrag?: () => void
  onUserScrollEnd?: (readingOffset: number, atEnd: boolean) => void
  headingSize?: number
  headingLines?: number
  backLabel?: string
}>) {
  const headerActions = right
  const { colors } = useCompanion()
  const layout = useAdaptive()
  const pane = usePane()
  const titleSize = headingSize ?? (back ? 22 : 28)
  const scroll = useRef<ScrollView>(null)
  const offset = useRef(new Animated.Value(0)).current
  const [threshold, setThreshold] = useState(180)
  const [collapsed, setCollapsed] = useState(false)
  const [stickyHeight, setStickyHeight] = useState(56)
  const scrollEnd = useRef(onUserScrollEnd)
  scrollEnd.current = onUserScrollEnd
  const readingInset = useRef(stickyHeight + 16)
  readingInset.current = stickyHeight + 16
  const [userScroll] = useState(() =>
    createTranscriptScrollTracker((y, atEnd) => {
      scrollEnd.current?.(y + readingInset.current, atEnd)
    }),
  )
  useEffect(() => () => userScroll.cancel(), [userScroll])
  const background = useContext(BackgroundFrame)
  const sticky = useRef<View>(null)
  const [stickyTop, setStickyTop] = useState(0)
  useEffect(() => {
    sticky.current?.measureInWindow((_x, y) => setStickyTop(y - background.top))
  }, [background, layout.width, layout.height, layout.y, layout.rail])
  useEffect(() => {
    if (followOffset === undefined) return
    scroll.current?.scrollTo({
      y: Math.max(0, followOffset - stickyHeight - 16),
      animated: true,
    })
  }, [followOffset, stickyHeight])
  return (
    <View style={{ flex: 1 }}>
      <KeyboardAwareScrollView
        ref={scroll as never}
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScrollBeginDrag={(e) => {
          userScroll.begin(e.nativeEvent.contentOffset.y)
          onScrollBeginDrag?.()
        }}
        onScrollEndDrag={() => userScroll.end()}
        onMomentumScrollBegin={() => userScroll.momentumBegin()}
        onMomentumScrollEnd={() => userScroll.momentumEnd()}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y
          userScroll.move(
            y,
            e.nativeEvent.contentSize.height - e.nativeEvent.layoutMeasurement.height,
          )
          offset.setValue(y)
          setCollapsed(y >= threshold - 12)
        }}
        contentContainerStyle={{
          paddingBottom: 32,
          width: "100%",
          maxWidth: contentWidth,
          alignSelf: "center",
        }}
      >
        <View
          aria-hidden={collapsed}
          accessibilityElementsHidden={collapsed}
          importantForAccessibility={collapsed ? "no-hide-descendants" : "auto"}
          onLayout={(e) => setThreshold(Math.max(48, e.nativeEvent.layout.height - 56))}
          style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minHeight: 56,
              marginLeft: back ? -8 : 0,
            }}
          >
            {back && <IconButton name="faChevronLeft" label={backLabel} onPress={back} />}
            <Animated.View
              style={{
                flex: 1,
                opacity: offset.interpolate({
                  inputRange: [0, threshold],
                  outputRange: [1, 0.4],
                  extrapolate: "clamp",
                }),
              }}
            >
              {!!eyebrow && !back && <Eyebrow>{eyebrow}</Eyebrow>}
              <T
                size={titleSize}
                lines={headingLines}
                weight="semibold"
                style={{
                  lineHeight: titleSize * 1.27,
                  letterSpacing: -0.5,
                  marginTop: 0,
                }}
              >
                {title}
              </T>
            </Animated.View>
            {headerActions}
          </View>
          {subtitle && (
            <T muted size={13} style={{ marginTop: 8 }}>
              {subtitle}
            </T>
          )}
          {headerChildren}
        </View>
        <View aria-hidden={collapsed} accessibilityElementsHidden={collapsed}>
          {tabs}
        </View>
        {children}
      </KeyboardAwareScrollView>
      <Animated.View
        ref={sticky}
        onLayout={(e) => {
          setStickyHeight(e.nativeEvent.layout.height)
          sticky.current?.measureInWindow((_x, y) => setStickyTop(y - background.top))
        }}
        pointerEvents={collapsed ? "auto" : "none"}
        aria-hidden={!collapsed}
        accessibilityElementsHidden={!collapsed}
        importantForAccessibility={collapsed ? "auto" : "no-hide-descendants"}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          opacity: collapsed ? 1 : 0,
          zIndex: 3,
        }}
      >
        <View
          style={{ overflow: "hidden", backgroundColor: pane.surface ? colors.surface : undefined }}
        >
          {!pane.surface && (
            <LinearGradient
              pointerEvents="none"
              colors={colors.canvasGradient}
              locations={[0, 0.33, 0.67, 1]}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: -stickyTop,
                height: background.height,
              }}
            />
          )}
          <View style={{ width: "100%", maxWidth: contentWidth, alignSelf: "center" }}>
            <View
              style={{
                minHeight: 56,
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: back ? 12 : 24,
              }}
            >
              {back && <IconButton name="faChevronLeft" label={backLabel} onPress={back} />}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${title.replace(/\n/g, " ")}. Scroll to top`}
                style={{ flex: 1, paddingVertical: 12 }}
                onPress={() => {
                  onScrollBeginDrag?.()
                  scroll.current?.scrollTo({ y: 0, animated: true })
                }}
              >
                <T lines={1} size={17} weight="semibold">
                  {title.replace(/\n/g, " ")}
                </T>
              </Pressable>
              {headerActions}
            </View>
            {tabs}
          </View>
        </View>
      </Animated.View>
    </View>
  )
}
export function Sheet({
  title,
  close,
  children,
}: PropsWithChildren<{ title: string; close: () => void }>) {
  const { colors } = useCompanion()
  const insets = useSafeAreaInsets()
  const layout = useAdaptive()
  return (
    <Modal transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <Pressable
          accessibilityLabel="Close sheet"
          onPress={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: "#10131E70" }]}
        />
        <View
          accessibilityViewIsModal
          style={[
            {
              marginTop: "auto",
              marginBottom: layout.rail ? "auto" : 0,
              alignSelf: "center",
              width: layout.constrained ? Math.min(layout.width, 560) : "100%",
              maxWidth: 560,
              ...(layout.constrained
                ? {
                    position: "absolute",
                    left: (layout.x ?? 0) + Math.max(0, (layout.width - 560) / 2),
                    top: layout.y ?? 0,
                    maxHeight: layout.height,
                  }
                : {}),
              borderRadius: layout.rail ? 12 : 0,
              maxHeight: "90%",
              flexShrink: 1,
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, 16),
              borderTopLeftRadius: 12,
              borderTopRightRadius: 12,
              borderCurve: "continuous",
              overflow: "hidden",
            },
            Platform.OS === "web" ? ({ cornerShape: "superellipse(1.5)" } as ViewStyle) : {},
          ]}
        >
          <View
            style={{
              paddingHorizontal: 24,
              paddingTop: 8,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <T size={22} weight="medium" style={{ flex: 1 }}>
              {title}
            </T>
            <IconButton name="faXmark" label="Close" onPress={close} />
          </View>
          <KeyboardAwareScrollView
            style={{ flexGrow: 0, flexShrink: 1 }}
            bottomOffset={20}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{
              paddingHorizontal: 24,
              paddingTop: 8,
              paddingBottom: 16,
              gap: 16,
            }}
          >
            {children}
          </KeyboardAwareScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
export function Background({ children }: PropsWithChildren) {
  const { colors } = useCompanion()
  const root = useRef<View>(null)
  const [frame, setFrame] = useState({ height: 0, top: 0 })
  return (
    <View
      ref={root}
      onLayout={(e) => {
        const height = e.nativeEvent.layout.height
        root.current?.measureInWindow((_x, top) => {
          setFrame((previous) =>
            previous.height === height && previous.top === top ? previous : { height, top },
          )
        })
      }}
      style={{
        flex: 1,
        width: "100%",
        alignSelf: "center",
      }}
    >
      <LinearGradient
        colors={colors.canvasGradient}
        locations={[0, 0.33, 0.67, 1]}
        style={StyleSheet.absoluteFill}
      />
      <BackgroundFrame.Provider value={frame}>{children}</BackgroundFrame.Provider>
    </View>
  )
}
export function useKeyboard() {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", () => setShown(true))
    const b = Keyboard.addListener("keyboardDidHide", () => setShown(false))
    return () => {
      a.remove()
      b.remove()
    }
  }, [])
  return shown
}
export const s = StyleSheet.create({
  action: {
    alignItems: "center",
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 16,
  },
  between: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  gap: { gap: 12 },
  pad: { paddingHorizontal: 20 },
  row: { alignItems: "center", flexDirection: "row", gap: 10 },
  section: { gap: 12, marginTop: 24 },
})
