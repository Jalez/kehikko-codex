import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { placeOfConversation } from 'kehikot-agent-kit/page/place'

import { keptAt, listing } from '../doors.ts'
import { startConversation } from '../hostServices.ts'
import { Runs, headless, type Pty, type Run, type Viewer } from '../live.ts'
import { placeKey } from '../place.ts'
import { PROGRAM, type Program } from '../program.ts'
import { ownOf, readPlaces } from '../record.ts'
import { removeRollout, typed, writeRollout } from './transcripts.ts'

/**
 * A task the host starts with no place (Jalez/kehikko#827) is listed under Root, so it can be found and opened
 * there, but it never becomes Root's own conversation and is never given a home — not when it is born, not when
 * it is opened at Root, and not after a restart.
 */

const B = '33333333-3333-4333-8333-333333333333'
const ROOT = placeOfConversation(null)
const ROOT_KEY = placeKey(ROOT)

const made: string[] = []
const project = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-codex-placeless-')))
  made.push(dir)
  return dir
}
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true })
  removeRollout(B)
})

class FakePty implements Pty {
  pid = 0
  killed = false
  private exited: (exit: { exitCode: number }) => void = () => {}
  constructor(readonly file: string, readonly args: string[], readonly options: { cwd: string; cols: number; rows: number; env: NodeJS.ProcessEnv }) {}
  onData() {}
  onExit(heard: (exit: { exitCode: number }) => void) {
    this.exited = heard
  }
  write() {}
  resize() {}
  kill() {
    if (this.killed) return
    this.killed = true
    this.exited({ exitCode: 129 })
  }
}

class Watcher implements Viewer {
  output() {}
  say() {}
  close() {}
}

const settle = () => new Promise((done) => setTimeout(done, 25))

/** `existing`: Codex has the conversation on disk already (a restart); else it exists once its process started. */
function world(existing = false) {
  const ptys: FakePty[] = []
  const program: Program = {
    ...PROGRAM,
    find: () => ({ file: '/fake/bin/codex', looked: [], usual: [] }),
    supports: async () => ({ ok: true, missing: null, tells: true, lists: true, names: false, configures: true, plugins: false }),
    active: async () => ({ known: true, active: [] }),
    newId: () => B,
    settled: async (_projectPath, id) => (existing || ptys.length ? id : null),
    topOf: async (_projectPath, id) => ({ id }),
    sessions: async () => [],
    environment: () => ({ PATH: '/bin' }),
  }
  const runs = new Runs({
    program,
    heldWait: 0,
    every: null,
    watchEvery: null,
    meterEvery: null,
    port: () => 9591,
    screen: headless,
    doors: async () => null,
    place: async () => null,
    spawn: (file, args, opts) => {
      const pty = new FakePty(file, args, opts)
      ptys.push(pty)
      return pty
    },
  })
  return { runs, ptys, program }
}

/** What the record and the page's list say about Root and the task. */
async function atRoot(dir: string, w: ReturnType<typeof world>) {
  const read = readPlaces(dir)
  if (!read.ok) throw new Error(read.error)
  const listed = await listing(dir, ROOT_KEY, w.runs, w.program)
  if ('ok' in listed && listed.ok === false) throw new Error(listed.error)
  const list = listed as Exclude<typeof listed, { ok: false }>
  return {
    own: ownOf(read.value, ROOT_KEY),
    ownWritten: read.value.places[ROOT_KEY]?.own ?? null,
    listed: read.value.places[ROOT_KEY]?.sessions.includes(B) ?? false,
    pageOwn: list.own,
    pageListed: list.sessions.some((one) => one.id === B),
    home: read.value.sessions[B]?.home ?? null,
    task: read.value.sessions[B]?.task ?? false,
  }
}

/** A task started with no place, through the host's task entry, settled and recorded. */
async function placelessTask() {
  removeRollout(B)
  const dir = project()
  writeRollout(B, dir, [typed(Date.parse('2026-12-01T10:00:00Z'), 'Look into the flaky test.')])
  const w = world()
  const said = await startConversation(
    { project: dir, brief: 'Look into the flaky test.', place: null, title: 'Flaky test' },
    { program: w.program, runs: w.runs, report: { fetch: (async () => Response.json({ ok: true })) as unknown as typeof fetch, env: { KEHIKOT_ORIGINS: 'http://127.0.0.1:9' }, log: () => {} } },
  )
  expect(said.outcome).toBe('started')
  while (!w.ptys[0]) await settle()
  for (let i = 0; i < 40; i += 1) {
    const read = readPlaces(dir)
    if (read.ok && read.value.sessions[B]?.task) break
    await settle()
  }
  return { dir, w }
}

describe('a task started with no place (Jalez/kehikko#827)', () => {
  test('is listed at Root, never Root’s own and never given a home: not when it settles, not when it is opened there', async () => {
    const { dir, w } = await placelessTask()
    expect(await atRoot(dir, w)).toEqual({ own: null, ownWritten: null, listed: true, pageOwn: null, pageListed: true, home: null, task: true })

    /* The page opens it at Root while it runs: still listed, still not Root's own, still no home. */
    const opened = (await w.runs.open({ what: 'session', projectPath: dir, place: ROOT, session: B, cols: 100, rows: 30 }, new Watcher())) as Run
    expect(opened.settled ?? opened.id).toBe(B)
    expect(await atRoot(dir, w)).toEqual({ own: null, ownWritten: null, listed: true, pageOwn: null, pageListed: true, home: null, task: true })
    for (const one of w.runs.sessions()) w.runs.end(one.id)
  })

  test('after a restart it is found by its id, still listed at Root and still not its own', async () => {
    const { dir, w } = await placelessTask()
    for (const one of w.runs.sessions()) w.runs.end(one.id)
    await settle()

    /* A fresh module over the same project. */
    const again = world(true)
    expect(keptAt(dir, B)).toEqual({ projectPath: dir, place: { epic: null, parts: [], kehikko: null } })
    const opened = (await again.runs.open({ what: 'session', projectPath: dir, place: ROOT, session: B, cols: 100, rows: 30 }, new Watcher())) as Run
    expect('code' in opened).toBe(false)
    expect(opened.settled).toBe(B)
    expect(await atRoot(dir, again)).toEqual({ own: null, ownWritten: null, listed: true, pageOwn: null, pageListed: true, home: null, task: true })
    for (const one of again.runs.sessions()) again.runs.end(one.id)
  })
})
