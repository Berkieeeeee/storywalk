// Zet de iconen uit assets/icons om naar src/components/glyphs.ts. Zo zitten ze in de code van de app
// zelf en zijn ze er altijd meteen, ook zonder internet en zonder verbinding met Metro.
//
// Draai dit na het toevoegen of vervangen van een icoon:  npm run iconen
//
// Wat er verandert aan de SVG uit Figma:
// - van <svg> gaan width, height, style, preserveAspectRatio, overflow en xmlns af: de grootte komt
//   van Glyph, en react-native-svg kent 'display: block' niet;
// - id's die nergens naar verwijzen gaan eraf, en de rest krijgt de naam van het icoon ervoor. In de
//   browser staan alle iconen in één pagina, en dan moet een id uniek zijn.
const fs = require('fs');
const path = require('path');

const map = path.join(__dirname, '..', 'assets', 'icons');
const uit = path.join(__dirname, '..', 'src', 'components', 'glyphs.ts');

const regels = fs
  .readdirSync(map)
  .filter((f) => f.endsWith('.svg'))
  .sort()
  .map((bestand) => {
    const naam = bestand.replace(/\.svg$/, '');
    let xml = fs.readFileSync(path.join(map, bestand), 'utf8');

    const size = Number(/<svg\b[^>]*\swidth="([\d.]+)"/.exec(xml)?.[1]);
    if (!size) throw new Error(`${bestand}: <svg> heeft geen width`);
    if (!/<svg\b[^>]*\sviewBox="/.test(xml)) throw new Error(`${bestand}: <svg> heeft geen viewBox`);

    xml = xml.replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(width|height|style|preserveAspectRatio|overflow|xmlns)="[^"]*"/g, ''));

    const verwezen = new Set([...xml.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map((m) => m[1] ?? m[2]));
    xml = xml
      .replace(/\sid="([^"]*)"/g, (_, id) => (verwezen.has(id) ? ` id="${naam}-${id}"` : ''))
      .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${naam}-${id})`)
      .replace(/href="#([^"]+)"/g, (_, id) => `href="#${naam}-${id}"`)
      .replace(/>\s+</g, '><')
      .trim();

    return `  '${naam}': { size: ${size}, xml: ${JSON.stringify(xml)} },`;
  });

const inhoud = `// Gemaakt door scripts/iconen.js uit assets/icons. Niet met de hand aanpassen: vervang het .svg-bestand
// en draai \`npm run iconen\`. Het getal in de naam is de grootte waarop het icoon in het ontwerp staat.
export const glyphs = {
${regels.join('\n')}
} as const;
`;

fs.writeFileSync(uit, inhoud);
console.log(`${regels.length} iconen geschreven naar ${path.relative(process.cwd(), uit)}`);
