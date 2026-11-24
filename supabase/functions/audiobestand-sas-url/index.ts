// Supabase Edge Function: geeft een ingelogde ouder een tijdelijke SAS-link voor één audio-item.
// De bestandsnaam komt uit hoofdstuk_audio; de geheime sleutel voor get-sas-token blijft server-side.

import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const antwoord = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return antwoord(405, { fout: 'Gebruik POST.' });

  const projectUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const tokenVoorSasFunctie = Deno.env.get('GET_SAS_TOKEN_AUTHORIZATION');
  if (!projectUrl || !anonKey || !tokenVoorSasFunctie) {
    console.error('SUPABASE_URL, SUPABASE_ANON_KEY of GET_SAS_TOKEN_AUTHORIZATION ontbreekt.');
    return antwoord(500, { fout: 'De audiobestanden zijn nog niet ingesteld.' });
  }

  // De functie wordt gedeployed met --no-verify-jwt en controleert de ouderlogin zelf.
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return antwoord(401, { fout: 'Niet ingelogd.' });
  const supabase = createClient(projectUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authError } = await supabase.auth.getUser(token);
  if (authError || !auth.user) return antwoord(401, { fout: 'Niet ingelogd.' });

  let boek: unknown;
  let nummer: unknown;
  try {
    ({ boek, nummer } = await req.json());
  } catch {
    return antwoord(400, { fout: 'Stuur JSON: { "boek": "<code>", "nummer": <hoofdstuk> }.' });
  }
  if (
    typeof boek !== 'string' ||
    !/^[a-z0-9-]{1,64}$/.test(boek) ||
    typeof nummer !== 'number' ||
    !Number.isInteger(nummer) ||
    nummer < 0 ||
    nummer > 999
  ) {
    return antwoord(400, { fout: 'Ongeldig boek of hoofdstuk.' });
  }

  const { data: boekRij, error: boekFout } = await supabase
    .from('audioboek')
    .select('boek_id')
    .eq('code', boek)
    .maybeSingle();
  if (boekFout) {
    console.error(boekFout.message);
    return antwoord(500, { fout: 'Het audioboek kon niet worden gecontroleerd.' });
  }
  if (!boekRij) return antwoord(404, { fout: `Onbekend audioboek: ${boek}.` });

  const { data: audio, error: audioFout } = await supabase
    .from('hoofdstuk_audio')
    .select('bestandsnaam')
    .eq('boek_id', boekRij.boek_id)
    .eq('nummer', nummer)
    .maybeSingle();
  if (audioFout) {
    console.error(audioFout.message);
    return antwoord(500, { fout: 'Het audiobestand kon niet worden gecontroleerd.' });
  }
  if (!audio) return antwoord(404, { fout: `Geen audiobestand voor ${boek}, hoofdstuk ${nummer}.` });
  if (
    typeof audio.bestandsnaam !== 'string' ||
    audio.bestandsnaam.length > 256 ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(audio.bestandsnaam) ||
    audio.bestandsnaam.split('/').some((deel) => !deel || deel === '.' || deel === '..')
  ) {
    console.error(`Ongeldige bestandsnaam in hoofdstuk_audio voor ${boek}, hoofdstuk ${nummer}.`);
    return antwoord(500, { fout: 'De bestandsnaam van het audiobestand is ongeldig.' });
  }

  let sasResponse: Response;
  try {
    sasResponse = await fetch(`${projectUrl.replace(/\/$/, '')}/functions/v1/get-sas-token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenVoorSasFunctie}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: audio.bestandsnaam }),
    });
  } catch (error) {
    console.error('get-sas-token is niet bereikbaar:', error);
    return antwoord(502, { fout: 'De tijdelijke downloadlink kon niet worden opgehaald.' });
  }
  if (!sasResponse.ok) {
    console.error(`get-sas-token gaf HTTP ${sasResponse.status}.`);
    return antwoord(502, { fout: 'De tijdelijke downloadlink kon niet worden opgehaald.' });
  }

  let sasData: unknown;
  try {
    sasData = await sasResponse.json();
  } catch (error) {
    console.error('get-sas-token gaf geen geldige JSON terug:', error);
    return antwoord(502, { fout: 'De tijdelijke downloadlink was ongeldig.' });
  }
  if (!sasData || typeof sasData !== 'object' || !('sasUrl' in sasData) || typeof sasData.sasUrl !== 'string') {
    console.error('get-sas-token antwoordde zonder sasUrl.');
    return antwoord(502, { fout: 'De tijdelijke downloadlink was ongeldig.' });
  }

  let sasUrl: URL;
  try {
    sasUrl = new URL(sasData.sasUrl);
  } catch {
    return antwoord(502, { fout: 'De tijdelijke downloadlink was ongeldig.' });
  }
  const verlooptOp = sasUrl.searchParams.get('se');
  if (
    sasUrl.protocol !== 'https:' ||
    !sasUrl.hostname.endsWith('.blob.core.windows.net') ||
    !verlooptOp ||
    !Number.isFinite(Date.parse(verlooptOp))
  ) {
    return antwoord(502, { fout: 'De tijdelijke downloadlink was ongeldig.' });
  }

  return antwoord(200, { url: sasUrl.toString(), verloopt_op: verlooptOp });
});
