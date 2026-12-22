// IndustryBridge for Jira · students for a team, from the IndustryBridge backend (ib-data, tool find_teammates).
// Only the derived skill words are sent, never the issue text. No Forge imports, so it is unit-testable.
import { IB_PUBLISHABLE_KEY } from '../../lib/match.js';
import { toStudent } from './plan.js';

export const IB_DATA_URL = 'https://iobdfmahakcpimtktvbv.supabase.co/functions/v1/ib-data';
const PROGRAM = /^[A-Za-z0-9-]{2,64}$/;

/**
 * Students in a program who are still on their own, from ib-data find_teammates (the backend's matching rule).
 * Returns { students } or { unavailable: reason }. Never throws for a backend refusal: the plan still shows.
 */
export async function findStudents(program, skills, { fetchImpl = fetch, limit = 20 } = {}) {
  if (!program) return { unavailable: 'Enter an IndustryBridge program code to look for students.' };
  if (!PROGRAM.test(program)) return { unavailable: `"${program}" is not a program code.` };
  let res;
  try {
    res = await fetchImpl(IB_DATA_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', apikey: IB_PUBLISHABLE_KEY },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: 'find_teammates', arguments: { program, skills: skills.slice(0, 12), limit } } }),
    });
  } catch (e) {
    return { unavailable: `Could not reach the IndustryBridge backend (${e?.message ?? e}).` };
  }
  if (!res.ok) return { unavailable: `The IndustryBridge backend answered HTTP ${res.status}.` };
  const body = await res.json().catch(() => null);
  const result = body?.result;
  if (body?.error || !result) return { unavailable: `IndustryBridge backend error: ${body?.error?.message ?? 'empty answer'}.` };
  if (result.isError) {
    const msg = result.content?.[0]?.text ?? 'The student search failed.';
    return { unavailable: /log ?in/i.test(msg)
      ? 'Students are only shown to IndustryBridge members who are logged in, so this panel plans the roles. Share the plan on IndustryBridge to get matched.'
      : msg, loginRequired: /log ?in/i.test(msg) };
  }
  let rows = result.structuredContent?.result;
  if (rows === undefined) { try { rows = JSON.parse(result.content?.[0]?.text ?? 'null'); } catch { rows = null; } }
  if (!Array.isArray(rows)) return { unavailable: 'The IndustryBridge backend sent students in an unexpected format.' };
  return { students: rows.map(toStudent) };
}

