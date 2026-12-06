Pod::Spec.new do |s|
  s.name = 'SarvathraRecorder'
  s.version = '0.1.0'
  s.summary = 'Sarvathra native recorder transport'
  s.description = 'CoreBluetooth, protocol authentication and protected audio storage.'
  s.author = 'Sarvathra'
  s.homepage = 'https://sarvathra.local'
  s.license = { :type => 'Private' }
  s.platforms = { :ios => '16.0' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.swift_version = '5.9'
end
