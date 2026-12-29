import { hostVouches } from 'kehikot-module-protocol/serve'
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
      const run = theRuns().find(session)
      if (run && !run.ended) return ok({ ok: true, at: { running: true } })
      const kept = keptAt(query.get('projectPath'), session)
      return ok({ ok: true, at: kept ? { running: false, ...kept } : null })
    }
    return save(method, path, query, body, ticket)
  },
})

export function keptAt(projectPath: string | null | undefined, id: string): { projectPath: string; place: NamedPlace } | null {
  if (!projectPath) return null
  const read = readPlaces(projectPath)
  if (!read.ok || !recordedIds(read.value).includes(id)) return null
  const home = homeOf(read.value, id)
  const entry = home ? read.value.places[home] : undefined
  return { projectPath, place: entry ? placeOf(entry) : { epic: null, parts: [], kehikko: null } }
}
