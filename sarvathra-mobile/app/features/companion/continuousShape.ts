/** A symmetric cubic corner with zero curvature at each straight-edge join.
 * Both controls meet at the rectangle's corner; endpoint tangents remain
 * nonzero and collinear with the adjoining edges. This is G2, not a circular arc.
 */
export function continuousRect(width: number, height: number, radius: number, inset = 0) {
  if (![width, height, radius, inset].every(Number.isFinite) || width <= 0 || height <= 0) return ""
  const i = Math.max(0, Math.min(inset, width / 2, height / 2))
  const l = i,
    t = i,
    r = width - i,
    b = height - i
  const c = Math.max(0, Math.min(radius - i, (r - l) / 2, (b - t) / 2))
  if (!c) return `M ${l} ${t} H ${r} V ${b} H ${l} Z`
  return `M ${l + c} ${t} H ${r - c} C ${r} ${t} ${r} ${t} ${r} ${t + c}
    V ${b - c} C ${r} ${b} ${r} ${b} ${r - c} ${b}
    H ${l + c} C ${l} ${b} ${l} ${b} ${l} ${b - c}
    V ${t + c} C ${l} ${t} ${l} ${t} ${l + c} ${t} Z`
}
