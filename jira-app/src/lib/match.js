// IndustryBridge for Jira · shared matching code (issue panel, Rovo actions and the Rovo MCP tools all use it).
// Calls the existing IndustryBridge MCP servers (Supabase Edge Functions): ib-match (experts, partners) and
// ib-research (papers). Only the public publishable key is used: Row Level Security decides what it may read.

export const IB_BASE = 'https://iobdfmahakcpimtktvbv.supabase.co/functions/v1/';
export const IB_MATCH_URL = `${IB_BASE}ib-match`;
export const IB_PUBLISHABLE_KEY = 'sb_publishable_LTsjlR8bK_M3-Sp3PhnZdA_ymeDNm5i';
export const MAX_QUERY_CHARS = 2000;
export const MIN_SIMILARITY = 0.42;

export class MatchError extends Error {}

/** Plain text from Jira's Atlassian Document Format (or a plain string). */
export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join('');
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const inner = adfToText(node.content ?? []);
  const block = ['paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock', 'tableRow'].includes(node.type);
  return block ? `${inner}\n` : inner;
}

/** The search text for an issue: its summary, then its description, trimmed. */
export function issueQuery(summary, description) {
  const text = [summary ?? '', adfToText(description)].join('\n').replace(/\s+/g, ' ').trim();
  return text.slice(0, MAX_QUERY_CHARS);
}

/** Calls one tool of an IndustryBridge MCP server and returns its structured result. Never invents results. */
export async function callTool(server, name, args, { fetchImpl = fetch, timeoutMs = 10_000 } = {}) {
  let res;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    res = await fetchImpl(`${IB_BASE}${server}`, {
      ...(ctl ? { signal: ctl.signal } : {}),
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', apikey: IB_PUBLISHABLE_KEY },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw new MatchError(`The IndustryBridge ${name.replace(/_/g, ' ')} took too long. Please try again.`);
    throw new MatchError(`Could not reach the IndustryBridge backend (${e?.message ?? e}).`);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!res.ok) throw new MatchError(`The IndustryBridge backend answered HTTP ${res.status}.`);
  const body = await res.json().catch(() => null);
  if (body?.error) throw new MatchError(`IndustryBridge backend error: ${body.error.message ?? 'unknown'}.`);
  const result = body?.result;
  if (!result) throw new MatchError('The IndustryBridge backend sent an empty answer.');
  if (result.isError) throw new MatchError(result.content?.[0]?.text ?? `The ${name} search failed.`);
  let data = result.structuredContent?.result;
  if (data === undefined) {
    try { data = JSON.parse(result.content?.[0]?.text ?? 'null'); } catch { data = null; }
  }
  return data;
}

const asList = (data, what) => {
  if (!Array.isArray(data)) throw new MatchError(`The IndustryBridge backend sent ${what} in an unexpected format.`);
  return data;
};

// ---------------------------------------------------------------- word matching for readable reasons
const STOP = new Set(['with', 'from', 'that', 'this', 'using', 'based', 'system', 'systems', 'techniques', 'advanced',
  'analysis', 'their', 'there', 'about', 'which', 'have', 'they', 'what', 'want', 'were', 'more', 'than', 'into',
  'every', 'still', 'other', 'also', 'such', 'only', 'them', 'been', 'make', 'per', 'shift', 'fine', 'around', 'zero',
  'fictional', 'demo', 'false', 'line', 'lines', 'machine', 'machines', 'real', 'half', 'halves', 'plant', 'need', 'needs']);
export const tokens = (t) => (String(t ?? '').toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).filter((w) => !STOP.has(w));
// "solder" matches "soldering", "defects" matches "defect".
const same = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));
export function matcher(query) {
  const words = tokens(query);
  const hitWords = (t) => [...new Set(tokens(t).filter((w) => words.some((q) => same(w, q))))];
  return { hit: (t) => hitWords(t).length > 0, hitWords };
}

// ---------------------------------------------------------------- experts
/**
 * Top experts for a problem text. Issue text is treated as confidential company data, so the backend never sends
 * it to a model provider that trains on data.
 */
export async function searchExperts(query, { limit = 3, fetchImpl = fetch } = {}) {
  const text = String(query ?? '').trim();
  if (!text) throw new MatchError('The issue has no summary or description to match on.');
  const rows = asList(await callTool('ib-match', 'search_experts', { query: text, confidential: true, limit: limit + 3 }, { fetchImpl, timeoutMs: 15_000 }), 'experts');
  // Live check: gibberish or off-topic text still gets ~35-37% similarity; real matches score 49-62%. Below the floor
  // an expert is not shown, so a weak query says "no experts matched" instead of looking confident.
  // Fictional demo experts (seed codes DX..., "(demo expert)", "Demo Research Lab (fictional)") are never shown in Jira.
  const relevant = rows.filter((r) => !isDemoExpert(r)).filter((r) => !(r.method === 'vector' && typeof r.similarity === 'number' && r.similarity < MIN_SIMILARITY));
  return relevant.slice(0, limit).map((r) => toExpert(r, text));
}

export function isDemoExpert(r) {
  return /^DX\d/i.test(String(r.code ?? '')) || /\bdemo\b|fictional/i.test(`${r.name ?? ''} ${r.university ?? ''} ${r.source ?? ''}`);
}

/** One expert, with a score and a short reason the user can read. */
export function toExpert(r, query = '') {
  const { hit } = matcher(query);
  const fields = Array.isArray(r.fields) ? r.fields : [];
  const pubs = Array.isArray(r.top_publications) ? r.top_publications : [];
  const matchedFields = fields.filter(hit);
  const shownFields = (matchedFields.length ? matchedFields : fields).slice(0, 3);
  const pub = pubs.find(hit) ?? pubs[0];
  const parts = [];
  if (shownFields.length) parts.push(`Works on ${shownFields.join(', ')}`);
  if (pub) parts.push(`publication: "${pub}"`);
  const vector = r.method === 'vector' && typeof r.similarity === 'number';
  return {
    id: r.id ?? r.code ?? r.name,
    name: r.name ?? 'Unnamed expert',
    title: r.title ?? '',
    affiliation: [r.department, r.faculty, r.university].filter(Boolean).join(', '),
    university: r.university ?? '',
    fields,
    matchedFields,
    reason: parts.length ? `${parts.join('; ')}.` : 'Matched on the issue text.',
    score: vector ? Math.round(r.similarity * 100) : null,
    scoreLabel: vector ? `${Math.round(r.similarity * 100)}% semantic match` : `keyword match (${r.keyword_hits ?? 0} hits)`,
    openToIndustry: r.open_to_industry === true,
    hIndex: r.h_index ?? null,
    citations: r.citations ?? null,
    profileUrl: r.profile_url ?? null,
  };
}

// ---------------------------------------------------------------- solution companies
/** Malaysian solution companies whose services, clients and past projects match the problem (keyword search). */
export async function searchPartners(query, { limit = 3, state, fetchImpl = fetch } = {}) {
  const text = String(query ?? '').trim();
  if (!text) throw new MatchError('Nothing to match companies on.');
  const rows = asList(await callTool('ib-match', 'search_partners', { query: text, limit: limit + 3, ...(state ? { state } : {}) }, { fetchImpl }), 'companies');
  // Real, verified companies first; demo partners only fill the list.
  // A company with no matching word is the backend's default list, not a match (live: Malay text got 3 with reason ".").
  const all = rows.map((r) => toPartner(r, text)).filter((p) => p.matchedTerms.length > 0 || p.reason !== ".");
  return [...all.filter((p) => !p.demo), ...all.filter((p) => p.demo)].slice(0, limit);
}

export function toPartner(r, query = '') {
  const { hitWords } = matcher(query);
  const projects = Array.isArray(r.projects) ? r.projects : [];
  const matched = hitWords([r.services, ...projects.map((p) => [p.title, p.industry, p.tech].join(' '))].join(' '));
  const demo = /demo|fictional/i.test(`${r.company} ${r.size} ${r.clients}`);
  const project = projects[0];
  return {
    id: r.id ?? r.code ?? r.company,
    company: r.company ?? 'Unnamed company',
    state: r.state ?? '',
    size: r.size ?? '',
    services: r.services ?? '',
    clients: r.clients ?? '',
    website: r.website ?? null,
    verified: r.verified === true,
    demo,
    hits: r.hits ?? matched.length,
    matchedTerms: matched.slice(0, 6),
    reason: [matched.length ? `Matches ${matched.slice(0, 5).join(', ')}` : '',
      project ? `past project: "${project.title}"${project.year ? ` (${project.year})` : ''}` : ''].filter(Boolean).join('; ') + '.',
  };
}

// ---------------------------------------------------------------- research evidence
/**
 * The topic to look up papers on. It is built from the PUBLIC research fields of the matched experts, never from the
 * issue text, so no confidential words leave IndustryBridge for the public OpenAlex API.
 */
export function researchTopic(experts) {
  const fields = experts.flatMap((e) => (e.matchedFields?.length ? e.matchedFields : e.fields ?? []).slice(0, 1));
  const words = [];
  for (const w of fields.flatMap((f) => tokens(f))) if (!words.some((x) => same(x, w))) words.push(w);
  return words.slice(0, 6).join(' ');
}

export async function searchPapers(topic, { limit = 3, fetchImpl = fetch, timeoutMs } = {}) {
  const q = String(topic ?? '').trim();
  if (!q) return [];
  const year = new Date().getUTCFullYear();
  const rows = asList(await callTool('ib-research', 'search_papers', { query: q, malaysia: true, from_year: year - 6, limit }, { fetchImpl, ...(timeoutMs ? { timeoutMs } : {}) }), 'papers');
  return rows.slice(0, limit).map((p) => ({
    title: p.title ?? 'Untitled',
    year: p.year ?? null,
    citations: p.citations ?? 0,
    venue: p.venue ?? '',
    url: p.doi ?? p.openalex_id ?? null,
    authors: (p.authors ?? []).map((a) => a.name).filter(Boolean).slice(0, 3),
    malaysianInstitutions: [...new Set((p.authors ?? []).flatMap((a) => a.institutions ?? [])
      .filter((i) => /malaysia|universiti|\bum\b|usm|utm|ukm|upm|utem|unimap|uitm|mmu|taylor|sunway|monash|nottingham|heriot/i.test(i)))].slice(0, 3),
  }));
}

// ---------------------------------------------------------------- bridge plan
/** Experts + companies (in parallel), then research evidence on the experts' public topics. Parts fail separately. */
export async function bridgePlan(query, { fetchImpl = fetch, limit = 3 } = {}) {
  const t0 = Date.now();
  const [experts, partners] = await Promise.allSettled([
    searchExperts(query, { limit, fetchImpl }), searchPartners(query, { limit, fetchImpl }),
  ]);
  const plan = {
    experts: experts.status === 'fulfilled' ? experts.value : [],
    partners: partners.status === 'fulfilled' ? partners.value : [],
    papers: [], topic: '', errors: {},
  };
  if (experts.status === 'rejected') plan.errors.experts = experts.reason?.message ?? 'Expert search failed.';
  if (partners.status === 'rejected') plan.errors.partners = partners.reason?.message ?? 'Company search failed.';
  plan.topic = researchTopic(plan.experts);
  // Forge stops a function at 25 s: only look for papers when there is time left.
  const left = 21_000 - (Date.now() - t0);
  if (plan.topic && left > 3_000) {
    try { plan.papers = await searchPapers(plan.topic, { limit, fetchImpl, timeoutMs: left }); } catch (e) { plan.errors.papers = e.message; }
  } else if (plan.topic) {
    plan.errors.papers = 'Skipped the research search to stay within the time limit. Rebuild to try again.';
  }
  if (!plan.experts.length && !plan.partners.length && Object.keys(plan.errors).length) {
    throw new MatchError(plan.errors.experts ?? plan.errors.partners);
  }
  return plan;
}

// ---------------------------------------------------------------- Jira comment (ADF)
// One space at either end is kept: comments are built from pieces such as "IndustryBridge plan" + " for IB-1".
const clean = (v, max = 400) => { const s = String(v ?? '').replace(/\s+/g, ' ').slice(0, max); return s.trim() ? s : ''; };
const t = (text, marks) => ({ type: 'text', text: clean(text), ...(marks ? { marks } : {}) });
const okUrl = (u) => (/^https:\/\/[^\s]+$/i.test(String(u ?? '')) ? String(u) : null);
const link = (text, href) => (okUrl(href) ? t(text, [{ type: 'link', attrs: { href: okUrl(href) } }]) : t(text));
const strong = (text) => t(text, [{ type: 'strong' }]);
// Jira rejects empty text nodes and a paragraph may not start or end with a line break.
const para = (...content) => {
  const nodes = content.filter((n) => n && (n.type !== 'text' || n.text));
  while (nodes[0]?.type === 'hardBreak') nodes.shift();
  while (nodes.at(-1)?.type === 'hardBreak') nodes.pop();
  const out = nodes.filter((n, i) => !(n.type === 'hardBreak' && nodes[i + 1]?.type === 'hardBreak'));
  return { type: 'paragraph', content: out.length ? out : [{ type: 'text', text: '-' }] };
};
const bullets = (items) => ({ type: 'bulletList', content: items.map((c) => ({ type: 'listItem', content: [para(...c)] })) });
const heading = (text) => ({ type: 'heading', attrs: { level: 3 }, content: [t(text)] });

/** The Bridge plan (or an experts-only shortlist) as an Atlassian Document Format comment. */
export function planComment(plan, issueKey) {
  const experts = plan.experts ?? [];
  const partners = plan.partners ?? [];
  const papers = plan.papers ?? [];
  const content = [
    para(strong('IndustryBridge plan'), t(` for ${issueKey}: who can solve this, who can build it, and the evidence.`)),
  ];
  if (experts.length) {
    content.push(heading('University experts'), bullets(experts.map((e, i) => [
      strong(`${i + 1}. ${e.name}`),
      t(` (${[e.title, e.affiliation].filter(Boolean).join(', ') || 'affiliation not listed'}) · ${e.scoreLabel}`),
      { type: 'hardBreak' }, t(e.reason),
      ...(e.profileUrl ? [{ type: 'hardBreak' }, link('Research profile', e.profileUrl)] : []),
    ])));
  }
  if (partners.length) {
    content.push(heading('Solution companies'), bullets(partners.map((p, i) => [
      strong(`${i + 1}. ${p.company}`), t(` (${[p.state, p.size].filter(Boolean).join(', ')})${p.demo ? ' · demo data' : ''}`),
      { type: 'hardBreak' }, t(p.services), { type: 'hardBreak' }, t(p.reason),
      ...(p.website ? [{ type: 'hardBreak' }, link('Website', p.website)] : []),
    ])));
  }
  if (papers.length) {
    content.push(heading('Research evidence (Malaysian authors)'), bullets(papers.map((p) => [
      p.url ? link(p.title, p.url) : t(p.title),
      t(` (${[p.venue, p.year].filter(Boolean).join(', ')}; ${p.citations} citations)`),
      ...(p.malaysianInstitutions.length ? [{ type: 'hardBreak' }, t(p.malaysianInstitutions.join(', '))] : []),
    ])));
  }
  content.push(para(t('Generated by IndustryBridge for Jira. Contact details are shared only through IndustryBridge, with consent.', [{ type: 'em' }])));
  return { type: 'doc', version: 1, content };
}

/** Back compatible: an experts-only shortlist. */
export const shortlistComment = (experts, issueKey) => planComment({ experts }, issueKey);

// ---------------------------------------------------------------- Rovo answers
export function forAgent(kind, items, source) {
  if (!items.length) return `No ${kind} matched ${source}. Try adding more technical detail.`;
  return JSON.stringify({ source, [kind]: items });
}

export function expertsForAgent(experts, source) {
  return forAgent('experts', experts.map(({ name, title, affiliation, fields, reason, scoreLabel, openToIndustry, profileUrl }) =>
    ({ name, title, affiliation, fields, reason, match: scoreLabel, openToIndustry, profileUrl })), source);
}

export function planForAgent(plan, source) {
  return JSON.stringify({
    source,
    experts: plan.experts.map(({ name, affiliation, reason, scoreLabel, profileUrl }) => ({ name, affiliation, reason, match: scoreLabel, profileUrl })),
    solutionCompanies: plan.partners.map(({ company, state, services, reason, website, demo }) => ({ company, state, services, reason, website, demoData: demo })),
    researchEvidence: plan.papers.map(({ title, year, venue, citations, url, malaysianInstitutions }) => ({ title, year, venue, citations, url, malaysianInstitutions })),
    researchTopic: plan.topic,
    errors: plan.errors,
  });
}
