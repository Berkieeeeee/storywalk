import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline, Region } from 'react-native-maps';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { plank } from '@/theme';
import { afstandInMeters, KAART_LAND, KaartProps, KaartRand, rondom, type Punt } from './KaartOnderdelen';

export { VONDELPARK } from './KaartOnderdelen';
export type { Gebied, KaartProps, Punt } from './KaartOnderdelen';

// De kaart op het Locatie-scherm op de iPhone: Apple Maps, met react-native-maps. Android heeft een
// eigen kaart zonder Google Maps (Kaart.android.tsx), en de browser ook (Kaart.web.tsx).
//
// De kaart tekent alleen wat hij krijgt. Waar het kind is (useLocatie, met expo-location) en welke
// route het loopt, zoekt het Locatie-scherm uit en geeft het mee als `positie`, `bestemming` en `route`.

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
        // De stip (met de cirkel van hoe precies) is die van Apple Maps zelf, in het oranje van de app. Een
        // marker met eigen inhoud blijft niet precies op een plek: react-native-maps schuift hem bij elke
        // nieuwe grootte zo dat de onderkant op de plek staat (AIRMapMarker reactSetFrame), en Apple Maps
        // zet bij zoomen juist het midden erop. Hij springt dan heen en weer, uitgezoomd zelfs kilometers.
        // Pas aanzetten als er toestemming is, anders vraagt de kaart die zelf.
        showsUserLocation={!!hier}
        userLocationAnnotationTitle="Je bent hier"
        userLocationCalloutEnabled
        tintColor={plank.accent}
        // Apple Maps kent geen eigen kleuren; mutedStandard is de rustigste stijl.
        mapType="mutedStandard"
        showsPointsOfInterests={false}
        showsBuildings={false}
        showsIndoors={false}
        showsCompass={false}
        rotateEnabled={false}
        pitchEnabled={false}
        moveOnMarkerPress={false}
        loadingEnabled
        loadingBackgroundColor={KAART_LAND}
        loadingIndicatorColor={plank.accent}
      >
        {route && route.length > 1 && (
          <Polyline coordinates={route} strokeColor={plank.accent} strokeWidth={5} lineCap="round" lineJoin="round" />
        )}
        {bestemming && <Bestemming punt={bestemming} />}
      </MapView>
      <KaartRand plaats={plaats} knopLabel={hier ? 'Naar je eigen plek' : 'Kaart terugzetten'} onKnop={terug} />
    </View>
  );
}

/** Oranje speld waar de wandeling heen gaat. Het puntje onderaan staat op de plek. */
function Bestemming({ punt }: { punt: Punt }) {
  return (
    // Het puntje (op 41) staat in het midden van de marker, want Apple Maps negeert `anchor`. De
    // onderste helft van de tekening blijft leeg. Let op: deze speld kan bij zoomen verspringen, net als
    // een eigen stip zou doen (zie showsUserLocation). Test dat als de bestemming gebruikt gaat worden.
    <Marker coordinate={punt} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel="Bestemming">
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

