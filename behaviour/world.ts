import { randomUUID } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import type { PlacesWorld } from 'kehikot-agent-kit/behaviour/places-steps'

import { answer, type Listing } from '../doors.ts'
import { change } from '../recordStorage.ts'
import { Runs, TICKET, headless } from '../live.ts'
import { placeKey } from '../place.ts'
import { PROGRAM, recordFile, sessionsRoot, type Active, type Program } from '../program.ts'
import { born, markSession, markSessions } from '../record.ts'
import { decide } from '../src/view/places.ts'

/**
 * The world of one scenario of `one-conversation.feature`: the real module — its doors (`answer`), its record, its
 * listing and what its page decides to open — with the stand-in `codex`
 * (`test/stand-in/codex`) on PATH and a temporary project. A conversation's record in Codex's own folder is written
 * where the program writes it (`$CODEX_HOME/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl`), as it does once a
 * conversation is spoken to. Conversations are named by title in the sentences; this keeps which id each title is.
 *
 * A legacy fixture adds a second chat directly to a temporary record. A
 * turn's end is what the module's hooks write (`markSession`: the state and the working mark).
 *
 * Delete archives the saved session through the stand-in's `codex archive`, so the program's record of it is moved
 * aside: its rollout file is kept, and said.
 */

const KEHIKKO = { key: 'k1a2b3c4' }

export class CodexWorld implements PlacesWorld {
  readonly program = 'Codex'
  answer: { outcome: string; words: string } | null = null
  opened?: string
  private readonly made: string[] = []
  private readonly ids = new Map<string, string>()
  private readonly undo: (() => void)[] = []
  private n = 0
  readonly project: string
  private readonly runs: Runs

  constructor() {
    this.project = this.dir('project')
    /* The stand-in `codex` on PATH, in a folder of its own, so the module finds a program (and archives with it). */
    const bin = this.dir('bin')
    for (const name of ['codex', 'codex.ts']) {
      copyFileSync(join(import.meta.dir, '..', 'test', 'stand-in', name), join(bin, name))
      chmodSync(join(bin, name), 0o755)
    }
    const path = process.env.PATH
    process.env.PATH = `${bin}${delimiter}${path ?? ''}`
    this.undo.push(() => {
      process.env.PATH = path
    })
    const running: Active[] = []
    const program: Program = { ...PROGRAM, active: async () => ({ known: true, active: running }) }
    this.runs = new Runs({ program, spawn: () => { throw new Error('nothing is started here') }, screen: headless, every: null, watchEvery: null })
  }

  private dir(what: string): string {
    const one = realpathSync(mkdtempSync(join(tmpdir(), `kehikko-codex-behaviour-${what}-`)))
    this.made.push(one)
    return one
  }

  private place(space: string) {
    const id = space.toLowerCase()
    return { epic: id, parts: [] as string[], kehikko: KEHIKKO, kehikkoName: 'Development' }
  }

  private key(space: string): string {
    return placeKey(this.place(space))
  }

  /** A new conversation's id, with its rollout where Codex keeps one: it has been spoken to. */
  conversation(title: string): string {
    this.n += 1
    /* A fresh id each time: the module's runs live as long as the test process, so an id an earlier scenario used
       would still name that scenario's run (and its title) here. */
    const id = randomUUID()
    this.ids.set(title, id)
    const folder = join(sessionsRoot(), '2026', '12', '18')
    mkdirSync(folder, { recursive: true })
    const at = new Date(Date.now() - (100 - this.n) * 60_000)
    const stamp = at.toISOString()
    const file = join(folder, `rollout-${stamp.replace(/[:.]/g, '-')}-${id}.jsonl`)
    writeFileSync(
      file,
      `${JSON.stringify({ timestamp: stamp, type: 'session_meta', payload: { id, cwd: this.project, source: 'cli', thread_source: 'user' } })}\n${JSON.stringify({ timestamp: stamp, type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ type: 'text', text: title }] } } })}\n`,
    )
    utimesSync(file, at, at)
    return id
  }

  private id(title: string): string {
    const id = this.ids.get(title)
    if (!id) throw new Error(`no conversation is called ${JSON.stringify(title)} here`)
    return id
  }

  private title(id: string | null): string {
    if (id === null) return 'a new conversation'
    for (const [title, one] of this.ids) if (one === id) return title
    return id
  }

  private must<T>(written: { ok: true; value?: T } | { ok: false; error: string }): void {
    if (!written.ok) throw new Error(written.error)
  }

  async personStarts(space: string, title: string): Promise<void> {
    this.must(born(this.project, this.place(space), this.conversation(title), null, { label: title }))
  }

  // These scenarios start with records from before the single attachment rule.
  // Normal writes now reject a second conversation, including an active task.
  private legacy(space: string, title: string, task: boolean): void {
    const id = this.conversation(title)
    const key = this.key(space)
    this.must(change(this.project, record => {
      record.sessions[id] = { added: new Date().toISOString(), label: title, lastActive: null, home: key, ...(task ? { task: true as const, title } : {}) }
      record.places[key]!.sessions.push(id)
    }))
  }

  async rootStartsRun(space: string, title: string): Promise<void> {
    this.legacy(space, title, true)
  }

  async connectsHere(space: string, title: string): Promise<void> {
    this.legacy(space, title, false)
  }

  async leftAsLastOpen(space: string, title: string): Promise<void> {
    this.must(change(this.project, record => { record.places[this.key(space)]!.current = this.id(title) }))
  }

  async turnEnds(title: string, how: 'done' | 'needs-you'): Promise<void> {
    this.must(
      markSession(this.project, this.id(title), (entry) => {
        entry.stated = { state: how === 'done' ? 'finished' : 'needs-you', since: Date.now() }
        delete entry.working
        entry.turned = true
        return true
      }),
    )
  }

  async works(title: string): Promise<void> {
    this.must(
      markSession(this.project, this.id(title), (entry) => {
        entry.stated = { state: 'working', since: Date.now() }
        entry.working = new Date().toISOString()
        return true
      }),
    )
  }

  async recordWritten(): Promise<void> {
    /* Any write: the module looks at a conversation and finds nothing new to say. */
    const [first] = this.ids.values()
    this.must(markSessions(this.project, new Map([[first!, () => false]])))
  }

  private async listing(space: string): Promise<Listing> {
    const query = new URLSearchParams({ projectPath: this.project, key: this.key(space) })
    const said = await answer('GET', '/api/place', query, null, TICKET)
    if (!said) throw new Error('the module does not answer /api/place')
    const body = said.body as Listing & { ok: boolean; error?: string }
    if (!body.ok) throw new Error(body.error ?? 'the listing failed')
    return body
  }

  async opens(space: string): Promise<string> {
    const listing = await this.listing(space)
    const step = decide(listing)
    if (step.do === 'open' && !step.session && (listing.attached?.length ?? 0) > 1) return 'Choose a conversation'
    if (step.do !== 'open') throw new Error(`the place would ${step.do} the program, not open a conversation`)
    return this.title(step.session)
  }

  async listed(space: string): Promise<string[]> {
    const listing = await this.listing(space)
    const ids = listing.sessions.map((one) => one.id)
    const own = listing.own && ids.includes(listing.own) ? [listing.own] : []
    return [...own, ...ids.filter((id) => id !== listing.own)].map((id) => this.title(id))
  }

  async othersItems(): Promise<{ label: string; detail: string }[]> {
    /* The module's own Inbox lines, once it has asked the program what it calls the conversations they name. */
    return (await this.runs.inboxOf(this.project))
      .filter((row) => row.id.startsWith('others-here:'))
      .map((row) => ({ label: row.label, detail: row.detail }))
  }


  async deletes(space: string, title: string, confirm: boolean): Promise<{ outcome: string; words: string }> {
    const said = await answer('POST', '/api/delete-other', new URLSearchParams(), { projectPath: this.project, key: this.key(space), session: this.id(title), confirm }, TICKET)
    if (!said) throw new Error('the module does not answer /api/delete-other')
    const body = said.body as { outcome: string; lost?: string; said?: string; why?: string; error?: string }
    if (!body.outcome) throw new Error(body.error ?? 'Delete answered nothing')
    return { outcome: body.outcome, words: body.lost ?? body.said ?? body.why ?? '' }
  }

  async programHas(title: string): Promise<boolean> {
    return (await recordFile(this.project, this.id(title))) !== null
  }

  async end(): Promise<void> {
    for (const one of this.undo.reverse()) one()
    for (const one of this.made) if (existsSync(one)) rmSync(one, { recursive: true, force: true })
    /* The rollouts and archived sessions this scenario wrote under the test's Codex folder. */
    rmSync(join(sessionsRoot(), '2026'), { recursive: true, force: true })
    rmSync(join(sessionsRoot(), '..', 'archived_sessions'), { recursive: true, force: true })
  }
}
