import { Asset } from 'expo-asset';
import { Platform } from 'react-native';

// Tijdens het ontwikkelen komen de afbeeldingen van Metro op je computer. Valt die verbinding weg,
// dan laadt geen enkele afbeelding meer; de browser bewaart ze niet, omdat Metro er geen
// cache-instellingen bij stuurt. Daarom maakt de app bij het opstarten van elke afbeelding een kopie
// die geen verbinding nodig heeft:
// - op de telefoon een bestand (dat downloadt expo-asset al);
// - in de browser een kopie in het geheugen (een blob:-adres), die blijft tot je de pagina herlaadt.
// Image uit src/components/NativeWindImage.tsx toont die kopie in plaats van het adres van Metro.
//
// In een build voor TestFlight of de Play Store zitten de afbeeldingen in de app zelf. Daar is dit
// niet nodig en gebeurt het ook niet.

const kopieen = new Map<unknown, string>();

/** Laadt de afbeeldingen in en maakt er tijdens het ontwikkelen een kopie van. Mislukt een kopie, dan laadt die afbeelding gewoon van Metro. */
export async function maakLokaleKopieen(modules: readonly number[]): Promise<void> {
  if (!__DEV__) {
    await Asset.loadAsync([...modules]);
    return;
  }
  await Promise.all(
    modules.map(async (module) => {
      const uri = await kopie(module).catch(() => null);
      if (uri) kopieen.set(module, uri);
    }),
  );
}

async function kopie(module: number): Promise<string | null> {
  const asset = Asset.fromModule(module);
  if (Platform.OS === 'web') {
    const antwoord = await fetch(asset.uri);
    return antwoord.ok ? URL.createObjectURL(await antwoord.blob()) : null;
  }
  await asset.downloadAsync();
  return asset.localUri?.startsWith('file:') ? asset.localUri : null;
}

/** De kopie van een afbeelding als die er is, en anders de afbeelding zelf. */
export function lokaleBron<T>(source: T): T | { uri: string } {
  const uri = kopieen.get(source);
  return uri ? { uri } : source;
}
