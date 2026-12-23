// IndustryBridge issue panel: one panel, one tab per IndustryBridge agent.
import React, { useState } from 'react';
import ForgeReconciler, { Tabs, TabList, Tab, TabPanel, Box, xcss } from '@forge/react';
import BridgePlanView from './BridgePlanView.jsx';
import BriefView from '../features/brief/View.jsx';
import TeamsView from '../features/teams/View.jsx';
import ProgramDesigner from '../features/programs/View.jsx';
import ProposalsView from '../features/proposals/View.jsx';
import AgentTeamView from '../features/agents/View.jsx';
import { TABS, tabIndex } from '../lib/tabs.js';

const pad = xcss({ paddingTop: 'space.150' });
const VIEWS = {
  plan: BridgePlanView, brief: BriefView, team: TeamsView, hackathon: ProgramDesigner, proposals: ProposalsView, agents: AgentTeamView,
};

function App() {
  const [selected, setSelected] = useState(0);
  const go = (key) => setSelected(tabIndex(key));
  return (
    <Tabs id="industrybridge-panel" selected={selected} onChange={(index) => setSelected(index)}>
      <TabList>{TABS.map((t) => <Tab key={t.key}>{t.label}</Tab>)}</TabList>
      {TABS.map((t) => {
        const View = VIEWS[t.key];
        return <TabPanel key={t.key}><Box xcss={pad}><View go={go} /></Box></TabPanel>;
      })}
    </Tabs>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
