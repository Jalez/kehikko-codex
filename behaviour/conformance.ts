import { fixtureModule } from './repositories.ts'
import { hookServer, hookRequest, taskDoor, conformanceFixture } from 'kehikot-agent-kit/behaviour/conformance'
import { afterAll, beforeAll } from 'bun:test'
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { agentConformanceSteps } from 'kehikot-module-protocol/testing'

import { answer } from '../doors.ts'
import { theRuns } from '../live.ts'
import { placeOfConversation } from 'kehikot-agent-kit/page/place'
import { START_PATH, hostDoor } from '../hostServices.ts'
import { PROGRAM } from '../program.ts'
import { type NamedPlace } from '../record.ts'

/**
 * The shared agent-module conformance (protocol 2.96.0): messaging is the host's, and this module
 * proves which conversation is calling, delivers, and places a conversation started outside Kehikot
 * (`/kehikot-here`) with a key it can message with.
 */

const fixture = conformanceFixture<string[]>({
  prefix: 'kehikko-codex-conformance-', executable: 'codex', source: join(import.meta.dir, '..', 'test', 'stand-in'),
  tmpdir, mkdtempSync, realpathSync, existsSync, readFileSync, rmSync, live: theRuns,
  runtime: Bun.fileURLToPath(import.meta.resolve('kehikot-agent-kit/behaviour/stand-in')), env: process.env, delimiter, join, chmodSync, copyFileSync,
})

/**
 * Protocol 2.99.0, the END-TO-END proof of `agent.tasks` with no fake provider on this module's side:
 * the host's request goes through this module's real door (the vouch round trip to the stand-in host,
 * the body, the start), the real `Runs` and the real program.ts, which runs the stand-in codex
 * (test/stand-in) taking 20 s to boot. `start` must answer within a second, accepting; a stand-in that
 * fails must reach the host as `tasks.report` failed, with why; one that boots as started.
 */
/** Held to reading, by Codex's own measure: the read-only sandbox, and approvals never, after anything else that sets them. */
function heldToReading(args: readonly string[]): boolean {
  const sandbox = args.findLastIndex((one, i) => one === '--sandbox' && args[i + 1] === 'read-only')
  const approvals = args.findLastIndex((one, i) => args[i - 1] === '-c' && one.startsWith('approval_policy='))
  return sandbox >= 0 && approvals >= 0 && args[approvals] === 'approval_policy="never"'
}


/** Where each conversation resumed here was, as the person's page knows it: asked again after its run is gone. */
const whereWas = new Map<string, { projectPath: string; place: NamedPlace }>()

/** Run the program again for a conversation this module started: its run ended first, as when the person closes and opens it. */
async function resumed(conversation: string): Promise<{ ok: true } | { ok: false; why: string }> {
  const live = theRuns()
  const run = live.find(conversation)
  if (run && !run.ended) whereWas.set(conversation, { projectPath: run.projectPath, place: run.at ?? run.place ?? placeOfConversation(null) })
  const was = whereWas.get(conversation)
  if (!was) return { ok: false, why: 'This module runs no such conversation.' }
  const { projectPath, place } = was
  if (run && !run.ended) live.end(run.id)
  await Bun.sleep(300)
  const again = await (live as unknown as { start(path: string, id: string, asked: unknown): Promise<{ code?: number; why?: string }> }).start(projectPath, conversation, { what: 'session', projectPath, place, session: conversation, unwatched: true, cols: 80, rows: 24 })
  return 'code' in again ? { ok: false, why: again.why ?? 'it would not resume' } : { ok: true }
}

/** A request from the host to `start`, through this module's real door. */
const startThroughTheDoor = taskDoor(START_PATH, request => hostDoor(() => ({ program: PROGRAM, runs: theRuns() }))(request))


/**
 * The shared conformance's steps (`agent-conformance.feature`, protocol 2.200.0), with the options this module's
 * conformance test passed `expectAgentConformance`. Nothing is made until the first scenario needs it.
 */
export const conformanceSteps = agentConformanceSteps(async () => {
  const { tasks, ...options } = fixture.options({
    ...fixtureModule.conformance,
    start: startThroughTheDoor, resume: resumed, heldToReading,
    reportWithinMs: 30_000,
  })
  const { tasks } = options
  if (!tasks) throw new Error('The agent.tasks scenarios require a task fixture')
  return { ...options, tasks }
})

/** What the conformance's run needs around it: the folders it made go, and this module's doors on a port (when it has any). */
export function conformanceHooks(): void {
  afterAll(fixture.cleanup)
  hookServer(beforeAll, afterAll, () => createServer(hookRequest(answer)), theRuns)
}
