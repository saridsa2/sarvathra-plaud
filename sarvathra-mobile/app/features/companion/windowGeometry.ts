export interface WindowFeature {
  x: number
  y: number
  width: number
  height: number
  vertical: boolean
  separating: boolean
  occluding: boolean
  halfOpened: boolean
}
export interface WindowFrame {
  x: number
  y: number
  width: number
  height: number
}

/** Keep content inside a usable panel when the OS reports a physical separation.
 * Flat, continuous displays retain the entire window. Coordinates are Android dp.
 */
export function usableFrame(frame: WindowFrame, features: WindowFeature[]): WindowFrame {
  let result = frame
  for (const fold of features) {
    if (!fold.separating && !fold.occluding) continue
    if (![fold.x, fold.y, fold.width, fold.height].every(Number.isFinite)) continue
    if (fold.vertical) {
      if (
        fold.x <= result.x ||
        fold.x >= result.x + result.width ||
        fold.y > result.y ||
        fold.y + fold.height < result.y + result.height
      )
        continue
      const left = fold.x - result.x
      const right = result.x + result.width - fold.x - fold.width
      result =
        right > left
          ? { ...result, x: fold.x + fold.width, width: Math.max(0, right) }
          : { ...result, width: left }
    } else {
      if (
        fold.y <= result.y ||
        fold.y >= result.y + result.height ||
        fold.x > result.x ||
        fold.x + fold.width < result.x + result.width
      )
        continue
      const top = fold.y - result.y
      const bottom = result.y + result.height - fold.y - fold.height
      result =
        bottom > top
          ? { ...result, y: fold.y + fold.height, height: Math.max(0, bottom) }
          : { ...result, height: top }
    }
  }
  return result
}
