// IndustryBridge for Jira · overview page resolver. Reads only: it never writes to Jira and never calls a model.
import api, { route } from '@forge/api';
import { summarize, STAGE_LABELS } from './overview.js';

const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,19}$/;
const FIELDS = ['summary', 'status', 'labels', 'created', 'updated', 'assignee', 'comment'];
export const MAX_ISSUES = 200;

/** JQL for the page: the project's issues, or (no project, e.g. a global page) every issue IndustryBridge touched. */
export function overviewJql(projectKey) {
  if (projectKey) {
    if (!PROJECT_KEY.test(projectKey)) throw new Error(`"${projectKey}" is not a Jira project key.`);
    return `project = "${projectKey}" ORDER BY updated DESC`;
  }
  return `labels in (${STAGE_LABELS.join(', ')}) ORDER BY updated DESC`;
}

/** Issues from /rest/api/3/search/jql, newest first, up to MAX_ISSUES. `requestJira` is injectable for tests. */
export async function searchIssues(jql, requestJira) {
  const issues = [];
  let nextPageToken;
  do {
    const res = await requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jql, fields: FIELDS, maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) }),
    });
    if (!res.ok) throw new Error(`Jira answered HTTP ${res.status} when listing issues.`);
    const body = await res.json();
    issues.push(...(body.issues ?? []));
    nextPageToken = body.isLast === false || body.nextPageToken ? body.nextPageToken : undefined;
  } while (nextPageToken && issues.length < MAX_ISSUES);
  return { issues: issues.slice(0, MAX_ISSUES), truncated: issues.length >= MAX_ISSUES && Boolean(nextPageToken) };
}

/** Resolver "dashboardOverview": the whole overview page model for the project in view. */
export async function dashboardOverview({ context, requestJira } = {}) {
  const project = context?.extension?.project ?? {};
  const projectKey = project.key ?? null;
  try {
    const call = requestJira ?? ((r, init) => api.asUser().requestJira(r, init));
    const { issues, truncated } = await searchIssues(overviewJql(projectKey), call);
    return { ok: true, project: { key: projectKey, name: project.name ?? projectKey }, ...summarize(issues, { truncated }) };
  } catch (e) {
    console.error('dashboardOverview', e);
    return { ok: false, error: e?.message ?? 'Could not load the overview.' };
  }
}
