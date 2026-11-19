// Supabase Edge Function: geeft een ingelogde ouder een tijdelijke link (SAS-URL) naar één
// audiobestand in Azure Blob Storage. De sleutel van het opslagaccount staat alleen hier, als
// secret in Supabase; de app krijgt hem nooit te zien. Zie README, Audiobestanden in Azure.
//
// Vraag:    POST { "boek": "grote-bos", "nummer": 0 } met de login van de ouder. supabase.functions.invoke
//           stuurt die vanzelf mee (zie audiobestandUrl in src/state/database.ts).
// Antwoord: { "url": "https://<account>.blob.core.windows.net/luisterboeken/grote-bos/0.mp3?sv=...",
//             "verloopt_op": "2026-11-18T12:15:00.000Z" }
//
// Secrets (Supabase → Edge Functions → Secrets):
//   AZURE_STORAGE_ACCOUNT    naam van het opslagaccount
//   AZURE_STORAGE_KEY        een access key van dat account (Azure Portal → Security + networking → Access keys)
//   AZURE_STORAGE_CONTAINER  optioneel; standaard 'luisterboeken'

import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { blobSasUrl } from './sas.ts';

/** Zo lang werkt een link: genoeg om het bestand te downloaden. Daarna vraagt de app een nieuwe. */
const GELDIG_MINUTEN = 15;

// Voor de app in de browser (om te ontwikkelen); de app op de telefoon heeft dit niet nodig.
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

  const account = Deno.env.get('AZURE_STORAGE_ACCOUNT');
  const sleutel = Deno.env.get('AZURE_STORAGE_KEY');
  const container = Deno.env.get('AZURE_STORAGE_CONTAINER') || 'luisterboeken';
  if (!account || !sleutel) {
    console.error('AZURE_STORAGE_ACCOUNT of AZURE_STORAGE_KEY ontbreekt bij de secrets van deze functie.');
    return antwoord(500, { fout: 'De audiobestanden zijn nog niet ingesteld.' });
  }

  // Alleen voor een ingelogde ouder. De functie controleert de login zelf (deploy met --no-verify-jwt).
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return antwoord(401, { fout: 'Niet ingelogd.' });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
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
  // De code en het nummer komen in het pad van het bestand; alleen kleine letters, cijfers en '-'.
  if (typeof boek !== 'string' || !/^[a-z0-9-]{1,64}$/.test(boek) || typeof nummer !== 'number' || !Number.isInteger(nummer) || nummer < 0 || nummer > 999) {
    return antwoord(400, { fout: 'Ongeldig boek of hoofdstuk.' });
  }

  // Alleen boeken die bestaan (de tabel audioboek, zie supabase/migrations).
  const { data: rij, error } = await supabase.from('audioboek').select('code').eq('code', boek).maybeSingle();
  if (error) {
    console.error(error.message);
    return antwoord(500, { fout: 'Het audioboek kon niet worden gecontroleerd.' });
  }
  if (!rij) return antwoord(404, { fout: `Onbekend audioboek: ${boek}.` });

  const verlooptOp = new Date(Date.now() + GELDIG_MINUTEN * 60_000);
  const url = await blobSasUrl({ account, sleutel, container, blob: `${boek}/${nummer}.mp3`, verlooptOp });
  return antwoord(200, { url, verloopt_op: verlooptOp.toISOString() });
});
