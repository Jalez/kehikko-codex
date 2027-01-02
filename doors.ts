import { hostVouches } from 'kehikot-module-protocol/serve'
import { canOpenExactAt } from 'kehikot-agent-kit/record/attachment'
import { dispatch, hereDoor, deleteOther, projectSettings } from 'kehikot-agent-kit/serve/dispatch'
import { saidVars } from './posting.ts'
import { SETTINGS, SETTINGS_FILE, settingIssue } from './settings.ts'
import { TICKET, placeOf, theRuns } from './live.ts'
import { DELIVER_PATH, ID, VERSION } from './manifest.ts'
import { isKehikkoKey, readPlaceKey } from './place.ts'
import { PROGRAM } from './program.ts'
import { PLACE_TOKEN, WHERE, assign, detach, rename, homeOf, projectRoot, readPlaces, readSettings, recordedIds, rekey, writeSettings, type NamedPlace } from './record.ts'
import { here } from './here.ts'
import { skillAt } from './skills.ts'
import { hostCheck, ok, bad } from './doorProtocol.ts'
import { mcp } from './sessionTools.ts'
import { listing } from './sessionListing.ts'
import { deletePort } from './sessionDeletion.ts'
export { type Row, type Listing, contextSaid, runOf, ordered, listing, lookedIn } from './sessionListing.ts'
export { MANIFEST, servingAt, ours, MOST_READ, hostCheck, BUILD } from './doorProtocol.ts'
export { deletePort } from './sessionDeletion.ts'
export { TICKET }

const { settings, save } = projectSettings({
  ID, TICKET, SETTINGS, SETTINGS_FILE, projectRoot, hostCheck, readSettings, writeSettings, settingIssue, theRuns,
  vouch: (pass, about) => hostVouches(pass, about, { env: process.env }),
  empty: 'say which setting changes: resumeCutOff, model, effort, approvals or folders',
})

export const { answer, stream } = dispatch({
  ID, VERSION, WHERE, TICKET, PLACE_TOKEN, DELIVER_PATH, settings, skillAt, mcp,
  theRuns, saidVars, listing, isKehikkoKey, rekey, readSettings, projectRoot,
  isId: id => PROGRAM.isId(id), readPlaceKey, assign, detach, rename,
  deleteConversation: deleteOther(deletePort),
  validateReplacement: true, refreshOnDetach: true,

  here: hereDoor({ program: PROGRAM, here, theRuns, hostCheck }),

  state({ session, ticket, event, thread, agent, body }) {
    return theRuns().heard(session, ticket, event, thread, agent, event === 'PermissionRequest' ? body : undefined)
  },

  async context(query, body, ticket) {
    const session = (query.get('session') ?? '').slice(0, 64)
    const prompt = body?.session_id === session && !body.agent_id && typeof body.prompt === 'string' ? body.prompt : undefined
    return theRuns().context(query.get('event') ?? '', session, ticket, prompt)
  },

  deliver: async (project, knock) => {
    /* A session in a turn asks at its next tool call (#558); one at its prompt is typed to, as before. */
    const root = projectRoot(project)
    theRuns().between.knocked(root.ok ? root.value : project)
    /* Only the sessions the knock names are asked about (protocol 2.162.0); none named, every one. */
    return (await theRuns().delivery?.tick(knock.sessions)) ?? 0
  },

  async pageDoor(method, path, query, body, ticket) {
    if (path === '/api/task' && method === 'GET') {
      const session = query.get('session') ?? ''
      if (!PROGRAM.isId(session)) return bad('that is not a session id')
      const runs = theRuns()
      const run = runs.find(session)
      const projectPath = query.get('projectPath')
      if (run && !run.ended) {
        const watch = runs.taskWatch(session, projectPath)
        return ok({ ok: true, at: watch ? { running: true, ...watch } : null })
      }
      const kept = keptAt(projectPath, session)
      return ok({ ok: true, at: kept ? { running: false, ...kept } : null })
    }
    return save(method, path, query, body, ticket)
  },
})

export function keptAt(projectPath: string | null | undefined, id: string): { projectPath: string; place: NamedPlace; exact?: true } | null {
  if (!projectPath) return null
  const root = projectRoot(projectPath)
  if (!root.ok) return null
  const read = readPlaces(root.value)
  if (!read.ok || !recordedIds(read.value).includes(id)) return null
  const home = homeOf(read.value, id)
  if (home) {
    const entry = read.value.places[home]
    if (!entry || !canOpenExactAt(read.value, home, id)) return null
    return { projectPath: root.value, place: placeOf(entry), exact: true }
  }
  return { projectPath: root.value, place: { epic: null, parts: [], kehikko: null } }
}
