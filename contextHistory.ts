import { type PromptNeeds } from 'kehikot-agent-kit/record/context-history'
export { type Started, type Told, type Said, SAID_CHANGES, boardToldOf, readTold, writeTold, toldWords } from 'kehikot-agent-kit/record/context-history'
import { researchLine } from 'kehikot-module-protocol'
import { type DoorsAsked, type HostPlace } from './doorConfig.ts'
import { ID } from './manifest.ts'
import { type Program } from './program.ts'
import { kitHolds, kitSkills } from './skills.ts'

/**
 * What a session this module started is told of where it is, without anybody typing anything:
 * its place, and the modules on its kehikko. And the session filed under that place, as
 * `$kehikot-here` would file it.
 *
 * ## How it is told
 *
 * A session started here is given hooks for that one process — `SessionStart`, `UserPromptSubmit`
 * and `SubagentStart` (`-c hooks.*`, see `hookArgs` in program.ts) — that run `context.sh` from its
 * own folder (`sessionKit` in skills.ts), which posts the session's id and its place token
 * to `POST /api/context` and prints what comes back. Codex gives the model what such a hook
 * prints as `hookSpecificOutput.additionalContext`, as a developer message beside the prompt
 * (measured on 0.164.0 with a scratch `CODEX_HOME` and a stand-in for the model). Codex runs a
 * new conversation's SessionStart hook at its first prompt, not when the program opens. Sessions
 * started outside Kehikot do not have these hooks, so none of this reaches them: assigning one is
 * a person's say (`$kehikot-here`).
 *
 *  - **At every start** — a new conversation, one resumed or woken, one cleared or compacted —
 *    the whole of it: the place, one line per module on the kehikko, with its MCP server's
 *    name in this session and its skills, and the skills installed for it, as `$name` entries (`skillsText`).
 *  - **At a prompt**, only what changed since the session was last told: modules put on the
 *    kehikko or taken off it, or the conversation moved to another place by the person. Nothing
 *    when nothing changed. What it was told is kept beside its doors (`toldFile`), so a restart of
 *    this module does not tell it twice.
 *
 * The modules are the host's to say (`modules` in its answer to `POST /host/place`, asked again
 * with the session's own token each time). A host too old to list them, or one that does not
 * answer, gets the place said and the modules left to `read_canvas`. What a module calls itself
 * and its one line are its own words: quoted, one line each, and said to be text.
 *
 * ## The filing
 *
 * A conversation this module started is filed under the place it was started at as soon as it is
 * a conversation — Codex holds a record of it — exactly as `$kehikot-here` files one: it
 * belongs there, and is that kehikko's own when the kehikko had none (`born`). `settle` in
 * live.ts does this while this process holds the run; the hook does it whatever happened to the
 * run in between (this module restarted, the view closed, the conversation cleared into a new
 * one). Never for a conversation the record already files somewhere — it stays where the person
 * put it — nor one a person took off its place (`detached`) or said is not a Kehikot one
 * (`ignored`).
 */

export type ContextNeeds = PromptNeeds<Pick<Program, 'isId' | 'settled'>, DoorsAsked, HostPlace>

/**
 * `PostToolUse` (Jalez/kehikko#558): between two tool calls of a turn the session is told what it would be told
 * at a prompt — a message or notice that came during the turn reaches it now, not at its next prompt. The host is
 * asked only when it knocked for the project since the session was last told, or once a minute (the agent kit's
 * `betweenTools`).
 */
export { type ContextEvent, EVENTS, type HookAnswer } from 'kehikot-agent-kit/record/context-history'

/** How often, and how far apart, a filing waits for Codex's record of a prompt just sent. */
export { FILE_TRIES, FILE_EVERY } from 'kehikot-agent-kit/record/context-history'

/**
 * This module, as the notes name it: it is not listed among the modules around its own session, and
 * its door is where "Research complete" is said. The words themselves are the protocol's
 * (`sessionNotes`), the same for every module that runs agent sessions.
 */
export const SELF = { module: ID, name: 'Codex', door: 'kehikko-codex' } as const

/**
 * What a session is told about "Research complete" (research.ts): how it says that a finished turn,
 * or a subagent's, was research. An explorer subagent, or one whose task reads as research, is
 * noticed anyway.
 */
export const RESEARCH_LINE = researchLine(SELF)

/**
 * What the notes may say the session has (`holds`): the skills installed for it (`kitHolds`), and —
 * as before the kehikko had skills of its own, when the notes were told no `holds` — every module's
 * skill the host lists, unless the kehikko has its own by that name: that one is held only when it
 * was installed for this session.
 */
export function heldFor(listed: ReturnType<typeof kitSkills>, answer: HostPlace | null): string[] {
  const own = new Set((answer?.kehikkoSkills ?? []).map((one) => one.name))
  const modules = (answer?.modules ?? []).flatMap((one) => one.skills).filter((name) => !own.has(name))
  return [...new Set([...kitHolds(listed), ...modules])]
}
