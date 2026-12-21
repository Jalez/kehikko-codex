import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CLI_TOOLS } from 'kehikot-module-protocol'
import { writeWhenChanged, type TextFiles } from 'kehikot-agent-kit/record/quiet'
import { served } from './skillTemplates.ts'

/** The script a session's context hook runs, copied into its folder (see `context.sh`). */
export const CONTEXT_SCRIPT = join(import.meta.dirname, 'context.sh')

/** The script a session's state hooks run (see `tell.sh`): this module's own copy, which a session reaches by its full path. */
export const TELL_SCRIPT = join(import.meta.dirname, 'tell.sh')

/** Where a session's context hook is in its folder. */
export const contextScriptIn = (dir: string): string => join(dir, 'context.sh')

/** The events a session is told of its place at: its start (any kind), each prompt, each subagent's start (protocol 2.61.0), and between its tool calls (#558). */
export const CONTEXT_EVENTS = ['SessionStart', 'UserPromptSubmit', 'SubagentStart', 'PostToolUse'] as const

/** The script a session's shell commands are held to the placed modules' guards by (see `guard.sh`, guards.ts), copied into its folder. */
export const GUARD_SCRIPT = join(import.meta.dirname, 'guard.sh')

/** Where a session's guard hook is in its folder. */
export const guardScriptIn = (dir: string): string => join(dir, 'guard.sh')

/**
 * The tools the guard hook runs before: every Codex tool the protocol's table says a guard kind holds
 * (`CLI_TOOLS.codex`: its shell tools, which it names `Bash` to a hook, and `apply_patch`, at protocol
 * 2.80.0). A tool the table gains later is hooked on the next protocol pin.
 */
export const GUARD_MATCHER = `^(${Object.keys(CLI_TOOLS.codex).join('|')})$`

/** Where a session's folder keeps what `guard.sh` prints when Kehikot does not answer. */
export const UNGUARDED_FILE = join('kehikot', 'unguarded')

/** How that line is written: to a temporary file and renamed, as a hook may be reading it; not at all when it says the same (`writeWhenChanged`). */
const UNGUARDED_FILES: TextFiles = {
  read: (file) => {
    try {
      return readFileSync(file, 'utf8')
    } catch {
      return null
    }
  },
  write: (file, text) => {
    const temporary = `${file}.${process.pid}.tmp`
    writeFileSync(temporary, text, { mode: 0o600 })
    renameSync(temporary, file)
  },
}

/**
 * Write what `guard.sh` prints when Kehikot does not answer into a session's folder, 0600, beside its
 * token — at its start and again whenever the work queue the host names changes. A folder without
 * its `kehikot/` is not a session's and is left alone. Never throws: false says it was not written.
 */
export function writeUnguarded(dir: string, line: string): boolean {
  try {
    writeWhenChanged(UNGUARDED_FILES, join(dir, UNGUARDED_FILE), line)
    return true
  } catch {
    return false
  }
}

/**
 * How long Codex lets `guard.sh` run, in seconds: it waits up to 20 for Kehikot to come back from a
 * restart before letting a command through unguarded (see guard.sh), and a hook that runs out of
 * time lets the tool run — the very thing the wait is for. Part of the hook's trusted hash.
 */
export const GUARD_TIMEOUT = 30

export function writeContextHook(dir: string, token: string, registration: string, stable: string | null): void {
  writeFileSync(join(dir, 'context.sh'), readFileSync(CONTEXT_SCRIPT), { mode: 0o700 })
  writeFileSync(join(dir, 'guard.sh'), readFileSync(GUARD_SCRIPT), { mode: 0o700 })
  writeFileSync(join(dir, 'kehikot', 'token'), token, { mode: 0o600 })
  writeFileSync(join(dir, 'kehikot', 'origin'), served, { mode: 0o600 })
  writeFileSync(join(dir, 'kehikot', 'registration'), registration, { mode: 0o600 })
  /* Kehikot's stable address for this module (restarted.ts): asked first by the hooks, so a module that came back on another port is found through the host. */
  if (stable) writeFileSync(join(dir, 'kehikot', 'stable'), stable, { mode: 0o600 })
  else rmSync(join(dir, 'kehikot', 'stable'), { force: true })
}
