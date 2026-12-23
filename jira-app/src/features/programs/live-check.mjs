// Live check against the real IndustryBridge backend (agent-llm + ib-data), no Jira needed:
//   node src/features/programs/live-check.mjs ["issue summary"]
import { issueBrief, designCore, similarPrograms, designTimeline, designRubric, designPrizes, planWarnings, planAdf } from './lib.js';

const issue = {
  summary: process.argv[2] ?? 'Cut false calls on solder joint inspection without letting defects through',
  duedate: '2027-03-31',
  labels: [],
  description: 'Fictional PCB assembler in Melaka. The AOI machine flags about 6,000 solder joints per shift; 92% are fine. ' +
    'We want a computer vision second opinion that halves false calls with zero extra escapes, on-premise.',
};
const t0 = Date.now();
const lap = (what) => console.log(`${what}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const { plan, model } = await designCore(issueBrief(issue));
lap(`core plan (${model})`);
const refs = await similarPrograms([...plan.keywords, plan.theme, ...plan.tracks.map((t) => t.name)]);
lap(`library (${refs.length} similar)`);
const [timeline, rubric, prizes] = await Promise.all([
  designTimeline(plan, refs, { duedate: issue.duedate }), designRubric(plan, refs), designPrizes(plan, refs)]);
lap('timeline + rubric + prizes');
const warnings = planWarnings({ plan, timeline, rubric }, issueBrief(issue), refs);
console.log(JSON.stringify({ plan, refs, timeline, rubric, prizes, warnings }, null, 1));
console.log('ADF chars:', JSON.stringify(planAdf({ plan, refs, timeline, rubric, prizes, warnings }, 'IB-1')).length);
