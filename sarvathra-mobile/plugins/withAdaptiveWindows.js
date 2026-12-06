const { withAndroidManifest } = require("@expo/config-plugins")

module.exports = function withAdaptiveWindows(config) {
  return withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0]
    const activity = app?.activity?.find((item) => item.$["android:name"] === ".MainActivity")
    if (!activity) throw new Error("MainActivity missing while configuring adaptive windows")
    activity.$["android:resizeableActivity"] = "true"
    activity.$["android:screenOrientation"] = "unspecified"
    const changes = new Set((activity.$["android:configChanges"] || "").split("|").filter(Boolean))
    for (const name of [
      "orientation",
      "screenSize",
      "smallestScreenSize",
      "screenLayout",
      "density",
    ])
      changes.add(name)
    activity.$["android:configChanges"] = [...changes].join("|")
    return mod
  })
}
