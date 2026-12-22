// Demo data: three proposals (fictional partners) for the sample issue in jira-app/sample-issue.md, posted as
// comments so the Proposal Analyst has something real to compare. Run once, e.g. in the jira-forge workflow:
//   SITE=… FORGE_EMAIL=… FORGE_API_TOKEN=… ISSUE=KAN-1 node src/features/proposals/sample-proposals.mjs
// Without ISSUE it finds the sample issue by its summary. Skips proposals already on the issue.
export const SAMPLE_PROPOSALS = [
  ['Proposal: Melaka Vision Lab (university research group)',
    'Price: RM 68,000',
    'Timeline: 12 weeks',
    'Approach: Train a deep learning second-opinion classifier on the 250,000 labelled AOI images and the AOI XML results, '
      + 'tuned per defect type (insufficient solder, bridging on 0.5 mm pitch QFP). Threshold is set for zero extra escapes, '
      + 'and we expect to halve false calls. Runs on-premise on one edge GPU server next to the AOI machine on SMT line 3; '
      + 'no board images leave the factory. Computer vision explanations (heatmaps) for operators.',
    'Team: 2 senior lecturers, 1 postdoc, 2 final-year students',
    'Support: 6 months',
    'IP: client owns the trained model; the lab may publish anonymised results',
    'Agent: https://ib-sponsor-scout.netlify.app/sponsor_scout'],
  ['Proposal: QuickVision Cloud (fictional SaaS)',
    'Price: RM 22,000',
    'Timeline: 3 weeks',
    'Approach: Upload AOI images to our cloud AI service for defect classification.'],
  ['Proposal: Penang Line Automation (fictional integrator)',
    'Price: RM 52,000',
    'Timeline: 4 months',
    'Approach: Re-tune the AOI machine thresholds and add a rule-based second check on the AOI XML results for solder joints, '
      + 'on-premise, integrated with the AOI machine software. Operators keep re-checking QFP parts.',
    'Team: 3 automation engineers',
    'Support: 12 months',
    'IP: integrator keeps the rule library, client gets a licence'],
];

const doc = (lines) => ({ type: 'doc', version: 1, content: lines.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) });

if (import.meta.url === `file://${process.argv[1]}`) {
  const site = process.env.SITE;
  const auth = 'Basic ' + Buffer.from(`${process.env.FORGE_EMAIL}:${process.env.FORGE_API_TOKEN}`).toString('base64');
  const j = async (path, init = {}) => {
    const r = await fetch(`https://${site}${path}`, { ...init, headers: { authorization: auth, accept: 'application/json', 'content-type': 'application/json' } });
    const body = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${r.status} ${JSON.stringify(body)}`);
    return body;
  };
  let key = process.env.ISSUE;
  if (!key) {
    const found = await j('/rest/api/3/search/jql', { method: 'POST', body: JSON.stringify({ jql: 'summary ~ "solder joint inspection" ORDER BY created ASC', fields: ['summary'], maxResults: 1 }) });
    key = found.issues?.[0]?.key;
    if (!key) throw new Error('Sample issue not found: run scripts/sample-issue.mjs first, or set ISSUE.');
  }
  const existing = await j(`/rest/api/3/issue/${key}/comment?maxResults=100`);
  const have = JSON.stringify(existing.comments ?? []);
  for (const p of SAMPLE_PROPOSALS) {
    if (have.includes(p[0])) { console.log(`Already on ${key}: ${p[0]}`); continue; }
    await j(`/rest/api/3/issue/${key}/comment`, { method: 'POST', body: JSON.stringify({ body: doc(p) }) });
    console.log(`Posted on ${key}: ${p[0]}`);
  }
}
