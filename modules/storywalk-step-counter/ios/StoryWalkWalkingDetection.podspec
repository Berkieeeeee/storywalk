Pod::Spec.new do |s|
  s.name           = 'StoryWalkWalkingDetection'
  s.version        = '1.0.0'
  s.summary        = 'Native walking and step detection for StoryWalk'
  s.description    = 'Core Motion walking-state and step-count events for StoryWalk.'
  s.license        = { :type => 'MIT' }
  s.author         = 'StoryWalk'
  s.homepage       = 'https://github.com/Berkieeeeee/storywalk'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://github.com/Berkieeeeee/storywalk.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CoreMotion'
  s.source_files = '**/*.{h,m,mm,swift}'
end
