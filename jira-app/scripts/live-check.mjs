// Live check of the real IndustryBridge backend: node scripts/live-check.mjs "problem text"
import { searchExperts } from '../src/lib/match.js';
const q = process.argv[2] ?? 'Automated visual inspection of solder joint defects on PCB assembly lines using computer vision';
const experts = await searchExperts(q, { limit: 3 });
console.log(JSON.stringify(experts, null, 2));
if (!experts.length) { console.error('No experts returned'); process.exit(1); }
