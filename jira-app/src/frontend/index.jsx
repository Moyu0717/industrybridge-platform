// IndustryBridge issue panel: one panel, one tab per IndustryBridge agent.
import React from 'react';
import ForgeReconciler, { Tabs, TabList, Tab, TabPanel, Box, xcss } from '@forge/react';
import BridgePlanView from './BridgePlanView.jsx';
import BriefView from '../features/brief/View.jsx';
import TeamsView from '../features/teams/View.jsx';
import ProgramDesigner from '../features/programs/View.jsx';
import ProposalsView from '../features/proposals/View.jsx';
import AgentTeamView from '../features/agents/View.jsx';

const pad = xcss({ paddingTop: 'space.150' });

function App() {
  return (
    <Tabs id="industrybridge-panel">
      <TabList>
        <Tab>Bridge plan</Tab>
        <Tab>Brief &amp; route</Tab>
        <Tab>Student team</Tab>
        <Tab>Hackathon</Tab>
        <Tab>Proposals</Tab>
        <Tab>Agent team</Tab>
      </TabList>
      <TabPanel><Box xcss={pad}><BridgePlanView /></Box></TabPanel>
      <TabPanel><Box xcss={pad}><BriefView /></Box></TabPanel>
      <TabPanel><Box xcss={pad}><TeamsView /></Box></TabPanel>
      <TabPanel><Box xcss={pad}><ProgramDesigner /></Box></TabPanel>
      <TabPanel><Box xcss={pad}><ProposalsView /></Box></TabPanel>
      <TabPanel><Box xcss={pad}><AgentTeamView /></Box></TabPanel>
    </Tabs>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
