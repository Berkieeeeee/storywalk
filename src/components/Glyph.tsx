import React from 'react';
import { JsxAST, parse, SvgAst } from 'react-native-svg';
import { glyphs } from './glyphs';

// Iconen uit het Figma-ontwerp (assets/icons). Ze zitten als SVG in de code zelf (glyphs.ts, gemaakt
// met `npm run iconen`), dus ze zijn er altijd meteen: ook zonder internet, en tijdens het ontwikkelen
// ook zonder verbinding met Metro. Het getal in de naam is de grootte waarop ze in het ontwerp staan.

export type GlyphName = keyof typeof glyphs;

// Elk icoon wordt één keer omgezet, de eerste keer dat het nodig is.
const trees: Partial<Record<GlyphName, JsxAST | null>> = {};

export function Glyph({ name, size }: { name: GlyphName; size?: number }) {
  const g = glyphs[name];
  const s = size ?? g.size;
  const tree = (trees[name] ??= parse(g.xml));
  return <SvgAst ast={tree} override={{ width: s, height: s, accessible: false }} />;
}
