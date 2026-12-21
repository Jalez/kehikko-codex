import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { runnable, toolDirs, installPath, codexHome, BINARY, find, supports, READ_ONLY_ARGS, spaceRunFlags, environment } from './programDiscovery.ts'
import { type Install, type HookEvent, type State, type HookGroup, type Running, type Active, type Program } from './programTypes.ts'
import { folderOfRecord, SESSION_ID, settled, topOf, sessions } from './programSessions.ts'
export { type Found, type Able, type Backgrounded, type Active, type ActiveStatus, type Running, type State, STATES, type Recorded, type Install, type HookGroup, type Program, type HookEvent } from './programTypes.ts'
export { home, codexHome, nativeOf, npmPrefix, READ_ONLY_ARGS, SPACE_RUN_ARGS, spaceRunModes, spaceRunFlags } from './programDiscovery.ts'
export { sessionsRoot, rollouts, recordFile, LABEL_CHARS, type Meta, metaOf, lineageOf, topOf, promptsOf, firstPrompt, folderOfRecord, headOf, learnSession, learnedSession } from './programSessions.ts'

/** A conversation an id leads to: the agent kit's (`kehikot-agent-kit/serve/top`). */
export type { Top } from 'kehikot-agent-kit/serve/top'

/** A place's name: one line, no control characters, never starting with a dash, short (the agent kit's). */
export { sessionName } from 'kehikot-agent-kit/serve/names'

/* ------------------------------------------------------------------------ *
 * How it is installed
 * ------------------------------------------------------------------------ */

/**
 * How the Codex CLI is installed, from the vendor's own page.
 *
 *   Source: https://developers.openai.com/codex/cli — "npm i -g @openai/codex" (or
 *   `brew install --cask codex`). Read 2026-10-26.
 *
 * Never `npm install -g` as it is on that page: with Node from the official installer npm's global
 * prefix is `/usr/local`, owned by root, and the install fails with EACCES. Nothing here asks for
 * admin rights, uses `sudo` or changes npm's configuration (`installFor`).
 *
 * It is DATA. Nothing in this file runs it: `live.ts` does, in a pty the person is looking at, and
 * only after a press in the page. Signing in is Codex's own first screen afterwards.
 */
const SOURCE = 'https://developers.openai.com/codex/cli'
const CHECKED = '2026-10-26'

/** Whether Homebrew is here: `brew` on PATH, or in either of Homebrew's usual prefixes. */
export function hasBrew(env: NodeJS.ProcessEnv = process.env): boolean {
  for (const dir of (env.PATH ?? '').split(delimiter).filter(Boolean)) if (runnable(join(dir, 'brew'))) return true
  return toolDirs(env).some((dir) => runnable(join(dir, 'brew')))
}

/** Homebrew's own cask, which needs no admin rights. */
const BREW_LINE = 'brew install --cask codex'
/** npm into the home folder, where Claude Code already lives: needs no admin rights and changes no npm setting. */
const HOME_LINE = 'npm install -g --prefix ~/.local @openai/codex'

/**
 * The install command, the first that applies, none of which asks for admin rights:
 * Homebrew's cask when Homebrew is here, otherwise npm with a prefix in the home folder.
 * Never `sudo`, and never npm's own configuration.
 */
export function installFor(env: NodeJS.ProcessEnv = process.env): Install {
  return hasBrew(env)
    ? { line: BREW_LINE, lands: 'Homebrew’s bin folder', source: SOURCE, checked: CHECKED }
    : { line: HOME_LINE, lands: '~/.local/bin', source: SOURCE, checked: CHECKED }
}

/** The install command, or the stand-in a test names (`KEHIKOT_CODEX_INSTALL_LINE`, from the environment of whoever started this server). */
function install(env: NodeJS.ProcessEnv = process.env): Install {
  const said = env.KEHIKOT_CODEX_INSTALL_LINE
  const chosen = installFor(env)
  return said ? { ...chosen, line: said } : chosen
}

function installEnvironment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...env, PATH: installPath(env) }
}

/* eslint-disable-next-line no-control-regex */
const ESCAPES = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g

/** Terminal output as plain text. */
export function plain(output: string): string {
  return output.replace(ESCAPES, '').replace(/\r/g, '')
}

/** Whether npm failed for lack of permission to write where it was asked to. */
export function deniedWrite(output: string): boolean {
  return /\bEACCES\b|permission denied/i.test(plain(output))
}

/** The folder npm said it could not write to (`/usr/local` out of `/usr/local/lib/node_modules/@openai`), when it said. */
function deniedFolder(output: string): string | null {
  const said = plain(output).match(/'(\/[^'\n]*?)\/lib\/node_modules\b[^'\n]*'/) ?? plain(output).match(/'(\/[^'\n]+)'/)
  return said ? said[1]! : null
}

/**
 * What the person is told when the installer ended and no binary was found: plain words and the
 * next step, never npm's stack. The whole output stays in the terminal ("See the log").
 */
function explain(output: string, exitCode: number, ran: string, env: NodeJS.ProcessEnv = process.env): string {
  const text = plain(output)
  if (exitCode === 0) return 'The installer finished, but Codex was not found afterwards. See the log.'
  if (deniedWrite(text)) {
    const instead = installFor(env).line
    const where = deniedFolder(text)
    if (instead === ran) return `The installer can't write${where ? ` to ${where}` : ' where it was asked to'}. Check that the folder is yours, or install Codex another way: ${SOURCE}`
    return `npm can't write to ${where ?? 'its global folder'} without admin rights. Install into your home folder instead: ${instead}`
  }
  if (exitCode === 127 || /(npm|brew): (command )?not found/i.test(text)) {
    return ran.startsWith('brew') ? 'Homebrew was not found. Install Codex with npm or from the Codex app instead.' : `npm was not found. Install Node.js or Homebrew (https://brew.sh), then try again. Or run ${installFor(env).line} once one is there.`
  }
  return `The installer exited with ${exitCode}. See the log, or run ${ran} in a terminal.`
}

export const HOOK_KEYS: Record<HookEvent, string> = {
  SessionStart: 'session_start',
  UserPromptSubmit: 'user_prompt_submit',
  PreToolUse: 'pre_tool_use',
  PermissionRequest: 'permission_request',
  PostToolUse: 'post_tool_use',
  Stop: 'stop',
  Interrupt: 'interrupt',
  PreCompact: 'pre_compact',
  PostCompact: 'post_compact',
  SubagentStart: 'subagent_start',
  SubagentStop: 'subagent_stop',
}

/**
 * What each report means. `AskUser` is this module's own name for `PreToolUse` of Codex's
 * question tool (`request_user_input`), which puts a question on screen and waits. A question
 * asked in prose is a turn that ended, `finished` like any other. An interrupt is a turn that is
 * over: the session is back at its prompt. Nothing is reported when a question is answered; a
 * person typing into a session that was waiting for them is that answer (live.ts).
 */
const SIGNALS: Record<string, State> = {
  UserPromptSubmit: 'working',
  PostToolUse: 'working',
  PermissionRequest: 'needs-you',
  AskUser: 'needs-you',
  Stop: 'finished',
  Interrupt: 'finished',
}

/** The events `tell.sh` is run at, each under its event, and the word it says. */
export const TELLS: readonly { event: HookEvent; matcher?: string; says: string }[] = [
  { event: 'SessionStart', says: 'SessionStart' },
  { event: 'UserPromptSubmit', says: 'UserPromptSubmit' },
  { event: 'PostToolUse', says: 'PostToolUse' },
  { event: 'PermissionRequest', says: 'PermissionRequest' },
  { event: 'PreToolUse', matcher: '^request_user_input', says: 'AskUser' },
  { event: 'Stop', says: 'Stop' },
  { event: 'Interrupt', says: 'Interrupt' },
  /* A subagent's thread started or finished (research.ts): codex-rs hands its hooks `agent_id` (the
     child thread) and `agent_type` (its role). Its turns run SubagentStop, never Stop. */
  { event: 'SubagentStart', says: 'SubagentStart' },
  { event: 'SubagentStop', says: 'SubagentStop' },
]

/** A TOML string: JSON's spelling is TOML's basic string for everything this module writes. */
const tomlString = (text: string): string => JSON.stringify(text)

/** JSON with every object's keys sorted, as serde_json writes a value it has sorted (`version_for_toml`). */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, one]) => one !== undefined)
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, one]) => `${JSON.stringify(key)}:${canonical(one)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/**
 * The hash Codex 0.164.0 trusts one hook handler by (`hook_hash` in codex-rs/hooks): the sha256 of
 * the sorted JSON of `{ event_name, matcher?, hooks: [handler] }`, the handler as Codex normalises
 * it — `type`, `command`, its `timeout` in seconds and `async: false`. Measured: the hash Codex
 * itself wrote when a hook was trusted in its `/hooks` screen is this one.
 */
export function hookHash(event: HookEvent, matcher: string | undefined, command: string, timeout: number): string {
  const identity = { event_name: HOOK_KEYS[event], ...(matcher !== undefined ? { matcher } : {}), hooks: [{ type: 'command', command, timeout, async: false }] }
  return `sha256:${createHash('sha256').update(canonical(identity)).digest('hex')}`
}

/**
 * The `-c` arguments that give one Codex process these hooks, and trust exactly these.
 *
 *  - `hooks.<Event>=[…]` is Codex's own inline hook table, in the session-flags layer: it adds to
 *    the person's hooks and replaces none (Codex runs every source's hooks).
 *  - `hooks.state={ "/<session-flags>/config.toml:<event>:<group>:<handler>" = { trusted_hash } }`
 *    trusts each of them by its hash, for this process only. Without it Codex asks the person to
 *    review "N hooks" before the session starts. Nothing is written to `config.toml`, and the
 *    person's own untrusted hooks stay untrusted: `--dangerously-bypass-hook-trust`, which would
 *    run those too, is never passed. (A dotted `-c hooks.state."…".trusted_hash=` does not work:
 *    the key holds dots, so the whole table is given as one inline value.)
 *
 * Interrupt hooks may take at most three seconds (Codex caps them).
 */
function hookArgs(groups: readonly HookGroup[]): string[] {
  const byEvent = new Map<HookEvent, HookGroup[]>()
  for (const group of groups) {
    if (!group.commands.length) continue
    byEvent.set(group.event, [...(byEvent.get(group.event) ?? []), group])
  }
  const args: string[] = []
  const state: string[] = []
  for (const [event, list] of byEvent) {
    const tables = list.map((group, at) => {
      const handlers = group.commands.map((one, index) => {
        const timeout = event === 'Interrupt' ? Math.min(3, Math.max(1, one.timeout)) : Math.max(1, one.timeout)
        state.push(`${tomlString(`/<session-flags>/config.toml:${HOOK_KEYS[event]}:${at}:${index}`)}={trusted_hash=${tomlString(hookHash(event, group.matcher, one.command, timeout))}}`)
        return `{type="command",command=${tomlString(one.command)},timeout=${timeout}}`
      })
      return `{${group.matcher !== undefined ? `matcher=${tomlString(group.matcher)},` : ''}hooks=[${handlers.join(',')}]}`
    })
    args.push('-c', `hooks.${event}=[${tables.join(',')}]`)
  }
  if (state.length) args.push('-c', `hooks.state={${state.join(',')}}`)
  return args
}

/* ------------------------------------------------------------------------ *
 * Which process holds which conversation
 * ------------------------------------------------------------------------ */

const LOCK = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.lock$/

/** `lsof -F pn` output: the pid of each process and the files it has open, as `p<pid>` and `n<path>` lines. */
export function readLsof(text: string): Map<string, number> {
  const out = new Map<string, number>()
  let pid: number | null = null
  for (const raw of text.split('\n')) {
    if (raw.startsWith('p')) {
      const n = Number(raw.slice(1))
      pid = Number.isSafeInteger(n) && n > 1 ? n : null
    } else if (raw.startsWith('n') && pid !== null) {
      const id = LOCK.exec(raw.slice(1).split('/').pop() ?? '')?.[1]
      if (id && !out.has(id)) out.set(id, pid)
    }
  }
  return out
}

/**
 * The processes `lsof` looks in: those whose name says Codex (`codex`, `Codex`, `codex-aarch64-apple-darwin`, …),
 * any case, and the names `KEHIKOT_CODEX_HOLDERS` adds (comma-separated; the tests add `bun`, which runs the
 * stand-in). Measured on this Mac: lsof given only the lock files reads every process's open files, 210 ms a
 * call; held to these, 20 ms, with the same answer. A name is at most 15 characters, all lsof compares.
 */
export function holders(env: NodeJS.ProcessEnv = process.env): string[] {
  const more = (env.KEHIKOT_CODEX_HOLDERS ?? '').split(',').map((one) => one.trim()).filter((one) => /^[\w.-]{1,15}$/.test(one))
  return ['/codex/i', ...new Set(more)]
}

/** The lsof this machine has, by its full path, so that nothing a project puts on PATH is run in its place. */
const LSOF = ['/usr/sbin/lsof', '/usr/bin/lsof']

/**
 * Every conversation a Codex process holds now, in any folder: one per lock file some process has
 * open. `lsof` reads; nothing is started. A lock file nobody holds is left over from a process that
 * ended and is not a conversation running. A failure is `failed`, never an empty list.
 */
async function active(_file: string, env: NodeJS.ProcessEnv = process.env): Promise<Running> {
  const dir = join(codexHome(env), 'thread-writer-locks')
  let names: string[]
  try {
    names = (await readdir(dir)).filter((one) => LOCK.test(one))
  } catch (error) {
    return (error as { code?: string }).code === 'ENOENT' ? { known: true, active: [] } : { known: false, why: 'failed' }
  }
  if (names.length === 0) return { known: true, active: [] }
  const lsof = LSOF.find(runnable)
  if (!lsof) return { known: false, why: 'failed' }
  const text = await new Promise<string | null>((done) => {
    execFile(lsof, ['-a', ...holders(env).flatMap((one) => ['-c', one]), '-w', '-F', 'pn', '--', ...names.slice(0, 256).map((one) => join(dir, one))], { timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
      /* lsof exits 1 when some of the files are open by nobody: what it printed is still the answer. */
      if (!error) return done(String(stdout ?? ''))
      return done((error as { code?: unknown }).code === 1 ? String(stdout ?? '') : null)
    })
  })
  if (text === null) return { known: false, why: 'failed' }
  const out: Active[] = []
  for (const [session, pid] of readLsof(text)) {
    out.push({ session, kind: 'interactive', called: 'a Codex process', handle: null, pid, cwd: (await folderOfRecord(session, env)) ?? '', startedAt: null, name: '', state: null, status: null })
  }
  return { known: true, active: out }
}

/* ------------------------------------------------------------------------ *
 * The arguments
 * ------------------------------------------------------------------------ */

/**
 * A new session: no arguments of its own — Codex chooses the id. Everything per run (`-c`) is
 * added by whoever starts it.
 *
 * ## Why not in the background
 *
 * Codex 0.164.0 can run conversations on a shared local daemon (`codex app-server daemon`), but
 * any `-c` on the command line puts the session in "embedded mode" instead (measured: "Running
 * without the shared background server: command-line configuration overrides … requires embedded
 * mode"). A session's hooks and doors are per-run overrides, so a session started here is a child
 * of this module's process and ends with it; the next open of its place resumes it by id.
 */
const fresh = (_id?: string, _name?: string, said?: string): string[] => (said && said.trim() ? [promptArg(said)] : [])

/**
 * A first prompt as the one positional argument `codex [PROMPT]` takes (0.164.0's help: "Optional
 * user prompt to start the session"). One that starts with a dash would be read as an option, so it
 * is led by a word instead: a prompt is never a flag.
 */
export function promptArg(said: string): string {
  const text = said.trim()
  return text.startsWith('-') ? `Task: ${text}` : text
}

/** A recorded session, with a sentence of this module's own as its first prompt when there is one. */
const resume = (id: string, _name?: string, said?: string): string[] => {
  if (!SESSION_ID.test(id)) throw new Error('that is not a session id')
  return ['resume', id, ...(said && !said.startsWith('-') ? [said] : [])]
}

export const PROGRAM: Program = {
  name: 'Codex',
  binary: BINARY,
  find,
  supports,
  readOnly: () => [...READ_ONLY_ARGS],
  permits: spaceRunFlags,
  newId: () => randomUUID(),
  isId: (id) => SESSION_ID.test(id),
  fresh,
  resume,
  settled,
  topOf: (_projectPath, id) => topOf(id),
  sessions,
  install,
  installEnvironment,
  explain,
  environment,
  hookArgs,
  signal: (event) => (Object.hasOwn(SIGNALS, event) ? SIGNALS[event]! : null),
  active,
}
