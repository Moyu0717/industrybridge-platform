// IndustryBridge for Jira · "Agent team" panel view (UI Kit). Default export; the integrator mounts it as a tab.
// Shows where the issue is in the pipeline, which agent should take it next, and opens any agent's Rovo chat with a
// ready prompt (rovo.open, documented in @forge/bridge). Reads only the issue's labels; writes nothing.
import React, { useEffect, useState } from 'react';
import {
  Box, Button, Heading, Inline, Lozenge, ProgressTracker, SectionMessage, Spinner, Stack, Tag, TagGroup, Text,
  useProductContext, xcss,
} from '@forge/react';
import { requestJira, rovo } from '@forge/bridge';
import { AGENTS, WRITE_ACTIONS, nextAgent, pipelineSteps, stageOf } from './team.js';

const card = xcss({
  padding: 'space.150', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid',
  borderRadius: 'border.radius.200', backgroundColor: 'elevation.surface.raised',
});
const nextCard = xcss({ borderColor: 'color.border.brand', backgroundColor: 'color.background.selected' });

async function readLabels(issueKey) {
  const res = await requestJira(`/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=labels`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Jira answered ${res.status}`);
  return (await res.json())?.fields?.labels ?? [];
}

function AgentCard({ agent, isNext, onAsk, canOpen, prompt }) {
  return (
    <Box xcss={isNext ? [card, nextCard] : card}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="center">
            <Text weight="bold">{agent.name}</Text>
            {agent.key === 'industrybridge-matchmaker' ? <Lozenge appearance="new">lead</Lozenge> : null}
            {isNext ? <Lozenge appearance="inprogress" isBold>next</Lozenge> : null}
          </Inline>
          <Button appearance={isNext ? 'primary' : 'default'} isDisabled={!canOpen} onClick={() => onAsk(agent, prompt)}>
            Ask {agent.short}
          </Button>
        </Inline>
        <Text>{agent.role}</Text>
        <TagGroup>
          {agent.actions.map((a) => (
            <Tag key={a} text={WRITE_ACTIONS.includes(a) ? `${a} (asks first)` : a} color={WRITE_ACTIONS.includes(a) ? 'yellowLight' : 'standard'} />
          ))}
        </TagGroup>
      </Stack>
    </Box>
  );
}

export default function AgentTeamView() {
  const ctx = useProductContext();
  const issueKey = ctx?.extension?.issue?.key;
  const [labels, setLabels] = useState(null);
  const [error, setError] = useState(null);
  const [enabled, setEnabled] = useState(null);

  useEffect(() => {
    rovo.isEnabled().then(setEnabled).catch(() => setEnabled(false));
  }, []);
  useEffect(() => {
    if (!issueKey) return;
    readLabels(issueKey).then(setLabels).catch((e) => { setError(e.message); setLabels([]); });
  }, [issueKey]);

  if (!issueKey || labels === null) return <Spinner label="Loading the agent team" />;

  const next = nextAgent(labels, issueKey);
  const ask = (agent, prompt) => rovo.open({ type: 'forge', agentKey: agent.key, agentName: agent.name, prompt })
    .catch((e) => setError(`Could not open Rovo: ${e?.message ?? e}`));
  const starter = (agent) => (agent.key === next.agent.key ? next.prompt : `${agent.starters[0].replace(/this issue/i, issueKey)}`);
  const stage = stageOf(labels);

  return (
    <Stack space="space.200">
      <Stack space="space.100">
        <Heading size="small">IndustryBridge agent team</Heading>
        <Text>Seven Rovo agents, one job each. They use only what IndustryBridge returns and write to Jira only after you say so.</Text>
      </Stack>
      <ProgressTracker label="IndustryBridge pipeline" items={pipelineSteps(labels)} />
      {enabled === false ? (
        <SectionMessage appearance="warning" title="Rovo is not on for this site">
          <Text>Turn on Rovo to chat with the agents. The other tabs work without it.</Text>
        </SectionMessage>
      ) : null}
      {error ? <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage> : null}
      <SectionMessage appearance="discovery" title={`Next: ${next.agent.name}`}>
        <Text>{stage ? `Stage ${stage}. ` : ''}{next.why}</Text>
        <Text>Prompt: “{next.prompt}”</Text>
        <Button appearance="primary" isDisabled={enabled === false} onClick={() => ask(next.agent, next.prompt)}>
          Ask {next.agent.short}
        </Button>
      </SectionMessage>
      <Stack space="space.100">
        {AGENTS.map((a) => (
          <AgentCard key={a.key} agent={a} isNext={a.key === next.agent.key} canOpen={enabled !== false}
            onAsk={ask} prompt={starter(a)} />
        ))}
      </Stack>
      <Text size="small">Also in Jira Automation: add the “Use Rovo agent” action, pick a Bridge agent, and post {'{{agentResponse}}'} as a comment.</Text>
    </Stack>
  );
}
