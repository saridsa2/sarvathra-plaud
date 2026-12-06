/** Approved reference colors, ordered from the top to the bottom of each screen. */
export const paletteStops = [0, 0.33, 0.67, 1] as const
export const palettes = {
  india: {
    name: "India Sunrise",
    gradient: ["#72C3F1", "#8CD0F1", "#BCD9EA", "#FEE7C9"],
    surface: "#FFF0DD",
  },
  italy: {
    name: "Italy Midday",
    gradient: ["#7084D7", "#8291DA", "#A59EDC", "#FDC192"],
    surface: "#FFEADB",
  },
  sunlit: {
    name: "Sunlit",
    gradient: ["#F0FCDE", "#D6FCE3", "#A7EECB", "#95EDD8"],
    surface: "#E5FAF0",
  },
  reef: {
    name: "Coral Reef",
    gradient: ["#48EEFD", "#35E7FD", "#14C1EF", "#15BAF1"],
    surface: "#D8F7FF",
  },
} as const

export type PaletteName = keyof typeof palettes
export const defaultPalette: PaletteName = "india"
export const paletteInk = "#101B35"

// Italy requires full-strength ink for secondary copy over the darker periwinkle.
export const secondaryInk = (palette: PaletteName) => (palette === "italy" ? paletteInk : "#253650")
