// A stand-in for the public model router, the expert search and the web search: answers with JSON that fits the schema in the prompt.
const WORDS = 'clear careful local useful tested practical simple strong early honest'.split(' ');
let n = 0;
const text = () => `${WORDS[n++ % 10]} ${WORDS[n++ % 10]} sample ${n}`;

function make(s, name, prompt) {
  if (s.enum) return s.enum[n++ % s.enum.length];
  switch (s.type) {
    case 'object': if (s.properties && s.properties.one_competition) return event(prompt);
      return Object.fromEntries(Object.entries(s.properties || {}).map(([k, v]) => [k, make(v, k, prompt)]));
    case 'array': {
      if (name === 'keywords') return ['PCB', 'solder joint', 'AOI', 'defect detection', 'machine vision', 'inspection', 'edge AI'];
      if (name === 'lanes') return /<first_round>/.test(prompt) ? [] : ['Floor makers', 'Coating shops'].map((kind, i) => ({ kind, why: 'They could solve it.', must_show: 'makes this', queries: [`sample ${kind.toLowerCase()} Malaysia`, `other ${kind.toLowerCase()} words`] }));
      if (name === 'companies') return hunted(prompt);
      const ids = name === 'solvers' ? prompt.match(/^S\d+(?= \[)/gm) : name === 'bids' ? prompt.match(/^B\d+(?= by )/gm) : name === 'emails' ? prompt.match(/^M\d+(?=: )/gm) : null;
      const crew = /You are the Scorer/.test(prompt), hard = name === 'solvers' && !crew && /safety notices|leads static away/i.test(prompt);   // the two sample problems that nobody on the list fits
      const demo = id => name === 'solvers' && /\(demo/.test(prompt.split('\n').find(l => l.startsWith(id + ' ')) || '');
      if (ids) return ids.map(id => ({ ...make(s.items, '', prompt), id, ...(demo(id) ? { fit_topic: 95, fit_industry: 95, fit_recent: 95, fit_impact: 95, fit_capacity: 95 } : {}), ...(crew ? { fit_topic: 90, fit_industry: 85, fit_recent: 90, fit_impact: 90, fit_capacity: 85 } : {}), ...(hard ? { fit_topic: 20, fit_industry: 30, fit_recent: 20, fit_impact: 20, fit_capacity: 30 } : {}) }));
      return Array.from({ length: Math.max(3, s.minItems || 0) }, () => make(s.items || { type: 'string' }, name, prompt));
    }
    case 'integer': case 'number':
      if (/week/.test(name)) return 1 + (n++ % 6);
      if (/market_low/.test(name)) return 40000;
      if (/market_high/.test(name)) return 80000;
      if (/innovation|creativity|functionality/.test(name)) return 4 + (n++ % 5);
      if (name === 'track_open' && /static electricity|leads static away/.test(prompt)) return 10;   // no floor from students
      if (/team_size/.test(name)) return name.startsWith('min') ? 3 : 5;
      return 60 + (n++ % 35);
    case 'boolean': return name === 'answer_holds' ? /Answer: It did a hall/.test(prompt) : n++ % 2 === 0;
    default: return name === 'format' ? 'hybrid' : name === 'brief_summary' && /safety notices/.test(prompt) ? 'New line workers cannot read the safety notices.' : name === 'brief_summary' && /static electricity/.test(prompt) ? 'The old floor no longer leads static away.' : text();
  }
}

/* The partner hunt: four made-up companies on made-up sites. The second one proves nothing, the third gets an objection that stands, the fourth one that is answered. */
const SITES = ['Lantai Satu', 'Kedai Dua', 'Salut Tiga', 'Lapis Empat'].map((n, i) => ({ name: n + ' Sdn Bhd', site: n.toLowerCase().replace(' ', '') + '.mock-site.my', floor: i < 2 }));
const pageOf = c => `${c.name}\nWe make and lay special floors for factories in Melaka since 1999.\nOur last project was a hall of 900 square metres for a chip maker.\nWrite to us: [email removed]\n${'We work on weekends too. '.repeat(12)}`;
function hunted(prompt) {
  const ids = [...prompt.matchAll(/<company id="(C\d+)"[^>]*>\n(.+)/g)].map(m => [m[1], m[2]]), against = [...prompt.matchAll(/^(C\d+) (.+?): /gm)].map(m => [m[1], m[2]]), is = (n, i) => n.startsWith(SITES[i].name.slice(0, 6));
  if (/must_prove=/.test(prompt)) return ids.map(([id, n]) => ({ id, legal_name: n, state: 'Melaka', what: 'Makes and lays floors.', does_it: is(n, 1) ? 'no' : is(n, 2) ? 'partly' : 'yes',
    facts: [{ kind: 'service', claim: 'It makes floors.', quote: 'We make and lay special floors for factories' }, { kind: 'client', claim: 'NASA buys here.', quote: 'NASA buys all its floors from us' }] }));
  if (against.length) return against.map(([id, n]) => ({ id, objection: 'It may not know chip factories.', severity: is(n, 0) ? 'minor' : 'serious', ask: 'How long does one weekend part take?' }));
  return ids.map(([id, n]) => ({ id, claim: is(n, 3) ? 'It did a hall for a chip maker.' : '', quote: is(n, 3) ? 'Our last project was a hall of 900 square metres for a chip maker' : '' }));
}
/* Event Scout: one page about a competition far in the future, one that is a list of events. */
const EVENTS = ['Piala Kod Kampung', 'Events this month'].map((name, i) => ({ name, url: `https://acara${i + 1}.mock-site.my/hackathon`, site: `acara${i + 1}.mock-site.my` }));
const eventPage = e => `${e.name}\nOrganised by Kelab Demo.\nRegistration closes 5 March 2097. We build on 12-13 March 2097 in Melaka.\n${'Bring your own laptop, please. '.repeat(12)}`;
function event(prompt) {
  const e = EVENTS.find(x => prompt.includes(x.url)), at = (date, quote) => ({ date, quote });
  return { one_competition: e === EVENTS[0] ? 'yes' : 'no', name: e.name, organiser: 'Kelab Demo', kind: 'hackathon', theme: 'Coding', about: 'Students build an app for a village shop.', students_can_join: 'yes', in_malaysia_or_online: 'yes', format: 'physical', place: 'Melaka',
    registration_closes: at('2097-03-05', 'Registration closes 5 March 2097'), starts: at('2097-03-12', '12-13 March 2097'), ends: at('2097-03-13', '12-13 March 2097'), prize: { rm: 9000, quote: 'RM 9,000 to win' } };
}
function research({ name, arguments: a }) {
  const e = EVENTS.find(x => x.url === a.url);
  if (e) return a.ticket === 't:' + e.site ? { url: a.url, site: e.site, title: e.name, text: eventPage(e) } : null;
  if (/hackathon/.test(a.query || '')) return { provider: 'mock', model: 'mock-search', companies: [], sources: [], results: EVENTS.map(x => ({ title: x.name, url: x.url, site: x.site, ticket: 't:' + x.site })) };
  if (name === 'read_company_page') { const site = new URL(a.url).hostname, c = SITES.find(x => x.site === site); return a.ticket === 't:' + site && c ? { url: a.url, site, title: c.name, text: pageOf(c) } : null; }
  const hit = SITES.filter(c => c.floor === /floor makers/.test(a.query) && a.query.startsWith('sample'));
  return { provider: 'mock', model: 'mock-search', companies: hit.map(c => ({ name: c.name, website: `https://${c.site}/`, state: '', what_they_do: '' })), sources: [], results: hit.map(c => ({ title: c.name, url: `https://${c.site}/`, site: c.site, ticket: 't:' + c.site })) };
}

export function mockNet({ fail = () => false, seen = [] } = {}) {
  return { url: 'https://backend.test', key: 'public', fetch: async (url, init) => {
    seen.push(String(url));
    const body = JSON.parse(init.body);
    if (fail(url, body)) return new Response('{"error":{"message":"busy"}}', { status: 500 });
    if (String(url).endsWith('/ib-match')) return Response.json({ jsonrpc: '2.0', id: 1, result: { isError: true, content: [] } });
    if (String(url).endsWith('/ib-research')) { const out = research(body.params); return Response.json({ jsonrpc: '2.0', id: 1, result: out ? { content: [], structuredContent: { result: out } } : { isError: true, content: [{ type: 'text', text: 'Only pages from a search result can be opened.' }] } }); }
    const schema = JSON.parse(body.messages[0].content.split('\n').slice(1).join('\n'));
    const prompt = body.messages.map(m => m.content).join('\n');
    return Response.json({ choices: [{ message: { content: JSON.stringify(make(schema, '', prompt)) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }, { headers: { 'x-ib-model': 'groq/mock-model' } });
  } };
}
