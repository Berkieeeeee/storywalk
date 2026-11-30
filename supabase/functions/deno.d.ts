// Alleen voor de editor (zie tsconfig.json hiernaast): wat de Edge Functions van Deno gebruiken.
// Op Supabase zelf zijn deze al aanwezig; dit bestand verandert niets aan hoe de functies draaien.

declare const Deno: {
  /** Start de functie: elke aanvraag gaat naar `handler`. */
  serve(handler: (req: Request) => Response | Promise<Response>): unknown;
  /** De secrets van de functie (Supabase → Edge Functions → Secrets). */
  env: { get(naam: string): string | undefined };
};

// Deno haalt pakketten op met 'npm:<naam>@<versie>'. De types komen van hetzelfde pakket in node_modules.
declare module 'npm:@supabase/supabase-js@2.119.0' {
  export * from '@supabase/supabase-js';
}
