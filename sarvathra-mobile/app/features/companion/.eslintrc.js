module.exports = {
  rules: {
    // Visual layout is colocated; dynamic colors come from the companion theme.
    "react-native/no-inline-styles": "off",
    "react-native/no-color-literals": "off",
  },
  overrides: [{ files: ["ui.tsx"], rules: { "react-native/no-unused-styles": "off" } }],
}
