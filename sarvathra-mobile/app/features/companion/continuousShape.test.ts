import { continuousRect } from "./continuousShape"

test("corners have zero endpoint curvature and horizontal/vertical edge tangents", () => {
  // First corner begins at (width-radius, 0). Evaluate the cubic's first and
  // second derivatives at both ends: zero cross product means zero curvature.
  const path = continuousRect(200, 44, 22)
  const corner = path.match(/C ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)!
  const [x1, y1, x2, y2, x3, y3] = corner.slice(1).map(Number)
  const points = [
    [178, 0],
    [x1, y1],
    [x2, y2],
    [x3, y3],
  ]
  const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1]]
  const edges = [sub(points[1], points[0]), sub(points[2], points[1]), sub(points[3], points[2])]
  for (const [velocity, acceleration] of [
    [edges[0], sub(edges[1], edges[0])],
    [edges[2], sub(edges[2], edges[1])],
  ]) {
    expect(Math.hypot(...velocity)).toBeGreaterThan(0)
    expect(velocity[0] * acceleration[1] - velocity[1] * acceleration[0]).toBe(0)
  }
  expect(edges[0][1]).toBe(0)
  expect(edges[2][0]).toBe(0)
})

test("oversize radii clamp to bounds and invalid layouts do not generate NaN paths", () => {
  expect(continuousRect(60, 26, 100)).toBe(continuousRect(60, 26, 13))
  expect(continuousRect(0, 44, 12)).toBe("")
  expect(continuousRect(NaN, 44, 12)).toBe("")
  expect(continuousRect(80, 44, 0)).toBe("M 0 0 H 80 V 44 H 0 Z")
  expect(continuousRect(80, 44, 12, 0.5)).toContain("M 12 0.5")
})
