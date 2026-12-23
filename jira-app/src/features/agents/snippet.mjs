// Builds the rovo:agent manifest snippet from team.js + prompts/*.md (prompts inlined: the safest form).
// Usage: node src/features/agents/snippet.mjs            -> prints the YAML
//        node src/features/agents/snippet.mjs --check    -> exits 1 if WIRING.md's snippet is out of date
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENTS } from './team.js';

const here = dirname(fileURLToPath(import.meta.url));
export const ICON_RESOURCE = 'agent-icons';
export const ICON_PATH = 'src/features/agents/icons';

export function promptText(agent) {
  const own = readFileSync(join(here, 'prompts', agent.prompt), 'utf8').trim();
  const rules = readFileSync(join(here, 'prompts', '_rules.md'), 'utf8').trim();
  return `${own}\n\n${rules}\n`;
}

const q = (s) => JSON.stringify(s); // JSON strings are valid YAML double-quoted scalars
const block = (text, indent) => text.split('\n').map((l) => (l ? indent + l : '')).join('\n');

export function snippet({ icons = true } = {}) {
  const out = ['  rovo:agent:'];
  for (const a of AGENTS) {
    out.push(`    - key: ${a.key}`, `      name: ${q(a.name)}`, `      description: ${q(a.role)}`);
    if (icons) out.push(`      icon: resource:${ICON_RESOURCE};${a.icon}`);
    out.push('      prompt: |', block(promptText(a).trimEnd(), '        '));
    out.push('      conversationStarters:', ...a.starters.map((s) => `        - ${q(s)}`));
    out.push(`      followUpPrompt: ${q(a.followUpPrompt)}`);
    out.push('      actions:', ...a.actions.map((k) => `        - ${k}`));
  }
  return `${out.join('\n')}\n`;
}

export const resourceSnippet = () => `  - key: ${ICON_RESOURCE}\n    path: ${ICON_PATH}\n`;

/** The ```yaml block in WIRING.md that follows the "rovo:agent" heading. */
export function wiringSnippet() {
  const md = readFileSync(join(here, 'WIRING.md'), 'utf8');
  const m = md.match(/<!-- snippet:start -->\n```yaml\n([\s\S]*?)```\n<!-- snippet:end -->/);
  return m ? m[1] : null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--check')) {
    const ok = wiringSnippet() === snippet();
    console.log(ok ? 'WIRING.md snippet is up to date.' : 'WIRING.md snippet is OUT OF DATE: run snippet.mjs and paste.');
    process.exit(ok ? 0 : 1);
  }
  process.stdout.write(snippet());
}
