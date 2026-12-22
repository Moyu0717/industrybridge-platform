// IndustryBridge for Jira · Scoper + Router panel (UI Kit). Resolver keys: brief.load, brief.generate, brief.post, brief.route.
import React, { useEffect, useState } from 'react';
import {
  Box, Button, ButtonGroup, Heading, Inline, List, ListItem, Lozenge, ProgressBar, SectionMessage, Spinner, Stack,
  Tab, TabList, TabPanel, Tabs, Tag, TagGroup, Text, Strong, Em, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import NextStep from '../../frontend/NextStep.jsx';

const ROUTE_ORDER = ['research', 'partner', 'open'];
const CHECK_ORDER = ['problem', 'goal', 'data', 'constraints', 'budget', 'timeline'];
const STATUS_LOZENGE = { stated: ['success', 'Stated'], unclear: ['moved', 'Unclear'], missing: ['removed', 'Missing'] };

const pad = xcss({ paddingBlock: 'space.150' });
const card = xcss({ padding: 'space.150', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius.200' });
const hero = xcss({ padding: 'space.200', backgroundColor: 'color.background.accent.blue.subtlest', borderRadius: 'border.radius.200' });
const winner = xcss({ padding: 'space.200', backgroundColor: 'color.background.accent.green.subtlest', borderRadius: 'border.radius.200',
  borderColor: 'color.border.success', borderWidth: 'border.width', borderStyle: 'solid' });

const call = (key, payload) => invoke(key, payload).catch((e) => ({ ok: false, error: e?.message ?? 'The app could not run this step.' }));
const readinessAppearance = (n) => (n >= 75 ? 'success' : n >= 45 ? 'default' : 'danger');
const readinessWord = (n) => (n >= 75 ? 'Ready to match' : n >= 45 ? 'Needs a few answers' : 'Too vague to match');

function Field({ label, children }) {
  if (!children) return null;
  return (
    <Stack space="space.025">
      <Text size="small" weight="bold">{label}</Text>
      <Text>{children}</Text>
    </Stack>
  );
}

function Tags({ items, color }) {
  if (!items?.length) return null;
  return <TagGroup>{items.map((x) => <Tag key={x} text={x} color={color} />)}</TagGroup>;
}

function BriefTab({ b }) {
  return (
    <Stack space="space.200">
      <Box xcss={hero}>
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            {b.domain ? <Lozenge appearance="inprogress">{b.domain}</Lozenge> : null}
            {b.readiness ? <Lozenge>{`Stage: ${b.readiness}`}</Lozenge> : null}
          </Inline>
          <Heading size="small">{b.title}</Heading>
          <Text>{b.summary}</Text>
        </Stack>
      </Box>
      <Stack space="space.075">
        <Text size="small" weight="bold">Search keywords</Text>
        <Tags items={b.keywords} color="blueLight" />
      </Stack>
      <Stack space="space.075">
        <Text size="small" weight="bold">Skills the solver needs</Text>
        <Tags items={b.skills} color="purpleLight" />
      </Stack>
      <Field label="Success KPI">{b.kpi}</Field>
      <Field label="Data">{b.dataNeeded}</Field>
      {b.deliverables.length ? (
        <Stack space="space.025">
          <Text size="small" weight="bold">Deliverables</Text>
          <List type="unordered">{b.deliverables.map((d) => <ListItem key={d}>{d}</ListItem>)}</List>
        </Stack>
      ) : null}
      {b.constraints.length ? (
        <Stack space="space.075">
          <Text size="small" weight="bold">Constraints</Text>
          <Tags items={b.constraints} color="orangeLight" />
        </Stack>
      ) : null}
    </Stack>
  );
}

function GapsTab({ b, onAsk, asking }) {
  return (
    <Stack space="space.200">
      <Box xcss={card}>
        <Stack space="space.100">
          <Inline spread="space-between" alignBlock="center">
            <Text weight="bold">{`Brief readiness ${b.readinessScore}%`}</Text>
            <Lozenge appearance={readinessAppearance(b.readinessScore)} isBold>{readinessWord(b.readinessScore)}</Lozenge>
          </Inline>
          <ProgressBar value={b.readinessScore / 100} appearance={b.readinessScore >= 75 ? 'success' : 'default'} ariaLabel="Brief readiness" />
        </Stack>
      </Box>
      <Stack space="space.100">
        {CHECK_ORDER.map((k) => {
          const c = b.checklist[k];
          const [app, word] = STATUS_LOZENGE[c.status];
          return (
            <Inline key={k} space="space.100" alignBlock="start">
              <Lozenge appearance={app}>{word}</Lozenge>
              <Stack space="space.0">
                <Text weight="medium">{c.label}</Text>
                {c.note ? <Text size="small" color="color.text.subtlest">{c.note}</Text> : null}
              </Stack>
            </Inline>
          );
        })}
      </Stack>
      {b.missing.length ? (
        <Stack space="space.100">
          <Heading size="xsmall">Questions for the reporter</Heading>
          {b.missing.map((m, i) => (
            <Box key={m.question} xcss={card}>
              <Stack space="space.050">
                <Text><Strong>{`${i + 1}. `}</Strong>{m.question}</Text>
                {m.why ? <Text size="small" color="color.text.subtlest"><Em>{m.why}</Em></Text> : null}
              </Stack>
            </Box>
          ))}
          <Inline><Button onClick={onAsk} isDisabled={asking}>Ask reporter in a comment</Button></Inline>
        </Stack>
      ) : <SectionMessage appearance="success"><Text>Nothing important is missing. This issue is ready to match.</Text></SectionMessage>}
    </Stack>
  );
}

function RouteCard({ r, recommended, runnerUp, onPick, busy }) {
  return (
    <Box xcss={recommended ? winner : card}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center">
          <Inline space="space.100" alignBlock="center">
            <Text weight="bold">{r.label}</Text>
            {recommended ? <Lozenge appearance="success" isBold>Recommended</Lozenge> : null}
            {runnerUp ? <Lozenge appearance="moved">Close second</Lozenge> : null}
          </Inline>
          <Text weight="bold">{`${r.score}/100`}</Text>
        </Inline>
        <ProgressBar value={r.score / 100} appearance={recommended ? 'success' : 'default'} ariaLabel={`${r.label} fit`} />
        <Text size="small" color="color.text.subtlest">{r.what}</Text>
        {r.why ? <Text>{r.why}</Text> : null}
        <Inline space="space.100" shouldWrap>
          {r.costTime ? <Lozenge>{r.costTime}</Lozenge> : null}
          {r.risk ? <Text size="small"><Strong>Risk: </Strong>{r.risk}</Text> : null}
        </Inline>
        <Inline><Button appearance={recommended ? 'primary' : 'default'} spacing="compact" onClick={() => onPick(r.key)} isDisabled={busy}>
          {`Choose ${r.label.toLowerCase()} route`}
        </Button></Inline>
      </Stack>
    </Box>
  );
}

function RouteTab({ b, onPick, busy }) {
  return (
    <Stack space="space.150">
      <SectionMessage appearance="discovery" title={`Go with: ${b.routes[b.recommended].label}`}>
        <Text>{b.recommendReason}</Text>
      </SectionMessage>
      {[b.recommended, ...ROUTE_ORDER.filter((k) => k !== b.recommended)].map((k) => (
        <RouteCard key={k} r={b.routes[k]} recommended={k === b.recommended} runnerUp={k === b.runnerUp} onPick={onPick} busy={busy} />
      ))}
      {b.trackReason ? <Text size="small" color="color.text.subtlest">{b.trackReason}</Text> : null}
    </Stack>
  );
}

export default function BriefView({ go }) {
  const [state, setState] = useState({ status: 'loading' });
  const [write, setWrite] = useState({ status: 'idle' });
  const [saved, setSaved] = useState(false);
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    call('brief.load').then((r) => {
      if (r.ok && r.brief) { setState({ status: 'done', brief: r.brief }); setSaved(true); } else setState({ status: 'idle' });
    });
  }, []);

  const generate = async () => {
    setState({ status: 'generating' });
    setPicked(null);
    setWrite({ status: 'idle' });
    const r = await call('brief.generate');
    if (r.ok) { setState({ status: 'done', brief: r.brief }); setSaved(false); } else setState({ status: 'error', error: r.error });
  };

  const post = async (kind) => {
    setWrite({ status: 'saving' });
    const r = await call('brief.post', { brief: state.brief, kind });
    if (!r.ok) return setWrite({ status: 'error', message: r.error });
    if (kind === 'brief') setSaved(true);
    setWrite({ status: 'saved', message: kind === 'questions' ? 'Questions posted as a comment.'
      : `Brief posted as a comment and saved on the issue (label ib-scoped).${r.warnings?.length ? ` Note: ${r.warnings.join(' ')}` : ''}` });
  };

  const pick = async (routeKey) => {
    setWrite({ status: 'saving' });
    const r = await call('brief.route', { route: routeKey });
    if (r.ok) setPicked(routeKey);
    setWrite(r.ok ? { status: 'saved', message: `Label ${r.label} added to the issue.` } : { status: 'error', message: r.error });
  };

  if (state.status === 'loading') return <Spinner label="Loading brief" />;

  if (state.status === 'idle' || state.status === 'generating' || state.status === 'error') {
    return (
      <Stack space="space.150">
        <Heading size="small">Scope this problem</Heading>
        <Text>
          IndustryBridge turns this issue into a structured brief, shows what is missing before anyone can solve it, and
          recommends a route: a university researcher, a solution company, or an open hackathon.
        </Text>
        <Inline><Button appearance="primary" onClick={generate} isDisabled={state.status === 'generating'}>Generate brief</Button></Inline>
        {state.status === 'generating' ? <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Scoping" /><Text>Scoper and Router are reading the issue…</Text></Inline> : null}
        {state.status === 'error' ? <SectionMessage appearance="error" title="Could not build the brief"><Text>{state.error}</Text></SectionMessage> : null}
        <Text size="small" color="color.text.subtlest">The issue text is sent only to AI providers that do not train on your data. Nothing is written to Jira until you click.</Text>
      </Stack>
    );
  }

  const b = state.brief;
  const busy = write.status === 'saving';
  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Inline space="space.100" alignBlock="center">
          <Heading size="small">Problem brief</Heading>
          {saved ? <Lozenge appearance="success">Saved on issue</Lozenge> : <Lozenge appearance="new">Draft</Lozenge>}
        </Inline>
        <Inline space="space.075" alignBlock="center">
          <Lozenge appearance={readinessAppearance(b.readinessScore)}>{`Ready ${b.readinessScore}%`}</Lozenge>
          <Lozenge appearance="success" isBold>{`→ ${b.routes[b.recommended].label}`}</Lozenge>
        </Inline>
      </Inline>
      <NextStep from="brief" route={picked ?? b.recommended} go={go} />
      <Tabs id="ib-brief-tabs">
        <TabList>
          <Tab>Brief</Tab>
          <Tab>{`Gaps (${b.missing.length})`}</Tab>
          <Tab>Route</Tab>
        </TabList>
        <TabPanel><Box xcss={pad}><BriefTab b={b} /></Box></TabPanel>
        <TabPanel><Box xcss={pad}><GapsTab b={b} onAsk={() => post('questions')} asking={busy} /></Box></TabPanel>
        <TabPanel><Box xcss={pad}><RouteTab b={b} onPick={pick} busy={busy} /></Box></TabPanel>
      </Tabs>
      {write.status === 'saved' ? <SectionMessage appearance="success"><Text>{write.message}</Text></SectionMessage> : null}
      {write.status === 'error' ? <SectionMessage appearance="error"><Text>{write.message}</Text></SectionMessage> : null}
      <ButtonGroup label="Brief actions">
        <Button appearance="primary" onClick={() => post('brief')} isDisabled={busy}>{saved ? 'Post brief again' : 'Post brief to issue'}</Button>
        <Button onClick={generate} isDisabled={busy}>Regenerate</Button>
      </ButtonGroup>
      <Text size="small" color="color.text.subtlest">{`Generated ${new Date(b.generatedAt).toLocaleString()}${b.model ? ` · ${b.model}` : ''} · non-training AI providers only · AI draft, check before sharing.`}</Text>
    </Stack>
  );
}
