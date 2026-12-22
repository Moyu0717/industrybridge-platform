// IndustryBridge for Jira · "Suggest a team" panel view (UI Kit). Default export; the integrator mounts it.
import React, { useState } from 'react';
import {
  Badge, Box, Button, Heading, Inline, Label, Lozenge, ProgressBar, SectionMessage, Spinner, Stack, Strong, Tag, TagGroup,
  Text, Textfield, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import NextStep from '../../frontend/NextStep.jsx';

const card = xcss({
  padding: 'space.150', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid',
  borderRadius: 'border.radius.200', backgroundColor: 'elevation.surface.raised', boxShadow: 'elevation.shadow.raised',
});
const coreCard = xcss({ borderColor: 'color.border.brand' });
const member = xcss({ padding: 'space.100', backgroundColor: 'color.background.accent.green.subtlest', borderRadius: 'border.radius' });
const openSeat = xcss({ padding: 'space.100', backgroundColor: 'color.background.neutral', borderRadius: 'border.radius' });

export const ROLE_COLOR = {
  'ML / vision': 'purple', 'Data': 'blue', 'Hardware / IoT': 'yellow', 'Web / app': 'teal',
  'Design / UX': 'red', 'Business / pitch': 'green',
};

function Slot({ s, m, index }) {
  return (
    <Box xcss={s.priority === 'core' ? [card, coreCard] : card}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="center">
            <Badge appearance={s.priority === 'core' ? 'primary' : 'default'}>{index}</Badge>
            <Text weight="bold">{s.role}</Text>
            <Lozenge appearance={s.priority === 'core' ? 'inprogress' : 'default'} isBold={s.priority === 'core'}>{s.priority}</Lozenge>
          </Inline>
          {s.share ? <Text size="small" color="color.text.subtlest">{s.share}% of the problem</Text> : null}
        </Inline>
        {s.share ? <ProgressBar value={s.share / 100} ariaLabel={`${s.role} share of the problem`} /> : null}
        <Text>{s.duty}</Text>
        <Text size="small" color="color.text.subtle"><Strong>Why: </Strong>{s.reason}</Text>
        {s.evidence.length ? (
          <TagGroup>{s.evidence.map((w) => <Tag key={w} text={w} color={ROLE_COLOR[s.role] ?? 'standard'} />)}</TagGroup>
        ) : null}
        {m ? (
          <Box xcss={member}>
            <Stack space="space.050">
              <Inline space="space.100" alignBlock="center">
                <Text weight="bold">{m.name}</Text>
                {m.university ? <Lozenge>{m.university}</Lozenge> : null}
              </Inline>
              <Text size="small">{m.reason}</Text>
            </Stack>
          </Box>
        ) : (
          <Box xcss={openSeat}>
            <Text size="small" color="color.text.subtle"><Strong>Look for: </Strong>{s.lookFor.join(' · ')}</Text>
          </Box>
        )}
      </Stack>
    </Box>
  );
}

export default function TeamsView({ go }) {
  const [program, setProgram] = useState('');
  const [state, setState] = useState({ status: 'idle' });
  const [save, setSave] = useState({ status: 'idle' });

  const suggest = async () => {
    setState({ status: 'loading' });
    setSave({ status: 'idle' });
    const r = await invoke('teamsSuggest', { program }).catch(() => ({ ok: false, error: 'Could not plan a team.' }));
    setState(r.ok ? { status: 'done', ...r } : { status: 'error', error: r.error });
  };

  const write = async (choose) => {
    setSave({ status: 'saving' });
    const r = await invoke('teamsAddPlan', { plan: state.plan, team: state.team, choose })
      .catch(() => ({ ok: false, error: 'Could not add the comment.' }));
    setSave(r.ok ? { status: choose ? 'chosen' : 'saved' } : { status: 'error', error: r.error });
  };

  const { plan, team } = state;
  const staffed = team?.members?.length > 0;
  const byRole = new Map((team?.members ?? []).map((m) => [m.slot, m]));

  return (
    <Stack space="space.200">
      <Text>Work out the skills this issue needs and plan a balanced student team, with a reason for every seat.</Text>
      <Stack space="space.050">
        <Label labelFor="ib-team-program">IndustryBridge program code (optional: IndustryBridge members only)</Label>
        <Inline space="space.100" alignBlock="center">
          <Textfield id="ib-team-program" name="program" placeholder="e.g. FORGE26" value={program} width={180}
            onChange={(e) => setProgram(e.target.value)} />
          <Button appearance="primary" onClick={suggest} isDisabled={state.status === 'loading'}>Suggest a team</Button>
        </Inline>
      </Stack>

      {state.status === 'loading' ? <Spinner label="Planning the team" /> : null}
      {state.status === 'error' ? (
        <SectionMessage appearance="error" title="Team plan failed"><Text>{state.error}</Text></SectionMessage>
      ) : null}

      {state.status === 'done' ? (
        <Stack space="space.150">
          <SectionMessage appearance={plan.confidence === 'low' ? 'warning' : 'discovery'} title={`Team of ${plan.teamSize}`}>
            <Stack space="space.100">
              <Text>{plan.summary}</Text>
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance={plan.confidence === 'high' ? 'success' : plan.confidence === 'low' ? 'moved' : 'inprogress'}>
                  {plan.confidence} confidence
                </Lozenge>
                <Text size="small" color="color.text.subtlest">Planned in code from the issue text; no AI model saw it.</Text>
              </Inline>
            </Stack>
          </SectionMessage>

          <NextStep from="team" go={go} />

          {plan.skills.length ? (
            <Stack space="space.050">
              <Heading size="xsmall">Skills this issue needs</Heading>
              <TagGroup>{plan.skills.map((w) => <Tag key={w} text={w} />)}</TagGroup>
            </Stack>
          ) : null}

          {staffed ? (
            <Stack space="space.050">
              <Inline space="space.100" alignBlock="center" spread="space-between">
                <Heading size="xsmall">Team balance</Heading>
                <Text size="small">{team.balance}% · {team.members.length} of {plan.teamSize} seats filled</Text>
              </Inline>
              <ProgressBar value={team.balance / 100} appearance={team.balance >= 70 ? 'success' : 'default'} ariaLabel="Team balance" />
            </Stack>
          ) : null}

          <Heading size="small">{staffed ? 'Suggested team' : 'Team blueprint'}</Heading>
          {plan.slots.map((s, i) => <Slot key={s.role} s={s} m={byRole.get(s.role)} index={i + 1} />)}

          {state.studentsNote ? (
            <SectionMessage appearance="information" title={state.loginRequired ? 'Roles only' : 'Students'}>
              <Text>{state.studentsNote}</Text>
            </SectionMessage>
          ) : null}
          {staffed && team.open.length ? (
            <SectionMessage appearance="warning"><Text>No student in this program fits: {team.open.join(', ')}. Those seats stay open.</Text></SectionMessage>
          ) : null}

          <Inline space="space.100">
            <Button onClick={() => write(false)} isDisabled={save.status === 'saving' || save.status === 'saved' || save.status === 'chosen'}>
              Add team plan to issue
            </Button>
            {staffed ? (
              <Button appearance="primary" onClick={() => write(true)} isDisabled={save.status === 'saving' || save.status === 'chosen'}>
                Choose this team
              </Button>
            ) : null}
          </Inline>
          {save.status === 'saving' ? <Spinner label="Saving" size="small" /> : null}
          {save.status === 'saved' ? <SectionMessage appearance="success"><Text>Team plan added as a comment and labelled ib-team.</Text></SectionMessage> : null}
          {save.status === 'chosen' ? <SectionMessage appearance="success"><Text>Team chosen: comment added, labelled ib-team and ib-selected.</Text></SectionMessage> : null}
          {save.status === 'error' ? <SectionMessage appearance="error"><Text>{save.error}</Text></SectionMessage> : null}
        </Stack>
      ) : null}
    </Stack>
  );
}
