/**
 * Engraves a fragment of LilyPond source to a cropped SVG, for Snippet.astro and the social preview image (pages/og.png.ts).
 *
 * The music is placed inside `\new StradellaStaff { … }` in the template below, with the library included and English note names. Pass `context: 'score'` for music that builds its own staves (e.g. a PianoStaff pairing StradellaStaff with a treble staff) — it gets just the shared header, not the StradellaStaff wrapper.
 *
 * LilyPond is found on PATH, or at $LILYPOND if that is set. SVGs are cached in node_modules/.cache/snippets under a hash of the complete input file and the library, so the dev server only re-engraves music that changed. A fragment LilyPond rejects throws, with LilyPond's log in the message.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

export type EngraveContext = 'staff' | 'score';

// import.meta.url points into the bundle during a build, so find the repository from the working directory, which npm scripts set to site/.
const repoRoot = resolve(process.cwd(), '..');

// The library is included before \language so that it's parsed with the note names it was written in. The music gets lines of its own so that a trailing % comment can't swallow the closing brace.
const preamble = String.raw`\version "2.24.3"
\include "stradella-clef.ly"
\language "english"
\header { tagline = ##f }
\paper { indent = 0 ragged-right = ##t print-page-number = ##f }
`;

// "staff" wraps the music in a bare StradellaStaff, for fragments of stradella notation on their own. "score" leaves the music to build its own \score or context structure, for fragments that already include a StradellaStaff alongside other staves.
function lilypondSource(code: string, context: EngraveContext): string {
  return context === 'score'
    ? String.raw`${preamble}
${code}
`
    : String.raw`${preamble}
\new StradellaStaff {
\override Staff.TimeSignature.stencil = ##f
${code}
}
`;
}

async function runLilypond(code: string, source: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'snippet-'));
  let stdout = '';
  let stderr = '';
  try {
    await writeFile(join(dir, 'snippet.ly'), source);
    ({ stdout, stderr } = await promisify(execFile)(
      process.env.LILYPOND ?? 'lilypond',
      ['-dbackend=svg', '-dcrop', '-dno-point-and-click', '-I', repoRoot, 'snippet.ly'],
      { cwd: dir },
    ));
    // LilyPond can exit cleanly without drawing anything, so a missing SVG is reported with the log.
    return await readFile(join(dir, 'snippet.cropped.svg'), 'utf8');
  } catch (e: any) {
    // execFile's own rejection carries stdout/stderr from the failed run; a missing-SVG rejection from readFile doesn't, so it falls back to the (successful) run's own output above.
    const log = [e.stdout || stdout, e.stderr || stderr].filter(Boolean).join('\n') || e.message;
    throw new Error(`LilyPond couldn't engrave this snippet:\n${code}\n\n${log}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function engrave(code: string, context: EngraveContext = 'staff'): Promise<string> {
  const source = lilypondSource(code, context);
  const library = await readFile(join(repoRoot, 'stradella-clef.ly'), 'utf8');
  const key = createHash('sha256').update(library).update(source).digest('hex').slice(0, 16);
  const cacheDir = resolve('node_modules/.cache/snippets');
  const cached = join(cacheDir, `${key}.svg`);
  try {
    return await readFile(cached, 'utf8');
  } catch {
    const svg = await runLilypond(code, source);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(cached, svg);
    return svg;
  }
}
