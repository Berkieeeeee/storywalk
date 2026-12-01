import type { Gebied } from './KaartOnderdelen';

// De webpagina met de kaart voor Android (zie Kaart.android.tsx): MapLibre met de kaarten van
// OpenFreeMap. Allebei gratis, zonder account of sleutel. De app stuurt de pagina wat er op de kaart
// moet met window.zet(...) en window.terug(); de pagina meldt zich met ReactNativeWebView.postMessage:
// { soort: 'klaar' } als de kaart er staat, { soort: 'laadtNiet' } als hij niet kan laden (geen internet).

const MAPLIBRE = 'https://unpkg.com/maplibre-gl@5.24.0/dist/maplibre-gl';
const STIJL = 'https://tiles.openfreemap.org/styles/liberty';

export type KaartKleuren = {
  land: string;
  park: string;
  natuur: string;
  water: string;
  waterTekst: string;
  weg: string;
  wegRand: string;
  snelweg: string;
  tekst: string;
  tekstRand: string;
  accent: string;
  kaartje: string;
};

/** De pagina. `begin` is het stuk kaart dat meteen te zien is, tot de app de eerste keer iets stuurt. */
export function kaartHtml(k: KaartKleuren, begin: Gebied): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="${MAPLIBRE}.css">
<style>
  html, body, #kaart { margin: 0; height: 100%; background: ${k.land}; }
  body { -webkit-tap-highlight-color: transparent; }
  .stip { width: 30px; height: 30px; border-radius: 50%; background: ${doorzichtig(k.accent, 0.25)};
    display: flex; align-items: center; justify-content: center; }
  .stip::before { content: ''; width: 14px; height: 14px; box-sizing: border-box; border-radius: 50%;
    background: ${k.accent}; border: 2px solid #fff; }
  .stip span { position: absolute; top: 34px; left: 50%; transform: translateX(-50%); white-space: nowrap;
    padding: 0 12px; height: 26px; line-height: 26px; border-radius: 10px; background: ${k.kaartje};
    color: ${k.accent}; font: 800 12px system-ui, sans-serif; }
  .maplibregl-ctrl-attrib { font: 11px system-ui, sans-serif; }
</style>
<script src="${MAPLIBRE}.js"></script>
</head>
<body>
<div id="kaart"></div>
<script>
var K = ${JSON.stringify(k)};
var BEGIN = ${JSON.stringify(begin)};
var STIJL = ${JSON.stringify(STIJL)};
${PAGINA}
</script>
</body>
</html>`;
}

/** '#CA7943' en 0.25 wordt 'rgba(202, 121, 67, 0.25)'. */
function doorzichtig(hex: string, a: number) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

// Het script van de pagina. Doet hetzelfde als de kaart op de iPhone (Kaart.tsx): de eerste plek
// inzoomen, daarna meeschuiven tot je de kaart zelf wegschuift, en de knop zet het meeschuiven weer aan.
const PAGINA = String.raw`
function stuur(bericht) {
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(bericht));
}

function grenzen(g) {
  return [[g.longitude - g.longitudeDelta / 2, g.latitude - g.latitudeDelta / 2],
          [g.longitude + g.longitudeDelta / 2, g.latitude + g.latitudeDelta / 2]];
}

var LEEG = { type: 'FeatureCollection', features: [] };

/** Een cirkel van m meter rond p, als vlak. */
function cirkel(p, m) {
  var dLat = m / 111320;
  var dLon = dLat / Math.max(0.01, Math.cos(p.latitude * Math.PI / 180));
  var punten = [];
  for (var i = 0; i <= 64; i++) {
    var a = i / 64 * 2 * Math.PI;
    punten.push([p.longitude + dLon * Math.cos(a), p.latitude + dLat * Math.sin(a)]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [punten] } };
}

/**
 * De kleuren van het ontwerp: zacht groen land, crèmekleurige wegen, lichtblauw water, en geen
 * winkels, haltes of gebouwen. Gebeurt voordat de kaart tekent, dus de oude kleuren flitsen niet.
 */
function kleur(stijl) {
  stijl.layers.forEach(function (l) {
    var id = l.id, t = l.type;
    l.paint = l.paint || {};
    l.layout = l.layout || {};
    if (t === 'background') l.paint['background-color'] = K.land;
    else if (/poi|transit|rail|aeroway|aerialway|ferry|housenumber|building|shield/.test(id)) l.layout.visibility = 'none';
    else if (t === 'fill' && /water/.test(id)) l.paint['fill-color'] = K.water;
    else if (t === 'line' && /water/.test(id)) l.paint['line-color'] = K.water;
    else if (t === 'fill' && /park/.test(id)) l.paint['fill-color'] = K.park;
    else if (t === 'fill' && /wood|forest|grass|landcover|scrub|meadow/.test(id)) l.paint['fill-color'] = K.natuur;
    else if (t === 'fill' && /landuse|residential/.test(id)) l.paint['fill-color'] = K.land;
    else if (t === 'line' && /road|highway|street|path|bridge|tunnel|track/.test(id)) {
      l.paint['line-color'] = /casing/.test(id) ? K.wegRand : /motorway|trunk/.test(id) ? K.snelweg : K.weg;
    } else if (t === 'symbol') {
      l.paint['text-color'] = /water/.test(id) ? K.waterTekst : K.tekst;
      l.paint['text-halo-color'] = K.tekstRand;
    }
  });
  return stijl;
}

function maakStip() {
  var el = document.createElement('div');
  el.className = 'stip';
  var label = document.createElement('span');
  label.textContent = 'Je bent hier';
  el.appendChild(label);
  return el;
}

/** Oranje speld waar de wandeling heen gaat. Het puntje onderaan staat op de plek. */
function maakSpeld() {
  var el = document.createElement('div');
  el.innerHTML =
    '<svg width="36" height="41" viewBox="0 0 36 41">' +
    '<rect x="1" y="1" width="34" height="34" rx="12" fill="' + K.accent + '"/>' +
    '<path d="M12 33 L18 41 L24 33 Z" fill="' + K.accent + '"/>' +
    '<g transform="translate(9 9) scale(0.75)" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none">' +
    '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/>' +
    '<circle cx="12" cy="10" r="3"/></g></svg>';
  return el;
}

function start(stijl) {
  var map = new maplibregl.Map({
    container: 'kaart',
    style: kleur(stijl),
    bounds: grenzen(BEGIN),
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxPitch: 0,
    fadeDuration: 0,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disable();
  // De bronvermelding die OpenStreetMap en OpenFreeMap vragen, rechtsboven. Na 5 seconden (of zodra je
  // de kaart verschuift) klapt hij in tot een (i), zoals OpenStreetMap dat toestaat.
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');
  setTimeout(function () {
    var bron = document.querySelector('.maplibregl-ctrl-attrib');
    if (bron) {
      bron.classList.remove('maplibregl-compact-show');
      bron.removeAttribute('open');
    }
  }, 5000);

  var vorig = null;     // wat de app de vorige keer stuurde
  var hier = null;      // waar de stip nu staat
  var stip = null, speld = null;
  var gevonden = false; // of er al eens een plek was
  var volgen = true;    // of de kaart met de stip meeschuift
  var vinger = false;   // of er nu een vinger aan de kaart schuift

  map.on('movestart', function (e) {
    if (e.originalEvent) vinger = true;
  });
  map.on('moveend', function () {
    if (!vinger) return;
    vinger = false;
    if (!hier) return;
    // Ver van de stip af geschoven: dan wil je ergens anders kijken. In- en uitzoomen mag gewoon.
    var b = map.getBounds();
    var hoogte = (b.getNorth() - b.getSouth()) * 111320;
    if (map.getCenter().distanceTo(new maplibregl.LngLat(hier.longitude, hier.latitude)) > hoogte * 0.2) volgen = false;
  });

  map.on('load', function () {
    map.addSource('cirkel', { type: 'geojson', data: LEEG });
    map.addLayer({ id: 'cirkel', type: 'fill', source: 'cirkel', paint: { 'fill-color': K.accent, 'fill-opacity': 0.12 } });
    map.addLayer({ id: 'cirkel-rand', type: 'line', source: 'cirkel', paint: { 'line-color': K.accent, 'line-opacity': 0.45, 'line-width': 1 } });
    map.addSource('route', { type: 'geojson', data: LEEG });
    map.addLayer({
      id: 'route', type: 'line', source: 'route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': K.accent, 'line-width': 5 },
    });
    stuur({ soort: 'klaar' });
  });

  window.zet = function (s) {
    var eerste = !vorig;
    if (eerste) map.fitBounds(grenzen(s.inzoom || s.gebied), { duration: 0 });
    else if (JSON.stringify(s.gebied) !== JSON.stringify(vorig.gebied)) map.fitBounds(grenzen(s.gebied), { duration: 400 });

    // Een nieuwe plek. De eerste keer zoomt de kaart erop in, daarna schuift hij mee (met dezelfde zoom).
    var p = s.positie;
    if (p) {
      var ll = [p.longitude, p.latitude];
      if (stip) stip.setLngLat(ll);
      else stip = new maplibregl.Marker({ element: maakStip(), anchor: 'center' }).setLngLat(ll).addTo(map);
      if (!gevonden) {
        gevonden = true;
        volgen = true;
        if (!eerste) map.fitBounds(grenzen(s.inzoom), { duration: 500 });
      } else if (volgen && !vinger && hier && (hier.latitude !== p.latitude || hier.longitude !== p.longitude)) {
        map.easeTo({ center: ll, duration: 500 });
      }
    } else if (stip) {
      stip.remove();
      stip = null;
    }
    hier = p;
    // Binnen deze cirkel ben je echt. Hoe kleiner, hoe preciezer.
    map.getSource('cirkel').setData(p && s.nauwkeurigheid > 0 ? cirkel(p, s.nauwkeurigheid) : LEEG);

    var d = s.bestemming;
    if (d) {
      if (speld) speld.setLngLat([d.longitude, d.latitude]);
      else speld = new maplibregl.Marker({ element: maakSpeld(), anchor: 'bottom' }).setLngLat([d.longitude, d.latitude]).addTo(map);
    } else if (speld) {
      speld.remove();
      speld = null;
    }

    // Een nieuwe route: inzoomen tot hij er helemaal op past, met ruimte voor de plaatsnaam onderaan.
    var r = s.route;
    if (JSON.stringify(r) !== JSON.stringify(vorig ? vorig.route : null)) {
      var lijn = r ? r.map(function (q) { return [q.longitude, q.latitude]; }) : [];
      map.getSource('route').setData(r ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: lijn } } : LEEG);
      if (r) {
        volgen = false;
        var b = lijn.reduce(function (b, q) { return b.extend(q); }, new maplibregl.LngLatBounds(lijn[0], lijn[0]));
        map.fitBounds(b, { padding: { top: 48, right: 48, bottom: 88, left: 48 }, duration: eerste ? 0 : 800 });
      }
    }
    vorig = s;
  };

  /** De knop rechtsonder: terug naar de stip (of het begingebied), en weer meeschuiven. */
  window.terug = function () {
    if (!vorig) return;
    volgen = true;
    vinger = false;
    map.fitBounds(grenzen(hier ? vorig.inzoom : vorig.gebied), { duration: 500 });
  };
}

if (!window.maplibregl) {
  stuur({ soort: 'laadtNiet' });
} else {
  fetch(STIJL)
    .then(function (r) { if (!r.ok) throw new Error('stijl ' + r.status); return r.json(); })
    .then(start)
    .catch(function () { stuur({ soort: 'laadtNiet' }); });
}
`;
