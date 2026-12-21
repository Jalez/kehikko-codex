import { topOf as kitTopOf, type Lineage, type Top } from 'kehikot-agent-kit/serve/top'
import { realpathSync } from 'node:fs'
import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { codexHome } from './programDiscovery.ts'
import { type Recorded } from './programTypes.ts'

/* ------------------------------------------------------------------------ *
 * Its records: $CODEX_HOME/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl
 * ------------------------------------------------------------------------ */

/** A session id as Codex spells one: a UUID (version 7 on 0.164.0). */
export const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ROLLOUT = /^rollout-.+-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/
const DATED = /^\d{2,4}$/

/** Where Codex files its conversations. */
export function sessionsRoot(env: NodeJS.ProcessEnv = process.env): string {
  return join(codexHome(env), 'sessions')
}

/** Kept between lists: each folder's names, by the folder's own time. */
const listings = new Map<string, { mtimeMs: number; names: string[] }>()

async function listed(dir: string): Promise<string[]> {
  let mtimeMs = 0
  try {
    mtimeMs = (await stat(dir)).mtimeMs
  } catch {
    listings.delete(dir)
    return []
  }
  const kept = listings.get(dir)
  if (kept && kept.mtimeMs === mtimeMs) return kept.names
  const names = await readdir(dir).catch(() => [] as string[])
  listings.set(dir, { mtimeMs, names })
  return names
}

/** Every rollout file under the sessions folder, by session id: three levels of dated folders. */
export async function rollouts(env: NodeJS.ProcessEnv = process.env): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const root = sessionsRoot(env)
  for (const year of (await listed(root)).filter((one) => DATED.test(one))) {
    for (const month of (await listed(join(root, year))).filter((one) => DATED.test(one))) {
      for (const day of (await listed(join(root, year, month))).filter((one) => DATED.test(one))) {
        for (const name of await listed(join(root, year, month, day))) {
          const id = ROLLOUT.exec(name)?.[1]
          if (id) out.set(id, join(root, year, month, day, name))
        }
      }
    }
  }
  return out
}

/** Where Codex keeps the record of session `id`, or null when this computer has none. */
export async function recordFile(_projectPath: string, id: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  if (!SESSION_ID.test(id)) return null
  const file = (await rollouts(env)).get(id) ?? null
  if (!file) return null
  try {
    return (await stat(file)).isFile() ? file : null
  } catch {
    return null
  }
}

/** Enough of the head of a record to hold its meta line (≈22 KB on 0.164.0, the instructions in it) and the first prompt. */
const HEAD_BYTES = 512 * 1024
const TAIL_BYTES = 512 * 1024
export const LABEL_CHARS = 80
const TITLE_CHARS = 120

const line = (text: unknown, most: number): string => {
  const first = typeof text === 'string' ? (text.split('\n').map((one) => one.trim()).find(Boolean) ?? '') : ''
  return first.length > most ? `${first.slice(0, most - 1).trimEnd()}…` : first
}

/** What the meta row (the first of a record) says: the folder, and whether it is a person's interactive conversation. */
export interface Meta {
  id: string
  cwd: string
  /** `cli` for the terminal UI, `exec` for `codex exec`, or what else Codex wrote. */
  source: string
  /** A subagent's thread is not a conversation of the person's. */
  person: boolean
  /** The git branch it was started on (`git.branch`), when Codex wrote one. */
  branch?: string
  /**
   * A thread another thread spawned (multi-agent v2): never a conversation of its own, and never
   * resumed by itself — Codex refuses "an unloaded multi-agent v2 sub-agent", and only its parent can
   * be. `parent` is the thread that spawned it and `root` the conversation it belongs to, where
   * Codex wrote them (see `metaOf`).
   */
  sub?: { parent: string | null; root: string | null }
}

export function metaOf(head: string): Meta | null {
  const end = head.indexOf('\n')
  const first = end >= 0 ? head.slice(0, end) : head
  let row: { type?: unknown; payload?: Record<string, unknown> }
  try {
    row = JSON.parse(first)
  } catch {
    return null
  }
  if (row.type !== 'session_meta' || !row.payload) return null
  const p = row.payload
  const id = typeof p.id === 'string' ? p.id : typeof p.session_id === 'string' ? p.session_id : ''
  if (!SESSION_ID.test(id) || typeof p.cwd !== 'string') return null
  const source = typeof p.source === 'string' ? p.source : typeof p.source === 'object' && p.source !== null ? 'subagent' : ''
  const person = source !== 'subagent' && (p.thread_source === undefined || p.thread_source === 'user')
  /* What Codex says of the repository at the start: only the branch is kept, the one line a finder needs. */
  const git = typeof p.git === 'object' && p.git !== null ? (p.git as { branch?: unknown }) : null
  const branch = typeof git?.branch === 'string' && git.branch.trim() ? git.branch.trim().slice(0, 400) : undefined
  const sub = subOf(p, id)
  return { id, cwd: p.cwd, source, person, ...(branch ? { branch } : {}), ...(sub ? { sub } : {}) }
}

/**
 * Whether a meta row is a sub-agent's thread, and whose. As codex-rs writes `SessionMeta`
 * (protocol/src/protocol.rs, read 2026-12-08):
 *
 *   id                 the thread's own id
 *   session_id         "equal to the root thread's ID" — the conversation it belongs to
 *   parent_thread_id   the thread that spawned it, when one did
 *   source             `{ "subagent": { "thread_spawn": { "parent_thread_id", "depth", … } } }`
 *                      for a spawned agent (`SessionSource::SubAgent`)
 *   thread_source      `"subagent"` for one
 *
 * Any of them says it is one; the parent is the first of those that names a thread. Null for a
 * top-level conversation — which is what an older record, with none of these, always is.
 */
function subOf(p: Record<string, unknown>, id: string): Meta['sub'] | null {
  const thread = (value: unknown): string | null => (typeof value === 'string' && SESSION_ID.test(value) && value !== id ? value : null)
  const source = typeof p.source === 'object' && p.source !== null ? (p.source as { subagent?: unknown }) : null
  const spawn = typeof source?.subagent === 'object' && source.subagent !== null ? (source.subagent as { thread_spawn?: { parent_thread_id?: unknown } }).thread_spawn : undefined
  const parent = thread(p.parent_thread_id) ?? thread(spawn?.parent_thread_id)
  const root = typeof p.id === 'string' ? thread(p.session_id) : null
  const spawned = source !== null && 'subagent' in source
  if (!parent && !root && !spawned && p.thread_source !== 'subagent') return null
  return { parent, root }
}

/**
 * Whose conversation a recorded thread is, for the kit's sub-agent rule: `undefined` when Codex has no record
 * of it, `null` for a top-level conversation, its parent and root for a sub-agent's (`subOf`). Only meta
 * rows are read.
 */
export async function lineageOf(id: string, env: NodeJS.ProcessEnv = process.env): Promise<Lineage | null | undefined> {
  if (!SESSION_ID.test(id)) return undefined
  const file = await recordFile('', id, env)
  if (!file) return undefined
  return (await describe(file))?.meta?.sub ?? null
}

/**
 * The top-level conversation the thread `id` belongs to (the kit's rule): `id` itself when it is one, the
 * conversation that spawned it when it is a sub-agent's (its root, or else up its parents), or `orphan`
 * when that is not on this computer. Null when `id` itself has none.
 */
export async function topOf(id: string, env: NodeJS.ProcessEnv = process.env): Promise<Top | null> {
  return kitTopOf(id, (one) => lineageOf(one, env))
}

/**
 * The things a person said in a record, as Codex itself noted them: `event_msg` rows of kind
 * `item_completed` whose item is a `UserMessage` (measured on 0.164.0: its text is exactly what
 * was typed; the environment and the instructions Codex adds are other rows). Of the head, the
 * first; of the tail, the last. This is the ONLY content of a transcript read for a label.
 */
export function promptsOf(text: string): string[] {
  const out: string[] = []
  for (const raw of text.split('\n')) {
    if (!raw.includes('"UserMessage"')) continue
    let row: { type?: unknown; payload?: { type?: unknown; item?: { type?: unknown; content?: unknown } } }
    try {
      row = JSON.parse(raw.trim())
    } catch {
      continue
    }
    if (row.type !== 'event_msg' || row.payload?.type !== 'item_completed' || row.payload.item?.type !== 'UserMessage') continue
    const content = row.payload.item.content
    const said = Array.isArray(content) ? content.map((part: unknown) => (typeof part === 'object' && part !== null && (part as { type?: unknown }).type === 'text' ? String((part as { text?: unknown }).text ?? '') : '')).join('\n') : ''
    if (said.trim()) out.push(said)
  }
  return out
}

/** The first line of the first thing a person said. */
export function firstPrompt(head: string): string {
  const first = promptsOf(head)[0]
  return first ? line(first, LABEL_CHARS) : ''
}

const described = new Map<string, { stamp: string; meta: Meta | null; first: string; last: string }>()

async function describe(file: string): Promise<{ meta: Meta | null; first: string; last: string; lastActive: number } | null> {
  let info: { size: number; mtimeMs: number }
  try {
    info = await stat(file)
  } catch {
    return null
  }
  const stamp = `${info.size}@${info.mtimeMs}`
  const known = described.get(file)
  if (known?.stamp === stamp) return { ...known, lastActive: info.mtimeMs }
  let head = ''
  let tail = ''
  try {
    const handle = await open(file, 'r')
    try {
      const buffer = Buffer.alloc(Math.min(HEAD_BYTES, info.size))
      const got = await handle.read(buffer, 0, buffer.length, 0)
      head = buffer.subarray(0, got.bytesRead).toString('utf8')
      const from = Math.max(0, info.size - TAIL_BYTES)
      const end = Buffer.alloc(info.size - from)
      const read = await handle.read(end, 0, end.length, from)
      tail = end.subarray(0, read.bytesRead).toString('utf8')
    } finally {
      await handle.close()
    }
  } catch {
    return null
  }
  const meta = known?.meta ?? metaOf(head)
  const first = known?.first || firstPrompt(head)
  const lastSaid = promptsOf(tail).at(-1)
  const said = { stamp, meta, first, last: lastSaid ? line(lastSaid, TITLE_CHARS) : (known?.last ?? '') }
  described.set(file, said)
  while (described.size > 2048) described.delete(described.keys().next().value!)
  return { ...said, lastActive: info.mtimeMs }
}

/** A folder as the program would name it: Codex writes the path it finds itself in (`/tmp` is `/private/tmp`). */
function spellings(path: string): Set<string> {
  const out = new Set([path])
  try {
    out.add(realpathSync(path))
  } catch {
    /* Not there. */
  }
  return out
}

export async function sessions(projectPath: string, also: readonly string[] = []): Promise<Recorded[]> {
  const folders = spellings(projectPath)
  const wanted = new Set(also.filter((id) => SESSION_ID.test(id)))
  const found: Recorded[] = []
  for (const [id, file] of await rollouts()) {
    const said = await describe(file)
    if (!said?.meta) continue
    const here = folders.has(said.meta.cwd) || [...spellings(said.meta.cwd)].some((one) => folders.has(one))
    /* A project's own record names it, whatever folder it ran in (a project whose folder was renamed). */
    if (!wanted.has(id) && (!here || !said.meta.person || said.meta.source === 'exec')) continue
    found.push({ id, label: said.first, firstPrompt: said.first, lastPrompt: said.last, prs: [], next: [], lastActive: said.lastActive, cwd: said.meta.cwd, ...(said.meta.branch ? { branch: said.meta.branch } : {}) })
  }
  return found.sort((a, b) => b.lastActive - a.lastActive)
}

/** What a recorded session ran in, from its meta row: what `$kehikot-here` takes as its folder. */
export async function folderOfRecord(id: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const file = await recordFile('', id, env)
  if (!file) return null
  return (await describe(file))?.meta?.cwd ?? null
}

/** Where a conversation is now, from an id it was once under. Codex keeps one id per conversation, so it is that id. */
export function headOf(id: string, _held?: ReadonlyMap<string, Recorded>, _live?: ReadonlySet<string>): string {
  return id
}

/* ------------------------------------------------------------------------ *
 * A new session's id, which Codex chooses
 * ------------------------------------------------------------------------ */

/**
 * The id Codex gave each new session this module started, by the id this module opened it under.
 *
 * Codex takes no session id on its command line and writes nothing for a new session until the
 * person first says something (measured on 0.164.0: no rollout, no lock, until the first prompt).
 * Its hooks then name it — every hook is handed `session_id` — and `tell.sh` passes it here
 * (`learnSession`) beside the run's own id, which only this module and the session's environment
 * know. A `/clear` is a new session id in the same process, said the same way.
 */
const LEARNED = new Map<string, string>()

export function learnSession(opened: string, session: string): void {
  if (!SESSION_ID.test(opened) || !SESSION_ID.test(session)) return
  LEARNED.delete(opened)
  LEARNED.set(opened, session)
  while (LEARNED.size > 1024) LEARNED.delete(LEARNED.keys().next().value!)
}

/** The conversation a run's own id was said to be (`learnSession`), or null. */
export const learnedSession = (opened: string): string | null => LEARNED.get(opened) ?? null

/**
 * The conversation `id` is, once Codex has a record of it. A sub-agent's thread is never one of its
 * own: it settles as the conversation that spawned it, and one whose parent is not here settles as
 * nothing. A hook run inside a sub-agent names the sub-agent's thread, and so does a lock its
 * process holds — this is where every one of those is turned back into the person's conversation.
 */
export async function settled(projectPath: string, id: string): Promise<string | null> {
  const real = LEARNED.get(id) ?? id
  if (!(await recordFile(projectPath, real))) return null
  const top = await topOf(real)
  if (!top || 'orphan' in top) return null
  if (top.id !== real && LEARNED.get(id) === real) learnSession(id, top.id)
  return top.id
}
