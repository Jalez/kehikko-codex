import { PlaceWorld } from 'kehikot-agent-kit/behaviour/place-world'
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

export class CodexWorld extends PlaceWorld<Listing> implements PlacesWorld {
  readonly program = 'Codex'
  private readonly runs: Runs

  constructor() {
    super({
      folders: { prefix: 'kehikko-codex-behaviour-', join, tmpdir, mkdtempSync, realpathSync, rmSync }, ticket: TICKET, answer, decide, placeKey, born, markSession })
    this.installStandIn(join(import.meta.dir, '..', 'test', 'stand-in'), process.env, delimiter, {
      runtime: Bun.fileURLToPath(import.meta.resolve('kehikot-agent-kit/behaviour/stand-in')), names: ['codex', 'codex.ts'], executable: ['codex', 'codex.ts'], copyFileSync, chmodSync,
    })
    const running: Active[] = []
    const program: Program = { ...PROGRAM, active: async () => ({ known: true, active: running }) }
    this.runs = new Runs({ program, spawn: () => { throw new Error('nothing is started here') }, screen: headless, every: null, watchEvery: null })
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

  async recordWritten(): Promise<void> {
    /* Any write: the module looks at a conversation and finds nothing new to say. */
    const [first] = this.ids.values()
    this.must(markSessions(this.project, new Map([[first!, () => false]])))
  }

  async othersItems(): Promise<{ label: string; detail: string }[]> {
    /* The module's own Inbox lines, once it has asked the program what it calls the conversations they name. */
    return (await this.runs.inboxOf(this.project))
      .filter((row) => row.id.startsWith('others-here:'))
      .map((row) => ({ label: row.label, detail: row.detail }))
  }

  async programHas(title: string): Promise<boolean> {
    return (await recordFile(this.project, this.id(title))) !== null
  }

  async end(): Promise<void> {
    for (const one of this.undo.reverse()) one()
    this.removeFolders(existsSync)
    /* The rollouts and archived sessions this scenario wrote under the test's Codex folder. */
    rmSync(join(sessionsRoot(), '2026'), { recursive: true, force: true })
    rmSync(join(sessionsRoot(), '..', 'archived_sessions'), { recursive: true, force: true })
  }
}
