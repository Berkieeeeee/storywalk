// Een SAS-URL voor één bestand in Azure Blob Storage: een link die korte tijd alleen lezen toestaat,
// ondertekend met de sleutel van het opslagaccount. De app krijgt zo de link, maar nooit de sleutel.
// Opbouw volgens https://learn.microsoft.com/rest/api/storageservices/create-service-sas
// (service-SAS, versie 2020-12-06 en later).

export const SAS_VERSIE = '2022-11-02';

export type SasInvoer = {
  account: string;
  /** Een access key van het opslagaccount, zoals Azure hem geeft (base64). */
  sleutel: string;
  container: string;
  /** Pad van het bestand in de container, bijvoorbeeld 'grote-bos/0.mp3'. */
  blob: string;
  /** Tot wanneer de link werkt. */
  verlooptOp: Date;
};

/** De volledige link naar het bestand, met de SAS erachter. */
export async function blobSasUrl({ account, sleutel, container, blob, verlooptOp }: SasInvoer): Promise<string> {
  // Azure wil de tijd zonder milliseconden.
  const se = verlooptOp.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const teOndertekenen = [
    'r', // sp: alleen lezen
    '', // st: geen begintijd, dus meteen geldig, ook als de klok van de server iets afwijkt
    se, // se: verloopt op
    `/blob/${account}/${container}/${blob}`,
    '', // si: geen stored access policy
    '', // sip: elk IP-adres
    'https', // spr: alleen via https
    SAS_VERSIE, // sv
    'b', // sr: één blob
    '', // snapshot
    '', // ses: geen encryption scope
    '', // rscc
    '', // rscd
    '', // rsce
    '', // rscl
    '', // rsct
  ].join('\n');
  const key = await crypto.subtle.importKey('raw', vanBase64(sleutel), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const handtekening = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(teOndertekenen)));
  const query = new URLSearchParams({ sv: SAS_VERSIE, spr: 'https', se, sr: 'b', sp: 'r', sig: naarBase64(handtekening) });
  const pad = [container, ...blob.split('/')].map(encodeURIComponent).join('/');
  return `https://${account}.blob.core.windows.net/${pad}?${query}`;
}

const vanBase64 = (tekst: string) => Uint8Array.from(atob(tekst), (c) => c.charCodeAt(0));
const naarBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
