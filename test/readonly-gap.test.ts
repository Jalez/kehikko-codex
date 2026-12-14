import { afterAll, afterEach, expect, test } from 'bun:test'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Runs, headless, type Pty, type Viewer } from '../live.ts'
import { PROGRAM, READ_ONLY_ARGS, type Able, type Program, type Recorded } from '../program.ts'
import { readsOnly, type NamedPlace } from '../record.ts'

/**
 * A conversation that only reads (`start { prepare: true }`) is held to reading when it is opened again by its id, even
 * in the moment after Codex named it and before its record was written (`settle` awaits `program.sessions` first).
 * The real `Runs` with a stand-in pty and a stand-in Codex whose list of sessions answers only when the test says.
 */

const made: string[] = []
afterAll(() => {
  for (const one of made) rmSync(one, { recursive: true, force: true })
})
const opened: Runs[] = []
afterEach(() => {
  for (const runs of opened.splice(0)) runs.endAll()
})

const PLACE: NamedPlace = { epic: 'thesis', parts: [], kehikko: null }
const OPENED = '12121212-1212-4121-8121-121212121212'
const REAL = '99999999-9999-4999-8999-999999999999'

class FakePty implements Pty {
  pid = 0
  private exited: (event: { exitCode: number }) => void = () => {}
  constructor(readonly args: string[]) {}
  onData() {}
  onExit(exited: (event: { exitCode: number }) => void) {
    this.exited = exited
  }
  write() {}
  resize() {}
  kill() {}
  exit() {
    this.exited({ exitCode: 0 })
  }
}

const until = async (what: () => boolean, ms = 5_000) => {
  const end = Date.now() + ms
  while (!what()) {
    if (Date.now() > end) throw new Error(`never: ${what}`)
    await new Promise((done) => setTimeout(done, 5))
  }
}

test('one that only reads, ended and opened again by its id before its record was written, is still held to reading', async () => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-codex-gap-')))
  made.push(project)
  const ptys: FakePty[] = []
  const held: Recorded[] = [{ id: REAL, label: 'Look only.', firstPrompt: 'Look only.', lastActive: 1 } as Recorded]
  let release: () => void = () => {}
  const hanging = new Promise<void>((done) => {
    release = done
  })
  const able: Able = { ok: true, missing: null, tells: false, lists: true, names: false, configures: true, plugins: false, backgrounds: false, reads: true, modes: [] }
  const program: Program = {
    ...PROGRAM,
    find: () => ({ file: '/fake/bin/codex', looked: ['/fake/bin'], usual: [] }),
    supports: async () => able,
    active: async () => ({ known: true, active: [] }),
    newId: () => OPENED,
    settled: async (_projectPath, id) => (id === OPENED && ptys.length ? REAL : id === REAL ? REAL : null),
    topOf: async (_projectPath, id) => (id === REAL ? { id } : null),
    /* Looking at what Codex holds takes its time: nothing is listed until the test says. */
    sessions: async () => {
      await hanging
      return held
    },
    environment: () => ({ PATH: '/bin' }),
  }
  const runs = new Runs({
    program,
    host: null,
    heldWait: 0,
    port: () => null,
    every: null,
    watchEvery: null,
    meterEvery: null,
    log: () => {},
    screen: headless,
    spawn: (_file, args) => {
      const pty = new FakePty(args)
      ptys.push(pty)
      return pty
    },
  })
  opened.push(runs)

  const task = runs.startTask(project, PLACE, 'Look only.', { ms: 60_000, every: 1 }, undefined, 'Look', undefined, true)
  await until(() => runs.find(OPENED)?.settled === REAL)
  expect(ptys[0]!.args.join(' ')).toContain(READ_ONLY_ARGS.join(' '))
  /* Codex named it and is gone; its record is not written yet. The person opens it again by its id. */
  ptys[0]!.exit()
  expect(readsOnly(project, REAL)).toBe(false)
  const viewer: Viewer = { output() {}, say() {}, close() {} }
  const again = await runs.open({ what: 'session', projectPath: project, place: PLACE, session: REAL, cols: 80, rows: 24 }, viewer)
  release()
  await task.catch(() => {})
  expect('code' in again).toBe(false)
  expect(ptys.length).toBe(2)
  expect(ptys[1]!.args.join(' ')).toContain(READ_ONLY_ARGS.join(' '))
})
