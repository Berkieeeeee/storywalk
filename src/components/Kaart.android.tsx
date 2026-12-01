import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, TurboModuleRegistry, View } from 'react-native';
import type { WebView as WebViewType, WebViewMessageEvent, WebViewProps } from 'react-native-webview';
import Svg, { Path } from 'react-native-svg';
import { plank } from '@/theme';
import { Glyph } from './Glyph';
import { kaartHtml, KaartKleuren } from './kaartHtml';
import { KAART_LAND, KaartProps, KaartRand, rondom } from './KaartOnderdelen';
import { T } from './plank';

export { VONDELPARK } from './KaartOnderdelen';
export type { Gebied, KaartProps, Punt } from './KaartOnderdelen';

// De kaart op het Locatie-scherm op Android: een webpagina met MapLibre en de kaarten van OpenFreeMap
// (kaartHtml.ts) in een WebView. Gratis, zonder account of sleutel; Google Maps heeft op Android een
// API key met betaalaccount nodig. De kaart doet hetzelfde als die op de iPhone (Kaart.tsx).

/**
 * Een build van voor deze kaart heeft de WebView niet, en dan crasht react-native-webview al bij het
 * laden. Daarom wordt hij pas geladen als hij er is.
 */
const WebView: React.ComponentType<WebViewProps & React.RefAttributes<WebViewType>> | null = TurboModuleRegistry.get('RNCWebViewModule')
  ? require('react-native-webview').WebView
  : null;

/** De kleuren van het ontwerp: zacht groen land, crèmekleurige wegen en lichtblauw water. */
const KLEUREN: KaartKleuren = {
  land: KAART_LAND,
  park: '#D3E3C2',
  natuur: '#DDE8CF',
  water: '#BCDCE0',
  waterTekst: '#5E8C93',
  weg: '#FBF8F0',
  wegRand: '#E3DCCB',
  snelweg: '#F6E7D2',
  tekst: '#6B6A55',
  tekstRand: plank.paper,
  accent: plank.accent,
  kaartje: plank.card,
};

const RADIUS = 24;

/** De kaart in een afgeronde kaart, met de plaatsnaam en de terugzetknop eroverheen. */
export function Kaart({ gebied, plaats, positie, nauwkeurigheid, bestemming, route, className = '' }: KaartProps) {
  const web = useRef<WebViewType>(null);
  // Eén keer gemaakt: een nieuwe pagina laadt de hele kaart opnieuw.
  const [html] = useState(() => kaartHtml(KLEUREN, positie ? rondom(positie) : gebied));
  // Een nieuwe versie maakt de WebView opnieuw: na 'opnieuw laden', of als hij is vastgelopen.
  const [versie, setVersie] = useState(0);
  const [laadtNiet, setLaadtNiet] = useState(false);

  // Alles wat op de kaart moet, voor window.zet in de pagina.
  const staat = JSON.stringify({
    gebied: { latitude: gebied.latitude, longitude: gebied.longitude, latitudeDelta: gebied.latitudeDelta, longitudeDelta: gebied.longitudeDelta },
    positie: positie ? { latitude: positie.latitude, longitude: positie.longitude } : null,
    inzoom: positie ? rondom(positie) : null,
    nauwkeurigheid: nauwkeurigheid ?? null,
    bestemming: bestemming ? { latitude: bestemming.latitude, longitude: bestemming.longitude } : null,
    route: route && route.length > 1 ? route.map((p) => ({ latitude: p.latitude, longitude: p.longitude })) : null,
  });
  const laatste = useRef(staat);
  // Of de pagina klaar is voor window.zet, en wat hij als laatste kreeg.
  const klaar = useRef(false);
  const gestuurd = useRef('');

  const stuur = () => {
    if (!klaar.current || laatste.current === gestuurd.current) return;
    gestuurd.current = laatste.current;
    web.current?.injectJavaScript(`window.zet && window.zet(${laatste.current}); true;`);
  };

  useEffect(() => {
    laatste.current = staat;
    stuur();
  }, [staat]);

  const opBericht = (e: WebViewMessageEvent) => {
    let soort: unknown;
    try {
      soort = JSON.parse(e.nativeEvent.data).soort;
    } catch {
      return;
    }
    if (soort === 'klaar') {
      klaar.current = true;
      gestuurd.current = '';
      setLaadtNiet(false);
      stuur();
    } else if (soort === 'laadtNiet') {
      setLaadtNiet(true);
    }
  };

  const herlaad = () => {
    klaar.current = false;
    setLaadtNiet(false);
    setVersie((v) => v + 1);
  };

  const terug = () => {
    if (laadtNiet) herlaad();
    else web.current?.injectJavaScript('window.terug && window.terug(); true;');
  };

  if (!WebView) {
    return (
      <View className={`items-center justify-center gap-1.5 rounded-3xl px-6 ${className}`} style={{ backgroundColor: KAART_LAND }}>
        <Glyph name="map-pin-22" />
        <T size={15} weight="extra" center>
          Deze versie van de app heeft nog geen kaart
        </T>
        <T size={13} center>
          Maak een nieuwe build.
        </T>
      </View>
    );
  }

  return (
    <View className={`overflow-hidden rounded-3xl ${className}`} style={{ backgroundColor: KAART_LAND }}>
      <WebView
        key={versie}
        ref={web}
        source={{ html }}
        originWhitelist={['*']}
        onMessage={opBericht}
        onRenderProcessGone={herlaad}
        accessibilityLabel={plaats ? `Kaart van ${plaats}` : 'Kaart'}
        style={[StyleSheet.absoluteFill, { backgroundColor: KAART_LAND }]}
        scrollEnabled={false}
        overScrollMode="never"
        setBuiltInZoomControls={false}
        setDisplayZoomControls={false}
      />
      {laadtNiet && (
        <View pointerEvents="none" className="absolute inset-0 items-center justify-center px-6">
          <T size={14} weight="extra" center>
            De kaart laadt niet. Is er internet?
          </T>
        </View>
      )}
      <Hoeken />
      <KaartRand
        plaats={plaats}
        knopLabel={laadtNiet ? 'Kaart opnieuw laden' : positie ? 'Naar je eigen plek' : 'Kaart terugzetten'}
        onKnop={terug}
      />
    </View>
  );
}

/**
 * Een WebView op Android trekt zich niet altijd iets aan van de afgeronde hoeken. Deze vier hoekjes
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
