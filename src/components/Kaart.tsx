import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { Circle as KaartCirkel, MapStyleElement, Marker, Polyline, Region } from 'react-native-maps';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { plank } from '@/theme';
import { afstandInMeters, KAART_LAND, KaartProps, KaartRand, Punt, rondom } from './KaartOnderdelen';
import { T } from './plank';

export { VONDELPARK } from './KaartOnderdelen';
export type { Gebied, KaartProps, Punt } from './KaartOnderdelen';

// De kaart op het Locatie-scherm (react-native-maps): Apple Maps op de iPhone, Google Maps op Android.
// In de browser staat er een eenvoudigere kaart, zie Kaart.web.tsx.
//
// De kaart tekent alleen wat hij krijgt. Waar het kind is (useLocatie, met expo-location) en welke
// route het loopt, zoekt het Locatie-scherm uit en geeft het mee als `positie`, `bestemming` en `route`.

const RADIUS = 24;

/** Hoe lang het meeschuiven en inzoomen duurt, in milliseconden. */
const SCHUIF = 500;

/** De kaart in een afgeronde kaart, met de plaatsnaam en de terugzetknop eroverheen. */
export function Kaart({ gebied, plaats, positie, nauwkeurigheid, bestemming, route, className = '' }: KaartProps) {
  const map = useRef<MapView>(null);
  const pLat = positie?.latitude;
  const pLon = positie?.longitude;
  // Alleen de coördinaten, en een nieuw object alleen als die veranderen.
  const hier = useMemo(() => (pLat === undefined || pLon === undefined ? undefined : { latitude: pLat, longitude: pLon }), [pLat, pLon]);

  // Of de kaart met de positie meeschuift. Dat stopt als je de kaart zelf ergens anders heen schuift;
  // de knop rechtsonder zet het weer aan.
  const volgen = useRef(true);
  // Tot wanneer (Date.now()) de app de kaart zelf beweegt. Beweegt hij daarna, dan is dat een vinger.
  const zelfTot = useRef(0);
  // Of er nu een vinger aan de kaart schuift. Dan schuift de kaart niet mee, anders vecht hij met de vinger.
  const vinger = useRef(false);

  const beweeg = (duur: number, doe: (kaart: MapView) => void) => {
    if (!map.current) return;
    zelfTot.current = Date.now() + duur + 300;
    doe(map.current);
  };

  // Een nieuw gebied: erheen schuiven. Bij de eerste weergave staat de kaart er al (initialRegion).
  const eerste = useRef(true);
  const { latitude, longitude, latitudeDelta, longitudeDelta } = gebied;
  useEffect(() => {
    if (eerste.current) {
      eerste.current = false;
      return;
    }
    beweeg(400, (k) => k.animateToRegion({ latitude, longitude, latitudeDelta, longitudeDelta }, 400));
  }, [latitude, longitude, latitudeDelta, longitudeDelta]);

  // Een nieuwe positie. De eerste keer zoomt de kaart erop in, daarna schuift hij mee (met dezelfde zoom).
  const gevonden = useRef(hier !== undefined);
  useEffect(() => {
    if (!hier) return;
    if (!gevonden.current) {
      gevonden.current = true;
      volgen.current = true;
      beweeg(SCHUIF, (k) => k.animateToRegion(rondom(hier), SCHUIF));
    } else if (volgen.current && !vinger.current) {
      beweeg(SCHUIF, (k) => k.animateCamera({ center: hier }, { duration: SCHUIF }));
    }
  }, [hier]);

  // Een nieuwe route: inzoomen tot hij er helemaal op past, met ruimte voor de plaatsnaam onderaan.
  useEffect(() => {
    if (!route || route.length < 2) return;
    volgen.current = false;
    beweeg(800, (k) => k.fitToCoordinates(route, { edgePadding: { top: 48, right: 48, bottom: 88, left: 48 }, animated: true }));
  }, [route]);

  const opBeweging = () => {
    if (Date.now() > zelfTot.current) vinger.current = true;
  };

  const naBeweging = (r: Region) => {
    if (!vinger.current) return;
    vinger.current = false;
    // Ver van de stip af geschoven: dan wil je ergens anders kijken. In- en uitzoomen mag gewoon.
    if (hier && afstandInMeters(r, hier) > r.latitudeDelta * 111_320 * 0.2) volgen.current = false;
  };

  const terug = () => {
    volgen.current = true;
    vinger.current = false;
    beweeg(SCHUIF, (k) => k.animateToRegion(hier ? rondom(hier) : gebied, SCHUIF));
  };

  return (
    <View className={`overflow-hidden rounded-3xl ${className}`} style={{ backgroundColor: KAART_LAND }}>
      <MapView
        ref={map}
        accessibilityLabel={plaats ? `Kaart van ${plaats}` : 'Kaart'}
        style={StyleSheet.absoluteFill}
        initialRegion={hier ? rondom(hier) : gebied}
        onRegionChange={opBeweging}
        onRegionChangeComplete={naBeweging}
        // Op de iPhone is de stip die van Apple Maps zelf, in het oranje van de app (zie JeBentHier).
        // Pas aanzetten als er toestemming is, anders vraagt de kaart die zelf.
        showsUserLocation={Platform.OS === 'ios' && !!hier}
        userLocationAnnotationTitle="Je bent hier"
        userLocationCalloutEnabled
        tintColor={plank.accent}
        showsMyLocationButton={false}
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
        {Platform.OS === 'android' && hier && !!nauwkeurigheid && nauwkeurigheid > 0 && (
          // Binnen deze cirkel ben je echt. Hoe kleiner, hoe preciezer. Op de iPhone tekent Apple Maps die zelf.
          <KaartCirkel
            center={hier}
            radius={nauwkeurigheid}
            fillColor="rgba(202, 121, 67, 0.12)"
            strokeColor="rgba(202, 121, 67, 0.45)"
            strokeWidth={1}
          />
        )}
        {Platform.OS === 'android' && hier && <JeBentHier punt={hier} />}
      </MapView>
      {Platform.OS === 'android' && <Hoeken />}
      <KaartRand plaats={plaats} knopLabel={hier ? 'Naar je eigen plek' : 'Kaart terugzetten'} onKnop={terug} />
    </View>
  );
}

/**
 * Stip waar het kind is, met 'Je bent hier' eronder. Alleen op Android.
 *
 * Op de iPhone kan een marker met eigen inhoud niet precies op een plek blijven staan: react-native-maps
 * schuift hem bij elke nieuwe grootte zo dat de onderkant op de plek staat (AIRMapMarker reactSetFrame),
 * en Apple Maps zet bij zoomen juist het midden erop. De stip springt dan heen en weer, uitgezoomd
 * zelfs kilometers. Daarom gebruikt de iPhone de stip van Apple Maps zelf (showsUserLocation).
 */
function JeBentHier({ punt }: { punt: Punt }) {
  const volgen = useVolgen();
  return (
    // Het midden van de stip staat in het midden van de marker, met anchor 0.5/0.5 op de plek. Daarom
    // staat er boven de stip een lege ruimte, even hoog als wat eronder staat: 30 leeg + 30 stip + 4 +
    // 26 label = 90, met het midden van de stip op 45.
    <Marker coordinate={punt} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={volgen} accessibilityLabel="Je bent hier">
      <View className="h-[90px] items-center">
        <View className="h-[30px]" />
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
    // Net als bij de stip: het puntje (op 41) staat in het midden van de marker, want Apple Maps
    // negeert `anchor`. De onderste helft van de tekening blijft leeg. Let op: op de iPhone kan deze
    // speld bij zoomen verspringen, net als een eigen stip (zie JeBentHier). Test dat als de
    // bestemming gebruikt gaat worden.
    <Marker coordinate={punt} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={volgen} accessibilityLabel="Bestemming">
      <Svg width={36} height={82} viewBox="0 0 36 82">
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
