// IndustryBridge for Jira · trust card client: calls the live MCP server ib-trust, tool verify_agent, with the
// publishable key only. ib-trust checks HTTPS, refused origins, whether the partner's agent files changed since first
// seen (SRI sha256) and our own history; it never claims an agent is honest. Only the address is sent, never issue text.
import { IB_PUBLISHABLE_KEY, MatchError } from '../../lib/match.js';

export const IB_TRUST_URL = 'https://iobdfmahakcpimtktvbv.supabase.co/functions/v1/ib-trust';

/** The same rule ib-trust applies, so obviously bad addresses fail fast with a clear message. */
export function looksLikeAgentUrl(raw) {
  let u;
  try { u = new URL(String(raw ?? '').trim()); } catch { return false; }
  return u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname.includes('.');
}

export async function verifyAgent(url, { fetchImpl = fetch } = {}) {
  const address = String(url ?? '').trim();
  if (!address) throw new MatchError('Give the partner agent address, e.g. https://partner.example/network.');
  if (address.length > 500) throw new MatchError('That address is too long.');
  let res;
  try {
    res = await fetchImpl(IB_TRUST_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', apikey: IB_PUBLISHABLE_KEY },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'verify_agent', arguments: { manifest_url: address } } }),
    });
  } catch (e) {
    throw new MatchError(`Could not reach the IndustryBridge trust service (${e?.message ?? e}).`);
  }
  if (!res.ok) throw new MatchError(`The IndustryBridge trust service answered HTTP ${res.status}.`);
  const body = await res.json().catch(() => null);
  if (body?.error) throw new MatchError(`Trust service error: ${body.error.message ?? 'unknown'}.`);
  const result = body?.result;
  if (!result) throw new MatchError('The trust service sent an empty answer.');
  if (result.isError) throw new MatchError(result.content?.[0]?.text ?? 'The trust check failed.');
  let card = result.structuredContent?.result;
  if (card === undefined) { try { card = JSON.parse(result.content?.[0]?.text ?? 'null'); } catch { card = null; } }
  if (!card || !['green', 'amber', 'red'].includes(card.verdict)) throw new MatchError('The trust service sent a card in an unexpected format.');
  return toTrustCard(card);
}

const VERDICT = {
  green: { label: 'Verified', appearance: 'success', summary: 'Same agent files as when IndustryBridge pinned them.' },
  amber: { label: 'Unverified', appearance: 'moved', summary: 'Not confirmed yet: first time seen, or the site did not answer.' },
  red: { label: 'Do not connect', appearance: 'removed', summary: 'A check failed. Do not let agents talk to this network until it is reviewed.' },
};

/** The card in the shape the panel shows: verdict, each check as passed / failed / not known, reasons. */
export function toTrustCard(c) {
  const ch = c.checks ?? {};
  const check = (label, value, detail) => ({ label, status: value === true ? 'pass' : value === false ? 'fail' : 'unknown', detail });
  const checks = [
    check('HTTPS address', ch.https, 'Only public HTTPS addresses are contacted.'),
    check('Site not refused', ch.origin_allowed, 'IndustryBridge keeps a list of sites it refuses.'),
    check('Site answers', ch.reachable, 'The agent manifest loaded.'),
    check('Valid agent network', ch.valid, 'The manifest and network file parse.'),
    check('Files unchanged', ch.digest_match, ch.first_seen ? 'First time seen: the files were pinned now.'
      : ch.pinned_at ? `Compared with the files pinned ${String(ch.pinned_at).slice(0, 10)}${ch.pinned_by === 'team' ? ' by the IndustryBridge team' : ''}.` : 'Nothing pinned to compare with.'),
    check('Clean history', (ch.history?.red_checks ?? 0) === 0, `${ch.history?.red_checks ?? 0} earlier red check(s).`),
  ];
  const v = VERDICT[c.verdict];
  return {
    verdict: c.verdict, label: v.label, appearance: v.appearance, summary: v.summary,
    networkUrl: c.network_url ?? null, origin: c.origin ?? null, network: c.network ?? null,
    checks, passed: checks.filter((x) => x.status === 'pass').length,
    reasons: Array.isArray(c.reasons) ? c.reasons : [],
    digests: { manifest: c.sri?.manifest ?? null, network: c.sri?.network ?? null },
    note: c.note ?? 'This card shows only what IndustryBridge can check. It does not prove the agent is honest.',
    checkedAt: new Date().toISOString(),
  };
}

/** The trust card as an Atlassian Document Format comment. */
export function trustComment(card, issueKey) {
  const t = (s, marks) => ({ type: 'text', text: String(s), ...(marks ? { marks } : {}) });
  const icon = { pass: '✔', fail: '✘', unknown: '–' };
  return {
    type: 'doc', version: 1,
    content: [
      { type: 'panel', attrs: { panelType: card.verdict === 'green' ? 'success' : card.verdict === 'amber' ? 'warning' : 'error' }, content: [
        { type: 'paragraph', content: [t('IndustryBridge trust card: ', [{ type: 'strong' }]), t(`${card.verdict.toUpperCase()} · ${card.label}`, [{ type: 'strong' }]),
          t(` for ${card.networkUrl ?? card.origin ?? 'the partner agent'}${issueKey ? ` (${issueKey})` : ''}.`)] },
        { type: 'paragraph', content: [t(card.summary)] },
      ] },
      { type: 'bulletList', content: card.checks.map((c) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [
        t(`${icon[c.status]} ${c.label}`, [{ type: 'strong' }]), t(` · ${c.detail}`)] }] })) },
      ...(card.reasons.length ? [{ type: 'paragraph', content: [t('Why: ', [{ type: 'strong' }]), t(card.reasons.join(' '))] }] : []),
      { type: 'paragraph', content: [t(`${card.note} Checked ${card.checkedAt.slice(0, 16).replace('T', ' ')} UTC.`, [{ type: 'em' }])] },
    ],
  };
}
