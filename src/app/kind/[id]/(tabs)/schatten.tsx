import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber/native';
import { useAssets } from 'expo-asset';
import React, { Suspense, useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Box3, Mesh, MeshPhysicalMaterial, Vector3, type Material } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Image } from '@/components/NativeWindImage';
import { T } from '@/components/plank';
import { images, modelFiles } from '@/data/images';
import type { Reward } from '@/state/AppState';
import { useApp } from '@/state/AppState';
import { useChildId } from '@/state/ChildId';
import { plank } from '@/theme';

const foxPreview = require('../../../../../assets/images/pip.jpg');

const isModelAssetKey = (key: string): key is keyof typeof modelFiles => key in modelFiles;
const isImageAssetKey = (key: string): key is keyof typeof images => key in images;

type ModelCard = {
  id: string;
  title: string;
  description: string | null;
  pointsCost: number;
  modelAsset?: number;
  preview: number;
};

function cardForReward(reward: Reward): ModelCard {
  const modelKey = reward.modelAssetKey;
  const stickerKey = reward.stickerAssetKey;
  const modelAsset = modelKey && isModelAssetKey(modelKey) ? modelFiles[modelKey] : undefined;
  const preview = stickerKey && isImageAssetKey(stickerKey) ? images[stickerKey] : foxPreview;
  return {
    id: reward.id,
    title: reward.name,
    description: reward.description,
    pointsCost: reward.pointsCost,
    modelAsset,
    preview,
  };
}
const models: ModelCard[] = [
  { id: 'pip', title: 'Pip', modelAsset: modelFiles.vos, preview: foxPreview },
  { id: 'spookkat', title: 'Spookkat', modelAsset: modelFiles.spookkat },
  { id: 'mokka', title: 'Mokka', modelAsset: modelFiles.mokka },
];

type Orbit = {
  azimuth: number;
  polar: number;
};

function OrbitCamera({ orbit }: { orbit: { current: Orbit } }) {
  const { camera } = useThree();

  useFrame(() => {
    const radius = 4;
    const { azimuth, polar } = orbit.current;
    const horizontalRadius = radius * Math.sin(polar);

    camera.position.set(
      horizontalRadius * Math.sin(azimuth),
      radius * Math.cos(polar),
      horizontalRadius * Math.cos(azimuth),
    );
    camera.lookAt(0, 0, 0);
  });

  return null;
}

function FoxModel({ uri }: { uri: string }) {
  const { scene } = useLoader(GLTFLoader, uri);

  return <primitive object={scene} position={[-0.1, -0.98, 0.44]} />;
}

function FittedModel({ uri }: { uri: string }) {
  const { scene } = useLoader(GLTFLoader, uri);
  const { object, position, scale } = useMemo(() => {
    const object = scene.clone(true);
    object.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const makeCompatible = (material: Material): Material => {
        if (!(material instanceof MeshPhysicalMaterial) || material.transmission === 0) return material;
        const compatibleMaterial = material.clone();
        compatibleMaterial.transmission = 0;
        return compatibleMaterial;
      };
      node.material = Array.isArray(node.material)
        ? node.material.map(makeCompatible)
        : makeCompatible(node.material);
    });
    object.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(object);
    const size = bounds.getSize(new Vector3());
    const center = bounds.getCenter(new Vector3());
    const scale = 1.6 / Math.max(size.x, size.y, size.z, 0.001);

    return {
      object,
      position: [-center.x * scale, -center.y * scale, -center.z * scale] as [number, number, number],
      scale,
    };
  }, [scene]);

  return (
    <group position={position} scale={scale}>
      <primitive object={object} />
    </group>
  );
}

function onCanvasCreated({ gl }: { gl: { forceContextLoss: () => void } }) {
  if (Platform.OS !== 'web') {
    // Expo GL does not implement WEBGL_lose_context; R3F still disposes renderer resources.
    gl.forceContextLoss = () => {};
  }
}

function ModelThumbnail({ model }: { model: ModelCard }) {
  const [assets, error] = useAssets([model.modelAsset]);
  const modelUri = assets?.[0]?.localUri ?? assets?.[0]?.uri;

  return (
    <View pointerEvents="none" className="h-36 w-full overflow-hidden rounded-[16px] bg-plank-cardSoft">
      {model.preview ? (
        <Image source={model.preview} className="h-full w-full" contentFit="cover" />
      ) : error ? (
        <View className="flex-1 items-center justify-center p-2">
          <T size={12} color={plank.textSoft} center>
            Preview kon niet worden geladen.
          </T>
        </View>
      ) : !modelUri ? (
        <View className="flex-1 items-center justify-center">
          <T size={12} color={plank.textSoft}>
            Laden...
          </T>
        </View>
      ) : (
        <Canvas camera={{ position: [0, 0, 3.8], fov: 36 }} onCreated={onCanvasCreated} style={{ flex: 1 }}>
          <color attach="background" args={[plank.cardSoft]} />
          <ambientLight intensity={1.5} />
          <directionalLight position={[3, 5, 4]} intensity={2} />
          <Suspense fallback={null}>
            <FittedModel uri={modelUri} />
          </Suspense>
        </Canvas>
      )}
    </View>
  );
}

function FittedModel({ uri }: { uri: string }) {
  const { scene } = useLoader(GLTFLoader, uri);
  const { object, position, scale } = useMemo(() => {
    const object = scene.clone(true);
    object.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const makeCompatible = (material: Material): Material => {
        if (!(material instanceof MeshPhysicalMaterial) || material.transmission === 0) return material;
        const compatibleMaterial = material.clone();
        compatibleMaterial.transmission = 0;
        return compatibleMaterial;
      };
      node.material = Array.isArray(node.material)
        ? node.material.map(makeCompatible)
        : makeCompatible(node.material);
    });
    object.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(object);
    const size = bounds.getSize(new Vector3());
    const center = bounds.getCenter(new Vector3());
    const scale = 1.6 / Math.max(size.x, size.y, size.z, 0.001);

    return {
      object,
      position: [-center.x * scale, -center.y * scale, -center.z * scale] as [number, number, number],
      scale,
    };
  }, [scene]);

  return (
    <group position={position} scale={scale}>
      <primitive object={object} />
    </group>
  );
}

function onCanvasCreated({ gl }: { gl: { forceContextLoss: () => void } }) {
  if (Platform.OS !== 'web') {
    // Expo GL does not implement WEBGL_lose_context; R3F still disposes renderer resources.
    gl.forceContextLoss = () => {};
  }
}

function ModelThumbnail({ model }: { model: ModelCard }) {
  const [assets, error] = useAssets([model.modelAsset]);
  const modelUri = assets?.[0]?.localUri ?? assets?.[0]?.uri;

  return (
    <View pointerEvents="none" className="h-36 w-full overflow-hidden rounded-[16px] bg-plank-cardSoft">
      {model.preview ? (
        <Image source={model.preview} className="h-full w-full" contentFit="cover" />
      ) : error ? (
        <View className="flex-1 items-center justify-center p-2">
          <T size={12} color={plank.textSoft} center>
            Preview kon niet worden geladen.
          </T>
        </View>
      ) : !modelUri ? (
        <View className="flex-1 items-center justify-center">
          <T size={12} color={plank.textSoft}>
            Laden...
          </T>
        </View>
      ) : (
        <Canvas camera={{ position: [0, 0, 3.8], fov: 36 }} onCreated={onCanvasCreated} style={{ flex: 1 }}>
          <color attach="background" args={[plank.cardSoft]} />
          <ambientLight intensity={1.5} />
          <directionalLight position={[3, 5, 4]} intensity={2} />
          <Suspense fallback={null}>
            <FittedModel uri={modelUri} />
          </Suspense>
        </Canvas>
      )}
    </View>
  );
}

function ModelViewer({ model, onBack }: { model: ModelCard; onBack: () => void }) {
  const [assets, error] = useAssets(model.modelAsset === undefined ? [] : [model.modelAsset]);
  const modelUri = assets?.[0]?.localUri ?? assets?.[0]?.uri;
  const orbit = useRef<Orbit>({ azimuth: 0, polar: Math.PI / 2 });
  const dragStart = useRef<Orbit>({ azimuth: 0, polar: Math.PI / 2 });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 2 || Math.abs(gesture.dy) > 2,
        onPanResponderGrant: () => {
          dragStart.current = { ...orbit.current };
        },
        onPanResponderMove: (_, gesture) => {
          orbit.current.azimuth = dragStart.current.azimuth - gesture.dx * 0.01;
          orbit.current.polar = Math.max(
            0.35,
            Math.min(Math.PI - 0.35, dragStart.current.polar - gesture.dy * 0.01),
          );
        },
      }),
    [],
  );

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <View className="flex-1 px-6 pt-3 pb-5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Terug naar de beloningen"
          onPress={onBack}
          className="self-start rounded-full bg-plank-cardSoft px-4 py-2"
        >
          <T size={14} weight="extra" color={plank.title}>
            Terug naar beloningen
          </T>
        </Pressable>

        <View className="mt-4 gap-1">
          <T size={28} weight="extra" color={plank.title}>
            {model.title}
          </T>
          {model.description ? <T size={15} color={plank.textSoft}>{model.description}</T> : null}
          {model.modelAsset !== undefined && (
            <T size={15} color={plank.textSoft}>
              Sleep over het model om eromheen te kijken.
            </T>
          )}
        </View>

        <View {...panResponder.panHandlers} className="mt-5 flex-1 overflow-hidden rounded-[32px] bg-plank-cardSoft">
          {model.modelAsset === undefined ? (
            <View className="flex-1 items-center justify-center p-8">
              <Image source={model.preview} className="h-64 w-64 rounded-[32px]" contentFit="contain" />
            </View>
          ) : error ? (
            <View className="flex-1 items-center justify-center p-6">
              <T size={16} color={plank.title} center>
                Het model kon niet worden geladen: {error.message}
              </T>
            </View>
          ) : !modelUri ? (
            <View className="flex-1 items-center justify-center">
              <T size={16} color={plank.textSoft}>
                Het model wordt geladen...
              </T>
            </View>
          ) : (
            <Canvas camera={{ position: [0, 0, 4], fov: 40 }} onCreated={onCanvasCreated} style={{ flex: 1 }}>
              <color attach="background" args={[plank.cardSoft]} />
              <ambientLight intensity={1.5} />
              <directionalLight position={[3, 5, 4]} intensity={2} />
              <OrbitCamera orbit={orbit} />
              <Suspense fallback={null}>
                {model.id === 'pip' ? <FoxModel uri={modelUri} /> : <FittedModel uri={modelUri} />}
              </Suspense>
            </Canvas>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

function ModelGallery({
  rewards,
  points,
  unlockedRewards,
  canPurchase,
  busyReward,
  onSelect,
  onBuy,
}: {
  rewards: ModelCard[];
  points: number;
  unlockedRewards: string[];
  canPurchase: boolean;
  busyReward: string | null;
  onSelect: (model: ModelCard) => void;
  onBuy: (model: ModelCard) => void;
}) {
  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <View className="flex-1 px-6 pt-3">
        <View className="gap-1">
          <T size={28} weight="extra" color={plank.title}>
            Beloningen
          </T>
          <T size={15} color={plank.textSoft}>
            Je hebt {points} {points === 1 ? 'punt' : 'punten'}. Verdien 5 punten als je je dagdoel haalt.
          </T>
          {!canPurchase && (
            <T size={13} color={plank.accent}>
              Het beloningsprofiel van dit kind moet eerst aan het account gekoppeld worden.
            </T>
          )}
        </View>

        <ScrollView className="mt-5" contentContainerClassName="gap-3 pb-6">
          {rewards.length === 0 ? (
            <T size={15} color={plank.textSoft}>
              Er zijn nog geen beloningen beschikbaar.
            </T>
          ) : (
            <View className="flex-row flex-wrap justify-between gap-y-3">
              {rewards.map((model) => {
                const owned = unlockedRewards.includes(model.id);
                const affordable = points >= model.pointsCost;
                return (
                  <View key={model.id} className="w-[48%] overflow-hidden rounded-[24px] bg-plank-card p-3">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Bekijk ${model.title}`}
                      onPress={() => onSelect(model)}
                      className="active:opacity-80"
                    >
                      <Image source={model.preview} className="h-36 w-full rounded-[16px]" contentFit="cover" />
                      <View className="mt-3 gap-1">
                        <T size={17} weight="extra" color={plank.title}>
                          {model.title}
                        </T>
                        <T size={12} color={plank.textSoft}>
                          {model.description ?? 'Tik om de beloning te bekijken.'}
                        </T>
                      </View>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={owned ? `${model.title} is al ontgrendeld` : `Ontgrendel ${model.title} voor ${model.pointsCost} punten`}
                      disabled={owned || !affordable || !canPurchase || busyReward !== null}
                      onPress={() => onBuy(model)}
                      className={`mt-3 items-center rounded-full px-2 py-2.5 ${owned ? 'bg-plank-cardSoft' : 'bg-plank-accent'} disabled:opacity-50`}
                    >
                      <T size={13} weight="extra" color={owned ? plank.textSoft : plank.card}>
                        {owned
                          ? 'Ontgrendeld'
                          : !canPurchase
                            ? 'Nog niet beschikbaar'
                            : busyReward === model.id
                            ? 'Bezig…'
                            : affordable
                              ? `Ontgrendel · ${model.pointsCost} punten`
                              : `Nog ${model.pointsCost - points} punten`}
                      </T>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

export default function Schatten() {
  const childId = useChildId();
  const { getChild, state, buyReward } = useApp();
  const child = getChild(childId);
  const [selectedModel, setSelectedModel] = useState<ModelCard | null>(null);
  const [busyReward, setBusyReward] = useState<string | null>(null);

  if (selectedModel) {
    return <ModelViewer model={selectedModel} onBack={() => setSelectedModel(null)} />;
  }

  if (!child) return null;

  const models = state.rewards.map(cardForReward);
  const buy = async (model: ModelCard) => {
    setBusyReward(model.id);
    try {
      const purchased = await buyReward(child.id, model.id);
      if (!purchased) {
        Alert.alert('Niet genoeg punten', 'Haal je dagdoel om punten te verdienen of kies een beloning die minder punten kost.');
      }
    } catch (error) {
      Alert.alert('Beloning niet ontgrendeld', error instanceof Error ? error.message : 'Probeer het opnieuw wanneer je verbinding hebt.');
    } finally {
      setBusyReward(null);
    }
  };

  return (
    <ModelGallery
      rewards={models}
      points={child.points}
      unlockedRewards={child.unlockedRewards}
      canPurchase={!!child.rewardChildId}
      busyReward={busyReward}
      onSelect={setSelectedModel}
      onBuy={(model) => void buy(model)}
    />
  );
}
