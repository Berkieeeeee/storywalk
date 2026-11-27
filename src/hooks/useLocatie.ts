import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { afstandInMeters, Punt } from '@/components/KaartOnderdelen';
import { useApp } from '@/state/AppState';

// Waar de telefoon nu is, voor het Locatie-scherm in de ouderomgeving. De plek wordt alleen bijgehouden
// zolang dat scherm open is, en niet bewaard of verstuurd.

export type LocatieStatus =
  /** Toestemming vragen, of wachten op de eerste plek. */
  | 'zoeken'
  /** Er is een plek, en die wordt bijgehouden. */
  | 'actief'
  /** De app mag de locatie niet zien. */
  | 'geweigerd'
  /** Locatie staat uit op de telefoon. */
  | 'uit'
  | 'fout';

export type Locatie = Punt & {
  /** Binnen zoveel meter van dit punt ben je echt. null als de telefoon dat niet weet. */
  nauwkeurigheid: number | null;
  /** Wanneer de telefoon deze plek mat (Date.now()). */
  tijd: number;
};

/** Na zo lang zoeken zonder plek geeft het scherm een tip. */
const TRAAG_NA = 15_000;

export function useLocatie() {
  const { allowSystemDialog } = useApp();
  const [status, setStatus] = useState<LocatieStatus>('zoeken');
  const [locatie, setLocatie] = useState<Locatie | null>(null);
  /** Er is alleen toestemming voor een geschatte plek ('Exacte locatie' staat uit). */
  const [geschat, setGeschat] = useState(false);
  /** Of de telefoon nog om toestemming kan vragen. Zo niet, dan moet het via de instellingen. */
  const [magVragen, setMagVragen] = useState(true);
  const [traag, setTraag] = useState(false);
  const [poging, setPoging] = useState(0);

  // Vanzelf om toestemming vragen gebeurt één keer; daarna alleen met de knop, anders blijft de app aandringen.
  const gevraagd = useRef(false);
  const vraagNu = useRef(false);
  // Tijd van de nieuwste plek. Een oudere die later binnenkomt (de laatst bekende) telt niet meer.
  const nieuwste = useRef(0);

  useFocusEffect(
    useCallback(() => {
      let weg = false;
      let volger: Location.LocationSubscription | null = null;

      const zet = (p: Location.LocationObject) => {
        if (weg || p.timestamp < nieuwste.current) return;
        nieuwste.current = p.timestamp;
        setLocatie({ latitude: p.coords.latitude, longitude: p.coords.longitude, nauwkeurigheid: p.coords.accuracy, tijd: p.timestamp });
        setStatus('actief');
      };

      (async () => {
        // Na de knop: laten zien dat er iets gebeurt. Bij terugkomen op het scherm niet, dat zou knipperen.
        if (vraagNu.current) setStatus((s) => (s === 'actief' ? s : 'zoeken'));
        let perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted && perm.canAskAgain && (!gevraagd.current || vraagNu.current)) {
          gevraagd.current = true;
          perm = await allowSystemDialog(() => Location.requestForegroundPermissionsAsync());
        }
        vraagNu.current = false;
        if (weg) return;
        setMagVragen(perm.canAskAgain);
        if (!perm.granted) {
          setStatus('geweigerd');
          return;
        }
        setGeschat(perm.ios?.accuracy === 'reduced' || perm.android?.accuracy === 'coarse');

        const aan = await Location.hasServicesEnabledAsync();
        if (weg) return;
        if (!aan) {
          setStatus('uit');
          return;
        }

        // Meteen iets laten zien: de laatst bekende plek, als die niet te oud is. De precieze komt zo.
        Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })
          .then((p) => p && zet(p))
          .catch(() => {});

        const v = await allowSystemDialog(() =>
          Location.watchPositionAsync(
            // Zo precies als de telefoon kan: GPS, en een nieuwe plek bij elke meter (hooguit elke seconde).
            { accuracy: Location.Accuracy.Highest, distanceInterval: 1, timeInterval: 1000 },
            zet,
            (reden) => {
              console.warn('[locatie]', reden);
              if (!weg && nieuwste.current === 0) setStatus('fout');
            },
          ),
        );
        if (weg) v.remove();
        else volger = v;
      })().catch((e: unknown) => {
        console.warn('[locatie]', e);
        if (!weg) setStatus('fout');
      });

      return () => {
        weg = true;
        volger?.remove();
      };
    }, [poging, allowSystemDialog]),
  );

  // Lang zoeken zonder plek: binnen is GPS soms traag.
  useEffect(() => {
    setTraag(false);
    if (status !== 'zoeken') return;
    const t = setTimeout(() => setTraag(true), TRAAG_NA);
    return () => clearTimeout(t);
  }, [status, poging]);

  // Locatie staat uit: kijk af en toe of hij weer aan staat, bijvoorbeeld via het snelmenu.
  useEffect(() => {
    if (status !== 'uit') return;
    const t = setInterval(() => {
      Location.hasServicesEnabledAsync()
        .then((aan) => aan && setPoging((p) => p + 1))
        .catch(() => {});
    }, 3000);
    return () => clearInterval(t);
  }, [status]);

  /** Opnieuw proberen, en zo nodig opnieuw om toestemming vragen. */
  const opnieuw = useCallback(() => {
    vraagNu.current = true;
    setPoging((p) => p + 1);
  }, []);

  /** De instellingen van StoryWalk op de telefoon, voor toestemming of 'Exacte locatie'. Niet in de browser. */
  const openInstellingen = useCallback(() => {
    Linking.openSettings().catch(() => {});
  }, []);

  /** Alleen Android: vraagt in een venster of locatie aan mag. */
  const zetLocatieAan = useCallback(async () => {
    await allowSystemDialog(() => Location.enableNetworkProviderAsync()).catch(() => {});
    opnieuw();
  }, [allowSystemDialog, opnieuw]);

  return { status, locatie, geschat, magVragen, traag, opnieuw, openInstellingen, zetLocatieAan };
}

export type Adres = {
  /** Straat en huisnummer, of de naam van de plek. */
  regel1: string;
  /** Postcode en plaats, als er een straat is. */
  regel2: string | null;
  /** Kort, voor op de kaart: straat en plaats. */
  kort: string;
};

/**
 * Het adres bij een plek, via de kaartdienst van de telefoon (Apple of Google). Niet in de browser:
 * daar bestaat dat niet. Zoekt alleen opnieuw als je echt verder bent, want het aantal vragen is beperkt.
 */
export function useAdres(punt: Punt | null): Adres | null {
  const [adres, setAdres] = useState<Adres | null>(null);
  const vorige = useRef<{ punt: Punt; tijd: number; gelukt: boolean } | null>(null);
  const bezig = useRef(false);

  const lat = punt?.latitude;
  const lon = punt?.longitude;
  useEffect(() => {
    if (lat === undefined || lon === undefined || Platform.OS === 'web' || bezig.current) return;
    const hier = { latitude: lat, longitude: lon };
    const v = vorige.current;
    if (v && Date.now() - v.tijd < 10_000) return;
    if (v?.gelukt && afstandInMeters(v.punt, hier) < 25) return;

    bezig.current = true;
    const poging = { punt: hier, tijd: Date.now(), gelukt: false };
    vorige.current = poging;
    Location.reverseGeocodeAsync(hier)
      .then(([a]) => {
        const nieuw = a ? maakAdres(a) : null;
        if (nieuw) {
          poging.gelukt = true;
          setAdres(nieuw);
        }
      })
      .catch(() => {})
      .finally(() => {
        bezig.current = false;
      });
  }, [lat, lon]);

  return adres;
}

function maakAdres(a: Location.LocationGeocodedAddress): Adres | null {
  // Op Android is `name` vaak alleen het huisnummer; op de iPhone de naam van de plek, zoals een park.
  const naam = Platform.OS === 'ios' ? a.name : null;
  const straat = a.street ? [a.street, a.streetNumber].filter(Boolean).join(' ') : naam;
  const plaats = a.city ?? a.subregion ?? a.region;
  const regel1 = straat || plaats;
  if (!regel1) return null;
  return {
    regel1,
    regel2: straat ? [a.postalCode, plaats].filter(Boolean).join(' ') || null : null,
    kort: [a.street ?? naam, plaats].filter(Boolean).join(', ') || regel1,
  };
}
