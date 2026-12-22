// IndustryBridge for Jira · Proposal Analyst + partner agent trust card (UI Kit). Default export: <ProposalsView />.
// Resolver keys: WIRING.md. The app recommends only: nothing is accepted, and Jira is written only on a click.
import React, { useEffect, useState } from 'react';
import {
  Box, Button, ButtonGroup, CodeBlock, DynamicTable, EmptyState, Heading, Icon, Inline, Lozenge, ProgressBar,
  SectionMessage, Spinner, Stack, StackBarChart, Strong, Tag, TagGroup, Text, Textfield, Tooltip, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const cardStyle = xcss({ padding: 'space.150', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius' });
const winner = xcss({ padding: 'space.200', backgroundColor: 'color.background.accent.green.subtlest', borderRadius: 'border.radius',
  borderColor: 'color.border.success', borderWidth: 'border.width', borderStyle: 'solid' });
const subtle = xcss({ padding: 'space.150', backgroundColor: 'color.background.neutral.subtle', borderRadius: 'border.radius' });
const trustBox = {
  green: xcss({ padding: 'space.200', backgroundColor: 'color.background.success', borderRadius: 'border.radius' }),
  amber: xcss({ padding: 'space.200', backgroundColor: 'color.background.warning', borderRadius: 'border.radius' }),
  red: xcss({ padding: 'space.200', backgroundColor: 'color.background.danger', borderRadius: 'border.radius' }),
};

const call = (key, payload) => invoke(key, payload).catch(() => ({ ok: false, error: 'Could not reach the app. Please try again.' }));
const money = (p) => (p.price ? `${p.price.currency} ${Math.round(p.price.amount).toLocaleString('en-MY')}` : 'No price');
const RISK = { low: 'success', medium: 'moved', high: 'removed' };
const TRUST = { green: 'success', amber: 'moved', red: 'removed' };
const CONF = { 'clear choice': 'success', 'likely choice': 'new', 'close call': 'moved', 'only option': 'default', 'review first': 'removed' };

export function ScoreBar({ label, value, hint }) {
  const appearance = value >= 70 ? 'success' : 'default';
  return (
    <Stack space="space.025">
      <Inline spread="space-between">
        <Tooltip content={hint}><Text size="small">{label}</Text></Tooltip>
        <Text size="small"><Strong>{value}</Strong>/100</Text>
      </Inline>
      <ProgressBar value={value / 100} appearance={appearance} ariaLabel={`${label} ${value} of 100`} />
    </Stack>
  );
}

function TrustLozenge({ trust, url }) {
  if (!url) return <Lozenge>No agent</Lozenge>;
  if (!trust) return <Lozenge>Not checked</Lozenge>;
  if (trust.error) return <Tooltip content={trust.error}><Lozenge appearance="moved">Check failed</Lozenge></Tooltip>;
  return <Lozenge appearance={TRUST[trust.verdict]} isBold>{`Agent ${trust.verdict}`}</Lozenge>;
}

export function Recommendation({ rec, onPost, posting }) {
  return (
    <Box xcss={winner}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Icon glyph="lightbulb" label="Recommendation" color="color.icon.success" />
          <Heading size="small">Recommended: {rec.headline}</Heading>
          <Lozenge appearance={CONF[rec.confidence]} isBold>{rec.confidence}</Lozenge>
        </Inline>
        <Text>Because it {rec.because.join(', ')}.{rec.runnerUp ? ` Scores ${rec.total} against ${rec.runnerUp.total} for ${rec.runnerUp.name}.` : ''}</Text>
        {rec.caveats.length ? (
          <Stack space="space.050">
            <Text size="small"><Strong>Check before deciding</Strong></Text>
            {rec.caveats.map((c) => (
              <Inline key={c} space="space.075" alignBlock="start"><Icon glyph="warning" label="" size="small" color="color.icon.warning" /><Text size="small">{c}</Text></Inline>
            ))}
          </Stack>
        ) : null}
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Button appearance="primary" iconBefore="comment-add" onClick={onPost} isDisabled={posting}>Post comparison to issue</Button>
          <Text size="small">A recommendation only. The team decides and accepts offers in IndustryBridge.</Text>
        </Inline>
      </Stack>
    </Box>
  );
}

export function ProposalCard({ p, weights, onChoose, chosen, onTrust }) {
  const met = p.fit.requirements.filter((r) => r.met).length;
  return (
    <Box xcss={cardStyle}>
      <Stack space="space.150">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Text><Strong>#{p.rank} {p.name}</Strong></Text>
            <Lozenge appearance={RISK[p.risk.level]}>{`${p.risk.level} risk`}</Lozenge>
            <TrustLozenge trust={p.trust} url={p.agentUrl} />
            {p.revisions > 1 ? <Lozenge appearance="new">{`revised ×${p.revisions - 1}`}</Lozenge> : null}
          </Inline>
          <Text><Strong>{p.scores.total}</Strong>/100</Text>
        </Inline>
        <Inline space="space.200" shouldWrap>
          <Inline space="space.050" alignBlock="center"><Icon glyph="cash" label="Price" size="small" /><Text size="small">{money(p)}</Text></Inline>
          <Inline space="space.050" alignBlock="center"><Icon glyph="clock" label="Timeline" size="small" /><Text size="small">{p.weeks != null ? `${p.weeks} weeks` : 'No timeline'}</Text></Inline>
          <Inline space="space.050" alignBlock="center"><Icon glyph="support" label="Support" size="small" /><Text size="small">{p.supportText ?? 'Support not stated'}</Text></Inline>
          <Inline space="space.050" alignBlock="center"><Icon glyph="lock-locked" label="IP" size="small" /><Text size="small">{p.ip ?? 'IP not stated'}</Text></Inline>
          <Text size="small">From {p.source === 'subtask' ? `subtask ${p.sourceRef}` : `a comment${p.author ? ` by ${p.author}` : ''}`}</Text>
        </Inline>
        <Inline space="space.200" shouldWrap>
          <Box xcss={xcss({ width: '45%' })}><ScoreBar label={`Fit ${weights.fit * 100}%`} value={p.scores.fit} hint="Requirements met and key terms of the issue covered by the approach." /></Box>
          <Box xcss={xcss({ width: '45%' })}><ScoreBar label={`Price ${weights.price * 100}%`} value={p.scores.price} hint="Cheapest proposal = 100; others relative to it." /></Box>
          <Box xcss={xcss({ width: '45%' })}><ScoreBar label={`Timeline ${weights.timeline * 100}%`} value={p.scores.timeline} hint="Fastest proposal = 100; others relative to it." /></Box>
          <Box xcss={xcss({ width: '45%' })}><ScoreBar label={`Low risk ${weights.risk * 100}%`} value={p.scores.safety} hint="100 minus the risk points listed below." /></Box>
        </Inline>
        {p.fit.requirements.length ? (
          <Stack space="space.050">
            <Text size="small"><Strong>Requirements {met}/{p.fit.requirements.length}</Strong></Text>
            {p.fit.requirements.map((r) => (
              <Inline key={r.text} space="space.075" alignBlock="center">
                <Icon glyph={r.met ? 'status-success' : 'cross-circle'} label={r.met ? 'Met' : 'Not addressed'} size="small" color={r.met ? 'color.icon.success' : 'color.icon.danger'} />
                <Text size="small">{r.text}</Text>
              </Inline>
            ))}
          </Stack>
        ) : null}
        {p.fit.matchedTerms.length ? (
          <TagGroup>{p.fit.matchedTerms.map((t) => <Tag key={t} text={t} color="greenLight" />)}{p.fit.missingTerms.slice(0, 3).map((t) => <Tag key={`m-${t}`} text={`no ${t}`} color="greyLight" />)}</TagGroup>
        ) : null}
        {p.risk.flags.length ? (
          <Stack space="space.050">
            <Text size="small"><Strong>Risk {p.risk.score}/100</Strong></Text>
            {p.risk.flags.map((f) => (
              <Inline key={f.text} space="space.075" alignBlock="start">
                <Icon glyph="warning" label="" size="small" color={f.level === 'danger' ? 'color.icon.danger' : 'color.icon.warning'} />
                <Text size="small">{f.text} (+{f.points})</Text>
              </Inline>
            ))}
          </Stack>
        ) : <Inline space="space.075" alignBlock="center"><Icon glyph="status-success" label="" size="small" color="color.icon.success" /><Text size="small">No risk flags.</Text></Inline>}
        <ButtonGroup label="Proposal actions">
          {p.agentUrl ? <Button iconBefore="shield" onClick={() => onTrust(p.agentUrl)}>Open trust card</Button> : null}
          <Button onClick={() => onChoose(p)} isDisabled={chosen != null}>{chosen === p.id ? 'Chosen' : 'Mark as chosen'}</Button>
        </ButtonGroup>
      </Stack>
    </Box>
  );
}

export function Matrix({ ranked }) {
  const head = { cells: [
    { key: 'rank', content: '#', isSortable: true }, { key: 'name', content: 'Proposal', isSortable: true },
    { key: 'price', content: 'Price', isSortable: true }, { key: 'weeks', content: 'Weeks', isSortable: true },
    { key: 'fit', content: 'Fit', isSortable: true }, { key: 'risk', content: 'Risk', isSortable: true },
    { key: 'agent', content: 'Agent' }, { key: 'total', content: 'Score', isSortable: true },
  ] };
  const rows = ranked.map((p) => ({ key: p.id, isHighlighted: p.rank === 1, cells: [
    { key: p.rank, content: String(p.rank) }, { key: p.name, content: p.name },
    { key: p.price?.amount ?? Infinity, content: money(p) }, { key: p.weeks ?? Infinity, content: p.weeks != null ? String(p.weeks) : '–' },
    { key: p.scores.fit, content: `${p.scores.fit}` }, { key: p.risk.score, content: <Lozenge appearance={RISK[p.risk.level]}>{p.risk.level}</Lozenge> },
    { key: p.trust?.verdict ?? 'none', content: <TrustLozenge trust={p.trust} url={p.agentUrl} /> },
    { key: p.scores.total, content: <Strong>{p.scores.total}</Strong> },
  ] }));
  return <DynamicTable caption="Side by side" head={head} rows={rows} />;
}

export function Breakdown({ ranked, weights }) {
  const data = ranked.flatMap((p) => [
    [p.name, 'Fit', Math.round(p.scores.fit * weights.fit)],
    [p.name, 'Price', Math.round(p.scores.price * weights.price)],
    [p.name, 'Timeline', Math.round(p.scores.timeline * weights.timeline)],
    [p.name, 'Low risk', Math.round(p.scores.safety * weights.risk)],
  ]);
  return <StackBarChart data={data} xAccessor={0} yAccessor={2} colorAccessor={1} title="Where each score comes from" subtitle="Weighted points out of 100" height={260} />;
}

function Compare({ onTrust }) {
  const [state, setState] = useState({ status: 'idle' });
  const [write, setWrite] = useState({ status: 'idle' });
  const [chosen, setChosen] = useState(null);

  const run = async () => {
    setState({ status: 'loading' }); setWrite({ status: 'idle' });
    const r = await call('proposals.compare');
    setState(r.ok ? { status: 'done', data: r } : { status: 'error', error: r.error });
  };
  const post = async () => {
    setWrite({ status: 'saving' });
    const r = await call('proposals.postComparison');
    setWrite(r.ok ? { status: 'done', text: 'Comparison posted as a comment; issue labelled ib-comparing.' } : { status: 'error', text: r.error });
  };
  const choose = async (p) => {
    setWrite({ status: 'saving' });
    const r = await call('proposals.choose', { id: p.id });
    if (r.ok) setChosen(p.id);
    setWrite(r.ok ? { status: 'done', text: `${p.name} recorded as the team's choice; issue labelled ib-selected. No offer was accepted.` } : { status: 'error', text: r.error });
  };

  const d = state.data;
  const ranked = d?.result?.ranked ?? [];
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Button appearance="primary" iconBefore="scales" onClick={run} isDisabled={state.status === 'loading'}>{d ? 'Compare again' : 'Compare proposals'}</Button>
        <Text size="small">Reads the proposals posted on this issue and ranks them against its requirements. Proposal text stays in Jira: no AI model sees it.</Text>
      </Inline>
      {state.status === 'loading' ? <Spinner label="Comparing proposals" /> : null}
      {state.status === 'error' ? <SectionMessage appearance="error" title="Comparison failed"><Text>{state.error}</Text></SectionMessage> : null}
      {state.status === 'done' && !ranked.length ? (
        <Stack space="space.100">
          <EmptyState header="No proposals on this issue yet" description="Add each partner's proposal as a comment (or a subtask) whose first line starts with “Proposal:”. Fields the analyst reads:" />
          <CodeBlock language="text" text={d.template} />
        </Stack>
      ) : null}
      {state.status === 'done' && ranked.length ? (
        <Stack space="space.200">
          <Box xcss={subtle}>
            <Stack space="space.075">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Icon glyph="target" label="Problem" />
                <Text><Strong>{d.problem.summary}</Strong></Text>
                <Lozenge>{`${ranked.length} proposal${ranked.length > 1 ? 's' : ''}`}</Lozenge>
              </Inline>
              {d.problem.requirements.length
                ? <Text size="small">Checked against {d.problem.requirements.length} requirement{d.problem.requirements.length > 1 ? 's' : ''} from the description.</Text>
                : <Text size="small">No “Requirements:” list in the description, so fit uses the issue's key terms. Add a bulleted Requirements list for a sharper check.</Text>}
            </Stack>
          </Box>
          {d.result.recommendation ? <Recommendation rec={d.result.recommendation} onPost={post} posting={write.status === 'saving'} /> : null}
          {write.status === 'done' ? <SectionMessage appearance="success"><Text>{write.text}</Text></SectionMessage> : null}
          {write.status === 'error' ? <SectionMessage appearance="error"><Text>{write.text}</Text></SectionMessage> : null}
          <Matrix ranked={ranked} />
          {ranked.length > 1 ? <Breakdown ranked={ranked} weights={d.result.weights} /> : null}
          <Heading size="small">Proposal details</Heading>
          {ranked.map((p) => <ProposalCard key={p.id} p={p} weights={d.result.weights} onChoose={choose} chosen={chosen} onTrust={onTrust} />)}
        </Stack>
      ) : null}
    </Stack>
  );
}

function Check({ c }) {
  const glyph = { pass: 'status-success', fail: 'cross-circle', unknown: 'question-circle' }[c.status];
  const color = { pass: 'color.icon.success', fail: 'color.icon.danger', unknown: 'color.icon.subtle' }[c.status];
  return (
    <Inline space="space.100" alignBlock="start">
      <Icon glyph={glyph} label={c.status} color={color} />
      <Stack space="space.0"><Text><Strong>{c.label}</Strong></Text><Text size="small">{c.detail}</Text></Stack>
    </Inline>
  );
}

export function TrustCard({ card, onPost, posting }) {
  return (
    <Stack space="space.150">
      <Box xcss={trustBox[card.verdict]}>
        <Stack space="space.075">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Icon glyph={card.verdict === 'red' ? 'shield-strikethrough' : 'shield'} label="Trust" size="large" />
            <Heading size="medium">{card.label}</Heading>
            <Lozenge appearance={card.appearance} isBold>{card.verdict}</Lozenge>
            <Text size="small">{card.passed}/{card.checks.length} checks passed</Text>
          </Inline>
          <Text>{card.summary}</Text>
          <Text size="small">{card.networkUrl ?? card.origin}</Text>
        </Stack>
      </Box>
      <Box xcss={cardStyle}>
        <Stack space="space.100">{card.checks.map((c) => <Check key={c.label} c={c} />)}</Stack>
      </Box>
      {card.reasons.length ? <SectionMessage appearance={card.verdict === 'red' ? 'error' : card.verdict === 'amber' ? 'warning' : 'success'} title="Why">
        <Stack space="space.050">{card.reasons.map((r) => <Text key={r}>{r}</Text>)}</Stack></SectionMessage> : null}
      {card.digests.manifest ? (
        <Stack space="space.050">
          <Text size="small"><Strong>Pinned file digests (SRI sha256)</Strong></Text>
          <CodeBlock language="text" text={`manifest  ${card.digests.manifest}\nnetwork   ${card.digests.network}`} />
        </Stack>
      ) : null}
      <Text size="small">{card.note}</Text>
      <Inline><Button iconBefore="comment-add" onClick={onPost} isDisabled={posting}>Add trust card to issue</Button></Inline>
    </Stack>
  );
}

function Trust({ open }) {
  const [url, setUrl] = useState('');
  const [state, setState] = useState({ status: 'idle' });
  const [write, setWrite] = useState({ status: 'idle' });
  const check = async (u = url) => {
    setState({ status: 'loading' }); setWrite({ status: 'idle' });
    const r = await call('proposals.verifyAgent', { url: u });
    setState(r.ok ? { status: 'done', card: r.card, url: u } : { status: 'error', error: r.error });
  };
  const post = async () => {
    setWrite({ status: 'saving' });
    const r = await call('proposals.postTrust', { url: state.url });
    setWrite(r.ok ? { status: 'done' } : { status: 'error', text: r.error });
  };
  // Opened from a proposal: check that address straight away.
  useEffect(() => { if (open?.url) { setUrl(open.url); check(open.url); } }, [open]);
  return (
    <Stack space="space.200">
      <Text>Before your agents talk to a partner's AI agent, check it. IndustryBridge verifies the address, HTTPS, refused sites, and whether the agent's files changed since they were first seen. It does not claim the agent is honest.</Text>
      <Inline space="space.100" alignBlock="center">
        <Box xcss={xcss({ width: '70%' })}>
          <Textfield name="agent-url" placeholder="https://partner.example/network or …/agent-manifest.json" value={url} onChange={(e) => setUrl(e.target.value)} />
        </Box>
        <Button appearance="primary" iconBefore="shield" onClick={() => check()} isDisabled={!url || state.status === 'loading'}>Verify agent</Button>
      </Inline>
      {state.status === 'loading' ? <Spinner label="Checking the agent" /> : null}
      {state.status === 'error' ? <SectionMessage appearance="error" title="Trust check failed"><Text>{state.error}</Text></SectionMessage> : null}
      {state.status === 'done' ? <TrustCard card={state.card} onPost={post} posting={write.status !== 'idle' && write.status !== 'error'} /> : null}
      {write.status === 'done' ? <SectionMessage appearance="success"><Text>Trust card added as a comment; issue labelled ib-comparing.</Text></SectionMessage> : null}
      {write.status === 'error' ? <SectionMessage appearance="error"><Text>{write.text}</Text></SectionMessage> : null}
    </Stack>
  );
}

export default function ProposalsView() {
  const [view, setView] = useState('compare');
  const [open, setOpen] = useState(null);
  const openTrust = (url) => { setOpen({ url }); setView('trust'); };
  return (
    <Stack space="space.200">
      <ButtonGroup label="Proposal Analyst views">
        <Button appearance={view === 'compare' ? 'primary' : 'subtle'} iconBefore="scales" onClick={() => setView('compare')}>Compare proposals</Button>
        <Button appearance={view === 'trust' ? 'primary' : 'subtle'} iconBefore="shield" onClick={() => setView('trust')}>Partner agent trust</Button>
      </ButtonGroup>
      {/* Both stay mounted so switching views keeps the results. */}
      <Box xcss={xcss({ display: view === 'compare' ? 'block' : 'none' })}><Compare onTrust={openTrust} /></Box>
      <Box xcss={xcss({ display: view === 'trust' ? 'block' : 'none' })}><Trust open={open} /></Box>
    </Stack>
  );
}
