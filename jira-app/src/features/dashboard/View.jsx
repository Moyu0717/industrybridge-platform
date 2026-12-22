// IndustryBridge for Jira · overview page (jira:projectPage). Every number comes from this project's Jira issues.
import React, { useEffect, useState } from 'react';
import {
  Badge, BarChart, Box, Button, DonutChart, EmptyState, Heading, Inline, Link, Lozenge, SectionMessage, Spinner,
  Stack, Tab, TabList, TabPanel, Tabs, Text, Tooltip, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { fmtHours } from './overview.js';

// ---------- styles ----------
const page = xcss({ padding: 'space.300', maxWidth: '1400px' });
const hero = xcss({
  padding: 'space.300', borderRadius: 'border.radius.300', backgroundColor: 'color.background.accent.blue.subtlest',
  borderColor: 'color.border.accent.blue', borderWidth: 'border.width', borderStyle: 'solid',
});
const tile = xcss({
  padding: 'space.200', borderRadius: 'border.radius.200', backgroundColor: 'elevation.surface.raised',
  boxShadow: 'elevation.shadow.raised', minWidth: '170px', flexGrow: 1,
});
const panel = xcss({
  padding: 'space.200', borderRadius: 'border.radius.200', backgroundColor: 'elevation.surface.raised',
  boxShadow: 'elevation.shadow.raised',
});
const column = xcss({
  padding: 'space.150', borderRadius: 'border.radius.200', backgroundColor: 'color.background.neutral.subtle',
  borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', width: '196px', minHeight: '220px',
});
const issueCard = xcss({
  padding: 'space.100', borderRadius: 'border.radius', backgroundColor: 'elevation.surface.raised',
  boxShadow: 'elevation.shadow.raised',
});
const lane = xcss({ padding: 'space.150', borderRadius: 'border.radius.200', backgroundColor: 'color.background.neutral.subtle' });
const tabBody = xcss({ paddingTop: 'space.200' });
const arrow = xcss({ paddingInline: 'space.050', paddingTop: 'space.300' });

const STAGE_STYLE = {
  gray: ['color.border', 'accent-gray', 'default'],
  blue: ['color.border.accent.blue', 'accent-blue', 'inprogress'],
  teal: ['color.border.accent.teal', 'accent-teal', 'inprogress'],
  purple: ['color.border.accent.purple', 'accent-purple', 'new'],
  magenta: ['color.border.accent.magenta', 'accent-magenta', 'new'],
  orange: ['color.border.accent.orange', 'accent-orange', 'moved'],
  green: ['color.border.accent.green', 'accent-green', 'success'],
};
const nodeBox = Object.fromEntries(Object.entries(STAGE_STYLE).map(([k, [border]]) => [k, xcss({
  padding: 'space.150', borderRadius: 'border.radius.200', backgroundColor: 'elevation.surface.raised',
  boxShadow: 'elevation.shadow.raised', borderColor: border, borderWidth: 'border.width.outline', borderStyle: 'solid',
  width: '170px', minHeight: '118px',
})]));
const NODE_COLOR = { scoped: 'blue', matched: 'teal', hackathon: 'purple', team: 'magenta', comparing: 'orange', selected: 'green' };
const lozenge = (color) => STAGE_STYLE[color]?.[1] ?? 'default';

// ---------- pieces ----------
function Kpi({ label, value, note }) {
  return (
    <Box xcss={tile}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">{label}</Text>
        <Heading size="xlarge">{String(value)}</Heading>
        {note ? <Text size="small" color="color.text.subtlest">{note}</Text> : null}
      </Stack>
    </Box>
  );
}

function IssueCard({ c }) {
  return (
    <Box xcss={issueCard}>
      <Stack space="space.050">
        <Inline space="space.050" alignBlock="center" shouldWrap>
          <Link href={`/browse/${c.key}`}>{c.key}</Link>
          {c.status ? <Lozenge appearance={c.statusCategory === 'done' ? 'success' : c.statusCategory === 'indeterminate' ? 'inprogress' : 'default'}>{c.status}</Lozenge> : null}
        </Inline>
        <Text size="small">{c.summary.length > 70 ? `${c.summary.slice(0, 68)}…` : c.summary}</Text>
        {c.assignee ? <Text size="small" color="color.text.subtlest">{c.assignee}</Text> : null}
      </Stack>
    </Box>
  );
}

function Pipeline({ stages }) {
  return (
    <Inline space="space.100" shouldWrap alignBlock="start">
      {stages.map((s) => (
        <Box key={s.id} xcss={column}>
          <Stack space="space.100">
            <Inline space="space.075" alignBlock="center" spread="space-between">
              <Tooltip content={s.hint}><Lozenge appearance={lozenge(s.color)} isBold>{s.label}</Lozenge></Tooltip>
              <Badge appearance={s.count ? 'primary' : 'default'}>{s.count}</Badge>
            </Inline>
            {s.issues.length ? s.issues.map((c) => <IssueCard key={c.key} c={c} />)
              : <Text size="small" color="color.text.subtlest">No challenges here yet.</Text>}
            {s.more ? <Text size="small" color="color.text.subtle">+{s.more} more</Text> : null}
          </Stack>
        </Box>
      ))}
    </Inline>
  );
}

function AgentNode({ n }) {
  const color = n.stage ? NODE_COLOR[n.stage] : 'gray';
  return (
    <Box xcss={nodeBox[color]}>
      <Stack space="space.050">
        <Text weight="bold">{n.name}</Text>
        <Text size="small" color="color.text.subtle">{n.job}</Text>
        <Inline space="space.050" shouldWrap>
          {n.inJira != null ? <Lozenge appearance={n.inJira ? 'success' : 'default'}>{`${n.inJira} in this project`}</Lozenge> : null}
          {n.web ? <Lozenge appearance="neutral">On the website</Lozenge> : null}
          {n.kind === 'source' ? <Lozenge appearance="information">Jira</Lozenge> : null}
        </Inline>
        {n.model ? <Text size="small" color="color.text.subtlest">{n.model}</Text> : null}
      </Stack>
    </Box>
  );
}

function AgentGraph({ lanes }) {
  return (
    <Stack space="space.200">
      <SectionMessage appearance="information" title="Agent design, with live counts from Jira">
        <Text>
          This is how the IndustryBridge agents hand work to each other, taken from the backend's agent registry. It is the
          design, not a live run log. The green counts are real: how many issues in this project already carry that
          agent's output. Every model call on company data goes only to providers that do not train on it (ib:confidential).
        </Text>
      </SectionMessage>
      {lanes.map((l) => (
        <Box key={l.id} xcss={lane}>
          <Stack space="space.100">
            <Text weight="medium">{l.title}</Text>
            <Inline space="space.0" shouldWrap alignBlock="start">
              {l.nodes.map((n, i) => (
                <Inline key={n.id} space="space.0" alignBlock="start">
                  <AgentNode n={n} />
                  {i < l.nodes.length - 1 ? (
                    <Box xcss={arrow}>
                      <Stack space="space.0" alignInline="center">
                        <Text size="small" color="color.text.subtlest">{n.handoff}</Text>
                        <Text weight="bold" color="color.text.subtle">⟶</Text>
                      </Stack>
                    </Box>
                  ) : n.handoff ? (
                    <Box xcss={arrow}><Text size="small" color="color.text.subtlest">{`⟶ ${n.handoff}`}</Text></Box>
                  ) : null}
                </Inline>
              ))}
            </Inline>
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

// ---------- page ----------
export default function DashboardView() {
  const [state, setState] = useState({ status: 'loading' });

  const load = async () => {
    setState((s) => ({ ...s, status: s.data ? 'refreshing' : 'loading' }));
    const r = await invoke('dashboardOverview').catch(() => ({ ok: false, error: 'Could not load the overview.' }));
    setState((s) => (r.ok ? { status: 'done', data: r } : { status: 'error', error: r.error, data: s.data }));
  };
  useEffect(() => { load(); }, []);

  if (state.status === 'loading') return <Box xcss={page}><Spinner label="Loading IndustryBridge overview" size="large" /></Box>;
  if (!state.data) {
    return (
      <Box xcss={page}>
        <SectionMessage appearance="error" title="Overview could not load"><Text>{state.error}</Text></SectionMessage>
        <Button onClick={load}>Try again</Button>
      </Box>
    );
  }

  return <OverviewPage d={state.data} refreshing={state.status === 'refreshing'} refreshError={state.status === 'error' ? state.error : null} onRefresh={load} />;
}

/** The page for one overview result (exported for tests). */
export function OverviewPage({ d, refreshing = false, refreshError = null, onRefresh }) {
  const donut = d.stages.filter((s) => s.count).map((s) => ({ stage: s.label, count: s.count }));
  const updated = new Date(d.generatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <Box xcss={page}>
      <Stack space="space.300">
        <Box xcss={hero}>
          <Inline spread="space-between" alignBlock="center" shouldWrap space="space.200">
            <Stack space="space.050">
              <Heading size="xlarge">IndustryBridge overview{d.project?.key ? ` · ${d.project.key}` : ''}</Heading>
              <Text color="color.text.subtle">Company challenges in this project, from problem to solver: scoped, matched with university experts or companies, run as hackathons, compared and selected.</Text>
            </Stack>
            <Inline space="space.100" alignBlock="center">
              <Text size="small" color="color.text.subtlest">{`Updated ${updated}`}</Text>
              <Button onClick={onRefresh} isDisabled={refreshing}>{refreshing ? 'Refreshing…' : 'Refresh'}</Button>
            </Inline>
          </Inline>
        </Box>

        {refreshError ? <SectionMessage appearance="warning"><Text>{`Refresh failed: ${refreshError} Showing the last result.`}</Text></SectionMessage> : null}

        <Inline space="space.200" shouldWrap>
          <Kpi label="Challenges" value={d.truncated ? `${d.total}+` : d.total} note={d.truncated ? 'Latest 200 issues counted' : 'Issues in this project'} />
          <Kpi label="Through IndustryBridge" value={`${d.bridgedPct}%`} note={`${d.bridged} of ${d.total} challenges`} />
          <Kpi label="Shortlisted or further" value={d.shortlisted} note="Matched, run, compared or selected" />
          <Kpi label="Expert suggestions" value={d.suggested} note="Written to issues as shortlists" />
          <Kpi label="Median time to first result" value={fmtHours(d.medianHoursToResult)} note="Issue created → first IndustryBridge comment" />
        </Inline>

        {d.total === 0 ? (
          <EmptyState header="No challenges yet" description="Create an issue with the company's problem, then open the IndustryBridge panel on it and click Build Bridge plan." />
        ) : (
          <Tabs id="ib-overview-tabs">
            <TabList>
              <Tab>Pipeline</Tab>
              <Tab>Agent flow</Tab>
              <Tab>Trends</Tab>
            </TabList>
            <TabPanel>
              <Box xcss={tabBody}><Pipeline stages={d.stages} /></Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={tabBody}><AgentGraph lanes={d.agents} /></Box>
            </TabPanel>
            <TabPanel>
              <Box xcss={tabBody}>
                <Inline space="space.200" shouldWrap alignBlock="start">
                  <Box xcss={panel}>
                    {donut.length ? <DonutChart data={donut} colorAccessor="stage" valueAccessor="count" labelAccessor="stage"
                      title="Challenges by stage" subtitle="Furthest stage each issue reached" height={320} width={420} showMarkLabels /> : null}
                  </Box>
                  <Box xcss={panel}>
                    <BarChart data={d.weekly} xAccessor={0} yAccessor={1} colorAccessor={2} height={320} width={560}
                      title="New challenges per week" subtitle="Last 8 weeks, by whether IndustryBridge has worked on them" />
                  </Box>
                </Inline>
              </Box>
            </TabPanel>
          </Tabs>
        )}

        <Text size="small" color="color.text.subtlest">
          {`Stages are read from Jira labels (ib-scoped, ib-matched, ib-hackathon, ib-team, ib-comparing, ib-selected) and from the IndustryBridge comments on each issue. This page only reads Jira; it never writes or calls a model.`}
        </Text>
      </Stack>
    </Box>
  );
}
