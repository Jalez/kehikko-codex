import { securityProgram, SecurityFixtureWorld, sessionDoor } from 'kehikot-agent-kit/behaviour/security-steps'
import { fixtureModule } from './repositories.ts'
import { existsSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { LAUNCH_SECRET_ENV, doorUrl, doorsFetch, mintLaunchSecret } from 'kehikot-module-protocol/serve'
import { AgentBench } from 'kehikot-module-protocol/testing'

import { guard } from '../context.ts'
import { doorArgs, type SessionDoor } from '../doorConfig.ts'
import { BUILD, MANIFEST, MOST_READ, TICKET, answer, ours, stream } from '../doors.ts'
import { BRING_PATH, FIND_PATH, hostDoor } from '../hostServices.ts'
import { here } from '../here.ts'
import { Runs, headless } from '../live.ts'
import { ID } from '../manifest.ts'
import { PROGRAM, sessionsRoot, type Active, type Program } from '../program.ts'
import { assign, flushRecord, homeOf, readPlaces } from '../record.ts'

/**
 * The world of the security scenarios (`@world:security`): the real module's doors as its server mounts them
 * (`serve.ts`: the protocol's doors over `answer`, and `hostDoor` before them), its `$kehikot-here`, its guard hook
 * and the doors and environment it gives one Codex process; a stand-in Kehikot of the protocol's (`AgentBench`: a
 * host on 127.0.0.1 that issues keys, mints passes and answers messages only for what the module's record still
 * places); and a temporary project that is a git repository with a worktree beside it.
 *
 * Conversations are named by title in the sentences; this keeps which id and key each one is.
 */

const KEHIKKO = { key: 'k1a2b3c4' }
const MODULE_ORIGIN = 'http://127.0.0.1:9030'

/** Codex's `apply_patch` as its hook is handed it: the whole patch as `tool_input.command`. */
const patch = (...lines: string[]) => ['*** Begin Patch', ...lines, '*** End Patch', ''].join('\n')
const HEADS: Record<string, string> = { add: '*** Add File:', update: '*** Update File:', delete: '*** Delete File:' }

export class SecurityWorld extends SecurityFixtureWorld {
  protected readonly running: Active[] = []
  private readonly program: Program
  protected readonly runs: Runs
  /** The `-c` arguments the module gives a Codex process for its doors, and the environment that process runs with. */
  doorArgs: string[] | null = null
  environment: NodeJS.ProcessEnv | null = null

  /** The routes only Kehikot may ask, as `serve.ts` mounts them (`run`'s `before`), over this world's program and runs. */
  private readonly hostDoor: (request: Request) => Promise<Response | null>

  constructor() {
    super({
      folders: fixtureModule.folders('security'),
      before: request => this.hostDoor(request),
      here: (id, holds) => here(id, '', this.placement(holds, this.program, this.runs)),
      doorsFetch, routes: { stream, build: BUILD, page: { title: 'Codex', ticket: TICKET }, maxBodyBytes: MOST_READ, ours },
      ...fixtureModule.security, guardModule: 'kehikot.worktrees', otherModule: 'kehikot.queue',
      bench: AgentBench, manifest: MANIFEST, answer,
      module: ID, origin: MODULE_ORIGIN, kehikko: KEHIKKO, env: process.env, secretName: LAUNCH_SECRET_ENV,
      mintLaunchSecret, join, assign,
    })
    const running = this.running
    /* Codex that can be asked what runs (its lock files): what it lists is all `$kehikot-here` believes. */
    this.program = securityProgram(PROGRAM, '/fake/bin/codex', running)
    this.runs = new Runs({ program: this.program, spawn: () => { throw new Error('nothing is started here') }, screen: headless, every: null, watchEvery: null })
    this.hostDoor = hostDoor(() => ({ program: this.program, runs: this.runs }))
  }

  /** A conversation of the project's, with its rollout where Codex keeps one (`$CODEX_HOME/sessions/…`). */
  protected conversation(title: string): string {
    this.n += 1
    const id = `${String(this.n).padStart(8, '0')}-0000-4000-8000-${'0'.repeat(11)}${this.n % 10}`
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

  // ------------------------------------------------------------------ the launch key


  /**
   * The doors Kehikot hands a conversation, as the module gives them to one Codex process: `-c` arguments
   * (`doorArgs`), and the environment that process runs with (`PROGRAM.environment`).
   */
  writesDoors(): void {
    const doors: SessionDoor[] = [
      sessionDoor('kehikot.notes', 'notes', doorUrl),
      sessionDoor(ID, 'kehikko-codex', doorUrl),
    ]
    this.doorArgs = doorArgs(doors)
    this.environment = PROGRAM.environment()
  }

  /** Each door, as its `-c` value names it: its name and what is inside its braces. */
  private doors(): [string, string][] {
    const args = this.doorArgs ?? []
    const doors: [string, string][] = []
    for (let i = 0; i < args.length; i += 1) {
      if (args[i] !== '-c') continue
      const value = /^mcp_servers\.([A-Za-z0-9_-]+)=\{(.*)\}$/.exec(args[i + 1] ?? '')
      if (value) doors.push([value[1]!, value[2]!])
    }
    return doors
  }

  doorsTakeKeyFromEnvironment(): void {
    const doors = this.doors()
    if (!doors.length) throw new Error(`the conversation is given no door: ${JSON.stringify(this.doorArgs)}`)
    for (const [name, value] of doors) {
      if (!value.includes(`bearer_token_env_var=${JSON.stringify(LAUNCH_SECRET_ENV)}`)) throw new Error(`the door ${name} does not take the launch key from ${LAUNCH_SECRET_ENV}: {${value}}`)
    }
  }

  keyNotOnCommandLine(): void {
    const line = (this.doorArgs ?? []).join(' ')
    if (this.secret && line.includes(this.secret)) throw new Error(`the launch key is on the conversation's command line: ${line.replaceAll(this.secret, '<the key>')}`)
  }

  environmentCarriesKey(): void {
    const carried = this.environment?.[LAUNCH_SECRET_ENV]
    if (carried !== this.secret) throw new Error(`the conversation's environment carries ${carried === undefined ? 'no launch key' : 'another key'} in ${LAUNCH_SECRET_ENV}`)
  }

  // ------------------------------------------------------------------ Kehikot's services: find and bring

  unplaced(title: string): void {
    this.conversation(title)
  }

  /** `bring` through the module's door: `as` is who calls, and with what pass. */
  async brings(title: string, space: string, as: 'nobody' | 'another module' | 'an unminted pass' | 'Kehikot'): Promise<void> {
    const headers = await this.headers(as)
    const to = { epic: space.toLowerCase(), parts: [], kehikko: KEHIKKO.key }
    const response = await this.hostDoor(new Request(new URL(BRING_PATH, MODULE_ORIGIN), { method: 'POST', headers, body: JSON.stringify({ project: this.project, session: this.id(title), to, from: null }) }))
    this.said = response ? { status: response.status, text: await response.text() } : { status: 404, text: '' }
  }

  async finds(as: 'nobody' | 'Kehikot'): Promise<void> {
    const headers = await this.headers(as)
    const response = await this.hostDoor(new Request(new URL(FIND_PATH, MODULE_ORIGIN), { method: 'POST', headers, body: JSON.stringify({ project: this.project, refs: ['#9'] }) }))
    this.said = response ? { status: response.status, text: await response.text() } : { status: 404, text: '' }
  }

  filedUnder(title: string): string | null {
    flushRecord()
    return this.filed(title, existsSync, readPlaces, homeOf)
  }

  // ------------------------------------------------------------------ $kehikot-here

  /** A conversation id nothing has seen: Codex does not list it, and no project has its record. */
  stranger(title: string): void {
    this.n += 1
    this.ids.set(title, `${String(this.n).padStart(8, '0')}-0000-4000-8000-${'0'.repeat(11)}${this.n % 10}`)
  }



  // ------------------------------------------------------------------ edit guards

  /**
   * Codex's PreToolUse hook for one `apply_patch`, as `guard.sh` hands it to the module (`POST /api/guard`): `how` is
   * add, update or delete; `relative` names the file against the hook's `cwd`; `to` is where an update moves it.
   */
  async patches(title: string, how: string, file: string, where: string, options: { relative?: boolean; to?: string } = {}): Promise<void> {
    const head = HEADS[how]
    if (!head) throw new Error(`apply_patch does not ${how} a file`)
    const path = this.fileIn(where, file)
    const cwd = options.relative ? path.slice(0, -file.length - 1) : this.project
    const lines = [`${head} ${options.relative ? file : path}`, ...(options.to ? [`*** Move to: ${this.fileIn(options.to, file)}`] : []), ...(how === 'delete' ? [] : ['+x'])]
    const input = { session_id: this.id(title), hook_event_name: 'PreToolUse', tool_name: 'apply_patch', cwd, tool_input: { command: patch(...lines) } }
    const token = this.keys.get(title)!
    const said = await guard(
      { session: this.id(title), token, input },
      {
        program: this.program,
        startedOf: (asked) => (asked === token ? { projectPath: this.project, projectId: null, place: this.place('Auth') } : null),
        host: async () => ({ doors: [], modules: [], absent: [], everywhere: null, messages: null, messagesMore: 0, guards: this.guards }),
        keptGuards: () => null,
        keepGuards: () => {},
      },
    )
    const denied = said !== null && typeof said === 'object' && 'hookSpecificOutput' in said && said.hookSpecificOutput.permissionDecision === 'deny'
    this.said = { status: denied ? 403 : 200, text: said ? JSON.stringify(said) : '' }
  }

  async end(): Promise<void> {
    /* What the module holds is on disk before its project goes. */
    flushRecord()
    await this.closeScenario()
    /* The rollouts this scenario wrote under the test's Codex folder. */
    rmSync(join(sessionsRoot(), '2026'), { recursive: true, force: true })
  }
}
