import type * as Shared from 'kehikot-agent-kit/run/program-types'
import type { Found, State } from 'kehikot-agent-kit/run/program-types'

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

export type { Found }

export interface Able extends Shared.Able {
  /** The modes of "Permission mode for runs that spaces start" this copy can take, as its help says (`spaceRunModes`): what `permits` may pass. */
  modes?: string[]
}

/** A session started or woken in the background, or why not. Codex never is: the type stays for the interface. */
export type Backgrounded = Shared.Backgrounded

/**
 * One conversation a process holds now, as its lock file says.
 *
 * Codex 0.164.0 keeps `$CODEX_HOME/thread-writer-locks/<session id>.lock` open in the process that
 * writes the conversation (measured: one lock file per running conversation, held by the `codex`
 * process; a second `codex resume <id>` shows "This conversation is open in another app" and
 * offers to retry or fork). Who holds it is asked of `lsof`.
 */
export type { Active } from 'kehikot-agent-kit/run/program-types'

export type { ActiveStatus } from 'kehikot-agent-kit/run/program-types'

export type { Running } from 'kehikot-agent-kit/run/program-types'

/** What a session is doing, as far as its program says. */
export type { State }
export const STATES: readonly State[] = ['working', 'needs-you', 'finished']

/** One session as the program's own records describe it. */
export interface Recorded extends Shared.Recorded {
  /** The folder it ran in, as its meta row says. */
  cwd?: string
  /** The git branch it was started on, as its meta row says (Codex writes `git.branch` there). */
  branch?: string
}

export type { Install } from 'kehikot-agent-kit/run/program-types'

/** One group of hook handlers for one Codex event: every command runs, in order. */
export type HookGroup = Shared.HookGroup<HookEvent>

export interface Program extends Shared.Program<Able, Recorded> {
  find(env?: NodeJS.ProcessEnv): Found
  /** A new session's arguments; `said`, when given, is its first prompt (`agent.tasks`, protocol 2.88.0). */
  fresh(id: string, name?: string, said?: string): string[]
  resume(id: string, name?: string, line?: string): string[]
  /**
   * The flags that run a conversation Kehikot started for a space in the permission mode the person chose for those
   * (`spaceRunMode`): none for their own default, and none for a mode this copy cannot take (`Able.modes`).
   */
  permits?(mode: string, able: Able): string[]
  /** The environment the installer runs in: the one given, with the places `npm` and `brew` live added to PATH. */
  installEnvironment(env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv
  /** What to tell the person when the installer ended without a binary: plain words and the next step. */
  explain(output: string, exitCode: number, ran: string, env?: NodeJS.ProcessEnv): string
  /** The `-c` arguments that give one process these hooks, and trust exactly them. */
  hookArgs(groups: readonly HookGroup[]): string[]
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
