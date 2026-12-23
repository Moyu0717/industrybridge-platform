// Creates the demo Jira project "IndustryBridge Demo" (key IBD, business) with fictional company challenges, once.
// Env: SITE, FORGE_EMAIL, FORGE_API_TOKEN. All companies and numbers here are made up.
const site = process.env.SITE;
const auth = 'Basic ' + Buffer.from(`${process.env.FORGE_EMAIL}:${process.env.FORGE_API_TOKEN}`).toString('base64');
const j = async (path, init = {}) => {
  const r = await fetch(`https://${site}${path}`, { ...init, headers: { authorization: auth, accept: 'application/json', 'content-type': 'application/json' } });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${r.status} ${JSON.stringify(body)}`);
  return body;
};
const KEY = 'IBD';
const doc = (paras) => ({ type: 'doc', version: 1, content: paras.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) });
const CHALLENGES = [
  ['Cut false calls on solder joint inspection without letting defects through', [
    'We are a (fictional) PCB assembler for automotive body electronics in Melaka. On SMT line 3 the AOI machine flags about 6,000 solder joints per shift as suspect, but around 92% of them are fine. Two operators per shift re-check every flagged joint under a microscope. Real defects still get through: insufficient solder and bridging on 0.5 mm pitch QFP parts.',
    'We want a second opinion on the AOI images, using computer vision / deep learning, that halves false calls with zero extra escapes. It must run on-premise: board designs are confidential. We have about 250,000 labelled images (pass / fail) and the AOI XML results. Budget RM40,000-80,000, pilot by March 2027.']],
  ['Predict screw press breakdowns at our palm oil mill', [
    '(Fictional) 60 t/h palm oil mill in Pahang. Screw press worm shafts fail without warning about 4 times a year, each stop costs 10-14 hours of processing. We log motor current, press pressure and temperature every minute in a SCADA historian (3 years of data), and keep paper maintenance records.',
    'We want vibration or current-based predictive maintenance that warns at least 48 hours ahead. Needs to run at the mill with weak internet. Budget around RM50,000.']],
  ['Lower the electricity bill of our frozen food plant', [
    '(Fictional) frozen food plant in Johor with 6 blast freezers and an ammonia refrigeration system. Electricity is 38% of operating cost and peaks during the afternoon tariff window. We have sub-meters on each compressor and freezer room temperature logs.',
    'Looking for energy optimisation: load shifting, setpoint scheduling or thermal storage, without letting product temperature rise above -18 C. Open to a student hackathon to explore ideas first.']],
  ['Plan daily delivery routes for 40 lorries across the Klang Valley', [
    '(Fictional) building materials distributor in Selangor. Dispatchers plan routes by hand every evening for 40 lorries and about 350 drops; many lorries return half full and drivers often exceed working hours.',
    'We want route optimisation with time windows, lorry capacity and driver hours, that dispatchers can adjust. Orders come from our ERP as CSV. Timeline: 3 months.']],
  ['Answer customer questions in Bahasa Melayu and English on WhatsApp', [
    '(Fictional) home appliance service company in Penang receiving 1,200 WhatsApp messages a day about bookings, warranty and spare parts, in Malay, English and Manglish.',
    'We want an assistant that answers common questions from our manuals and booking system and hands over to staff, with customer data kept in Malaysia. Must handle Malay well.']],
];
const me = await j('/rest/api/3/myself');
let project;
try { project = await j(`/rest/api/3/project/${KEY}`); console.log(`Project ${KEY} already exists.`); } catch {
  project = await j('/rest/api/3/project', { method: 'POST', body: JSON.stringify({
    key: KEY, name: 'IndustryBridge Demo', projectTypeKey: 'business', leadAccountId: me.accountId,
    projectTemplateKey: 'com.atlassian.jira-core-project-templates:jira-core-simplified-task-tracking',
    description: 'Fictional company challenges for the IndustryBridge for Jira demo.',
  }) });
  console.log(`Created project ${KEY}`);
}
const meta = await j(`/rest/api/3/issue/createmeta/${KEY}/issuetypes`);
const types = meta.issueTypes ?? meta.values ?? [];
const type = types.find((t) => /task/i.test(t.name) && !t.subtask) ?? types.find((t) => !t.subtask);
const existing = await j('/rest/api/3/search/jql', { method: 'POST', body: JSON.stringify({ jql: `project = ${KEY}`, fields: ['summary'], maxResults: 100 }) });
const have = new Set((existing.issues ?? []).map((i) => i.fields.summary));
for (const [summary, paras] of CHALLENGES) {
  if (have.has(summary)) { console.log(`Exists: ${summary}`); continue; }
  const issue = await j('/rest/api/3/issue', { method: 'POST', body: JSON.stringify({ fields: {
    project: { key: KEY }, issuetype: { id: type.id }, summary, description: doc(paras) } }) });
  console.log(`Created ${issue.key}: https://${site}/browse/${issue.key}`);
}
