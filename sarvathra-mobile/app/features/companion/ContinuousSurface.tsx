import { PropsWithChildren, useState } from "react"
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native"
import Svg, { Path } from "react-native-svg"

import { continuousRect } from "./continuousShape"

/** Shared vector outline: identical G2 joins on iOS, Android and web.
 * Content stays in a regular accessible View, with no SVG hit targets or mask.
 */
export function ContinuousSurface({
  children,
  fill,
  stroke,
  radius = 16,
  style,
  testID,
}: PropsWithChildren<{
  fill: string
  stroke?: string
  radius?: number
  style?: StyleProp<ViewStyle>
  testID?: string
}>) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  return (
    <View
      testID={testID}
      style={style}
      onLayout={({ nativeEvent: { layout } }) => {
        setSize((old) =>
          old.width === layout.width && old.height === layout.height
            ? old
            : { width: layout.width, height: layout.height },
        )
      }}
    >
      {size.width > 0 && size.height > 0 && (
        <Svg
          pointerEvents="none"
          accessible={false}
          aria-hidden
          width={size.width}
          height={size.height}
          style={StyleSheet.absoluteFill}
        >
          <Path
            d={continuousRect(size.width, size.height, radius, stroke ? 0.5 : 0)}
            fill={fill}
            stroke={stroke}
            strokeWidth={stroke ? 1 : 0}
          />
        </Svg>
      )}
      {children}
    </View>
  )
}
