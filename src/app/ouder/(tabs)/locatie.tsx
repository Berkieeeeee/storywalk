import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Glyph } from '@/components/Glyph';
import { Kaart, Punt, VONDELPARK } from '@/components/Kaart';
import { ChildHeader } from '@/components/ouder';
import { PillButton, T } from '@/components/plank';
import { Adres, Locatie as Plek, useAdres, useLocatie } from '@/hooks/useLocatie';
import { plank } from '@/theme';

/**
 * Op pad: de kaart voor een wandeling samen met het kind. De kaart laat zien waar de telefoon nu is en
 * schuift mee als je loopt. Daaronder staan het adres, de coördinaten en hoe precies de plek is.
 *
 * Nog te doen: de route (zie README, Locatie). Geef de kaart dan ook `bestemming` en `route` mee.
 */
export default function Locatie() {
  const loc = useLocatie();
  const adres = useAdres(loc.locatie);
  const plaats = adres?.kort ?? (loc.locatie ? 'Je locatie' : undefined);

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-plank-paper">
      <View className="flex-1 gap-3.5 px-6 pt-3.5 pb-4">
        <ChildHeader title="Op pad" subtitle="Samen een nieuw avontuur tegemoet" size={28} />
        <Kaart
          gebied={VONDELPARK}
          plaats={plaats}
          positie={loc.locatie ?? undefined}
          nauwkeurigheid={loc.locatie?.nauwkeurigheid}
          className="min-h-[180px] flex-1"
        />
        {loc.locatie ? <HierBenJe plek={loc.locatie} adres={adres} geschat={loc.geschat} onInstellingen={loc.openInstellingen} /> : <Probleem {...loc} />}
      </View>
    </SafeAreaView>
  );
}

/** Het adres, de coördinaten, hoe precies en hoe vers de plek is. */
function HierBenJe({ plek, adres, geschat, onInstellingen }: { plek: Plek; adres: Adres | null; geschat: boolean; onInstellingen: () => void }) {
  const nu = useNu(5000);
  const precies = nauwkeurigheid(plek.nauwkeurigheid);

  return (
    <View className="gap-3 rounded-3xl bg-plank-card p-4">
      <View className="flex-row items-center gap-3">
        <View className="h-[42px] w-[42px] items-center justify-center rounded-full bg-plank-peach">
          <Glyph name="map-pin-22" />
        </View>
        <View className="flex-1 gap-0.5">
          <T size={17} weight="extra" color={plank.title} numberOfLines={1}>
            {adres?.regel1 ?? 'Hier ben je nu'}
          </T>
          {adres?.regel2 ? (
            <T size={13} numberOfLines={1}>
              {adres.regel2}
            </T>
          ) : null}
        </View>
      </View>

      <View className="flex-row gap-2">
        <Gegeven waarde={precies.waarde} uitleg={precies.uitleg} label={`Nauwkeurigheid ${precies.waarde}, ${precies.uitleg}`} />
        <Gegeven waarde={geleden(plek.tijd, nu)} uitleg="bijgewerkt" label={`Bijgewerkt ${geleden(plek.tijd, nu)}`} />
      </View>

      <View className="flex-row items-center justify-between gap-3">
        <T size={12} selectable className="flex-shrink" accessibilityLabel={`Coördinaten ${coordinaten(plek)}`}>
          {coordinaten(plek)}
        </T>
        <Pressable accessibilityRole="link" onPress={() => openInKaarten(plek)} hitSlop={8} className="active:opacity-70">
          <T size={13} weight="extra" color={plank.accent}>
            Open in Kaarten
          </T>
        </Pressable>
      </View>

      {geschat && (
        <View className="gap-1 rounded-2xl bg-plank-peach px-3.5 py-2.5">
          <T size={13} weight="bold" color={plank.textSoft}>
            Je ziet een geschatte plek, tot wel een paar kilometer ernaast. Zet 'Exacte locatie' aan voor StoryWalk.
          </T>
          {Platform.OS !== 'web' && (
            <Pressable accessibilityRole="button" onPress={onInstellingen} hitSlop={8} className="self-start active:opacity-70">
              <T size={13} weight="extra" color={plank.accent}>
                Naar de instellingen
              </T>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

function Gegeven({ waarde, uitleg, label }: { waarde: string; uitleg: string; label: string }) {
  return (
    <View accessible accessibilityLabel={label} className="flex-1 gap-px rounded-2xl bg-plank-paper px-3 py-2">
      <T size={15} weight="extra" numberOfLines={1}>
        {waarde}
      </T>
      <T size={12} numberOfLines={1}>
        {uitleg}
      </T>
    </View>
  );
}

/** Nog geen plek: zoeken, geen toestemming, locatie uit of een fout. Met een knop die het oplost. */
function Probleem({ status, magVragen, traag, opnieuw, openInstellingen, zetLocatieAan }: ReturnType<typeof useLocatie>) {
  const web = Platform.OS === 'web';
  let titel: string;
  let tekst: string;
  let knop: { label: string; onPress: () => void } | null = null;

  switch (status) {
    case 'geweigerd':
      titel = 'StoryWalk mag je locatie niet zien';
      if (web) {
        tekst = 'Sta locatie toe via het slotje links in de adresbalk, en probeer het opnieuw.';
        knop = { label: 'Opnieuw proberen', onPress: opnieuw };
      } else if (magVragen) {
        tekst = 'Dan kun je op de kaart zien waar je bent. Je locatie blijft op de telefoon.';
        knop = { label: 'Locatie toestaan', onPress: opnieuw };
      } else {
        tekst = "Zet in de instellingen Locatie aan voor StoryWalk, met 'Exacte locatie'. Daarna vraagt de app opnieuw je pincode.";
        knop = { label: 'Naar de instellingen', onPress: openInstellingen };
      }
      break;
    case 'uit':
      titel = 'Locatie staat uit';
      if (Platform.OS === 'android') {
        tekst = 'Zet locatie aan op je telefoon om te zien waar je bent.';
        knop = { label: 'Locatie aanzetten', onPress: zetLocatieAan };
      } else {
        tekst = 'Zet Locatievoorzieningen aan in Instellingen › Privacy en beveiliging. De kaart gaat dan vanzelf verder.';
      }
      break;
    case 'fout':
      titel = 'Je locatie lukt nu niet';
      tekst = 'Probeer het zo nog eens, het liefst buiten.';
      knop = { label: 'Opnieuw proberen', onPress: opnieuw };
      break;
    default:
      titel = 'Je locatie zoeken…';
      tekst = traag ? 'Dit duurt lang. Buiten, met wifi aan, vindt de telefoon je sneller.' : 'Even geduld, de telefoon zoekt waar je bent.';
  }

  return (
    <View className="gap-3 rounded-3xl bg-plank-card p-4" accessibilityLiveRegion="polite">
      <View className="flex-row items-center gap-3">
        <View className="h-[42px] w-[42px] items-center justify-center rounded-full bg-plank-peach">
          {status === 'zoeken' ? <ActivityIndicator color={plank.accent} /> : <Glyph name="map-pin-22" />}
        </View>
        <View className="flex-1 gap-0.5">
          <T size={17} weight="extra" color={plank.title}>
            {titel}
          </T>
          <T size={13}>{tekst}</T>
        </View>
      </View>
      {knop && <PillButton label={knop.label} onPress={knop.onPress} height={46} size={16} />}
    </View>
  );
}

/** De tijd nu, elke `ms` opnieuw, voor 'zojuist' en '20 sec geleden'. */
function useNu(ms: number) {
  const [nu, setNu] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNu(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return nu;
}

function nauwkeurigheid(meters: number | null): { waarde: string; uitleg: string } {
  if (meters === null) return { waarde: 'onbekend', uitleg: 'nauwkeurigheid' };
  const waarde = meters < 1000 ? `± ${Math.max(1, Math.round(meters))} m` : `± ${(meters / 1000).toFixed(1).replace('.', ',')} km`;
  const uitleg = meters <= 10 ? 'heel precies' : meters <= 30 ? 'precies' : meters <= 100 ? 'ongeveer' : 'grof';
  return { waarde, uitleg };
}

function geleden(tijd: number, nu: number) {
  const s = Math.max(0, Math.round((nu - tijd) / 1000));
  if (s < 10) return 'zojuist';
  if (s < 60) return `${s} sec geleden`;
  if (s < 3600) return `${Math.floor(s / 60)} min geleden`;
  const d = new Date(tijd);
  return `om ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Bijvoorbeeld '52,35840° N · 4,86830° O'. Vijf cijfers achter de komma is ongeveer op de meter. */
function coordinaten({ latitude, longitude }: Punt) {
  const graden = (n: number) => `${Math.abs(n).toFixed(5).replace('.', ',')}°`;
  return `${graden(latitude)} ${latitude >= 0 ? 'N' : 'Z'} · ${graden(longitude)} ${longitude >= 0 ? 'O' : 'W'}`;
}

/** Opent de plek in Apple Kaarten, Google Maps of (in de browser) OpenStreetMap. */
function openInKaarten({ latitude, longitude }: Punt) {
  const ll = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
  const url =
    Platform.OS === 'ios'
      ? `https://maps.apple.com/?ll=${ll}&q=${encodeURIComponent('Hier ben ik')}`
      : Platform.OS === 'android'
        ? `geo:${ll}?q=${ll}(${encodeURIComponent('Hier ben ik')})`
        : `https://www.openstreetmap.org/?mlat=${latitude.toFixed(6)}&mlon=${longitude.toFixed(6)}#map=18/${ll.replace(',', '/')}`;
  Linking.openURL(url).catch(() => {});
}
