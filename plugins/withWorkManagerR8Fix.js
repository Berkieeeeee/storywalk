const fs = require('node:fs/promises');
const path = require('node:path');
const { createRunOncePlugin, withDangerousMod } = require('@expo/config-plugins');

const pkg = require('../package.json');
const MARKER = '# Keep WorkManager reflection constructors for R8 release builds.';
const RULES = `${MARKER}
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.InputMerger { <init>(); }`;

function withWorkManagerR8Fix(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const rulesPath = path.join(config.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      let contents = '';
      try {
        contents = await fs.readFile(rulesPath, 'utf8');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }

      if (!contents.includes(MARKER)) {
        const separator = contents.trim() ? '\n\n' : '';
        await fs.writeFile(rulesPath, `${contents.trimEnd()}${separator}${RULES}\n`);
      }
      return config;
    },
  ]);
}

module.exports = createRunOncePlugin(withWorkManagerR8Fix, pkg.name + '-workmanager-r8-fix', pkg.version);
