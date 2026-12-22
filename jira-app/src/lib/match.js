// IndustryBridge for Jira · shared expert search (used by the issue panel and the Rovo action).
// Calls the existing IndustryBridge MCP server "ib-match" (Supabase Edge Function), tool search_experts.
// Only the public publishable key is used: Row Level Security on the backend decides what it may read.

export const IB_MATCH_URL = 'https://iobdfmahakcpimtktvbv.supabase.co/functions/v1/ib-match';
export const IB_PUBLISHABLE_KEY = 'sb_publishable_LTsjlR8bK_M3-Sp3PhnZdA_ymeDNm5i';
export const MAX_QUERY_CHARS = 2000;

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

/**
 * Top experts for a problem text. Issue text is treated as confidential company data, so the backend never sends
 * it to a model provider that trains on data.
 */
export async function searchExperts(query, { limit = 3, fetchImpl = fetch } = {}) {
  const text = String(query ?? '').trim();
  if (!text) throw new MatchError('The issue has no summary or description to match on.');
  let res;
  try {
    res = await fetchImpl(IB_MATCH_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', apikey: IB_PUBLISHABLE_KEY },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: 'search_experts', arguments: { query: text, confidential: true, limit } },
      }),
    });
  } catch (e) {
    throw new MatchError(`Could not reach the IndustryBridge backend (${e?.message ?? e}).`);
  }
  if (!res.ok) throw new MatchError(`The IndustryBridge backend answered HTTP ${res.status}.`);
  const body = await res.json().catch(() => null);
  if (body?.error) throw new MatchError(`IndustryBridge backend error: ${body.error.message ?? 'unknown'}.`);
  const result = body?.result;
  if (!result) throw new MatchError('The IndustryBridge backend sent an empty answer.');
  if (result.isError) throw new MatchError(result.content?.[0]?.text ?? 'The expert search failed.');
  let rows = result.structuredContent?.result;
  if (rows === undefined) {
    try { rows = JSON.parse(result.content?.[0]?.text ?? 'null'); } catch { rows = null; }
  }
  if (!Array.isArray(rows)) throw new MatchError('The IndustryBridge backend sent results in an unexpected format.');
  return rows.slice(0, limit).map((r) => toExpert(r, text));
}

/** One expert, with a score and a short reason the user can read. */
export function toExpert(r, query = '') {
  const fields = Array.isArray(r.fields) ? r.fields : [];
  const pubs = Array.isArray(r.top_publications) ? r.top_publications : [];
  const STOP = new Set(['with', 'from', 'that', 'this', 'using', 'based', 'system', 'systems', 'techniques', 'advanced', 'analysis']);
  const tokens = (t) => (String(t).toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).filter((w) => !STOP.has(w));
  const words = tokens(query);
  // "solder" matches "soldering", "defects" matches "defect".
  const same = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));
  const hit = (t) => tokens(t).some((w) => words.some((q) => same(w, q)));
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
    reason: parts.length ? `${parts.join('; ')}.` : 'Matched on the issue text.',
    score: vector ? Math.round(r.similarity * 100) : null,
    scoreLabel: vector ? `${Math.round(r.similarity * 100)}% semantic match` : `keyword match (${r.keyword_hits ?? 0} hits)`,
    openToIndustry: r.open_to_industry === true,
    hIndex: r.h_index ?? null,
    profileUrl: r.profile_url ?? null,
  };
}

/** The shortlist as an Atlassian Document Format comment. */
export function shortlistComment(experts, issueKey) {
  const text = (t, marks) => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });
  const items = experts.map((e, i) => ({
    type: 'listItem',
    content: [{ type: 'paragraph', content: [
      text(`${i + 1}. ${e.name}`, [{ type: 'strong' }]),
      text(` (${[e.title, e.affiliation].filter(Boolean).join(', ') || 'affiliation not listed'}) · ${e.scoreLabel}`),
      { type: 'hardBreak' },
      text(e.reason),
      ...(e.profileUrl ? [{ type: 'hardBreak' }, text('Profile', [{ type: 'link', attrs: { href: e.profileUrl } }])] : []),
    ] }],
  }));
  return {
    type: 'doc', version: 1,
    content: [
      { type: 'paragraph', content: [text('IndustryBridge expert shortlist', [{ type: 'strong' }]),
        text(` for ${issueKey}, matched on the issue summary and description.`)] },
      { type: 'bulletList', content: items },
      { type: 'paragraph', content: [text('Generated by IndustryBridge for Jira. Contact details are shared only through IndustryBridge, with the expert\'s consent.', [{ type: 'em' }])] },
    ],
  };
}

/** Text answer for the Rovo agent. */
export function expertsForAgent(experts, source) {
  if (!experts.length) return `No experts matched ${source}. Try adding more technical detail to the issue.`;
  return JSON.stringify({ source, experts: experts.map(({ name, title, affiliation, fields, reason, scoreLabel, openToIndustry, profileUrl }) =>
    ({ name, title, affiliation, fields, reason, match: scoreLabel, openToIndustry, profileUrl })) });
}
