import { adoption, agentManifest, conversationHelp, DELIVER_PATH, sessionGuidance } from 'kehikot-agent-kit/serve/module'
import pkg from './package.json'
import { SETTINGS } from './settings.ts'
import { EVENTS } from './events.ts'
import { ID, NOTICES } from './ids.ts'
import intro from './intro.json'

export { ID, NOTICES, DELIVER_PATH }
export const VERSION: string = pkg.version
export const PREFERRED_PORT = 8100
export const ADOPT = adoption('$')
export const HELP = conversationHelp('Codex', '$', {
  summary: 'A terminal for the Codex conversation attached to this project space.',
  first: 'All windows and kehikkos showing the same project space share one attached Codex conversation.',
  instructions: [
    'Pick another space to open its conversation. If several older chats are attached, choose which one to keep. Their histories are preserved.',
    'To start another chat, open View and choose Disconnect this conversation first.',
  ],
  reply: 'tell_finished says how a turn ended: done, research, or a decision for you, asked in its reply; answer its Inbox item or type the reply command shown above the terminal.',
})

export const MANIFEST = agentManifest({
  id: ID, version: VERSION, intro, notices: NOTICES, events: EVENTS, settings: SETTINGS, help: HELP,
  name: 'Codex', display: 'Codex', program: 'Codex', icon: 'brand:openai',
  summary: 'A terminal for the Codex conversation attached to this space.',
  guidance: sessionGuidance('Each project space, including Root, can have one attached Codex conversation across all '
    + 'kehikkos. The person controls the terminal. Nothing here lets you type into it, '),
  agentSessions: { loadsSkills: true, installsSkills: true, skillPrefix: '$' },
  reads: 'Codex runs in its read-only sandbox with approvals never, on every start and resume: its commands and patches can read and write nothing; its Kehikot doors list it only tools that read.',
  delivery: { name: 'Codex', program: 'Codex' },
  adopt: ADOPT,
})
