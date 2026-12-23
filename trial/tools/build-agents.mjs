// Builds trial/agents.js from the agents the server runs, so the trial and the live site share one source.
//   npm i --no-save esbuild && node trial/tools/build-agents.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
await build({
  entryPoints: [path.join(dir, 'agents.src.ts')], outfile: path.join(dir, 'agents.js'),
  bundle: true, format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'none',
  banner: { js: '/* Built by trial/tools/build-agents.mjs from supabase/functions/_shared (the code the server runs). Do not edit. */' },
});
