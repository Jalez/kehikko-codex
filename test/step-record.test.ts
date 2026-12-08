import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { HOST_CALLER, LIMITS, PLACE_PARAM, SERVICE_CALLER_HEADER, agentTasksSchema, recordedPlaceResult } from 'kehikot-module-protocol'

import { STOP_PATH, answerHost, startConversation, type HostNeeds } from '../hostServices.ts'
import { Runs, TELL_ENV, headless, type Opening, type Pty, type Run, type Viewer } from '../live.ts'
import { MANIFEST } from '../manifest.ts'
import { PROGRAM, type Program } from '../program.ts'
import { type NamedPlace } from '../record.ts'
import { stepRecorder } from '../stepRecord.ts'
import { removeRollout, typed, writeRollout } from './transcripts.ts'

/**
 * A conversation started for a step adds its turns to the step's record (protocol 2.124.0, stepRecord.ts),
 * and a task this module started can be stopped (`agent.tasks`'s `stop`, 2.125.0). The host is a stand-in:
 * its place answer for a token (with or without a step) and every `record.add` it was asked.
 */

const B = '22222222-2222-4222-8222-222222222222'
const HERE: NamedPlace = { epic: 'thesis', parts: ['methods'], kehikko: { key: '4072c9e5' }, kehikkoName: 'writing' }
const STEP = { module: 'kehikot.journeys', epic: 'thesis', id: 'methods-draft' }
const ORIGIN = 'http://127.0.0.1:9'

const made: string[] = []
const project = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-codex-step-')))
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

/** A stand-in host: which tokens have a step, and what it answers `record.add` with. */
function host(options: { steps?: Map<string, typeof STEP | null>; answer?: () => unknown } = {}) {
  const steps = options.steps ?? new Map<string, typeof STEP | null>()
  const added: Array<{ project: string; params: Record<string, unknown> }> = []
  let places = 0
  const fetch = (async (url: string, init?: RequestInit) => {
    const at = new URL(url)
    if (at.pathname === '/host/place') {
      places += 1
      const token = at.searchParams.get(PLACE_PARAM) ?? ''
      if (!steps.has(token)) return Response.json({ ok: true, place: null })
      return Response.json({ ok: true, place: { token, projectId: 'proj-aaaaaaaa', project: dirOf.get(token) ?? '/x', epic: 'thesis', parts: ['methods'], kehikko: null, step: steps.get(token) } })
    }
    const body = JSON.parse(String(init?.body)) as { method: string; project: string; params: Record<string, unknown> }
    if (body.method !== 'record.add') return Response.json({ ok: false, error: 'not here', reason: 'unknown-method' })
    added.push({ project: body.project, params: body.params })
    return Response.json(options.answer ? options.answer() : { ok: true, data: { outcome: 'added', id: `r${added.length}`, why: '' } })
  }) as unknown as typeof globalThis.fetch
  const dirOf = new Map<string, string>()
  return { steps, added, fetch, dirOf, places: () => places }
}

function world(h: ReturnType<typeof host>) {
  let clock = 1_000_000
  const ptys: FakePty[] = []
  const program: Program = {
    ...PROGRAM,
    find: () => ({ file: '/fake/bin/codex', looked: [], usual: [] }),
    supports: async () => ({ ok: true, missing: null, tells: true, lists: true, names: false, configures: true, plugins: false }),
    active: async () => ({ known: true, active: [] }),
    newId: () => B,
    settled: async (_projectPath, id) => id,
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
    port: () => 9590,
    now: () => clock,
    screen: headless,
    doors: async () => null,
    place: async () => null,
    spawn: (file, args, opts) => {
      const pty = new FakePty(file, args, opts)
      ptys.push(pty)
      return pty
    },
    recorder: stepRecorder({ env: { KEHIKOT_ORIGINS: ORIGIN }, fetch: h.fetch, now: () => clock }),
  })
  return { runs, ptys, program, later: (ms: number) => void (clock += ms) }
}

/** The record Codex keeps for B in this project: rows as written. */
function transcript(dir: string, rows: string[]): void {
  writeRollout(B, dir, rows)
}
const user = (content: string, at: string) => typed(Date.parse(at), content)

async function opened(h: ReturnType<typeof host>, step: typeof STEP | null) {
  /* Codex keeps its records in one folder for every project: none of B's from another test. */
  removeRollout(B)
  const dir = project()
  const w = world(h)
  const ask: Extract<Opening, { what: 'session' }> = { what: 'session', projectPath: dir, place: HERE, session: null, cols: 100, rows: 30 }
  const run = (await w.runs.open(ask, new Watcher())) as Run
  await settle()
  const token = run.token!
  h.steps.set(token, step)
  h.dirOf.set(token, dir)
  const secret = String(w.ptys[0]!.options.env[TELL_ENV.secret])
  const hear = (event: string) => w.runs.heard(B, secret, event)
  return { dir, w, run, token, hear }
}

describe('a step’s conversation adds its turns to the step’s record', () => {
  test('the person’s words as a said row and the agent’s turn as a did row, with the conversation’s token, on the host’s step', async () => {
    const h = host()
    const { dir, w, token, hear } = await opened(h, STEP)
    transcript(dir, [user('Fix the login redirect', '2026-12-01T10:00:00Z')])
    hear('UserPromptSubmit')
    w.runs.tellFinished(token, 'done', 'Fixed the redirect')
    hear('Stop')
    await settle()
    expect(h.added).toEqual([
      { project: dir, params: { step: STEP, token, kind: 'said', text: 'Fix the login redirect', person: true } },
      { project: dir, params: { step: STEP, token, kind: 'did', text: 'Finished: Fixed the redirect' } },
    ])
  })

  test('a conversation started for no step adds no row', async () => {
    const h = host()
    const { dir, w, token, hear } = await opened(h, null)
    transcript(dir, [user('Fix it', '2026-12-01T10:00:00Z')])
    hear('UserPromptSubmit')
    w.runs.tellFinished(token, 'done', 'Fixed')
    hear('Stop')
    await settle()
    expect(h.added).toEqual([])
  })

  test('a summary, never the transcript: the first line of the prompt, no tool output, no answer of the agent’s', async () => {
    const h = host()
    const { dir, w, token, hear } = await opened(h, STEP)
    const long = `Please look at the auth flow ${'and more '.repeat(60)}`
    transcript(dir, [
      user(`${long}\nsecond line\nthird`, '2026-12-01T10:00:00Z'),
      JSON.stringify({ timestamp: '2026-12-01T10:00:01Z', type: 'event_msg', payload: { type: 'item_completed', item: { type: 'AgentMessage', content: [{ type: 'text', text: 'Here is everything I found in great detail' }] } } }),
      JSON.stringify({ timestamp: '2026-12-01T10:00:02Z', type: 'response_item', payload: { type: 'function_call_output', output: 'SECRET TOOL OUTPUT' } }),
    ])
    hear('UserPromptSubmit')
    w.runs.tellFinished(token, 'done', 'Read the auth flow')
    hear('Stop')
    await settle()
    const [said, did] = h.added.map((one) => one.params)
    expect(String(said!.text).length).toBeLessThanOrEqual(LIMITS.RECORD_TEXT)
    expect(String(said!.text).startsWith('Please look at the auth flow')).toBe(true)
    expect(said!.more).toBe('second line\nthird')
    expect(JSON.stringify(h.added)).not.toContain('SECRET TOOL OUTPUT')
    expect(JSON.stringify(h.added)).not.toContain('great detail')
    expect(did!.text).toBe('Finished: Read the auth flow')
  })

  test('throttled: turns ending in a burst are one row each kind, added once the gap has passed', async () => {
    const h = host()
    const { w, token, hear } = await opened(h, STEP)
    for (const label of ['one', 'two', 'three']) {
      hear('UserPromptSubmit')
      w.runs.tellFinished(token, 'done', label)
      hear('Stop')
      await settle()
      w.later(1_000)
    }
    expect(h.added.map((one) => one.params.text)).toEqual(['Finished: one'])
    w.later(10_000)
    await w.runs.recorderSettled()
    expect(h.added.map((one) => [one.params.text, one.params.more])).toEqual([
      ['Finished: one', undefined],
      ['Finished: three', 'Finished: two'],
    ])
  })

  test('an older host that does not answer record.add: nothing fails, and it is not asked again turn after turn', async () => {
    const h = host({ answer: () => ({ ok: false, error: 'This host does not know record.add.', reason: 'unknown-method' }) })
    const { w, token, hear } = await opened(h, STEP)
    for (let i = 0; i < 3; i += 1) {
      hear('UserPromptSubmit')
      w.runs.tellFinished(token, 'done', `turn ${i}`)
      expect(hear('Stop')).toBe(true)
      await settle()
      w.later(20_000)
    }
    expect(h.added.length).toBe(1)
  })

  test('the place this module answers keeps the step a task was started for', async () => {
    const h = host()
    const dir = project()
    const w = world(h)
    const said = await startConversation(
      { project: dir, brief: 'Draft the methods.', place: { epic: 'thesis', parts: ['methods'], kehikko: '4072c9e5' }, title: 'Methods', step: STEP },
      { program: w.program, runs: w.runs, report: { fetch: h.fetch, env: { KEHIKOT_ORIGINS: ORIGIN }, log: () => {} } },
    )
    expect(said.outcome).toBe('started')
    while (!w.ptys[0]) await settle()
    const run = w.runs.find(B)!
    const answered = recordedPlaceResult.parse(await w.runs.recordedPlace(run.token!, dir))
    expect(answered.place?.step).toEqual(STEP)
    for (const one of w.runs.sessions()) w.runs.end(one.id)
  })
})

describe('stopping a task (agent.tasks stop)', () => {
  const needsOf = (runs: Runs): HostNeeds => ({ program: PROGRAM, runs, vouch: async () => ({ ok: true }) })
  const post = async (needs: HostNeeds, body: unknown) => {
    const reply = (await answerHost('POST', STOP_PATH, { [SERVICE_CALLER_HEADER]: HOST_CALLER }, body as Record<string, unknown>, needs))!
    return { status: reply.status, json: async () => reply.body }
  }

  test('the descriptor names the route', () => {
    expect(agentTasksSchema.parse((MANIFEST.services as Record<string, unknown>)['agent.tasks']).stop).toBe(STOP_PATH)
  })

  test('a task started here is stopped: its process ends; again is still stopped; a conversation no task started is gone', async () => {
    const h = host()
    const dir = project()
    const w = world(h)
    await startConversation(
      { project: dir, brief: 'Do it.', place: null, title: 'Do it' },
      { program: w.program, runs: w.runs, report: { fetch: h.fetch, env: { KEHIKOT_ORIGINS: ORIGIN }, log: () => {} } },
    )
    while (!w.ptys[0]) await settle()
    await settle()
    const door = needsOf(w.runs)
    const first = await post(door, { project: dir, session: B, why: 'The step was dropped.' })
    expect(await first.json()).toEqual({ outcome: 'stopped', why: '' })
    expect(w.ptys[0]!.killed).toBe(true)
    expect(await (await post(door, { project: dir, session: B, why: '' })).json()).toEqual({ outcome: 'stopped', why: '' })
    expect(await (await post(door, { project: dir, session: '99999999-9999-4999-8999-999999999999', why: '' })).json()).toEqual({ outcome: 'gone', why: '' })
  })

  test('only the host: a refused vouch is a 403 and nothing is stopped', async () => {
    const w = world(host())
    const door: HostNeeds = { ...needsOf(w.runs), vouch: async () => ({ ok: false, why: 'not the host' }) }
    expect((await post(door, { project: '/x', session: B, why: '' })).status).toBe(403)
  })
})
