// IndustryBridge for Jira · program designer panel (UI Kit). Default export; the app's entry file renders it.
// Resolver keys: programsDesign, programsDetail, programsSaveComment, programsCreateIssue (see WIRING.md).
import React, { useState } from 'react';
import {
  AdfRenderer, Box, Button, ButtonGroup, DonutChart, DynamicTable, EmptyState, Heading, Inline, Link, List, ListItem,
  Lozenge, ProgressTracker, SectionMessage, Spinner, Stack, Strong, Tab, TabList, TabPanel, Tabs, Tag, TagGroup, Text, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import NextStep from '../../frontend/NextStep.jsx';
import { planAdf } from './lib.js';

const PARTS = ['timeline', 'rubric', 'prizes'];
const PART_LABEL = { timeline: 'Timeline', rubric: 'Rubric', prizes: 'Prizes' };

const card = xcss({ padding: 'space.150', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius.200' });
const hero = xcss({ padding: 'space.200', backgroundColor: 'color.background.discovery', borderRadius: 'border.radius.200' });
const soft = xcss({ padding: 'space.150', backgroundColor: 'color.background.neutral', borderRadius: 'border.radius.200' });

const call = (key, payload) => invoke(key, payload).catch((e) => ({ ok: false, error: `Could not reach the app (${e?.message ?? e}).` }));
const OWNER = { organiser: 'inprogress', teams: 'new', mentors: 'success', judges: 'moved' };

function Busy({ label }) {
  return <Inline space="space.100" alignBlock="center"><Spinner size="small" label={label} /><Text color="color.text.subtlest">{label}</Text></Inline>;
}

function PartError({ part, error, onRetry }) {
  return (
    <SectionMessage appearance="error" title={`${PART_LABEL[part]} could not be generated`}>
      <Stack space="space.100"><Text>{error}</Text><Inline><Button onClick={onRetry}>Try {PART_LABEL[part].toLowerCase()} again</Button></Inline></Stack>
    </SectionMessage>
  );
}

function Overview({ plan }) {
  return (
    <Stack space="space.200">
      <Stack space="space.050"><Heading size="xsmall">Objective</Heading><Text>{plan.objective}</Text></Stack>
      {plan.problemStatement ? (
        <Box xcss={soft}><Stack space="space.050"><Text weight="bold">Problem statement for students</Text><Text>{plan.problemStatement}</Text></Stack></Box>
      ) : null}
      <Stack space="space.050"><Heading size="xsmall">About the program</Heading><Text>{plan.description}</Text></Stack>
      <Stack space="space.100">
        <Heading size="xsmall">Tracks</Heading>
        {plan.tracks.map((t, i) => (
          <Box key={t.name} xcss={card}>
            <Stack space="space.050">
              <Inline space="space.100" alignBlock="center"><Lozenge appearance="new" isBold>Track {i + 1}</Lozenge><Text weight="bold">{t.name}</Text></Inline>
              {t.challenge ? <Text>{t.challenge}</Text> : null}
            </Stack>
          </Box>
        ))}
      </Stack>
      {plan.deliverables.length ? (
        <Stack space="space.050"><Heading size="xsmall">Deliverables</Heading>
          <List type="unordered">{plan.deliverables.map((d) => <ListItem key={d}>{d}</ListItem>)}</List>
        </Stack>
      ) : null}
      {plan.skills.length ? (
        <Stack space="space.050"><Heading size="xsmall">Skills students need</Heading>
          <TagGroup>{plan.skills.map((s) => <Tag key={s} text={s} color="blueLight" />)}</TagGroup>
        </Stack>
      ) : null}
    </Stack>
  );
}

function Timeline({ data }) {
  const dated = data.milestones.some((m) => m.from);
  const head = { cells: [{ key: 'w', content: 'Week' }, ...(dated ? [{ key: 'd', content: 'Dates' }] : []), { key: 'm', content: 'Milestone' }, { key: 'o', content: 'Owner' }] };
  const rows = data.milestones.map((m, i) => ({
    key: `m${i}`,
    cells: [
      { key: 'w', content: <Lozenge appearance="default" isBold>Week {m.week}</Lozenge> },
      ...(dated ? [{ key: 'd', content: <Text size="small">{m.from} → {m.to}</Text> }] : []),
      { key: 'm', content: <Stack space="space.025"><Text weight="bold">{m.title}</Text>{m.description ? <Text size="small">{m.description}</Text> : null}</Stack> },
      { key: 'o', content: <Lozenge appearance={OWNER[m.owner] ?? 'default'}>{m.owner}</Lozenge> },
    ],
  }));
  return (
    <Stack space="space.150">
      <DynamicTable head={head} rows={rows} caption="Week-by-week plan" />
      <Text size="small" color="color.text.subtlest">
        {data.datedFrom ? `Dates are counted back from the issue's due date (${data.datedFrom}).` : 'Set a due date on the issue to get calendar dates. They are never made up.'}
      </Text>
    </Stack>
  );
}

function Rubric({ data }) {
  return (
    <Stack space="space.200">
      <DonutChart data={data.criteria.map((k) => ({ name: k.name, weight: k.weight }))} colorAccessor="name" valueAccessor="weight" labelAccessor="name"
        title="Judging weights" subtitle="Same criteria the IndustryBridge AI jury scores" height={260} showMarkLabels />
      {data.criteria.map((k) => (
        <Box key={k.name} xcss={card}>
          <Stack space="space.075">
            <Inline space="space.100" alignBlock="center"><Text weight="bold">{k.name[0].toUpperCase() + k.name.slice(1)}</Text><Lozenge appearance="inprogress" isBold>{k.weight}%</Lozenge></Inline>
            <Text>{k.whatGoodLooksLike}</Text>
            {k.levels?.[5] ? <Text size="small"><Strong>5/5</Strong> {k.levels[5]}</Text> : null}
            {k.levels?.[3] ? <Text size="small"><Strong>3/5</Strong> {k.levels[3]}</Text> : null}
            {k.levels?.[1] ? <Text size="small"><Strong>1/5</Strong> {k.levels[1]}</Text> : null}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

function Prizes({ data }) {
  return (
    <Stack space="space.150">
      <SectionMessage appearance="warning" title="AI suggestion">
        <Text>These amounts are suggestions sized against real prizes of similar past hackathons. Confirm the budget before publishing.</Text>
      </SectionMessage>
      {data.tiers.map((p, i) => (
        <Box key={`${p.place}${i}`} xcss={card}>
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center"><Lozenge appearance={i === 0 ? 'success' : 'default'} isBold>{p.place}</Lozenge><Text weight="bold">{p.reward}</Text></Inline>
            {p.why ? <Text size="small">{p.why}</Text> : null}
          </Stack>
        </Box>
      ))}
      {data.rationale ? <Text size="small" color="color.text.subtlest">{data.rationale}</Text> : null}
      {data.basedOn.length ? (
        <Box xcss={soft}>
          <Stack space="space.050">
            <Text weight="bold">Real prizes it was sized against</Text>
            {data.basedOn.map((b) => (
              <Text key={b.title} size="small">{b.title}: {b.prize} {b.sourceUrl ? <Link href={b.sourceUrl} openNewTab>source</Link> : null}</Text>
            ))}
          </Stack>
        </Box>
      ) : <Text size="small">No similar past hackathon in the library published a prize, so there is nothing to size against.</Text>}
    </Stack>
  );
}

function PastPrograms({ refs, error }) {
  if (error) return <SectionMessage appearance="warning" title="Library unavailable"><Text>{error} The plan was made without past examples.</Text></SectionMessage>;
  if (!refs.length) return <EmptyState header="No similar past hackathon" description="Nothing in the IndustryBridge library shares this plan's topic yet." />;
  return (
    <Stack space="space.100">
      <Text size="small" color="color.text.subtlest">Real Malaysian hackathons from the IndustryBridge library, used to ground the plan.</Text>
      {refs.map((r) => (
        <Box key={r.code ?? r.title} xcss={card}>
          <Stack space="space.075">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Text weight="bold">{r.title}</Text>
              {r.topic ? <Lozenge appearance="new">{r.topic}</Lozenge> : null}
            </Inline>
            <Text size="small">{[r.organiser, r.city, r.date].filter(Boolean).join(' · ') || 'Details not published'}</Text>
            <Inline space="space.200" shouldWrap>
              <Text size="small"><Strong>Prize:</Strong> {r.prize ?? 'not published'}</Text>
              {r.participants ? <Text size="small"><Strong>Participants:</Strong> {r.participants}</Text> : null}
              {r.winner ? <Text size="small"><Strong>Winner:</Strong> {r.winner}</Text> : null}
            </Inline>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              {r.matched?.length ? <TagGroup>{r.matched.map((w) => <Tag key={w} text={w} color="greenLight" />)}</TagGroup> : null}
              {r.sourceUrl ? <Link href={r.sourceUrl} openNewTab>Source</Link> : null}
            </Inline>
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

function PartTab({ part, state, onRetry, children }) {
  if (!state || state.status === 'loading') return <Busy label={`The ${part} agent is writing…`} />;
  if (state.status === 'error') return <PartError part={part} error={state.error} onRetry={onRetry} />;
  return children(state.result);
}

export default function ProgramDesigner({ go }) {
  const [core, setCore] = useState({ status: 'idle' });
  const [parts, setParts] = useState({});
  const [save, setSave] = useState({ status: 'idle' });

  const runPart = async (part, c) => {
    setParts((p) => ({ ...p, [part]: { status: 'loading' } }));
    const r = await call('programsDetail', { part, plan: c.plan, refs: c.refs });
    setParts((p) => ({ ...p, [part]: r.ok ? { status: 'done', result: r.result } : { status: 'error', error: r.error } }));
  };

  const design = async () => {
    setCore({ status: 'loading' });
    setParts({});
    setSave({ status: 'idle' });
    const r = await call('programsDesign');
    if (!r.ok) { setCore({ status: 'error', error: r.error }); return; }
    setCore({ status: 'done', ...r });
    PARTS.forEach((part) => runPart(part, r));
  };

  const result = (part) => (parts[part]?.status === 'done' ? parts[part].result : null);
  const draft = core.status === 'done'
    ? { plan: core.plan, refs: core.refs, timeline: result('timeline'), rubric: result('rubric'), prizes: result('prizes'), warnings: core.warnings ?? [] }
    : null;
  const settled = core.status === 'done' && PARTS.every((p) => parts[p] && parts[p].status !== 'loading');

  const saveAs = async (key) => {
    setSave({ status: 'saving', action: key });
    const r = await call(key, { plan: core.plan, refs: core.refs, draft: { timeline: draft.timeline, rubric: draft.rubric, prizes: draft.prizes } });
    setSave(r.ok ? { ...r, status: 'saved', action: key } : { status: 'error', action: key, error: r.error });
  };

  const stage = (done, current) => (done ? 'visited' : current ? 'current' : 'unvisited');
  const pct = (done, current) => (done ? 100 : current ? 50 : 0);
  const coreDone = core.status === 'done';
  const steps = [
    { id: 'read', label: 'Read issue', done: coreDone, current: core.status === 'loading' },
    { id: 'plan', label: 'Core plan', done: coreDone, current: core.status === 'loading' },
    { id: 'library', label: 'Past programs', done: coreDone, current: core.status === 'loading' },
    ...PARTS.map((p) => ({ id: p, label: PART_LABEL[p], done: parts[p]?.status === 'done', current: parts[p]?.status === 'loading' })),
  ];

  return (
    <Stack space="space.200">
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading size="small">Hackathon program designer</Heading>
          <Lozenge appearance="success">Private AI: no training on your data</Lozenge>
        </Inline>
        <Text>Turn this issue into a full student hackathon: tracks, timeline, judging rubric and prizes, grounded in real past Malaysian hackathons from IndustryBridge.</Text>
      </Stack>

      <Inline space="space.100">
        <Button appearance="primary" onClick={design} isDisabled={core.status === 'loading'}>
          {coreDone ? 'Design again' : 'Design hackathon from this issue'}
        </Button>
      </Inline>

      {core.status !== 'idle' ? (
        <ProgressTracker label="Design progress" items={steps.map((s) => ({ id: s.id, label: s.label, percentageComplete: pct(s.done, s.current), status: stage(s.done, s.current) }))} />
      ) : null}

      {core.status === 'loading' ? <Busy label="program_designer is reading the issue and searching the IndustryBridge library…" /> : null}
      {core.status === 'error' ? <SectionMessage appearance="error" title="Could not design the program"><Text>{core.error}</Text></SectionMessage> : null}

      {coreDone ? (
        <Stack space="space.200">
          <Box xcss={hero}>
            <Stack space="space.100">
              <Heading size="medium">{core.plan.programName}</Heading>
              {core.plan.tagline ? <Text>{core.plan.tagline}</Text> : null}
              <Inline space="space.100" shouldWrap>
                <Lozenge appearance="new" isBold>{core.plan.format}</Lozenge>
                <Lozenge appearance="inprogress" isBold>{core.plan.durationWeeks} weeks</Lozenge>
                <Lozenge appearance="default" isBold>teams of {core.plan.minTeamSize}–{core.plan.maxTeamSize}</Lozenge>
                <Lozenge appearance="success" isBold>{core.plan.tracks.length} tracks</Lozenge>
                {core.refs.length ? <Lozenge appearance="moved" isBold>grounded in {core.refs.length} past hackathons</Lozenge> : null}
              </Inline>
              {core.plan.audience ? <Text size="small">For: {core.plan.audience}</Text> : null}
            </Stack>
          </Box>

          {core.warnings?.length ? (
            <SectionMessage appearance="warning" title="Check before publishing">
              <List type="unordered">{core.warnings.map((w) => <ListItem key={w}>{w}</ListItem>)}</List>
            </SectionMessage>
          ) : null}

          <Box xcss={soft}>
            <Stack space="space.100">
              <Text weight="bold">Save to Jira</Text>
              <Text size="small">Nothing is written until you click. Saving also tags this issue with the label ib-hackathon.</Text>
              <ButtonGroup label="Save plan">
                <Button appearance="primary" onClick={() => saveAs('programsSaveComment')} isDisabled={!settled || save.status === 'saving'}>Add plan as comment</Button>
                <Button onClick={() => saveAs('programsCreateIssue')} isDisabled={!settled || save.status === 'saving'}>Create plan issue</Button>
              </ButtonGroup>
              {!settled ? <Text size="small" color="color.text.subtlest">Saving unlocks when every part has finished.</Text> : null}
              {save.status === 'saving' ? <Busy label="Saving to Jira…" /> : null}
              {save.status === 'saved' && save.action === 'programsSaveComment' ? (
                <SectionMessage appearance="success" title="Plan added as a comment"><Text>Scroll to the comments of {save.issueKey} to see it.</Text></SectionMessage>
              ) : null}
              {save.status === 'saved' && save.action === 'programsCreateIssue' ? (
                <SectionMessage appearance="success" title={`Created ${save.type} ${save.key}`}>
                  <Stack space="space.050">
                    <Link href={`/browse/${save.key}`} openNewTab>Open {save.key}</Link>
                    <Text size="small">{save.linked ? `Linked to ${core.issueKey} ("relates to").` : `Could not link it to ${core.issueKey}; link it by hand if needed.`}</Text>
                  </Stack>
                </SectionMessage>
              ) : null}
              {save.status === 'error' ? <SectionMessage appearance="error" title="Could not save"><Text>{save.error}</Text></SectionMessage> : null}
            </Stack>
          </Box>

          {settled ? <NextStep from="hackathon" go={go} /> : null}

          <Tabs id="ib-program-tabs">
            <TabList>
              <Tab>Overview</Tab>
              <Tab>Timeline</Tab>
              <Tab>Rubric</Tab>
              <Tab>Prizes</Tab>
              <Tab>Past programs</Tab>
              <Tab>Jira preview</Tab>
            </TabList>
            <TabPanel><Box xcss={xcss({ paddingTop: 'space.150' })}><Overview plan={core.plan} /></Box></TabPanel>
            <TabPanel><Box xcss={xcss({ paddingTop: 'space.150' })}>
              <PartTab part="timeline" state={parts.timeline} onRetry={() => runPart('timeline', core)}>{(d) => <Timeline data={d} />}</PartTab>
            </Box></TabPanel>
            <TabPanel><Box xcss={xcss({ paddingTop: 'space.150' })}>
              <PartTab part="rubric" state={parts.rubric} onRetry={() => runPart('rubric', core)}>{(d) => <Rubric data={d} />}</PartTab>
            </Box></TabPanel>
            <TabPanel><Box xcss={xcss({ paddingTop: 'space.150' })}>
              <PartTab part="prizes" state={parts.prizes} onRetry={() => runPart('prizes', core)}>{(d) => <Prizes data={d} />}</PartTab>
            </Box></TabPanel>
            <TabPanel><Box xcss={xcss({ paddingTop: 'space.150' })}><PastPrograms refs={core.refs} error={core.libraryError} /></Box></TabPanel>
            <TabPanel><Box xcss={xcss({ paddingTop: 'space.150' })}>
              <Stack space="space.100">
                <Text size="small" color="color.text.subtlest">Exactly what will be saved to Jira.</Text>
                <Box xcss={card}><AdfRenderer document={planAdf(draft, core.issueKey)} /></Box>
              </Stack>
            </Box></TabPanel>
          </Tabs>
        </Stack>
      ) : null}
    </Stack>
  );
}
