const {
  AndroidConfig,
  createRunOncePlugin,
  withAndroidManifest,
} = require('@expo/config-plugins');

const pkg = require('../package.json');
const SERVICE_NAME = 'expo.modules.storywalkstepcounter.StepTrackingService';

function withStepCounter(config) {
  config = AndroidConfig.Permissions.withPermissions(config, [
    'android.permission.ACTIVITY_RECOGNITION',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_HEALTH',
    // Houdt de processor even wakker na een stap, zodat het luisterboek met het scherm uit kan hervatten.
    'android.permission.WAKE_LOCK',
  ]);

  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    application.service ??= [];

    const service = application.service.find((entry) => entry.$?.['android:name'] === SERVICE_NAME);
    const definition = {
      $: {
        'android:name': SERVICE_NAME,
        'android:exported': 'false',
        'android:foregroundServiceType': 'health',
      },
    };

    if (service) {
      service.$ = { ...service.$, ...definition.$ };
    } else {
      application.service.push(definition);
    }

    return config;
  });
}

module.exports = createRunOncePlugin(withStepCounter, pkg.name, pkg.version);
