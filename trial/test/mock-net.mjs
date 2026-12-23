// A stand-in for the public model router and the expert search: answers with JSON that fits the schema in the prompt.
const WORDS = 'clear careful local useful tested practical simple strong early honest'.split(' ');
let n = 0;
const text = () => `${WORDS[n++ % 10]} ${WORDS[n++ % 10]} sample ${n}`;

function make(s, name, prompt) {
  if (s.enum) return s.enum[n++ % s.enum.length];
  switch (s.type) {
    case 'object': return Object.fromEntries(Object.entries(s.properties || {}).map(([k, v]) => [k, make(v, k, prompt)]));
    case 'array': {
      if (name === 'keywords') return ['PCB', 'solder joint', 'AOI', 'defect detection', 'machine vision', 'inspection', 'edge AI'];
      const ids = name === 'solvers' ? prompt.match(/^S\d+(?= \[)/gm) : name === 'bids' ? prompt.match(/^B\d+(?= by )/gm) : name === 'emails' ? prompt.match(/^M\d+(?=: )/gm) : null;
      const hard = name === 'solvers' && /safety notices/i.test(prompt);   // the sample problem that nobody fits
      const demo = id => name === 'solvers' && /\(demo/.test(prompt.split('\n').find(l => l.startsWith(id + ' ')) || '');
      if (ids) return ids.map(id => ({ ...make(s.items, '', prompt), id, ...(demo(id) ? { fit_topic: 95, fit_industry: 95, fit_recent: 95, fit_impact: 95, fit_capacity: 95 } : {}), ...(hard ? { fit_topic: 20, fit_industry: 30, fit_recent: 20, fit_impact: 20, fit_capacity: 30 } : {}) }));
      return Array.from({ length: Math.max(3, s.minItems || 0) }, () => make(s.items || { type: 'string' }, name, prompt));
    }
    case 'integer': case 'number':
      if (/week/.test(name)) return 1 + (n++ % 6);
      if (/market_low/.test(name)) return 40000;
      if (/market_high/.test(name)) return 80000;
      if (/innovation|creativity|functionality/.test(name)) return 4 + (n++ % 5);
      if (/team_size/.test(name)) return name.startsWith('min') ? 3 : 5;
      return 60 + (n++ % 35);
    case 'boolean': return n++ % 2 === 0;
    default: return name === 'format' ? 'hybrid' : name === 'brief_summary' && /safety notices/.test(prompt) ? 'New line workers cannot read the safety notices.' : text();
  }
}

export function mockNet({ fail = () => false, seen = [] } = {}) {
  return { url: 'https://backend.test', key: 'public', fetch: async (url, init) => {
    seen.push(String(url));
    const body = JSON.parse(init.body);
    if (fail(url, body)) return new Response('{"error":{"message":"busy"}}', { status: 500 });
    if (String(url).endsWith('/ib-match')) return Response.json({ jsonrpc: '2.0', id: 1, result: { isError: true, content: [] } });
    const schema = JSON.parse(body.messages[0].content.split('\n').slice(1).join('\n'));
    const prompt = body.messages.map(m => m.content).join('\n');
    return Response.json({ choices: [{ message: { content: JSON.stringify(make(schema, '', prompt)) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }, { headers: { 'x-ib-model': 'groq/mock-model' } });
  } };
}
