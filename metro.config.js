const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');
const path = require('path');

const config = getDefaultConfig(__dirname);

config.resolver.sourceExts.push('js', 'jsx', 'json', 'ts', 'tsx', 'cjs', 'mjs');
config.resolver.assetExts.push('glb', 'gltf', 'png', 'jpg');

// De database (expo-sqlite) draait in de browser als WebAssembly. De headers die de documentatie van
// expo-sqlite noemt (Cross-Origin-Embedder-Policy en -Opener-Policy), zijn alleen nodig voor de
// synchrone functies; de app gebruikt alleen de asynchrone (src/db/local.ts).
config.resolver.assetExts.push('wasm');
const threeEsm = path.resolve(__dirname, 'node_modules/three/build/three.module.js');
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') {
    return context.resolveRequest(context, threeEsm, platform);
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = withNativeWind(config, {
  input: './global.css',
});
