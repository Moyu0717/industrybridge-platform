// Live check of the Scoper + Router against the real backend (run where supabase.co is reachable, e.g. GitHub Actions):
//   node src/features/brief/live-check.mjs ["issue summary"] ["issue description"]
import { generateBriefFor } from './brief.js';
const summary = process.argv[2] ?? 'Cut false calls on solder joint inspection without letting defects through';
const description = process.argv[3] ?? 'On SMT line 3 the AOI machine flags about 6,000 solder joints per shift as suspect, but around 92% are fine. ' +
  'We want a computer vision second opinion that halves false calls with zero extra escapes. It must run on-premise: board designs are confidential. ' +
  'We have about 250,000 labelled images.';
const t0 = Date.now();
const b = await generateBriefFor({ fields: { summary, description } });
console.log(JSON.stringify(b, null, 2));
console.log(`OK in ${Date.now() - t0} ms · model ${b.model} · recommends ${b.recommended} · readiness ${b.readinessScore}%`);
