const fs = require('node:fs/promises');
const path = require('node:path');
const { createRunOncePlugin, withDangerousMod } = require('@expo/config-plugins');

const pkg = require('../package.json');
const MARKER = '# Keep reflection constructors for Expo GL and WorkManager under R8.';
const RULES = `${MARKER}
-keepclassmembers class expo.modules.gl.GLView {
  public <init>(android.content.Context, expo.modules.kotlin.AppContext);
}
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.InputMerger { <init>(); }`;
const GL_FLUSH_MARKER = '# Keep the Expo GL JNI callback name for R8.';
const GL_FLUSH_RULE = `${GL_FLUSH_MARKER}
-keepclassmembers class expo.modules.gl.GLContext {
  public void flush();
}`;

function withR8ReflectionFix(config) {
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

      const additions = [];
      if (!contents.includes(MARKER)) additions.push(RULES);
      if (!contents.includes(GL_FLUSH_MARKER)) additions.push(GL_FLUSH_RULE);
      if (additions.length > 0) {
        const separator = contents.trim() ? '\n\n' : '';
        await fs.writeFile(rulesPath, `${contents.trimEnd()}${separator}${additions.join('\n\n')}\n`);
      }
      return config;
    },
  ]);
}

module.exports = createRunOncePlugin(withR8ReflectionFix, pkg.name + '-r8-reflection-fix', pkg.version);
