const { withPodfile } = require("@expo/config-plugins")

module.exports = (config) =>
  withPodfile(config, (config) => {
    const marker = "# Sarvathra: align older resource-bundle targets with the current Xcode SDK."
    if (!config.modResults.contents.includes(marker)) {
      const anchor = /\n  end\nend\s*$/
      if (!anchor.test(config.modResults.contents))
        throw new Error("Podfile post_install anchor changed")
      config.modResults.contents = config.modResults.contents.replace(
        anchor,
        `
    ${marker}
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |configuration|
        current = configuration.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        if current && Gem::Version.new(current) < Gem::Version.new('16.0')
          configuration.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
        end
      end
    end
  end
end
`,
      )
    }
    return config
  })
