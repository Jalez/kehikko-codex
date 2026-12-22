import { expect } from 'bun:test'
import { defineSteps } from 'kehikot-agent-kit/behaviour/gherkin'
import { agentMessageSchema } from 'kehikot-module-protocol'
import { DELIVERY_SAFETY_MS, type askHost } from 'kehikot-module-protocol/serve'
import { Runs, deliveryOf, headless } from '../live.ts'
import { ID } from '../manifest.ts'
import { PROGRAM } from '../program.ts'
import { born } from '../record.ts'
import type { CodexWorld } from './world.ts'

async function parent(w: CodexWorld) {
  const session = w.conversation('Parent')
  const place = { epic: null, parts: [], kehikko: { key: 'k1a2b3c4' } }
  expect(born(w.project, place, session, null).ok).toBe(true)
  let time = Date.now()
  let unknown = false
  let failRead = false
  let failEnter = false
  const writes: string[] = []
  const logs: string[] = []
  const runs = new Runs({
    program: { ...PROGRAM, active: async () => ({ known: true, active: [] }) },
    spawn: () => ({
      pid: 0, resize() {}, kill() {}, onData() {}, onExit() {},
      write(data) {
        writes.push(data)
        if (failEnter && data === '\r') throw new Error('Enter accepted before disconnect')
        if (unknown) throw new Error('transport interrupted')
      },
    }),
    now: () => time, port: () => 9, doors: async () => [], place: async () => null,
    screen: headless, every: null, watchEvery: null, meterEvery: null, log: line => logs.push(line),
  })
  const live = await runs.open({ what: 'session', projectPath: w.project, place, session, cols: 80, rows: 24 }, { output() {}, say() {}, close() {} })
  if ('code' in live) throw new Error(live.why)
  const signal = (event: string) => expect(runs.heard(live.id, live.secret, event, session)).toBe(true)
  signal('UserPromptSubmit')
  runs.tellFinished(live.token!, 'done', '')
  signal('Stop')
  time += 60_000
  logs.length = 0
  const sibling = w.conversation('Worker')
  const batch = ['question', 'report'].map((kind, i) => agentMessageSchema.parse({
    id: i + 1, at: new Date(time).toISOString(), kind,
    from: { module: ID, name: 'Codex', session: w.conversation('Coordinator' + i), place: { epic: 'child', kehikko: null } },
    to: { session: { module: ID, session } }, body: i ? 'Waiting for coordinator' : 'Who coordinates?',
  }))
  const workerBatch = [{ ...batch[0]!, id: 3, to: { session: { module: ID, session: sibling } } }]
  let workerReads = 0
  let arrived = false
  let reads = 0
  const read = (token: string) => ({
    messages: arrived ? (token === live.token ? batch : workerBatch) : [],
    unread: !arrived ? 0 : token !== live.token ? 1 : reads ? 0 : batch.length,
    you: { module: ID, session: token === live.token ? session : sibling, place: { epic: null, parts: [], kehikko: null } },
  })
  const ask = (async (method: string, params: { tokens: string[], token: string, unread?: boolean }) => {
    if (method === 'messages.peek') return { ok: true, data: { reads: params.tokens.map(token => ({ token, ok: true, data: read(token) })) } }
    const data = read(params.token)
    if (params.unread) {
      if (failRead) throw new Error('before cursor take')
      if (params.token !== live.token) workerReads++
      else reads++
    }
    return { ok: true, data }
  }) as unknown as typeof askHost
  const createLoop = () => deliveryOf(runs, undefined, () => [
    ...runs.deliverySessions(),
    { key: sibling, token: 'worker', state: 'asks', wake: true, act: true, own: true },
  ], ask, () => time)
  const loop = createLoop()
  await loop.look()
  arrived = true
  time += 10_000
  async function check() {
    await loop.tick([session])
    await loop.look()
    await Bun.sleep(400)
    time += DELIVERY_SAFETY_MS
    await loop.look()
    // Restart the delivery loop with only the host cursor, no local delivery memory.
    const restarted = createLoop()
    await restarted.look()
    time += DELIVERY_SAFETY_MS
    await restarted.tick([session])
    expect(workerReads).toBe(0)
    expect(reads).toBe(1)
    expect(writes[0]).toContain('Who coordinates?')
    expect(writes[0]).toContain('Waiting for coordinator')
    expect(logs.join(' ')).not.toContain('Who coordinates?')
    expect(logs.join(' ')).not.toContain('UserPromptSubmit')
  }
  return {
    async lost() {
      expect(await loop.look()).toBe(0)
      expect(reads).toBe(0)
      time += DELIVERY_SAFETY_MS
      expect(await loop.look()).toBe(1)
    },
    async submitted() {
      await check()
      expect(writes.slice(1)).toEqual(['\r'])
      expect(logs.join(' ')).toContain('messages 1,2: Enter written, turn unconfirmed')
      signal('UserPromptSubmit')
      expect(logs.join(' ')).toContain('UserPromptSubmit (session only)')
    },
    async failedRead() {
      failRead = true
      await loop.tick([session])
      expect(writes).toHaveLength(0)
      expect(reads).toBe(0)
      failRead = false
      await loop.look()
    },
    async enterFailure() {
      failEnter = true
      await loop.tick([session])
    },
    async uncertain() {
      await check()
      expect(writes.slice(1)).toEqual(['\r'])
      expect(logs.join(' ')).toContain('Enter outcome unknown')
    },
    async interrupt(reason: 'permission' | 'stop' | 'unknown' | 'pty' | 'session') {
      unknown = reason === 'unknown'
      await loop.tick([session])
      expect(writes).toHaveLength(1)
      if (reason === 'permission') signal('PermissionRequest')
      if (reason === 'pty') live.pty = { ...live.pty, write: data => { writes.push(data) } }
      if (reason === 'session') live.settled = sibling
      if (reason === 'stop') runs.end(live.id)
    },
    async interrupted() {
      await check()
      expect(writes).toHaveLength(1)
      expect(logs.join(' ')).toMatch(/before Enter|paste outcome unknown/)
    },
  }
}

export const deliverySteps = defineSteps<CodexWorld>(step => {
  const cases = new WeakMap<CodexWorld, Awaited<ReturnType<typeof parent>>>()
  step('an idle parent and a sibling waiting for permission', async w => { cases.set(w, await parent(w)) })
  step('two coordinators write and the knock is lost', w => cases.get(w)!.lost())
  step('the safety check and duplicate knocks submit one batch', w => cases.get(w)!.submitted())
  step('a permission prompt interrupts delivery', w => cases.get(w)!.interrupt('permission'))
  step('the terminal changes during delivery', w => cases.get(w)!.interrupt('pty'))
  step('the session changes during delivery', w => cases.get(w)!.interrupt('session'))
  step('a read fails before taking the messages', w => cases.get(w)!.failedRead())
  step('the terminal disconnects after accepting Enter', w => cases.get(w)!.enterFailure())
  step('the outcome stays unknown without another submission', w => cases.get(w)!.uncertain())
  step('a stop interrupts delivery', w => cases.get(w)!.interrupt('stop'))
  step('the paste outcome is unknown', w => cases.get(w)!.interrupt('unknown'))
  step('the module sends no Enter and does not repeat the paste', w => cases.get(w)!.interrupted())
})
