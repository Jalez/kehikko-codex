import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { AGENT_TASKS, CONVERSATIONS_FINDER, HOST_CALLER, SERVICE_CALLER_HEADER, SERVICE_PASS_HEADER, agentTaskView, conversationsBringResult, conversationsFindResult, serviceDescriptor } from 'kehikot-module-protocol'

import { placeOfConversation } from 'kehikot-agent-kit/page/place'
import { BRING_PATH, FIND_PATH, START_PATH, answerHost, bringConversation, findConversations, names, placeTo, startConversation, type HostNeeds } from '../hostServices.ts'
import { CLOSED, Runs, TICKET, headless, opening, type Pty, type Run, type Viewer } from '../live.ts'
import { answer, listing, type Listing } from '../doors.ts'
import { decide } from '../src/view/places.ts'
import { MANIFEST } from '../manifest.ts'
import { placeKey } from '../place.ts'
import { PROGRAM, learnSession, promptArg, type Program, type Recorded } from '../program.ts'
import { assign, attach, homeOf, ignore, readPlaces } from '../record.ts'
import { removeRollout, rolloutPath, typed } from './transcripts.ts'

/**
 * The services the host asks of this module (protocol 2.88.0): `find` from fake Codex records in the
 * scratch `CODEX_HOME` (test/setup.ts), `bring` over the project's own record, `start` with a
 * stand-in pty, and every route refused to anything the host did not vouch for.
 */

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const D = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const E = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const REAL = '99999999-9999-4999-8999-999999999999'
const OPENED = '12121212-1212-4121-8121-121212121212'

const made: string[] = []
const project = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-codex-host-')))
  made.push(dir)
  return dir
}
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true })
  for (const id of [A, B, C, D, E]) removeRollout(id)
})

/** A Codex record as 0.164.0 writes one: the meta row (with `git` when given), then what the person typed. */
function record(id: string, cwd: string, said: string[], when: number, git?: { branch: string }) {
  removeRollout(id)
  const file = rolloutPath(id, true)
  mkdirSync(join(file, '..'), { recursive: true })
  const meta = JSON.stringify({ timestamp: new Date(when).toISOString(), type: 'session_meta', payload: { id, cwd, source: 'cli', thread_source: 'user', base_instructions: 'You are Codex.', ...(git ? { git: { commit_hash: 'abc', branch: git.branch, repository_url: 'git@github.com:o/r.git' } } : {}) } })
  writeFileSync(file, `${[meta, ...said.map((text, i) => typed(when + i, text))].join('\n')}\n`)
  const { utimesSync } = require('node:fs') as typeof import('node:fs')
  utimesSync(file, new Date(when), new Date(when))
}

const PLACE = { epic: 'parser', parts: ['lexer'], kehikko: 'a1b2c3d4', space: ['parser', 'lexer'] }
const OTHER = { epic: 'docs', parts: [], kehikko: 'a1b2c3d4', space: ['docs'] }

function stubRuns(more: Partial<HostNeeds['runs']> = {}): HostNeeds['runs'] & { told: (projectPath: string, assigned?: { key: string; session: string }) => void; heard: unknown[] } {
  const heard: unknown[] = []
  return {
    heard,
    sessions: () => [],
    running: async () => ({ known: true, active: [] }),
    find: () => null,
    holding: () => false,
    sessionOf: (asked) => asked,
    told: (projectPath, assigned) => void heard.push({ projectPath, assigned }),
    startTask: async () => ({ code: CLOSED.refused, why: 'not in this test' }),
    stopTask: () => ({ outcome: 'gone', why: '' }),
    ...more,
  }
}

describe('find', () => {
  test('lists the project’s conversations, strongest match first: branch, then mentioned, then folder', async () => {
    const dir = project()
    const elsewhere = project()
    record(A, dir, ['fix the parser'], 1_000_000, { branch: 'feat/x' })
    record(B, dir, ['look at !4721 please', 'and then the tests'], 3_000_000)
    record(C, dir, ['tidy the readme'], 2_000_000)
    record(D, elsewhere, ['not this project'], 4_000_000, { branch: 'feat/x' })
    record(E, dir, ['a background job'], 5_000_000, { branch: 'feat/x' })
    expect(ignore(dir, E).ok).toBe(true)
    expect(assign(dir, { epic: 'parser', parts: ['lexer'], kehikko: { key: 'a1b2c3d4' } }, A).ok).toBe(true)

    const found = await findConversations({ project: dir, refs: ['!4721'], branch: 'feat/x', repo: 'o/r' }, { program: PROGRAM, runs: stubRuns({ sessions: () => [{ id: OPENED, settled: C, ended: false } as unknown as Run] }) })
    expect(conversationsFindResult.parse(found)).toEqual(found)
    expect(found.conversations.map((one) => [one.session, one.match, one.reason])).toEqual([
      [A, 'branch', 'worked on branch feat/x'],
      [B, 'mentioned', 'mentioned !4721'],
      [C, 'folder', 'worked in this repository'],
    ])
    const [a, b, c] = found.conversations
    expect(a).toMatchObject({ title: 'fix the parser', folder: dir, place: PLACE, running: false })
    expect(b).toMatchObject({ place: null, running: false })
    /* One this module runs now. */
    expect(c).toMatchObject({ running: true, lastActive: 2_000_000 })
  })

  test('a ref is named only as a whole word, and the change’s address counts as one', async () => {
    expect(names('see !4721.', '!4721')).toBe(true)
    expect(names('see !47210', '!4721')).toBe(false)
    expect(names('o/r#12 done', '#12')).toBe(true)
    expect(names('#123', '#12')).toBe(false)
    const dir = project()
    record(A, dir, ['review https://example.com/o/r/-/merge_requests/9 now'], 1_000_000)
    const found = await findConversations({ project: dir, refs: ['!9'], url: 'https://example.com/o/r/-/merge_requests/9' }, { program: PROGRAM, runs: stubRuns() })
    expect(found.conversations[0]).toMatchObject({ session: A, match: 'mentioned', reason: 'mentioned https://example.com/o/r/-/merge_requests/9' })
  })

  test('never says a transcript’s content beyond its title', async () => {
    const dir = project()
    record(A, dir, ['first line\nsecret second line', 'the last thing said'], 1_000_000)
    const found = await findConversations({ project: dir, refs: ['!1'] }, { program: PROGRAM, runs: stubRuns() })
    const text = JSON.stringify(found)
    expect(text).not.toContain('secret')
    expect(text).not.toContain('the last thing said')
  })
})

describe('bring', () => {
  const needs = (runs = stubRuns()) => ({ program: PROGRAM, runs })

  test('files an unplaced conversation under the place, as $kehikot-here does', async () => {
    const dir = project()
    record(A, dir, ['fix the parser'], 1_000_000)
    const runs = stubRuns()
    const said = await bringConversation({ project: dir, session: A, to: PLACE, from: null }, needs(runs))
    expect(conversationsBringResult.parse(said)).toEqual({ outcome: 'brought', place: PLACE, resumed: false, why: '' })
    const read = readPlaces(dir)
    const key = placeKey({ epic: 'parser', parts: ['lexer'], kehikko: { key: 'a1b2c3d4' } })
    expect(read.ok && homeOf(read.value, A)).toBe(key)
    /* It had none, so it is that place's own; and it has its token, as $kehikot-here gives one. */
    expect(read.ok && read.value.places[key]?.own).toBe(A)
    expect(read.ok && read.value.sessions[A]?.token).toBeTruthy()
    expect(runs.heard).toEqual([{ projectPath: dir, assigned: { key, session: A } }])
  })

  test('refuses one filed under another place, and never overwrites it', async () => {
    const dir = project()
    record(A, dir, ['fix the parser'], 1_000_000)
    assign(dir, { epic: 'docs', parts: [], kehikko: { key: 'a1b2c3d4' } }, A)
    const before = JSON.stringify(readPlaces(dir))
    const said = await bringConversation({ project: dir, session: A, to: PLACE, from: null }, needs())
    expect(said).toEqual({ outcome: 'elsewhere', place: OTHER, resumed: false, why: '' })
    expect(JSON.stringify(readPlaces(dir))).toBe(before)
  })

  test('takes a conversation back to no place (the undo), only from where it was brought', async () => {
    const dir = project()
    record(A, dir, ['fix the parser'], 1_000_000)
    await bringConversation({ project: dir, session: A, to: PLACE, from: null }, needs())
    /* Somebody's undo from a place it is not under: nothing changes. */
    expect((await bringConversation({ project: dir, session: A, to: null, from: OTHER }, needs())).outcome).toBe('elsewhere')
    const said = await bringConversation({ project: dir, session: A, to: null, from: PLACE }, needs())
    expect(said).toEqual({ outcome: 'brought', place: null, resumed: false, why: '' })
    const read = readPlaces(dir)
    expect(read.ok && homeOf(read.value, A)).toBeNull()
    expect(read.ok && Object.values(read.value.places).some((entry) => entry.sessions.includes(A))).toBe(false)
  })

  test('re-files a conversation from one place to another: the old place lets it go (#817)', async () => {
    const dir = project()
    record(A, dir, ['build the model'], 1_000_000)
    const old = { epic: 'docs', parts: [], kehikko: { key: 'a1b2c3d4' } }
    assign(dir, old, A)
    const said = await bringConversation({ project: dir, session: A, to: PLACE, from: OTHER }, needs())
    expect(said.outcome).toBe('brought')
    const read = readPlaces(dir)
    if (!read.ok) throw new Error(read.error)
    expect(read.value.places[placeKey(old)]?.sessions).toEqual([])
    expect(read.value.places[placeKey(old)]?.own).toBeUndefined()
    expect(homeOf(read.value, A)).toBe(placeKey({ epic: 'parser', parts: ['lexer'], kehikko: { key: 'a1b2c3d4' } }))
  })

  test('a move made while Codex is asked is not overwritten', async () => {
    const dir = project()
    const racing: typeof PROGRAM.sessions = async () => {
      assign(dir, placeOfConversation(OTHER), A)
      return [{ id: A, label: '', firstPrompt: '', lastPrompt: '', prs: [], next: [], lastActive: 1, cwd: dir }]
    }
    const said = await bringConversation({ project: dir, session: A, to: PLACE, from: null }, { program: { ...PROGRAM, sessions: racing }, runs: stubRuns() })
    expect(said).toMatchObject({ outcome: 'elsewhere', place: OTHER })
    const read = readPlaces(dir)
    expect(read.ok && homeOf(read.value, A)).toBe(placeKey(placeOfConversation(OTHER)))
  })

  test('the handle `start` answered stands for the conversation it started, its run ended or not', async () => {
    const dir = project()
    const w = world()
    await w.runs.startTask(dir, placeOfConversation(OTHER), 'do it', { ms: 2000, every: 5 }, OPENED, 'Do it')
    expect(w.runs.sessionOf(OPENED)).toBe(REAL)
    const said = await bringConversation({ project: dir, session: OPENED, to: PLACE, from: OTHER }, { program: PROGRAM, runs: w.runs })
    expect(said).toMatchObject({ outcome: 'brought', place: PLACE })
    const read = readPlaces(dir)
    expect(read.ok && homeOf(read.value, REAL)).toBe(placeKey(placeOfConversation(PLACE)))
    learnSession('f6666666-6666-4666-8666-666666666666', A)
    expect(w.runs.sessionOf('f6666666-6666-4666-8666-666666666666')).toBe(A)
    expect(w.runs.sessionOf(B)).toBe(B)
  })

  test('a running conversation brought elsewhere takes its new place at once: its token says the new place', async () => {
    const dir = project()
    const w = world(true)
    await w.runs.startTask(dir, placeOfConversation(OTHER), 'do it', { ms: 2000, every: 5 }, OPENED, 'Do it')
    const run = w.runs.find(REAL)!
    expect(run.token).toBeTruthy()
    expect(placeKey(w.runs.startedOf(run.token!)!.place)).toBe(placeKey(placeOfConversation(OTHER)))
    const said = await bringConversation({ project: dir, session: REAL, to: PLACE, from: OTHER }, { program: PROGRAM, runs: w.runs })
    expect(said).toMatchObject({ outcome: 'brought', place: PLACE, resumed: true })
    expect(placeKey(w.runs.startedOf(run.token!)!.place)).toBe(placeKey(placeOfConversation(PLACE)))
  })

  test('a running conversation brought elsewhere is listed at its new place only, not at the one it left', async () => {
    const dir = project()
    const w = world(true)
    await w.runs.startTask(dir, placeOfConversation(OTHER), 'do it', { ms: 2000, every: 5 }, OPENED, 'Do it')
    const left = placeKey(placeOfConversation(OTHER))
    const to = placeKey(placeOfConversation(PLACE))
    const at = async (key: string) => (await listing(dir, key, w.runs)) as Listing
    expect((await at(left)).sessions.map((one) => one.id)).toContain(REAL)

    expect(await bringConversation({ project: dir, session: REAL, to: PLACE, from: OTHER }, { program: PROGRAM, runs: w.runs })).toMatchObject({ outcome: 'brought', resumed: true })
    const read = readPlaces(dir)
    expect(read.ok && homeOf(read.value, REAL)).toBe(to)

    /* The record says the new place; the live listing says the same, and nothing of it is left behind. */
    const before = await at(left)
    expect(before.sessions.map((one) => one.id)).not.toContain(REAL)
    expect(before.running.find((one) => one.id === REAL)).toMatchObject({ place: to, here: false })
    const after = await at(to)
    expect(after.sessions.find((one) => one.id === REAL)).toMatchObject({ running: true })
    expect(after.running.find((one) => one.id === REAL)).toMatchObject({ place: to, here: true })
  })

  test('says resumed when this module holds the conversation’s terminal', async () => {
    const dir = project()
    record(A, dir, ['fix the parser'], 1_000_000)
    const said = await bringConversation({ project: dir, session: A, to: PLACE, from: null }, needs(stubRuns({ find: (id) => (id === A ? ({ id: A } as Run) : null) })))
    expect(said).toMatchObject({ outcome: 'brought', resumed: true })
  })

  test('a conversation Codex has no record of in this project is no such session', async () => {
    const dir = project()
    expect((await bringConversation({ project: dir, session: D, to: PLACE, from: null }, needs())).outcome).toBe('no-such-session')
    expect((await bringConversation({ project: dir, session: 'not-an-id', to: PLACE, from: null }, needs())).outcome).toBe('no-such-session')
  })

  test('a place filed under a kehikko’s row number is said without its kehikko, and never equals a from', () => {
    expect(placeTo('epic=x;parts=-;kehikko=3')).toEqual({ epic: 'x', parts: [], kehikko: null, space: ['x'] })
    expect(placeTo(null)).toBeNull()
  })
})

/* ------------------------------------------------------------------ * start, with a stand-in pty */

class FakePty implements Pty {
  pid = 0
  private heard: (chunk: string) => void = () => {}
  constructor(readonly file: string, readonly args: string[], readonly options: { cwd: string }) {}
  onData(heard: (chunk: string) => void) {
    this.heard = heard
  }
  onExit() {}
  write() {}
  resize() {}
  kill() {}
  says(text: string) {
    this.heard(text)
  }
}

class Watcher implements Viewer {
  said: Record<string, unknown>[] = []
  closed: { code: number; reason: string } | null = null
  output() {}
  say(message: Record<string, unknown>) {
    this.said.push(message)
  }
  close(code: number, reason: string) {
    this.closed = { code, reason }
  }
}

/** `token`: Codex takes `-c`, so the run is given a place token (and its doors, none here, and a scratch config folder). */
function world(token = false) {
  const ptys: FakePty[] = []
  const held = new Map<string, Recorded[]>()
  const program: Program = {
    ...PROGRAM,
    find: () => ({ file: '/fake/bin/codex', looked: [], usual: [] }),
    supports: async () => ({ ok: true, missing: null, tells: false, lists: true, names: false, configures: token, plugins: false }),
    active: async () => ({ known: true, active: [] }),
    newId: () => OPENED,
    /* Codex names the conversation once its first prompt is in: here, as soon as it was spawned with one. */
    settled: async (projectPath, id) => (id === OPENED && held.get(projectPath)?.length ? REAL : null),
    topOf: async (projectPath, id) => (held.get(projectPath)?.some((one) => one.id === id) ? { id } : null),
    sessions: async (projectPath) => held.get(projectPath) ?? [],
    environment: () => ({ PATH: '/bin' }),
  }
  const runs = new Runs({
    program,
    ...(token ? { doors: async () => [], configBase: project() } : {}),
    grace: 60_000,
    quiet: 30 * 60_000,
    heldWait: 0,
    port: () => null,
    every: null,
    watchEvery: null,
    log: () => {},
    now: () => 1_000_000,
    screen: headless,
    spawn: (file, args, options) => {
      const pty = new FakePty(file, args, options)
      ptys.push(pty)
      const brief = args[0]
      if (brief) held.set(options.cwd, [{ id: REAL, label: brief.split('\n')[0]!, firstPrompt: brief.split('\n')[0]!, lastActive: 1_000_000 }])
      return pty
    },
  })
  return { runs, ptys, held, program }
}

describe('start', () => {
  test('starts a new Codex conversation in the project with the brief as its first prompt, filed under the place', async () => {
    const dir = project()
    const w = world()
    const started = await w.runs.startTask(dir, { epic: 'parser', parts: ['lexer'], kehikko: { key: 'a1b2c3d4' } }, 'Adopt !4721\nand finish it', { ms: 2000, every: 5 })
    expect('code' in started).toBe(false)
    expect((started as { session: string }).session).toBe(REAL)
    expect(w.ptys.length).toBe(1)
    expect(w.ptys[0]!.args).toEqual(['Adopt !4721\nand finish it'])
    expect(w.ptys[0]!.options.cwd).toBe(dir)
    const read = readPlaces(dir)
    expect(read.ok && homeOf(read.value, REAL)).toBe(placeKey({ epic: 'parser', parts: ['lexer'], kehikko: { key: 'a1b2c3d4' } }))

    /* Its view: attached to by id alone, never started again. */
    const viewer = new Watcher()
    const shown = w.runs.watchOne({ what: 'watch', session: REAL, cols: 100, rows: 30 }, viewer)
    expect('code' in shown).toBe(false)
    expect(w.ptys.length).toBe(1)
    expect(viewer.said[0]).toMatchObject({ opened: 'attached', session: REAL })
    expect(w.runs.watchOne({ what: 'watch', session: A, cols: 100, rows: 30 }, new Watcher())).toMatchObject({ code: CLOSED.refused })
  })

  test('its title is its label, kept over its first prompt, the brief', async () => {
    const dir = project()
    const w = world()
    await w.runs.startTask(dir, placeOfConversation(PLACE), 'Adopt !4721', { ms: 2000, every: 5 }, undefined, 'Parser task')
    const label = () => {
      const read = readPlaces(dir)
      return read.ok ? read.value.sessions[REAL]?.label : null
    }
    expect(label()).toBe('Parser task')
    const run = w.runs.find(REAL)!
    expect(run.label).toBe('Parser task')
    await w.runs.settle(run)
    expect([run.label, label()]).toEqual(['Parser task', 'Parser task'])
    /* A title the program gives is its own, and is what it is called. */
    expect(w.runs.titled(REAL, { label: 'Own title', firstPrompt: 'Adopt !4721' })).toBe('Own title')
    expect(w.runs.titled(REAL, { label: 'Adopt !4721', firstPrompt: 'Adopt !4721' })).toBe('Parser task')
    expect(w.runs.titled(A, { label: 'x', firstPrompt: 'x' })).toBe('x')
  })

  test('a task’s title is still its label in the list after the module restarts, over the brief Codex calls it by', async () => {
    const dir = project()
    const w = world()
    await w.runs.startTask(dir, placeOfConversation(PLACE), 'Adopt !4721', { ms: 2000, every: 5 }, undefined, 'Fix the list')
    await w.runs.settle(w.runs.find(REAL)!)
    w.runs.endAll()
    /* A restart: a fresh `Runs` over the same project record; Codex still calls it by its first prompt. */
    const again = world()
    const program: Program = {
      ...PROGRAM,
      find: () => ({ file: '/fake/bin/codex', looked: [], usual: [] }),
      supports: async () => ({ ok: true, missing: null, tells: false, lists: true, names: false, configures: false, plugins: false }),
      active: async () => ({ known: true, active: [] }),
      sessions: async () => [{ id: REAL, label: 'Adopt !4721', firstPrompt: 'Adopt !4721', lastActive: 1_000_000 }],
    }
    const said = (await listing(dir, placeKey(placeOfConversation(PLACE)), again.runs, program)) as Listing
    expect(said.ok).toBe(true)
    expect(said.sessions.find((one) => one.id === REAL)?.label).toBe('Fix the list')
  })

  test('the service accepts at once, then starts it and reports the conversation’s id; a null place is the project itself', async () => {
    const dir = project()
    const w = world()
    let asked: unknown = null
    let reported: (params: unknown) => void = () => {}
    const report = new Promise((done) => (reported = done))
    const fetch = (async (_url: string, init?: RequestInit) => {
      reported(JSON.parse(String(init?.body)).params)
      return Response.json({ ok: true, data: { outcome: 'told', why: '' } })
    }) as unknown as typeof globalThis.fetch
    const said = await startConversation({ project: dir, brief: 'do the thing', place: null, title: 'The thing' }, {
      program: { ...PROGRAM, find: () => ({ file: '/fake/bin/codex', looked: [], usual: [] }), newId: () => 'h-0000' },
      runs: { ...stubRuns(), startTask: async (projectPath, place, brief, _wait, _id, title) => ((asked = { projectPath, place, brief, title }), w.runs.startTask(projectPath, place, brief, { ms: 2000, every: 5 })) },
      report: { env: { KEHIKOT_HOST: 'http://127.0.0.1:4170' }, fetch, log: () => {} },
    })
    /* Accepted before anything is started (protocol 2.99.0). */
    expect(said).toEqual({ outcome: 'started', session: 'h-0000', why: '', pending: true })
    expect(asked).toBeNull()
    expect(await report).toEqual({ session: 'h-0000', conversation: REAL, outcome: 'started', why: '' })
    expect(asked).toEqual({ projectPath: dir, place: { epic: null, parts: [], kehikko: null, space: [] }, brief: 'do the thing', title: 'The thing' })
  })

  test('the service declines at once when Codex is not installed', async () => {
    const said = await startConversation({ project: project(), brief: 'x', place: null }, { program: { ...PROGRAM, find: () => ({ file: null, looked: [], usual: [] }) }, runs: stubRuns() })
    expect(said).toEqual({ outcome: 'declined', session: null, why: 'Codex is not installed on this computer.', pending: false })
  })

  test('a brief is one positional prompt, and never read as a flag', () => {
    expect(PROGRAM.fresh(OPENED, undefined, 'hello')).toEqual(['hello'])
    expect(PROGRAM.fresh(OPENED)).toEqual([])
    expect(promptArg('--dangerously-bypass-approvals-and-sandbox')).toBe('Task: --dangerously-bypass-approvals-and-sandbox')
  })

  test('the opening frame names a running conversation to watch by its id, and still needs the ticket', () => {
    expect(opening(JSON.stringify({ ticket: 'T', watch: A, cols: 90, rows: 20 }), 'T')).toEqual({ what: 'watch', session: A, cols: 90, rows: 20 })
    expect(typeof opening(JSON.stringify({ ticket: 'T', watch: '../x' }), 'T')).toBe('string')
    expect(typeof opening(JSON.stringify({ ticket: 'nope', watch: A }), 'T')).toBe('string')
    /* And no brief rides on any frame. */
    expect(Object.keys(opening(JSON.stringify({ ticket: TICKET, watch: A, brief: 'x', prompt: 'y' })) as object).sort()).toEqual(['cols', 'rows', 'session', 'what'])
  })
})

describe('only the host', () => {
  const PATHS = [FIND_PATH, BRING_PATH, START_PATH]
  const bodies: Record<string, unknown> = {
    [FIND_PATH]: { project: '/p', refs: ['!1'] },
    [BRING_PATH]: { project: '/p', session: A, to: null, from: null },
    [START_PATH]: { project: '/p', brief: 'x', place: null, title: 't' },
  }

  test('a request the host did not vouch for is refused on every route, and nothing is done', async () => {
    let started = 0
    const runs = stubRuns({ startTask: async () => ((started += 1), { session: A }) })
    for (const path of PATHS) {
      const refused = await answerHost('POST', path, { [SERVICE_CALLER_HEADER]: HOST_CALLER, [SERVICE_PASS_HEADER]: 'p'.repeat(43) }, bodies[path] as Record<string, unknown>, { program: PROGRAM, runs, vouch: async () => ({ ok: false, why: 'Kehikot did not vouch for that pass.' }) })
      expect(refused?.status).toBe(403)
      /* With the protocol's own check, and no pass at all: refused before anything is asked. */
      expect((await answerHost('POST', path, {}, bodies[path] as Record<string, unknown>, { program: PROGRAM, runs }))?.status).toBe(403)
    }
    expect(started).toBe(0)
  })

  test('a vouched request is answered, and other paths and methods are not these routes', async () => {
    const dir = project()
    record(A, dir, ['hello'], 1_000_000)
    const vouch = async () => ({ ok: true as const })
    const found = await answerHost('POST', FIND_PATH, {}, { project: dir, refs: ['!1'] }, { program: PROGRAM, runs: stubRuns(), vouch })
    expect(found?.status).toBe(200)
    expect((found?.body as { conversations: unknown[] }).conversations.length).toBe(1)
    expect((await answerHost('POST', FIND_PATH, {}, { project: dir }, { program: PROGRAM, runs: stubRuns(), vouch }))?.status).toBe(400)
    expect((await answerHost('GET', FIND_PATH, {}, null, { program: PROGRAM, runs: stubRuns(), vouch }))?.status).toBe(405)
    expect(await answerHost('POST', '/api/place', {}, null, { program: PROGRAM, runs: stubRuns(), vouch })).toBeNull()
  })

  test('the manifest provides both services, with a view that names the conversation', () => {
    const finder = serviceDescriptor(CONVERSATIONS_FINDER, MANIFEST.services?.[CONVERSATIONS_FINDER])
    const tasks = serviceDescriptor(AGENT_TASKS, MANIFEST.services?.[AGENT_TASKS])
    expect(finder).toEqual({ name: 'Codex', program: 'Codex', find: FIND_PATH, bring: BRING_PATH })
    expect(tasks).toMatchObject({ start: START_PATH })
    expect(agentTaskView(tasks!, A)).toBe(`/app?session=${A}`)
  })
})

/* Jalez/kehikko-codex#121: a running conversation moved with `set_my_place` (the host's `bring`) was still listed,
   and opened by itself, in the space it left, because a live run was listed at the place it was launched at. It is
   on the place it was filed under, in the per-place list the page's chooser opens from and in the `sessions` door,
   while its process keeps running. */
describe('a running conversation moved to another space', () => {
  const FROM = OTHER
  const TO = PLACE
  const keyFrom = placeKey(placeOfConversation(FROM))
  const keyTo = placeKey(placeOfConversation(TO))
  const HELD = Symbol.for('kehikot.codex.runs')
  const shared = globalThis as Record<symbol, unknown>

  /** What the `sessions` door lists at one place, asked with this world's runs. */
  async function door(runs: Runs, dir: string, place: typeof PLACE): Promise<string[]> {
    const was = shared[HELD]
    shared[HELD] = runs
    try {
      const reply = await answer('POST', '/mcp', new URLSearchParams(), { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sessions', arguments: { projectPath: dir, place: { epic: place.epic, parts: place.parts, kehikko: place.kehikko } } } }, null)
      const text = (reply?.body as { result?: { content?: { text: string }[] } }).result?.content?.[0]?.text ?? ''
      const json = text.slice(text.indexOf('['))
      return json.startsWith('[') ? (JSON.parse(json) as { id: string }[]).map((one) => one.id) : []
    } finally {
      shared[HELD] = was
    }
  }

  /** The place as its page reads it: who is listed, which run it calls its own, and what opens by itself. */
  async function at(w: ReturnType<typeof world>, dir: string, key: string) {
    const said = (await listing(dir, key, w.runs, w.program)) as Listing
    const opens = decide(said)
    return {
      listed: said.sessions.map((one) => one.id),
      here: said.running.filter((one) => one.here).map((one) => one.id),
      opens: opens.do === 'open' ? opens.session : opens.do,
    }
  }

  async function started() {
    const dir = project()
    const w = world(true)
    await w.runs.startTask(dir, placeOfConversation(FROM), 'do it', { ms: 2000, every: 5 }, OPENED, 'Do it')
    const run = w.runs.find(REAL)!
    expect(run.ended).toBe(false)
    expect((await at(w, dir, keyFrom)).opens).toBe(REAL)
    return { dir, w, run }
  }

  const move = (w: ReturnType<typeof world>, dir: string, from: typeof PLACE, to: typeof PLACE) =>
    bringConversation({ project: dir, session: REAL, to, from }, { program: w.program, runs: w.runs })

  test('the space it left, now empty, no longer lists or opens it; the one it went to does, and nothing restarted', async () => {
    const { dir, w, run } = await started()
    expect(await move(w, dir, FROM, TO)).toMatchObject({ outcome: 'brought', resumed: true })

    expect(await at(w, dir, keyFrom)).toEqual({ listed: [], here: [], opens: null })
    expect(await at(w, dir, keyTo)).toEqual({ listed: [REAL], here: [REAL], opens: REAL })
    expect(await door(w.runs, dir, FROM)).toEqual([])
    expect(await door(w.runs, dir, TO)).toEqual([REAL])

    /* The same run, still going, with the one terminal it had. */
    expect(w.runs.find(REAL)).toBe(run)
    expect(run.ended).toBe(false)
    expect(w.ptys).toHaveLength(1)
  })

  test('there and back, and there again: it is listed only where it is each time', async () => {
    const { dir, w, run } = await started()
    await move(w, dir, FROM, TO)
    expect(await move(w, dir, TO, FROM)).toMatchObject({ outcome: 'brought', resumed: true })
    expect(await at(w, dir, keyFrom)).toEqual({ listed: [REAL], here: [REAL], opens: REAL })
    expect(await at(w, dir, keyTo)).toEqual({ listed: [], here: [], opens: null })
    expect(await door(w.runs, dir, FROM)).toEqual([REAL])
    expect(await door(w.runs, dir, TO)).toEqual([])

    await move(w, dir, FROM, TO)
    expect(await at(w, dir, keyFrom)).toEqual({ listed: [], here: [], opens: null })
    expect(await at(w, dir, keyTo)).toEqual({ listed: [REAL], here: [REAL], opens: REAL })
    expect(await door(w.runs, dir, FROM)).toEqual([])
    expect(await door(w.runs, dir, TO)).toEqual([REAL])
    expect(w.runs.find(REAL)).toBe(run)
    expect(run.ended).toBe(false)
    expect(w.ptys).toHaveLength(1)
  })

  test('another conversation of the space it left stays there, and is what opens there now', async () => {
    const { dir, w } = await started()
    record(C, dir, ['the other conversation of docs'], 900_000)
    w.held.set(dir, [...(w.held.get(dir) ?? []), { id: C, label: 'the other conversation of docs', firstPrompt: 'the other conversation of docs', lastActive: 900_000 }])
    attach(dir, placeOfConversation(FROM), C)

    await move(w, dir, FROM, TO)
    expect(await at(w, dir, keyFrom)).toEqual({ listed: [C], here: [], opens: C })
    expect(await at(w, dir, keyTo)).toEqual({ listed: [REAL], here: [REAL], opens: REAL })
    expect(await door(w.runs, dir, FROM)).toEqual([C])
    expect(await door(w.runs, dir, TO)).toEqual([REAL])
  })
})
