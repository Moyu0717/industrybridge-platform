import React, { useState } from 'react';
import {
  Box, Button, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text, Link, Strong,
  Tabs, TabList, Tab, TabPanel, Tag, TagGroup, Badge, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import NextStep from './NextStep.jsx';

const card = xcss({
  padding: 'space.150', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius',
});
const summaryBox = xcss({ padding: 'space.150', backgroundColor: 'color.background.accent.blue.subtlest', borderRadius: 'border.radius' });

function Expert({ e, rank }) {
  return (
    <Box xcss={card}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text><Strong>{rank}. {e.name}</Strong></Text>
          <Lozenge appearance={e.score != null ? 'success' : 'inprogress'}>{e.scoreLabel}</Lozenge>
          {e.openToIndustry ? <Lozenge appearance="new">Open to industry</Lozenge> : null}
        </Inline>
        {e.title || e.affiliation ? <Text size="small">{[e.title, e.affiliation].filter(Boolean).join(' · ')}</Text> : null}
        <Text>{e.reason}</Text>
        <Inline space="space.150" alignBlock="center" shouldWrap>
          {e.hIndex != null ? <Text size="small">h-index {e.hIndex}</Text> : null}
          {e.citations != null ? <Text size="small">{e.citations} citations</Text> : null}
          {e.profileUrl ? <Link href={e.profileUrl} openNewTab>Research profile</Link> : null}
        </Inline>
      </Stack>
    </Box>
  );
}

function Company({ p, rank }) {
  return (
    <Box xcss={card}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text><Strong>{rank}. {p.company}</Strong></Text>
          {p.state ? <Lozenge>{p.state}</Lozenge> : null}
          {p.demo ? <Lozenge appearance="moved">Demo data</Lozenge> : p.verified ? <Lozenge appearance="success">Verified</Lozenge> : null}
        </Inline>
        {p.size ? <Text size="small">{p.size}</Text> : null}
        <Text>{p.services}</Text>
        {p.matchedTerms?.length ? (
          <TagGroup>{p.matchedTerms.map((w) => <Tag key={w} text={w} />)}</TagGroup>
        ) : null}
        <Text size="small">{p.reason}</Text>
        {p.website ? <Link href={p.website} openNewTab>Website</Link> : null}
      </Stack>
    </Box>
  );
}

function Paper({ p }) {
  return (
    <Box xcss={card}>
      <Stack space="space.075">
        {p.url ? <Link href={p.url} openNewTab>{p.title}</Link> : <Text><Strong>{p.title}</Strong></Text>}
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {p.year ? <Lozenge>{String(p.year)}</Lozenge> : null}
          <Badge>{p.citations}</Badge><Text size="small">citations</Text>
          {p.venue ? <Text size="small">{p.venue}</Text> : null}
        </Inline>
        {p.malaysianInstitutions?.length ? <Text size="small">{p.malaysianInstitutions.join(' · ')}</Text> : null}
      </Stack>
    </Box>
  );
}

const PartError = ({ error }) => (error ? <SectionMessage appearance="warning"><Text>{error}</Text></SectionMessage> : null);
const Empty = ({ what }) => <Text>No {what} matched. Add more technical detail to the issue and try again.</Text>;

export default function BridgePlanView({ go }) {
  const [state, setState] = useState({ status: 'idle' });
  const [comment, setComment] = useState('idle');

  const build = async () => {
    setState({ status: 'loading' });
    setComment('idle');
    const r = await invoke('bridgePlan').catch(() => ({ ok: false, error: 'Could not run the search.' }));
    setState(r.ok ? { status: 'done', plan: r } : { status: 'error', error: r.error });
  };

  const post = async () => {
    setComment('saving');
    const { experts, partners, papers } = state.plan;
    const r = await invoke('addShortlist', { experts, partners, papers }).catch(() => ({ ok: false, error: 'Could not add the comment.' }));
    setComment(r.ok ? 'saved' : r.error);
  };

  const plan = state.plan;
  const errors = plan?.errors ?? {};
  const has = plan && (plan.experts.length || plan.partners.length);

  return (
    <Stack space="space.150">
      <Text>Turn this issue into a Bridge plan: university experts who can solve it, Malaysian companies who can build it, and the research behind it.</Text>
      <Inline space="space.100" shouldWrap>
        <Button appearance="primary" onClick={build} isDisabled={state.status === 'loading'}>
          {state.status === 'done' ? 'Rebuild plan' : 'Build Bridge plan'}
        </Button>
        {has ? (
          <Button onClick={post} isDisabled={comment === 'saving' || comment === 'saved'}>
            {comment === 'saved' ? 'Plan posted' : 'Post plan to issue'}
          </Button>
        ) : null}
      </Inline>

      {state.status === 'loading' ? (
        <Inline space="space.100" alignBlock="center"><Spinner label="Matching" /><Text>Matching experts, companies and research…</Text></Inline>
      ) : null}
      {state.status === 'error' ? <SectionMessage appearance="error" title="Bridge plan failed"><Text>{state.error}</Text></SectionMessage> : null}

      {state.status === 'done' ? (
        <Stack space="space.150">
          <Box xcss={summaryBox}>
            <Inline space="space.200" alignBlock="center" shouldWrap>
              <Text><Strong>{plan.experts.length}</Strong> experts</Text>
              <Text><Strong>{plan.partners.length}</Strong> companies</Text>
              <Text><Strong>{plan.papers.length}</Strong> papers</Text>
              {plan.ms ? <Text size="small">in {(plan.ms / 1000).toFixed(1)} s</Text> : null}
              <Lozenge appearance="success">Confidential-safe</Lozenge>
            </Inline>
          </Box>
          {has ? <NextStep from="plan" go={go} /> : null}
          <Tabs id="ib-plan">
            <TabList>
              <Tab>Experts ({plan.experts.length})</Tab>
              <Tab>Companies ({plan.partners.length})</Tab>
              <Tab>Evidence ({plan.papers.length})</Tab>
            </TabList>
            <TabPanel>
              <Stack space="space.100">
                <PartError error={errors.experts} />
                {plan.experts.length ? plan.experts.map((e, i) => <Expert key={e.id} e={e} rank={i + 1} />) : <Empty what="experts" />}
              </Stack>
            </TabPanel>
            <TabPanel>
              <Stack space="space.100">
                <PartError error={errors.partners} />
                {plan.partners.length ? plan.partners.map((p, i) => <Company key={p.id} p={p} rank={i + 1} />) : <Empty what="companies" />}
              </Stack>
            </TabPanel>
            <TabPanel>
              <Stack space="space.100">
                <PartError error={errors.papers} />
                {plan.topic ? <Text size="small">Searched OpenAlex for "{plan.topic}" (the experts' public research topics, never the issue text), Malaysian authors, last 6 years.</Text> : null}
                {plan.papers.length ? plan.papers.map((p) => <Paper key={p.url ?? p.title} p={p} />) : <Empty what="papers" />}
              </Stack>
            </TabPanel>
          </Tabs>
          <Text size="small">The issue text is matched as confidential: it is only processed by AI providers that do not train on data. Contact details are shared through IndustryBridge, with consent.</Text>
        </Stack>
      ) : null}

      {comment === 'saved' ? <SectionMessage appearance="success"><Text>Bridge plan posted as a comment and the issue is labelled ib-matched.</Text></SectionMessage> : null}
      {comment !== 'idle' && comment !== 'saving' && comment !== 'saved' ? (
        <SectionMessage appearance="error"><Text>{comment}</Text></SectionMessage>
      ) : null}
    </Stack>
  );
}
