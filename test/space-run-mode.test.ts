import { afterAll, afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Runs, headless, type Pty, type Viewer } from '../live.ts'
import { PROGRAM, READ_ONLY_ARGS, spaceRunFlags, spaceRunModes, type Able, type Program, type Recorded } from '../program.ts'
import { born, follow, readPlaces, readSettings, startedForSpace, writeSettings, type NamedPlace } from '../record.ts'
import { SETTINGS, SPACE_RUN_YOURS, settingIssue } from '../settings.ts'

/**
 * "Permission mode for runs that spaces start" (`spaceRunMode`): a conversation Kehikot starts for a space runs in the
 * mode the person chose for those, at every start and resume; one the person opens never does; one that only reads
 * stays held to reading. The real `Runs` with a stand-in pty: what is checked is the command line it starts.
 */

const STAND_IN = join(import.meta.dir, 'stand-in', 'codex')
const made: string[] = []
const dir = () => {
  const one = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-codex-mode-')))
  made.push(one)
  return one
}
afterAll(() => {
  for (const one of made) rmSync(one, { recursive: true, force: true })
})

const PLACE: NamedPlace = { epic: 'thesis', parts: [], kehikko: null }
const C = '66666666-6666-4666-8666-666666666666'
const ALL_MODES = ['auto', 'never']

class FakePty implements Pty {
  pid = 0
  constructor(readonly args: string[]) {}
  onData() {}
  onExit() {}
  write() {}
  resize() {}
  kill() {}
}

const opened: Runs[] = []
afterEach(() => {
  for (const runs of opened.splice(0)) runs.endAll()
})

/** A module whose Codex takes `modes`, starting fake processes and keeping their arguments. */
function machine(modes: string[] = ALL_MODES) {
  const project = dir()
  const ptys: FakePty[] = []
  const logged: string[] = []
  const held: Recorded[] = []
  const able: Able = { ok: true, missing: null, tells: false, lists: true, names: false, configures: true, plugins: false, backgrounds: false, reads: true, modes }
  const program: Program = {
    ...PROGRAM,
    find: () => ({ file: '/fake/bin/codex', looked: ['/fake/bin'], usual: [] }),
    supports: async () => able,
    active: async () => ({ known: true, active: [] }),
    settled: async (_projectPath, id) => (held.some((one) => one.id === id) ? id : null),
    topOf: async (_projectPath, id) => (held.some((one) => one.id === id) ? { id } : null),
    sessions: async () => held,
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
    log: (line) => logged.push(line),
    screen: headless,
    spawn: (_file, args) => {
      const pty = new FakePty(args)
      ptys.push(pty)
      return pty
    },
  })
  opened.push(runs)
  return {
    project,
    logged,
    /** A conversation Kehikot starts for a space (`agent.tasks`'s `start`): the arguments it was started with. */
    task: async (prepare = false) => {
      await runs.startTask(project, PLACE, 'Do the part.', { ms: 0, every: 1 }, undefined, 'Part', undefined, prepare)
      return ptys.at(-1)!.args
    },
    /** A conversation the person opens, new or recorded. */
    person: async (session: string | null = null) => {
      const viewer: Viewer = { output() {}, say() {}, close() {} }
      if (session) held.push({ id: session, label: '', lastActive: 1, next: [] } as unknown as Recorded)
      await runs.open({ what: 'session', projectPath: project, place: PLACE, session, cols: 80, rows: 24 }, viewer)
      return ptys.at(-1)!.args
    },
  }
}

const modeOf = (args: readonly string[]) => {
  if (args.includes('--approve-for-me')) return 'auto'
  const at = args.indexOf('--sandbox')
  return at >= 0 ? args[at + 1]! : null
}

describe('the setting', () => {
  test('the person’s choice of the modes offered, auto by default, never anything that leaves the sandbox', () => {
    const field = SETTINGS.find((one) => one.key === 'spaceRunMode')!
    expect(field).toMatchObject({ label: 'Permission mode for runs that spaces start', type: 'choice', default: 'auto', scope: 'project', personOnly: true })
    expect(field.choices!.map((one) => one.value)).toEqual([SPACE_RUN_YOURS, 'auto', 'never'])
    expect(field.description).toMatch(/never for ones you open/)
    expect(JSON.stringify(field)).not.toMatch(/bypass|yolo|danger/i)
  })

  test('round trip: auto with no file, then what the person chose; anything else is refused, and read as the default from a file', () => {
    const project = dir()
    expect(readSettings(project).spaceRunMode).toBe('auto')
    expect(writeSettings(project, { spaceRunMode: 'never' }).ok).toBe(true)
    expect(readSettings(project).spaceRunMode).toBe('never')
    expect(writeSettings(project, { spaceRunMode: SPACE_RUN_YOURS }).ok).toBe(true)
    expect(readSettings(project).spaceRunMode).toBe(SPACE_RUN_YOURS)
    expect(settingIssue('spaceRunMode', 'auto')).toBeNull()
    for (const bad of ['yolo', 'dangerously-bypass-approvals-and-sandbox', 'danger-full-access']) expect(settingIssue('spaceRunMode', bad)).not.toBeNull()
    writeSettings(project, { spaceRunMode: 'yolo' })
    expect(readSettings(project).spaceRunMode).toBe('auto')
  })
})

describe('the modes a copy takes', () => {
  test('read off its help: auto-review from `--approve-for-me`, never asking from the workspace-write sandbox', async () => {
    expect((await PROGRAM.supports(STAND_IN)).modes).toEqual(['auto', 'never'])
    expect(spaceRunModes('  -s, --sandbox <SANDBOX_MODE>\n  [possible values: read-only, workspace-write]\n')).toEqual(['never'])
    expect(spaceRunModes('Usage: codex [OPTIONS]')).toEqual([])
  })

  test('the flags for a mode the copy takes; nothing for one it does not, for the person’s own, or for one not offered', () => {
    const able = { modes: ALL_MODES }
    expect(spaceRunFlags('auto', able)).toEqual(['--approve-for-me'])
    expect(spaceRunFlags('never', able)).toEqual(['--sandbox', 'workspace-write', '-c', 'approval_policy="never"'])
    expect(spaceRunFlags('auto', { modes: ['never'] })).toEqual([])
    expect(spaceRunFlags(SPACE_RUN_YOURS, able)).toEqual([])
    expect(spaceRunFlags('yolo', { modes: ['yolo'] })).toEqual([])
    expect(spaceRunFlags('toString', able)).toEqual([])
  })
})

describe('which runs get it', () => {
  test('a run started for a space gets auto-review by default, and never a flag that leaves the sandbox', async () => {
    const m = machine()
    const args = await m.task()
    expect(modeOf(args)).toBe('auto')
    expect(args.join(' ')).not.toMatch(/dangerously|yolo|danger-full-access/)
  })

  test('the person’s choice is what is passed: never asking, or nothing for their own config; and it leaves the project’s approvals out', async () => {
    const m = machine()
    writeSettings(m.project, { spaceRunMode: 'never', approvals: 'on-request' })
    const never = await m.task()
    expect(modeOf(never)).toBe('workspace-write')
    expect(never.filter((one) => one.startsWith('approval_policy='))).toEqual(['approval_policy="never"'])
    writeSettings(m.project, { spaceRunMode: SPACE_RUN_YOURS })
    const yours = await m.task()
    expect(modeOf(yours)).toBeNull()
    /* With no mode of its own, the project's approvals are as ever. */
    expect(yours.filter((one) => one.startsWith('approval_policy='))).toEqual(['approval_policy="on-request"'])
  })

  test('a conversation the person opens never gets it', async () => {
    const m = machine()
    const args = await m.person()
    expect(modeOf(args)).toBeNull()
    expect(args).not.toContain('--approve-for-me')
  })

  test('a run that only reads stays held to reading, and gets no mode for spaces', async () => {
    const m = machine()
    const args = await m.task(true)
    expect(args).not.toContain('--approve-for-me')
    expect(args.slice(-READ_ONLY_ARGS.length)).toEqual([...READ_ONLY_ARGS])
    expect(args.filter((one) => one === '--sandbox')).toHaveLength(1)
  })

  test('a copy that does not take the mode runs it in the person’s own config, and says so in the log', async () => {
    const m = machine([])
    const args = await m.task()
    expect(modeOf(args)).toBeNull()
    expect(m.logged.some((line) => line.includes('does not take the permission mode "auto"'))).toBe(true)
  })

  test('a recorded run for a space is resumed in the mode too; one the person started is not', async () => {
    const m = machine()
    born(m.project, PLACE, C, null, { task: true })
    expect(startedForSpace(m.project, C)).toBe(true)
    expect(modeOf(await m.person(C))).toBe('auto')
    const mine = '77777777-7777-4777-8777-777777777777'
    born(m.project, PLACE, mine, null, {})
    expect(startedForSpace(m.project, mine)).toBe(false)
    expect(modeOf(await m.person(mine))).toBeNull()
  })
})

describe('the record', () => {
  test('keeps that a conversation was started for a space, through a move to a new id', () => {
    const project = dir()
    born(project, PLACE, C, null, { task: true })
    const next = '88888888-8888-4888-8888-888888888888'
    follow(project, C, next)
    expect(startedForSpace(project, next)).toBe(true)
    const read = readPlaces(project)
    expect(read.ok && read.value.sessions[next]?.task).toBe(true)
  })
})
