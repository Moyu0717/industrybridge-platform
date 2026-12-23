// Creates the demo issue (fictional company) on a Jira site, once. Env: SITE, FORGE_EMAIL, FORGE_API_TOKEN.
const site = process.env.SITE;
const auth = 'Basic ' + Buffer.from(`${process.env.FORGE_EMAIL}:${process.env.FORGE_API_TOKEN}`).toString('base64');
const j = async (path, init = {}) => {
  const r = await fetch(`https://${site}${path}`, { ...init, headers: { authorization: auth, accept: 'application/json', 'content-type': 'application/json' } });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${r.status} ${JSON.stringify(body)}`);
  return body;
};
const SUMMARY = 'Cut false calls on solder joint inspection without letting defects through';
const DESC = [
  'We are a (fictional) PCB assembler for automotive body electronics in Melaka. On SMT line 3 the AOI machine flags about 6,000 solder joints per shift as suspect, but around 92% of them are fine. Two operators per shift re-check every flagged joint under a microscope. Real defects still get through: insufficient solder and bridging on 0.5 mm pitch QFP parts.',
  'We want a second opinion on the AOI images, using computer vision / deep learning, that halves false calls with zero extra escapes. It must run on-premise: board designs are confidential. We have about 250,000 labelled images (pass / fail) and the AOI XML results.',
];
const projects = await j('/rest/api/3/project/search?maxResults=50');
console.log('Projects:', projects.values.map((p) => `${p.key} (${p.name}, ${p.projectTypeKey})`).join('; ') || 'none');
const project = projects.values.find((p) => p.projectTypeKey === 'software') ?? projects.values[0];
if (!project) throw new Error('No Jira project on the site. Create one in Jira first.');
const found = await j('/rest/api/3/search/jql', { method: 'POST', body: JSON.stringify({ jql: `project = ${project.key} AND summary ~ "solder joint inspection"`, fields: ['summary'], maxResults: 5 }) });
if (found.issues?.length) { console.log(`Sample issue already there: https://${site}/browse/${found.issues[0].key}`); process.exit(0); }
const meta = await j(`/rest/api/3/issue/createmeta/${project.key}/issuetypes`);
const types = meta.issueTypes ?? meta.values ?? [];
const type = types.find((t) => /task/i.test(t.name) && !t.subtask) ?? types.find((t) => !t.subtask);
const issue = await j('/rest/api/3/issue', { method: 'POST', body: JSON.stringify({ fields: {
  project: { key: project.key }, issuetype: { id: type.id }, summary: SUMMARY,
  description: { type: 'doc', version: 1, content: DESC.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) },
} }) });
console.log(`Created sample issue: https://${site}/browse/${issue.key}`);
