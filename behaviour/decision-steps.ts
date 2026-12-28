import { promptShell } from '../test/decisionDoor.ts'
import { replyThroughShell, askForBranch, decisionLifecycle, decisionSession, openQuestions, contextQuestions, decisionTerminal, decisionStepsFor } from 'kehikot-agent-kit/behaviour/decision-steps'
import { appendFileSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { answer } from '../doors.ts'
import { expect } from 'bun:test'
import { defineSteps } from 'kehikot-agent-kit/behaviour/gherkin'
import { Runs, headless, rememberPlaced } from '../live.ts'
import { ID } from '../manifest.ts'
import { PROGRAM, recordFile } from '../program.ts'
import { born, flushRecord, readPlaces } from '../record.ts'
import type { CodexWorld } from './world.ts'

async function questions(w: CodexWorld) {
  const { session, project, history, clock, make, initial, live } = await openQuestions(
    decisionSession(w, expect, born, readPlaces), now => new Runs(decisionTerminal(PROGRAM, headless, now)),
  )
  let runs = initial
  const token = live.token!
  const signal = (event: string) => expect(runs.heard(live.id, live.secret, event, session)).toBe(true)
  const { lifecycle, unrelated, second, code } = contextQuestions({
    expect, module: ID, inbox: 'kehikot.inbox', project, session, token, history, clock, signal,
    event: 'UserPromptSubmit', type: text => runs.type(live, text), current: () => live.decision!.id,
    runs: () => runs, restart() { flushRecord(); runs = make() },
    branch: () => askForBranch(token, project, rememberPlaced, answer),
  })
  return {
    ...decisionLifecycle({
      ...lifecycle,
    }),
    unrelated: () => unrelated(),
    reply: () => replyThroughShell({ ...promptShell, expect, token, project, session, second, code, rememberPlaced }),
  }
}

export const decisionSteps = defineSteps<CodexWorld>(step => {
  const usage = new WeakMap<CodexWorld, Awaited<ReturnType<typeof usageCase>>>()
  step('two conversations report different Codex usage windows', async w => { usage.set(w, await usageCase(w)) })
  step('after exit only fresh usage for the same account clears the error before retry', async w => usage.get(w)!.recover())
  step('only the exhausted conversation stays in the Inbox across restart', async w => usage.get(w)!.restore())
  step('the limit clears on reset or a fresh available window', async w => usage.get(w)!.reset())
  const cases = new WeakMap<CodexWorld, Awaited<ReturnType<typeof questions>>>()
  step('Codex has asked the same question twice', async w => { cases.set(w, await questions(w)) })
  decisionStepsFor(step, cases)
})

async function usageCase(w: CodexWorld) {
  const project = w.project
  let now = Math.floor(Date.now() / 1000) * 1000
  let exit!: (event: { exitCode: number }) => void
  const make = () => new Runs({
    program: { ...PROGRAM, active: async () => ({ known: true, active: [] }) },
    spawn: () => ({ pid: 0, write() {}, resize() {}, kill() {}, onData() {}, onExit(listener) { exit = listener } }),
    port: () => 9, doors: async () => [], place: async () => null,
    now: () => now, screen: headless, every: null, watchEvery: null, meterEvery: null,
  })
  const add = async (epic: string) => {
    const session = w.conversation(epic)
    expect(born(project, { epic, parts: [], kehikko: { key: 'k1a2b3c4' } }, session, null).ok).toBe(true)
    const file = (await recordFile(project, session))!
    return { session, emit(payload: object) {
      appendFileSync(file, JSON.stringify({ timestamp: new Date(now).toISOString(), type: 'event_msg', payload }) + '\n')
    } }
  }
  const a = await add('auth')
  const b = await add('billing')
  const window = (used_percent: number) => ({ type: 'token_count', info: null, rate_limits: {
    primary: { used_percent: 5 }, secondary: { used_percent, resets_at: now / 1000 + 60 },
  } })
  let runs = make()
  const live = await runs.open({
    what: 'session', projectPath: project, session: a.session, cols: 80, rows: 24,
    place: { epic: 'auth', parts: [], kehikko: { key: 'k1a2b3c4' } },
  }, { output() {}, say() {}, close() {} })
  if ('code' in live) throw new Error(live.why)
  await runs.inboxOf(project)
  live.viewers.clear()
  a.emit(window(100))
  b.emit(window(99))
  b.emit({ type: 'error', message: 'usage_limit_exceeded', codex_error_info: 'rate_limit_exceeded' })
  await runs.meters()
  const limited = async () => (await runs.inboxOf(project)).filter(row => row.event === 'out-of-usage').map(row => row.session)
  return {
    async recover() {
      const error = { type: 'error', code: 'usage_limit_exceeded', account_id: 'one' }
      const fresh = { ...window(10), account_id: 'one' }
      now += 1000
      a.emit(window(10))
      a.emit(error)
      await runs.meters()
      expect(await limited()).toEqual([a.session])
      exit({ exitCode: 1 })
      const other = await runs.open({
        what: 'session', projectPath: project, session: b.session, cols: 80, rows: 24,
        place: { epic: 'billing', parts: [], kehikko: { key: 'k1a2b3c4' } },
      }, { output() {}, say() {}, close() {} })
      if ('code' in other) throw new Error(other.why)
      other.viewers.clear()
      now += 1000
      b.emit({ ...fresh, account_id: 'two' })
      b.emit({ ...fresh, rate_limits: { primary: { used_percent: 5 } } })
      await runs.meters()
      expect(await limited()).toEqual([a.session])
      b.emit(fresh)
      now -= 1500
      b.emit({ ...error })
      now += 1500
      await Promise.all([runs.meters(), runs.meters()])
      expect(await limited()).toEqual([])
      runs = make()
      expect(await limited()).toEqual([])
      now += 1000
      a.emit(window(10))
      a.emit(error)
      runs = make()
      expect(await limited()).toEqual([a.session])
      now += 900_000
      await runs.meters()
      expect(await limited()).toEqual([])
      runs = make()
      expect(await limited()).toEqual([])
    },
    async restore() {
      expect(await limited()).toEqual([a.session])
      a.emit({ type: 'error', code: 'usage_limit_exceeded' })
      a.emit({ type: 'token_count', rate_limits: { primary: { used_percent: 5 } } })
      exit({ exitCode: 1 })
      a.emit({ type: 'task_started' })
      runs = make()
      expect(await limited()).toEqual([a.session])
    },
    async reset() {
      now += 60_000
      await runs.meters()
      expect(await limited()).toEqual([])
      a.emit({ type: 'error', codex_error_info: 'usage_limit_exceeded' })
      runs = make()
      expect(await limited()).toEqual([a.session])
      a.emit({ type: 'token_count', rate_limits: { primary: { used_percent: 5 } } })
      await runs.meters()
      expect(await limited()).toEqual([a.session])
      a.emit(window(10))
      await runs.meters()
      expect(await limited()).toEqual([])
    },
  }
}
