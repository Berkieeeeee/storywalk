import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { MapStyleElement, Marker, Polyline } from 'react-native-maps';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { plank } from '@/theme';
import { KAART_LAND, KaartProps, KaartRand, Punt } from './KaartOnderdelen';
import { T } from './plank';

export { VONDELPARK } from './KaartOnderdelen';
export type { Gebied, KaartProps, Punt } from './KaartOnderdelen';

// De kaart op het Locatie-scherm (react-native-maps): Apple Maps op de iPhone, Google Maps op Android.
// In de browser staat er een eenvoudigere kaart, zie Kaart.web.tsx.
//
// De kaart tekent alleen wat hij krijgt. Waar het kind is (expo-location) en welke route het loopt,
// zoekt het Locatie-scherm uit en geeft het mee als `positie`, `bestemming` en `route`.

const RADIUS = 24;

/** De kaart in een afgeronde kaart, met de plaatsnaam en de terugzetknop eroverheen. */
export function Kaart({ gebied, plaats, positie, bestemming, route, className = '' }: KaartProps) {
  const map = useRef<MapView>(null);

  // Een nieuw gebied: erheen schuiven. Bij de eerste weergave staat de kaart er al (initialRegion).
  const eerste = useRef(true);
  const { latitude, longitude, latitudeDelta, longitudeDelta } = gebied;
  useEffect(() => {
    if (eerste.current) {
      eerste.current = false;
      return;
    }
    map.current?.animateToRegion({ latitude, longitude, latitudeDelta, longitudeDelta }, 400);
  }, [latitude, longitude, latitudeDelta, longitudeDelta]);

  // Een nieuwe route: inzoomen tot hij er helemaal op past, met ruimte voor de plaatsnaam onderaan.
  useEffect(() => {
    if (!route || route.length < 2) return;
    map.current?.fitToCoordinates(route, { edgePadding: { top: 48, right: 48, bottom: 88, left: 48 }, animated: true });
  }, [route]);

  const terug = () => {
    const midden = positie ?? gebied;
    map.current?.animateToRegion({ ...midden, latitudeDelta, longitudeDelta }, 400);
  };

  return (
    <View className={`overflow-hidden rounded-3xl ${className}`} style={{ backgroundColor: KAART_LAND }}>
      <MapView
        ref={map}
        accessibilityLabel={plaats ? `Kaart van ${plaats}` : 'Kaart'}
        style={StyleSheet.absoluteFill}
        initialRegion={gebied}
        // Android (Google Maps): de kleuren van het ontwerp. De iPhone (Apple Maps) kent geen eigen stijl;
        // mutedStandard is daar de rustigste.
        customMapStyle={STIJL}
        mapType={Platform.OS === 'ios' ? 'mutedStandard' : 'standard'}
        showsPointsOfInterests={false}
        showsBuildings={false}
        showsIndoors={false}
        showsCompass={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        moveOnMarkerPress={false}
        loadingEnabled
        loadingBackgroundColor={KAART_LAND}
        loadingIndicatorColor={plank.accent}
      >
        {route && route.length > 1 && (
          <Polyline coordinates={route} strokeColor={plank.accent} strokeWidth={5} lineCap="round" lineJoin="round" />
        )}
        {bestemming && <Bestemming punt={bestemming} />}
        {positie && <JeBentHier punt={positie} />}
      </MapView>
      {Platform.OS === 'android' && <Hoeken />}
      <KaartRand plaats={plaats} knopLabel={positie ? 'Naar je eigen plek' : 'Kaart terugzetten'} onKnop={terug} />
    </View>
  );
}

/** Stip waar het kind is, met 'Je bent hier' eronder. */
function JeBentHier({ punt }: { punt: Punt }) {
  const volgen = useVolgen();
  return (
    // De stip (30 hoog) staat bovenaan een marker van 30 + 4 + 26 = 60 hoog: het punt is 15/60 van boven.
    <Marker coordinate={punt} anchor={{ x: 0.5, y: 0.25 }} tracksViewChanges={volgen} accessibilityLabel="Je bent hier">
      <View className="h-[60px] items-center">
        <View className="h-[30px] w-[30px] items-center justify-center rounded-full" style={{ backgroundColor: 'rgba(202, 121, 67, 0.25)' }}>
          <View className="h-[14px] w-[14px] rounded-full border-2 border-white bg-plank-accent" />
        </View>
        <View className="mt-1 h-[26px] justify-center rounded-[10px] bg-plank-card px-3">
          <T size={12} weight="extra" color={plank.accent} leading={1.2}>
            Je bent hier
          </T>
        </View>
      </View>
    </Marker>
  );
}

/** Oranje speld waar de wandeling heen gaat. Het puntje onderaan staat op de plek. */
function Bestemming({ punt }: { punt: Punt }) {
  const volgen = useVolgen();
  return (
    <Marker coordinate={punt} anchor={{ x: 0.5, y: 1 }} tracksViewChanges={volgen} accessibilityLabel="Bestemming">
      <Svg width={36} height={42} viewBox="0 0 36 42">
        <Rect x={1} y={1} width={34} height={34} rx={12} fill={plank.accent} />
        <Path d="M12 33 L18 41 L24 33 Z" fill={plank.accent} />
        {/* Het map-pin-icoon (24 breed), verkleind tot 18 in het midden. */}
        <G transform="translate(9 9) scale(0.75)" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none">
          <Path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
          <Circle cx={12} cy={10} r={3} />
        </G>
      </Svg>
    </Marker>
  );
}

/**
 * Op Android maakt de marker van zijn inhoud een plaatje. Zolang `tracksViewChanges` aan staat,
 * gebeurt dat elk beeldje opnieuw, en dat kost batterij. Daarom gaat het uit zodra de inhoud getekend is.
 */
function useVolgen() {
  const [volgen, setVolgen] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setVolgen(false), 500);
    return () => clearTimeout(t);
  }, []);
  return volgen;
}

/**
 * Google Maps op Android trekt zich niet altijd iets aan van de afgeronde hoeken. Deze vier hoekjes
 * in de kleur van de achtergrond maken ze toch rond.
 */
function Hoeken() {
  const hoek = (positie: object, draai: string) => (
    <Svg width={RADIUS} height={RADIUS} pointerEvents="none" style={[{ position: 'absolute', transform: [{ rotate: draai }] }, positie]}>
      <Path d={`M0 0 H${RADIUS} A${RADIUS} ${RADIUS} 0 0 0 0 ${RADIUS} Z`} fill={plank.paper} />
    </Svg>
  );
  return (
    <>
      {hoek({ top: 0, left: 0 }, '0deg')}
      {hoek({ top: 0, right: 0 }, '90deg')}
      {hoek({ bottom: 0, right: 0 }, '180deg')}
      {hoek({ bottom: 0, left: 0 }, '270deg')}
    </>
  );
}

// Kaartstijl voor Google Maps, in de kleuren van het ontwerp: zacht groen land, crèmekleurige wegen,
// lichtblauw water en geen winkels of haltes. Parken houden hun naam.
const STIJL: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: KAART_LAND }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#6B6A55' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: plank.paper }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#D3E3C2' }] },
  { featureType: 'poi.park', elementType: 'labels.text', stylers: [{ visibility: 'on' }, { color: '#4F7D4B' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#DDE8CF' }] },
  { featureType: 'road', elementType: 'geometry.fill', stylers: [{ color: '#FBF8F0' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#E3DCCB' }] },
  { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#F6E7D2' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#BCDCE0' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#5E8C93' }] },
];
