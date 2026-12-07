// Supabase Edge Function: geeft een ingelogde ouder een tijdelijke link (SAS-URL) naar één
// audiobestand in Azure Blob Storage. De sleutel van het opslagaccount staat alleen hier, als
// secret in Supabase; de app krijgt hem nooit te zien. Zie README, Audiobestanden in Azure.
//
// Vraag:    POST { "boek": "grote-bos", "nummer": 0 } met de login van de ouder. supabase.functions.invoke
//           stuurt die vanzelf mee (zie audiobestandUrl in src/state/database.ts).
// Antwoord: { "url": "https://<account>.blob.core.windows.net/luisterboeken/grote-bos/0.mp3?sv=...",
//             "verloopt_op": "2026-11-18T12:15:00.000Z" }
//
// Secrets (Supabase → Edge Functions → Secrets; Supabase provides the service-role key):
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

  // Only an authenticated user may request a file; verify the token before using server credentials.
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return antwoord(401, { fout: 'Niet ingelogd.' });
  const projectUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!projectUrl || !anonKey || !serviceRoleKey) {
    console.error('Supabase URL, anon key, or service-role key is not configured for audiobestand-sas-url.');
    return antwoord(500, { fout: 'De audiobestanden zijn nog niet ingesteld.' });
  }

  const authClient = createClient(projectUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authError } = await authClient.auth.getUser(token);
  if (authError || !auth.user) return antwoord(401, { fout: 'Niet ingelogd.' });
  const backend = createClient(projectUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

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

  // Only serve files for an audiobook configured in the database.
  const { data: rij, error } = await backend.from('audiobooks').select('storage_path').eq('code', boek).maybeSingle();
  if (error) {
    console.error(error.message);
    return antwoord(500, { fout: 'Het audioboek kon niet worden gecontroleerd.' });
  }
  if (!rij) return antwoord(404, { fout: `Onbekend audioboek: ${boek}.` });
  const storagePath: string = typeof rij.storage_path === 'string' ? rij.storage_path.replace(/^\/+|\/+$/g, '') : '';
  if (!storagePath || storagePath.split('/').some((part) => !/^[a-zA-Z0-9_-]+$/.test(part))) {
    console.error(`Invalid storage_path configured for audiobook ${boek}.`);
    return antwoord(500, { fout: 'Het audiobestandspad is niet goed ingesteld.' });
  }

  const verlooptOp = new Date(Date.now() + GELDIG_MINUTEN * 60_000);
  const url = await blobSasUrl({ account, sleutel, container, blob: `${storagePath}/${nummer}.mp3`, verlooptOp });
  return antwoord(200, { url, verloopt_op: verlooptOp.toISOString() });
});
