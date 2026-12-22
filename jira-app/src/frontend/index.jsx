import React, { useState } from 'react';
import ForgeReconciler, {
  Box, Button, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text, Link, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const card = xcss({ padding: 'space.150', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius' });

function Expert({ e, rank }) {
  return (
    <Box xcss={card}>
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text weight="bold">{rank}. {e.name}</Text>
          <Lozenge appearance={e.score != null ? 'success' : 'default'}>{e.scoreLabel}</Lozenge>
          {e.openToIndustry ? <Lozenge appearance="new">Open to industry</Lozenge> : null}
        </Inline>
        {e.title || e.affiliation ? <Text size="small">{[e.title, e.affiliation].filter(Boolean).join(' · ')}</Text> : null}
        <Text>{e.reason}</Text>
        {e.profileUrl ? <Link href={e.profileUrl} openNewTab>Profile</Link> : null}
      </Stack>
    </Box>
  );
}

function App() {
  const [state, setState] = useState({ status: 'idle' });
  const [comment, setComment] = useState('idle');

  const find = async () => {
    setState({ status: 'loading' });
    setComment('idle');
    const r = await invoke('findExperts').catch(() => ({ ok: false, error: 'Could not run the search.' }));
    setState(r.ok ? { status: 'done', experts: r.experts } : { status: 'error', error: r.error });
  };

  const addShortlist = async () => {
    setComment('saving');
    const r = await invoke('addShortlist', { experts: state.experts }).catch(() => ({ ok: false, error: 'Could not add the comment.' }));
    setComment(r.ok ? 'saved' : r.error);
  };

  return (
    <Stack space="space.150">
      <Text>Match this issue with university experts from IndustryBridge, using its summary and description.</Text>
      <Inline space="space.100">
        <Button appearance="primary" onClick={find} isDisabled={state.status === 'loading'}>Find experts</Button>
        {state.status === 'done' && state.experts.length ? (
          <Button onClick={addShortlist} isDisabled={comment === 'saving' || comment === 'saved'}>Add shortlist to issue</Button>
        ) : null}
      </Inline>
      {state.status === 'loading' ? <Spinner label="Searching experts" /> : null}
      {state.status === 'error' ? <SectionMessage appearance="error" title="Expert search failed"><Text>{state.error}</Text></SectionMessage> : null}
      {state.status === 'done' && !state.experts.length ? (
        <SectionMessage appearance="information"><Text>No experts matched. Add more technical detail to the description and try again.</Text></SectionMessage>
      ) : null}
      {state.status === 'done' && state.experts.length ? (
        <Stack space="space.100">
          <Heading size="small">Top {state.experts.length} experts</Heading>
          {state.experts.map((e, i) => <Expert key={e.id} e={e} rank={i + 1} />)}
        </Stack>
      ) : null}
      {comment === 'saved' ? <SectionMessage appearance="success"><Text>Shortlist added as a comment.</Text></SectionMessage> : null}
      {comment !== 'idle' && comment !== 'saving' && comment !== 'saved' ? (
        <SectionMessage appearance="error"><Text>{comment}</Text></SectionMessage>
      ) : null}
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
