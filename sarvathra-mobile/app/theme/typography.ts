/** Bundled Vercel Geist fonts. No runtime font downloads. */
export const customFontsToLoad = {
  GeistLight: require("../../assets/fonts/Geist-Light.ttf"),
  GeistRegular: require("../../assets/fonts/Geist-Regular.ttf"),
  GeistMedium: require("../../assets/fonts/Geist-Medium.ttf"),
  GeistSemiBold: require("../../assets/fonts/Geist-SemiBold.ttf"),
  GeistBold: require("../../assets/fonts/Geist-Bold.ttf"),
  GeistMonoRegular: require("../../assets/fonts/GeistMono-Regular.ttf"),
}

const geist = {
  light: "GeistLight",
  normal: "GeistRegular",
  medium: "GeistMedium",
  semiBold: "GeistSemiBold",
  bold: "GeistBold",
}
const geistMono = { normal: "GeistMonoRegular" }

export const typography = {
  fonts: { geist, geistMono },
  primary: geist,
  secondary: geist,
  code: geistMono,
}
