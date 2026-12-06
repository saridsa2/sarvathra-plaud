import { SvgXml } from "react-native-svg"

import { brandMarkSVG } from "./brandMarkData"

/** True vector paths; transparent both around and inside the mark. */
export function BrandMark({ size = 32, color }: { size?: number; color?: string }) {
  return (
    <SvgXml
      xml={
        color
          ? brandMarkSVG.replace(/fill="(?:rgb\([^)]+\)|url\(#[^)]+\))"/g, `fill="${color}"`)
          : brandMarkSVG
      }
      width={size}
      height={size}
      accessible={false}
    />
  )
}
