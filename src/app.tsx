import { AgentTile, Cover, coverFor, useFocus, useHost, useServerStanding, useTileSize } from 'kehikot-module-protocol/client/react'
import { showIsNews, tileItemOf } from 'kehikot-module-protocol'
import { useMemo } from 'react'
import { TaskView, taskSession } from './view/task.tsx'
import { sessionApp, type AgentTypes } from 'kehikot-agent-kit/page/session-app'
import type { Listing } from '../doors.ts'
import type { Command, Elsewhere, Notice } from '../live.ts'
import type { State } from '../program.ts'
import type { Context } from '../meter.ts'
import { ID, NOTICES } from '../ids.ts'
import { api as realApi } from './api.ts'
import * as places from './view/places.ts'
import { disconnectedLine } from './view/conversations.ts'
import { footerWords } from './view/footer.ts'
import { ContextLine } from './view/meter.tsx'
import { TerminalView, type Said } from './view/terminal-view.tsx'
import { Button } from '@/components/ui/button'

export { TRYING, type Hosted, type GoTo } from 'kehikot-agent-kit/page/session-app'
export { holdsActivity } from 'kehikot-agent-kit/page/sessions-core'

const NAME = 'Codex'
const ICON = 'brand:openai'

export const { App: Framed, Sessions } = sessionApp<AgentTypes<Listing, State, Context, Elsewhere, Said, Command>, Notice>({
  id: ID, notices: NOTICES, name: NAME, icon: ICON, api: realApi,
  places, footer: footerWords, disconnectedLine,
  components: { Button, TerminalView, ContextLine, Cover, AgentTile, useTileSize },
  protocol: { useHost, useFocus, useServerStanding, coverFor, showIsNews, tileItemOf },
  decisions: true, orphaned: 4410,
})

export { taskSession }

export function App() {
  const task = useMemo(() => taskSession(), [])
  return task ? <TaskView session={task} /> : <Framed />
}
