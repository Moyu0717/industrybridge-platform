// "Next step" bar shown with a result: one or two buttons that open the right tab.
import React from 'react';
import { Box, Button, Inline, Stack, Strong, Text, xcss } from '@forge/react';
import { nextStep } from '../lib/tabs.js';

const bar = xcss({ padding: 'space.150', backgroundColor: 'color.background.neutral', borderRadius: 'border.radius' });

export default function NextStep({ from, route, go }) {
  const step = nextStep(from, route);
  if (!step || !go) return null;
  return (
    <Box xcss={bar}>
      <Stack space="space.100">
        <Text><Strong>Next step: </Strong>{step.text}</Text>
        <Inline space="space.100" shouldWrap>
          {step.actions.map((a) => <Button key={a.tab} onClick={() => go(a.tab)}>{`${a.label} →`}</Button>)}
        </Inline>
      </Stack>
    </Box>
  );
}
