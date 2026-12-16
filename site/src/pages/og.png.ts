/**
 * The social preview image that Base.astro names in every page's og:image: a fragment of engraved music on the site's paper, at the 1200×630 that link previews expect.
 *
 * It's engraved at build time like any Snippet, so it keeps up with changes to the library. There's no text on it: every platform prints the page's og:title and og:description alongside the card, so the music can have the whole picture to itself.
 */
import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { engrave } from '../lib/engrave';

export const width = 1200;
export const height = 630;

// Base.astro imports these for og:image's companion tags, so they're described in one place.
const music = String.raw`\clef bass g4 \clef stradella \maj g \cnt b \maj g`;
export const alt = 'A bass G in bass clef, then a Stradella clef and the buttons G major, B counterbass, G major.';

// Matches --paper in global.css: LilyPond draws on the page's own paper, here as everywhere else.
const paper = '#faf7f0';

// LilyPond's SVG is all paths, no text, so librsvg needs no fonts to rasterise it. A high density keeps the raster sharp before it's scaled down to fit.
export const GET: APIRoute = async () => {
  const svg = await engrave(music);
  const engraving = await sharp(Buffer.from(svg), { density: 1200 })
    .resize({ width: width - 160 })
    .png()
    .toBuffer();
  const png = await sharp({ create: { width, height, channels: 3, background: paper } })
    .composite([{ input: engraving }])
    .png()
    .toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
