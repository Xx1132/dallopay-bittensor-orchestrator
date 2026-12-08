// Pulls DalloPay's own look out of the site's source so the films use the same pieces, not an imitation:
// the page field (haze + rules + grain + floor), the block material, the filled-button texture, the tile colours and
// the settings-tile glyphs. Writes kit/film/src/dp-style.json. Usage: node kit/style.mjs <dallopay checkout>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const repo = process.argv[2];
const tok = await import(pathToFileURL(path.join(repo, 'apps/parcelpay/visual-fx/design-tokens.mjs')).href);
const tiles = await import(pathToFileURL(path.join(repo, 'apps/parcelpay/settings-tiles.mjs')).href);
const f = tok.fieldTexture, d = tok.designTokens;
const dark = d.dark ?? d;
const out = {
  field: `${f.floor},${f.grain} 0 0/${f.grainTile} ${f.grainTile},${f.rules},${f.haze}`,
  block: tok.blockField,
  sheet: tok.sheetFieldOf.glass,
  action: `${tok.buttonTextureOf.action},${dark.action ?? '#2f6fe4'}`,
  line: dark['glass-line'], edge: dark['glass-edge'], drop: dark['glass-sheet-drop'],
  tiles: { graphite: dark['tile-graphite'], indigo: dark['tile-indigo'], violet: dark['tile-violet'], cyan: dark['tile-cyan'], magenta: dark['tile-magenta'] },
  glyphs: Object.fromEntries(Object.keys(tiles.TILE_GLYPHS).map((k) => [k, tiles.tileGlyph(k)])),
};
fs.writeFileSync(new URL('./film/src/dp-style.json', import.meta.url), JSON.stringify(out));
console.log(Object.keys(out.glyphs).join(' '), '\naction', dark.action, 'keys', Object.keys(d).slice(0, 5));
