import { type Top } from 'kehikot-agent-kit/serve/top'

/**
 * The contract for one agent. program.ts assembles the implementation from
 * programDiscovery.ts (finding and checking the CLI) and programSessions.ts
 * (reading its conversations), and supplies launch and installation details.
 *
 * What a program has to answer, and it is the whole list:
 *
 *  1. **Where is the binary?** (`find`) The desktop app starts modules with a thin PATH.
 *  2. **Can this copy do what is asked of it?** (`supports`)
 *  3. **How is a new session started, and how is one resumed?** (`fresh`, `resume`) As argv.
 *  4. **Does a session exist yet, and under which id?** (`settled`) Codex chooses a new
 *     session's id itself and writes nothing for it until the person first says something; the
 *     session's own hooks then name it (`learnSession`).
 *  5. **Which sessions does it hold for a folder?** (`sessions`)
 *  6. **How is it installed?** (`install`)
 *  7. **Can it say what it is doing?** (`hookArgs`, `signal`) Codex's own lifecycle hooks.
 *  8. **Is a session already open in another process?** (`active`) Codex holds a lock file per
 *     conversation while a process writes it; who holds it is asked of `lsof`.
 *
 * ## What is never here
 *
 * A prompt of anybody's but the person's: the person types. What this module sends by itself is its
 * own fixed sentence to a conversation a restart cut off mid-turn, when the person opens it again,
 * behind a setting they can turn off (`RESUME_LINE` in live.ts), and the brief of a task Kehikot
 * starts (`startTask`), as the first prompt of the conversation started for it. And no flag that widens
 * what the program may do: nothing about the sandbox, approvals, the model or features. A session
 * opened here has exactly the permissions `codex` would have in any terminal in that folder. The one
 * exception is the person's: a conversation Kehikot starts for a space runs in the mode they chose for
 * those ("Permission mode for runs that spaces start", `SPACE_RUN_ARGS`), still in the workspace-write
 * sandbox, never `--dangerously-bypass-approvals-and-sandbox`; one the person opens never gets it.
 *
 * ## Every command line this module ever runs, and it is the whole list
 *
 *     codex --help                                     once per binary: which flags and commands it has
 *     codex features list                              once per binary: whether its hooks are on
 *     codex [<brief>] [-c <hook>…] [-c <door>…] [--add-dir <folder>…]        a new session
 *     codex resume <uuid> [<line>] [-c <hook>…] [-c <door>…] [--add-dir <folder>…]   a session nothing else holds
 *     lsof -a -c /codex/i -F pn <lock files>           which Codex process holds which conversation: reads
 *
 * `-c` is Codex's own per-run override of its configuration (`config.toml` is never written):
 * `hooks.<Event>` are this module's hooks, `hooks.state` the trust of exactly those hooks, and
 * `mcp_servers.<name>` the Kehikot doors of the place. Measured on 0.164.0 with a scratch
 * `CODEX_HOME` and a stand-in for the model API.
 *
 * A start or resume of a conversation that only reads also carries `--sandbox read-only -c approval_policy="never"`
 * (`READ_ONLY_ARGS`), last; one of a conversation Kehikot started for a space, the person's mode for those
 * (`SPACE_RUN_ARGS`: `--approve-for-me`, or `--sandbox workspace-write -c approval_policy="never"`), unless they
 * left it to their own config.
 *
 * `--add-dir <folder>` ("Additional directories that should be writable alongside the primary
 * workspace", 0.166.0's `--help`) is each of the project's "Other folders sessions may work in"
 * (folders.ts): the person's own list, never anything else.
 */

export interface Found {
  /** The binary, absolute, or null when no candidate is an executable file. */
  file: string | null
  /** Every directory looked in, in the order it was looked in. */
  looked: string[]
  /** The ones among them that are not from PATH: the usual places an install lands. */
  usual: string[]
}

export interface Able {
  ok: boolean
  /** What this copy lacks, for the sentence on screen. Null when ok, or when nothing could be told. */
  missing: string | null
  /** Whether this copy runs hooks given for one process (`-c hooks.*`, trusted per run): how a session says what it is doing. */
  tells: boolean
  /** Whether this copy can be asked which process holds a conversation (its lock files). */
  lists: boolean
  /** Whether this copy takes a display name for a session. Codex does not, at start. */
  names?: boolean
  /** Whether this copy takes MCP servers for one process (`-c mcp_servers.*`): how a session is given its place. */
  configures?: boolean
  /** Whether a session can be given this module's skills: they are announced through its hooks, so with `tells`. */
  plugins?: boolean
  /** Whether this copy runs a session in the background that outlives this process. Codex does not with per-run configuration (see `fresh`). */
  backgrounds?: boolean
  /** Whether this copy can be held to reading (`--sandbox read-only`): what a conversation that only reads is run with (`readOnly`, protocol 2.126.0). */
  reads?: boolean
  /** The modes of "Permission mode for runs that spaces start" this copy can take, as its help says (`spaceRunModes`): what `permits` may pass. */
  modes?: string[]
}

/** A session started or woken in the background, or why not. Codex never is: the type stays for the interface. */
export type Backgrounded = { ok: true; handle: string; active: Active } | { ok: false; why: string }

/**
 * One conversation a process holds now, as its lock file says.
 *
 * Codex 0.164.0 keeps `$CODEX_HOME/thread-writer-locks/<session id>.lock` open in the process that
 * writes the conversation (measured: one lock file per running conversation, held by the `codex`
 * process; a second `codex resume <id>` shows "This conversation is open in another app" and
 * offers to retry or fork). Who holds it is asked of `lsof`.
 */
export interface Active {
  session: string
  /** Always `interactive` for Codex: nothing it runs can be attached to. */
  kind: 'background' | 'interactive' | 'other'
  called: string
  /** What `attach` would take. Null: Codex has no attach. */
  handle: string | null
  pid: number | null
  cwd: string
  startedAt: number | null
  name: string
  state?: State | null
  status?: ActiveStatus | null
}

export type ActiveStatus = 'idle' | 'busy' | 'waiting' | 'shell'

export type Running = { known: true; active: Active[] } | { known: false; why: 'too-old' | 'failed' }

/** What a session is doing, as far as its program says. */
export type State = 'working' | 'needs-you' | 'finished'
export const STATES: readonly State[] = ['working', 'needs-you', 'finished']

/** One session as the program's own records describe it. */
export interface Recorded {
  id: string
  /** What the session is called: its first prompt, one line, cut short. `''` when nothing readable was found. */
  label: string
  firstPrompt?: string
  lastPrompt?: string
  prs?: { number: number; url: string }[]
  /** The folder it ran in, as its meta row says. */
  cwd?: string
  /** The git branch it was started on, as its meta row says (Codex writes `git.branch` there). */
  branch?: string
  /** The sessions this conversation was carried on in. Codex resumes a conversation under its own id, so none. */
  next?: string[]
  /** When the record last grew, in milliseconds. */
  lastActive: number
}

export interface Install {
  line: string
  lands: string
  source: string
  checked: string
}

/** One group of hook handlers for one Codex event: every command runs, in order. */
export interface HookGroup {
  event: HookEvent
  /** A regex Codex matches against the tool name (or `source` for SessionStart). Absent: every one. */
  matcher?: string
  commands: { command: string; timeout: number }[]
}

export interface Program {
  name: string
  binary: string
  find(env?: NodeJS.ProcessEnv): Found
  supports(file: string): Promise<Able>
  newId(): string
  isId(id: string): boolean
  /** A new session's arguments; `said`, when given, is its first prompt (`agent.tasks`, protocol 2.88.0). */
  fresh(id: string, name?: string, said?: string): string[]
  resume(id: string, name?: string, line?: string): string[]
  /** Protocol 2.126.0: the flags that hold a run to reading, added to every start and resume of a conversation that only reads. */
  readOnly?(): string[]
  /**
   * The flags that run a conversation Kehikot started for a space in the permission mode the person chose for those
   * (`spaceRunMode`): none for their own default, and none for a mode this copy cannot take (`Able.modes`).
   */
  permits?(mode: string, able: Able): string[]
  settled(projectPath: string, id: string, since: number): Promise<string | null>
  /** The top-level conversation a recorded id belongs to (the kit's sub-agent rule, `topOf`): a sub-agent's thread is resumed through its parent. */
  topOf(projectPath: string, id: string): Promise<Top | null>
  sessions(projectPath: string, also?: readonly string[]): Promise<Recorded[]>
  install(env?: NodeJS.ProcessEnv): Install
  /** The environment the installer runs in: the one given, with the places `npm` and `brew` live added to PATH. */
  installEnvironment(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv
  /** What to tell the person when the installer ended without a binary: plain words and the next step. */
  explain(output: string, exitCode: number, ran: string, env?: NodeJS.ProcessEnv): string
  environment(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv
  /** The `-c` arguments that give one process these hooks, and trust exactly them. */
  hookArgs(groups: readonly HookGroup[]): string[]
  signal(event: string): State | null
  /** Enter right after a backslash is a new line of the prompt and sends nothing. Absent: it sends. */
  escapedEnter?: true
  active(file: string, env?: NodeJS.ProcessEnv): Promise<Running>
}

/* ------------------------------------------------------------------------ *
 * Its hooks: what it says it is doing
 * ------------------------------------------------------------------------ */

/**
 * The Codex events this module hears, and their names in a hook's trust key. Measured on 0.164.0
 * against a stand-in for the model:
 *
 *     the person sends a prompt               SessionStart (first prompt of a conversation), UserPromptSubmit
 *     a tool is about to run                  PreToolUse
 *     an approval question is on screen       PermissionRequest   (at once)
 *     the tool has run                        PostToolUse
 *     the turn is over                        Stop
 *     Esc interrupted the turn                Interrupt           (no Stop)
 *     /compact                                PreCompact, PostCompact, then SessionStart (source compact) at the next prompt
 *     /clear                                  SessionStart (source clear, a NEW session_id) at the next prompt
 */
export type HookEvent = 'SessionStart' | 'UserPromptSubmit' | 'PreToolUse' | 'PermissionRequest' | 'PostToolUse' | 'Stop' | 'Interrupt' | 'PreCompact' | 'PostCompact' | 'SubagentStart' | 'SubagentStop'
