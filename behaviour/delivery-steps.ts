import { expect } from 'bun:test'
import { defineSteps } from 'kehikot-agent-kit/behaviour/gherkin'
import { LIMITS, agentMessageSchema } from 'kehikot-module-protocol'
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
  let afterPaste: (() => void) | undefined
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
        if (data !== '\r') afterPaste?.()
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
  let filteredClaim: boolean | undefined
  let arrived = false
  let reads = 0
  let durable = true
  let reject = false
  let working = false
  let refuseClaim = false
  let previews = 0
  let claimsAttempted = 0
  const outcomes: string[] = []
  const claim = '12345678-0000-4000-8000-000000000001'
  const read = (token: string) => ({
    messages: arrived ? (token === live.token ? batch : workerBatch) : [],
    unread: !arrived ? 0 : token !== live.token ? 1 : reads ? 0 : batch.length,
    you: { module: ID, session: token === live.token ? session : sibling, place: { epic: null, parts: [], kehikko: null } },
  })
  const ask = (async (method: string, params: { tokens: string[], token: string, unread?: boolean, delivery?: { action: string, ids?: number[], claim?: string, filtered?: true } }) => {
    if (method === 'messages.peek') return { ok: true, data: { reads: params.tokens.map(token => ({ token, ok: true, data: read(token) })) } }
    const data = read(params.token)
    if (durable && params.delivery) {
      const { action, ids } = params.delivery
      const delivery = { supported: true }
      if (action === 'preview') {
        if (params.token === live.token) previews++
        if (working) return { ok: true, data: { ...data, messages: [], unread: 0, delivery } }
        return { ok: true, data: { ...data, messages: data.unread ? data.messages : [], delivery } }
      }
      if (action === 'claim') {
        if (params.token !== live.token) workerReads++
        if (!data.unread || ids?.join(',') !== '1,2') throw new Error('ineligible claim')
        claimsAttempted++
        if (refuseClaim) return { ok: true, data: { ...data, messages: [], unread: 0, delivery } }
        filteredClaim = params.delivery.filtered
        reads++
        if (reject) signal('PermissionRequest')
        return { ok: true, data: { ...data, delivery: { ...delivery, claim } } }
      }
      if (params.delivery.claim !== claim) throw new Error('wrong claim')
      outcomes.push(action)
      if (action === 'rejected') reads--
      return { ok: true, data: { ...data, messages: [], unread: 0, delivery: { ...delivery, claim } } }
    }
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
    expect(filteredClaim).toBeUndefined()
    expect(workerReads).toBe(0)
    expect(reads).toBe(1)
    expect(writes[0]).toContain('Who coordinates?')
    expect(writes[0]).toContain('Waiting for coordinator')
    expect(logs.join(' ')).not.toContain('Who coordinates?')
    expect(logs.join(' ')).not.toContain('UserPromptSubmit')
  }
  async function becomeIdle(refuse: boolean) {
    signal('UserPromptSubmit')
    working = true
    await loop.tick([session])
    expect(previews).toBe(1)
    expect(claimsAttempted).toBe(0)
    expect(writes).toHaveLength(0)
    logs.length = 0
    time += 3000
    signal('Stop')
    working = false
    refuseClaim = refuse
    await loop.look()
    expect(previews).toBe(2)
    expect(writes).toHaveLength(0)
    time += 3000
    await loop.look()
    expect(claimsAttempted).toBe(1)
  }
  return {
    becomeIdle,
    async refused() {
      await loop.look()
      expect(claimsAttempted).toBe(1)
      expect(previews).toBe(2)
      expect(writes).toHaveLength(0)
      expect(outcomes).toEqual([])
      refuseClaim = false
      time += 60_000
      await loop.look()
      expect(claimsAttempted).toBe(2)
      expect(outcomes).toEqual(['submitted'])
      expect(writes.slice(1)).toEqual(['\r'])
    },
    async beyondPage() {
      // Exercise the long-asleep selection against a ready terminal without starting a process.
      const token = live.token!
      const you = read(token).you
      const notices = Array.from({ length: 2 * LIMITS.MESSAGES_READ + 11 }, (_, i) => ({
        ...batch[1]!, id: i + 1, body: 'Module notice', from: { ...batch[1]!.from, session: null },
      }))
      const answer = { ...batch[1]!, id: notices.length + 1, body: 'Choose coordinator B' }
      let pending = [...notices, answer]
      const pages: number[] = []
      const claims: unknown[] = []
      const receipts: string[] = []
      const transport = (async (_method: string, params: { limit?: number, delivery?: { action: string, after?: number, ids?: number[], filtered?: true, claim?: string } }) => {
        const request = params.delivery
        const reply = (messages: typeof pending, unread: number, receipt?: string) =>
          ({ ok: true, data: { messages, unread, you, delivery: { supported: true, claim: receipt } } })
        if (!request) return reply(pending.slice(-LIMITS.MESSAGES_READ), pending.length)
        if (request.action === 'preview') {
          pages.push(request.after ?? 0)
          const page = pending.filter(one => one.id > (request.after ?? 0))
          return reply(page.slice(0, params.limit), page.length)
        }
        if (request.action === 'claim') {
          claims.push(request)
          if (!request.filtered || request.ids?.join(',') !== String(answer.id)) return reply([], 0)
          pending = notices
          return reply([answer], 0, claim)
        }
        if (request.claim === claim) receipts.push(request.action)
        return reply([], 0, claim)
      }) as unknown as typeof askHost
      const selected = deliveryOf(runs, undefined, () => {
        const sessions = runs.deliverySessions()
        runs.answersOnly.add(token)
        runs.wakes.state(session, token, time - 1000, undefined)
        return sessions
      }, transport, () => time)
      await selected.look()
      expect(pages).toEqual([0, LIMITS.MESSAGES_READ])
      expect(claims).toHaveLength(0)
      time += 10_000
      await selected.look()
      expect(pages).toEqual([0, LIMITS.MESSAGES_READ, 2 * LIMITS.MESSAGES_READ])
      expect(receipts).toEqual(['submitted'])
      await selected.tick([session])
      expect(claims).toEqual([{ action: 'claim', ids: [answer.id], filtered: true }])
      expect(receipts).toEqual(['submitted'])
      expect(pending).toEqual(notices)
      expect(writes[0]).toContain(answer.body)
      expect(writes[0]).not.toContain('Module notice')
      expect(writes.slice(1)).toEqual(['\r'])
    },
    async lost() {
      expect(await loop.look()).toBe(0)
      expect(reads).toBe(0)
      time += DELIVERY_SAFETY_MS
      expect(await loop.look()).toBe(1)
    },
    async submitted() {
      await check()
      expect(writes.slice(1)).toEqual(['\r'])
      if (durable) expect(outcomes.at(-1)).toBe('submitted')
      expect(logs.join(' ')).toContain('messages 1,2: Enter written, turn unconfirmed')
      signal('UserPromptSubmit')
      expect(logs.join(' ')).toContain('UserPromptSubmit (session only)')
    },
    async rejected() {
      reject = true
      await loop.tick([session])
      expect(outcomes).toEqual(['rejected'])
      expect(writes).toHaveLength(0)
      reject = false
      signal('Stop')
      time += 60_000
      const restarted = createLoop()
      await restarted.look()
      time += 10_000
      await restarted.look()
      expect(outcomes).toEqual(['rejected', 'submitted'])
    },
    async failedRead() {
      durable = false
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
      expect(outcomes).toEqual(['unknown'])
      expect(logs.join(' ')).toContain('Enter outcome unknown')
    },
    async interrupt(reason: 'permission' | 'stop' | 'unknown' | 'pty' | 'session' | 'closed' | 'interrupt') {
      unknown = reason === 'unknown'
      afterPaste = () => {
        if (reason === 'closed') Object.defineProperty(live.pty, 'closed', { value: true })
        if (reason === 'interrupt') signal('Interrupt')
        if (reason === 'permission') signal('PermissionRequest')
        if (reason === 'pty') live.pty = { ...live.pty, write: data => { writes.push(data) } }
        if (reason === 'session') live.settled = sibling
        if (reason === 'stop') runs.end(live.id)
      }
      await loop.tick([session])
      expect(outcomes).toEqual(['unknown'])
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
  step('only the direct answer after a full page of notices is submitted once', w => cases.get(w)!.beyondPage())
  step('the parent becomes idle after a suppressed preview', w => cases.get(w)!.becomeIdle(false))
  step('the host refuses the first claim after the parent becomes idle', w => cases.get(w)!.becomeIdle(true))
  step('the session waits for a successful claim before submitting', w => cases.get(w)!.refused())
  step('two coordinators write and the knock is lost', w => cases.get(w)!.lost())
  step('the safety check and duplicate knocks submit one batch', w => cases.get(w)!.submitted())
  step('a permission prompt interrupts delivery', w => cases.get(w)!.interrupt('permission'))
  step('the terminal changes during delivery', w => cases.get(w)!.interrupt('pty'))
  step('the session changes during delivery', w => cases.get(w)!.interrupt('session'))
  step('permission is required after claim and delivery restarts after the prompt closes', w => cases.get(w)!.rejected())
  step('a read fails before taking the messages', w => cases.get(w)!.failedRead())
  step('the terminal disconnects after accepting Enter', w => cases.get(w)!.enterFailure())
  step('the outcome stays unknown without another submission', w => cases.get(w)!.uncertain())
  step('the terminal closes before its exit event', w => cases.get(w)!.interrupt('closed'))
  step('Codex reports an interruption during delivery', w => cases.get(w)!.interrupt('interrupt'))
  step('a stop interrupts delivery', w => cases.get(w)!.interrupt('stop'))
  step('the paste outcome is unknown', w => cases.get(w)!.interrupt('unknown'))
  step('the module sends no Enter and does not repeat the paste', w => cases.get(w)!.interrupted())
})
