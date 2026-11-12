import { Canvas, useLoader } from '@react-three/fiber/native';
import { useAssets } from 'expo-asset';
import { Suspense } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { T } from '@/components/plank';
import { plank } from '@/theme';

function FoxModel({ uri }: { uri: string }) {
  const { scene } = useLoader(GLTFLoader, uri);

  return <primitive object={scene} position={[-0.1, -0.98, 0.44]} />;
}

export default function Schatten() {
  const [assets, error] = useAssets([require('../../../../../assets/models/foxpacked.glb')]);
  const modelUri = assets?.[0]?.localUri ?? assets?.[0]?.uri;

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <View className="flex-1 px-6 pt-3 pb-5">
        <View className="gap-1">
          <T size={28} weight="extra" color={plank.title}>
            Jouw schat
          </T>
          <T size={15} color={plank.textSoft}>
            Bekijk de vos in 3D.
          </T>
        </View>

        <View className="mt-5 flex-1 overflow-hidden rounded-[32px] bg-plank-cardSoft">
          {error ? (
            <View className="flex-1 items-center justify-center p-6">
              <T size={16} color={plank.title} center>
                Het model kon niet worden geladen: {error.message}
              </T>
            </View>
          ) : !modelUri ? (
            <View className="flex-1 items-center justify-center">
              <T size={16} color={plank.textSoft}>
                De vos wordt geladen...
              </T>
            </View>
          ) : (
            <Canvas camera={{ position: [0, 0, 4], fov: 40 }} style={{ flex: 1 }}>
              <color attach="background" args={[plank.cardSoft]} />
              <ambientLight intensity={1.5} />
              <directionalLight position={[3, 5, 4]} intensity={2} />
              <Suspense fallback={null}>
                <FoxModel uri={modelUri} />
              </Suspense>
            </Canvas>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}