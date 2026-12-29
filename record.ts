import { reserveStart as reserve, releaseStart as release } from 'kehikot-agent-kit/record/attachment'
import { pendingDecisions, readDecisions } from 'kehikot-agent-kit/run/decisions'
import { AttachmentConflict, attachedIds, isDetached } from 'kehikot-agent-kit/record/belong'
import { listedAt } from 'kehikot-agent-kit/record/reads'
import { isCleared } from 'kehikot-agent-kit/record/runs'
import type { Places, Result } from './recordModel.ts'
import { sessionRecords } from 'kehikot-agent-kit/record/sessions'
import { ID } from './ids.ts'
import { change, readPlaces } from './recordStorage.ts'

export { currentAt, listedAt, isCleared, isDetached, type NamedPlace } from 'kehikot-agent-kit/record/sessions'
export { PLACE_TOKEN, FILE, WHERE, type PlaceEntry, type SessionEntry, type KeptDecision, type Places, type Result } from './recordModel.ts'
export { readPlaces, readSettings, readRefusedFolders, writeSettings, flushRecord, recordParses, IGNORE, projectRoot } from './recordStorage.ts'
export type { Settings } from './settings.ts'

const records = sessionRecords(ID, { readPlaces, change }, {
  durableViews: true, selectRuns: true, retireIds: true, preserveRunFlags: true, disconnectByListing: true,
})
const { describe } = records
export const {
  sessionsAt, recordedIds, attach, rekey, homeOf, placeAt,
  isPlaceless, byToken, unassigned, ignore, born, assign,
  sighted, tokenFor, detach, rename, disconnect, note, markSession,
  markSessions, readsOnly, startedForSpace, recordedFolder,
} = records

export function follow(projectPath: string | null | undefined, from: string, to: string, about: { label?: string; lastActive?: number; expectedHome?: string | null } = {}): Result<Places> {
  if (from === to) return readPlaces(projectPath)
  return change(projectPath, (places) => {
    const home = homeOf(places, from)
    const was = places.sessions[from]
    const target = places.sessions[to]
    if (!home || (about.expectedHome !== undefined && home !== about.expectedHome)
      || unavailable(places, from) || places.starting?.[home]
      || listedAt(places, to).length || target?.home || target?.detached || target?.ignored || target?.cleared
      || (target?.token && target.token !== was?.token)) throw new AttachmentConflict()

    for (const [key, entry] of Object.entries(places.places)) {
      if (!entry.sessions.includes(from)) continue
      if (key === home) {
        entry.sessions = entry.sessions.map(id => id === from ? to : id)
        if (entry.current === from) entry.current = to
        if (entry.own === from) entry.own = to
      } else {
        entry.sessions = entry.sessions.filter(id => id !== from)
        if (entry.current === from) delete entry.current
        if (entry.own === from) delete entry.own
      }
    }
    describe(places, to, { label: about.label || was?.label, lastActive: about.lastActive })
    /* The conversation goes on under `to`: where it belongs and its token go with it. */
    const now = places.sessions[to]!
    now.home = home
    if (was?.kept) now.kept = true
    if (was?.token && !now.token) now.token = was.token
    if (was?.step && !now.step) now.step = was.step
    /* A copy of a conversation that only read still only reads (protocol 2.126.0). */
    if (was?.prepare) now.prepare = true
    /* And one started for a space is still that space's run. */
    if (was?.task) now.task = true
    if (was?.customName && !now.customName) now.customName = was.customName
    if (was?.title && !now.title) now.title = was.title
    /* It goes on in the folder it ran in. */
    if (was?.folder && !now.folder) now.folder = was.folder
    /* Move the whole history, including closures that guard against a stale capture. */
    if (was && (was.decision || was.decisions)) {
      const decisions = [...(was.decisions ?? pendingDecisions(was)), ...(now.decisions ?? pendingDecisions(now))]
      delete now.decision
      Object.assign(now, readDecisions({ decisions }))
      delete was.decision
      delete was.decisions
    }
    // Retire the obsolete id so a delayed hook cannot file it again.
    if (!was) describe(places, from, {})
    const retired = places.sessions[from]!
    delete retired.home
    delete retired.token
    retired.detached = new Date().toISOString()
  }, true)
}

export function unavailable(places: Places, id: string, fallback?: string): boolean {
  if (isDetached(places, id) || isCleared(places, id)) return true
  const home = homeOf(places, id)
  if (home) {
    const ids = attachedIds(places, home)
    return ids.length !== 1 || ids[0] !== id
  }
  if (listedAt(places, id).length || places.sessions[id]?.ignored) return true
  // The launch handle can ask for its startup context. A real id must
  // have been filed successfully before it can speak for this space.
  return !fallback || places.starting?.[fallback]?.handle !== id
}

export function ownOf(places: Places, key: string): string | null {
  const entry = Object.hasOwn(places.places, key) ? places.places[key] : undefined
  const ids = attachedIds(places, key)
  if (entry?.own && ids.includes(entry.own)) return entry.own
  return ids.length === 1 && !places.sessions[ids[0]!]?.task ? ids[0]! : null
}

export function reserveStart(project: string, key: string, handle: string, token: string | null): Result<Places> {
  return change(project, places => reserve(places, key, handle, token), true)
}

export function releaseStart(project: string, key: string, handle: string): Result<Places> {
  return change(project, places => release(places, key, handle), true)
}
