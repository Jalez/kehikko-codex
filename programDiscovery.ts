import { capabilityCache, helpProbe, machinePath, runnable, sessionEnvironment, npmDiscovery, packagePaths } from 'kehikot-agent-kit/record/program-discovery'
import { execFile, execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { type Able } from './programTypes.ts'

/* ------------------------------------------------------------------------ *
 * Codex
 * ------------------------------------------------------------------------ */

export const BINARY = 'codex'

/** The home folder as the environment names it, which is what the program itself goes by. */
export function home(env: NodeJS.ProcessEnv = process.env): string {
  return env.HOME || homedir()
}

/**
 * Where Codex keeps what it knows: `~/.codex`, or wherever `CODEX_HOME` says — the variable the
 * program itself honours, which is also how a test points this at a scratch folder. Read, never
 * written: the conversations (`sessions/`), their lock files, and nothing else.
 */
export function codexHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.CODEX_HOME || join(home(env), '.codex')
}

/**
 * The places an install usually lands that a thin PATH leaves out: npm's and Homebrew's global
 * bins, Bun's, and the CLI the Codex desktop app carries inside itself.
 */
function usualDirs(env: NodeJS.ProcessEnv): string[] {
  const at = home(env)
  return [
    join(at, '.local', 'bin'),
    onThisMachine(env, '/opt/homebrew/bin'),
    onThisMachine(env, '/usr/local/bin'),
    join(at, '.npm-global', 'bin'),
    join(at, '.bun', 'bin'),
    onThisMachine(env, '/Applications/Codex.app/Contents/Resources'),
    join(at, 'Applications', 'Codex.app', 'Contents', 'Resources'),
  ]
}

/**
 * A place outside the home folder (Homebrew's prefixes, /Applications). `KEHIKOT_CODEX_ROOT` puts
 * them under a folder of its own, so a test looks in places that are empty rather than in this
 * machine's real Homebrew or Codex.app (the home folder is already the test's own). Unset, as it is
 * in the app, they are the real places.
 */
function onThisMachine(env: NodeJS.ProcessEnv, path: string): string {
  const root = env.KEHIKOT_CODEX_ROOT ?? process.env.KEHIKOT_CODEX_ROOT
  return machinePath(root, path)
}

/** PATH with the usual places added after it, so `npm` and `brew` are found under the desktop app's thin one. */
export const { installPath, toolDirs } = packagePaths('KEHIKOT_CODEX_TOOL_DIRS', onThisMachine)

export { runnable }

/** The Rust binary an npm install of `@openai/codex` carries for this machine (the triples of `codex.js`). */
const TRIPLES: Record<string, string> = {
  'darwin-arm64': 'aarch64-apple-darwin',
  'darwin-x64': 'x86_64-apple-darwin',
  'linux-arm64': 'aarch64-unknown-linux-musl',
  'linux-x64': 'x86_64-unknown-linux-musl',
}

/**
 * The native binary behind an npm launcher, when `file` is one.
 *
 * npm installs `codex` as a link to `@openai/codex/bin/codex.js`, a Node script (`#!/usr/bin/env
 * node`) that only finds and runs the Rust binary in `@openai/codex-<platform>`. Under the
 * desktop app's thin PATH there may be no `node` to run it with, so the binary is run directly:
 * the same program, without the hop. Anything else is returned as it was.
 */
export function nativeOf(file: string): string {
  let real = file
  try {
    real = realpathSync(file)
  } catch {
    return file
  }
  if (!real.endsWith(join('@openai', 'codex', 'bin', 'codex.js'))) return file
  const key = `${process.platform}-${process.arch}`
  const triple = TRIPLES[key]
  if (!triple) return file
  const pkg = dirname(dirname(real))
  for (const base of [join(pkg, 'node_modules'), dirname(dirname(pkg))]) {
    const candidate = join(base, '@openai', `codex-${key}`, 'vendor', triple, 'bin', BINARY)
    if (runnable(candidate)) return candidate
  }
  return file
}

/** npm's global prefix as `npm prefix -g` says it, asked at most every few seconds; null when npm cannot say. */
export const { npmPrefix, find } = npmDiscovery(
  BINARY, usualDirs, nativeOf, home, installPath,
  (args, options) => execFileSync('npm', args, options), () => process.env,
)

/**
 * The command a resumed session needs, and the option every per-run setting rides on. Checked
 * against 0.164.0's `codex --help`, not written from memory:
 *
 *     resume   Resume a previous interactive session (picker by default; use --last to continue the most recent)
 *     -c, --config <key=value>   Override a configuration value that would otherwise be loaded from `~/.codex/config.toml`. …
 */
const NEEDS: readonly { said: string; test: RegExp }[] = [
  { said: 'resume', test: /^\s*resume\b/m },
  { said: '--config', test: /--config\b/ },
]

/**
 * Whether its hooks run: `codex features list` prints one line per feature, `hooks  stable  true`
 * on 0.164.0. A copy that cannot say, or says they are off, is started without them and its
 * sessions have no state.
 */
const HOOKS_ON = /^hooks\s+.*\btrue\s*$/m

/**
 * Protocol 2.126.0: how a conversation that only reads is run, on every start and resume. Codex's own sandbox, read-only:
 * every command it runs, and every patch it applies, may read the disk and write nothing; approvals `never`, so nothing
 * is put to the person to widen it and a refused write is returned to the model as a failure. Last on the line, over the
 * project's own approvals setting. Its MCP tools are held by Kehikot's doors (only tools that read are listed to it).
 * From the help:
 *
 *     -s, --sandbox <SANDBOX_MODE>   Select the sandbox policy to use when executing model-generated shell commands
 *                                    [possible values: read-only, workspace-write, danger-full-access]
 */
const READS = /--sandbox\b/
export const READ_ONLY_ARGS = ['--sandbox', 'read-only', '-c', 'approval_policy="never"'] as const

/**
 * "Permission mode for runs that spaces start" (settings.ts, `spaceRunMode`): the flags a conversation Kehikot starts
 * for a space is run with, at every start and resume, so that it never waits on an approval question nobody sees.
 * Never `--dangerously-bypass-approvals-and-sandbox` (`--yolo`), never `danger-full-access`. From 0.166.0's help:
 *
 *     --approve-for-me
 *         Route approval requests through automatic review using the workspace-write sandbox
 *     -s, --sandbox <SANDBOX_MODE>
 *         [possible values: read-only, workspace-write, danger-full-access]
 *
 * `auto` is Codex's auto-review: the workspace-write sandbox, and a reviewer agent approves or refuses what would
 * have asked the person. `never` is the workspace-write sandbox with approvals `never`: a command that needs more
 * fails and the model is told.
 */
export const SPACE_RUN_ARGS: Readonly<Record<string, readonly string[]>> = {
  auto: ['--approve-for-me'],
  never: ['--sandbox', 'workspace-write', '-c', 'approval_policy="never"'],
}

/** The modes of `SPACE_RUN_ARGS` a copy's help shows it takes. */
export function spaceRunModes(help: string): string[] {
  const modes: string[] = []
  if (/--approve-for-me\b/.test(help)) modes.push('auto')
  if (READS.test(help) && /\bworkspace-write\b/.test(help)) modes.push('never')
  return modes
}

/** The flags for `mode`: nothing for the person's own default, for a mode not offered, or one this copy does not take. */
export function spaceRunFlags(mode: string, able: Pick<Able, 'modes'>): string[] {
  if (!Object.hasOwn(SPACE_RUN_ARGS, mode) || !able.modes?.includes(mode)) return []
  return [...SPACE_RUN_ARGS[mode]!]
}

/**
 * Hook trust as a per-run setting: Codex 0.164.0 runs a hook from a non-managed source only when
 * `hooks.state."<key>".trusted_hash` matches its hash, and reads that state from the session's own
 * `-c` layer as well as the person's `config.toml` (`hook_states_from_stack`). A copy whose help
 * does not mention hook trust predates that and is not given hooks.
 */
const TRUSTS = /hook[- ]trust/i

const capabilities = capabilityCache<Able>()

/**
 * What the program prints for a command that only answers, read through a real pipe, whole (the
 * Claude module found Claude Code's help cut short when read directly; a pipe costs nothing).
 * Standard input closed; `''` for anything that went wrong.
 */
const answered = helpProbe((args, options, done) => execFile('/bin/sh', args, options, done), false)

/**
 * Whether this copy has what is used, asked once per binary per build. A copy whose help cannot be
 * read at all is NOT called too old: nothing was learned, and nothing extra is passed either.
 */
export async function supports(file: string): Promise<Able> {
  const { known, remember } = capabilities(file)
  if (known) return known
  const help = await answered(file, ['--help'], environment())
  let said: Able
  if (!help) said = { ok: true, missing: null, tells: false, lists: false, names: false, configures: false, plugins: false, backgrounds: false, reads: false, modes: [] }
  else {
    const missing = NEEDS.find((one) => !one.test.test(help))?.said ?? null
    const configures = /--config\b/.test(help)
    const features = configures && TRUSTS.test(help) ? await answered(file, ['features', 'list'], environment()) : ''
    const tells = configures && HOOKS_ON.test(features)
    said = { ok: missing === null, missing, tells, lists: true, names: false, configures, plugins: tells, backgrounds: false, reads: READS.test(help), modes: spaceRunModes(help) }
  }
  remember(said)
  return said
}

/**
 * The variables a Codex process exports to the commands it runs. A module started from inside one
 * would hand them on, and the session opened here would believe it was sandboxed, or a tool call
 * of another conversation.
 */
const NESTED = [
  'CODEX_THREAD_ID',
  'CODEX_SESSION_ID',
  'CODEX_TOOL_CALL_ID',
  'CODEX_SANDBOX',
  'CODEX_SANDBOX_NETWORK_DISABLED',
  'CODEX_NETWORK_PROXY_ACTIVE',
  'CODEX_NON_INTERACTIVE',
  'CODEX_STARTING_DIFF',
]

/**
 * A session's environment: the person's (`personEnv`, without the host's own `bun` this module was
 * started with first on its PATH and `BUN_BE_BUN`), without the variables of a Codex it was started
 * inside. A session given the host's `bun` (or Bun's `node` shim) without `BUN_BE_BUN` boots the
 * host on every `bun` or `node` it calls.
 */
export function environment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return sessionEnvironment(env, NESTED)
}
