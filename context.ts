import { deliverContext, promptNotes } from 'kehikot-agent-kit/record/context-history'
import { fileConversation, retryFiling, contextRequest, filedPlace, childContext, type EditFiles, type GuardCache, mainContext, sessionGuards, childNotes, named as namedPlace, whereNow as resolvePlace } from 'kehikot-agent-kit/record/context-place'
import { checkPosting, type Posting, type PostingAsked } from 'kehikot-agent-kit/serve/posting'
import { spaceOf } from 'kehikot-agent-kit/page/place'
import { subSpacesNote } from 'kehikot-agent-kit/serve/sub-spaces'
import { homedir } from 'node:os'
import { checkToolCall, checkoutOf } from 'kehikot-module-protocol/serve'
import { guardSays, toolReading, type PlacedGuard, type WorkQueue } from 'kehikot-module-protocol'
import { placeKey } from './place.ts'
import { folderOf, postingPort } from './posting.ts'
import { BOOT, restartedSince } from './restarted.ts'
import { restartNote, unguardedSaid } from './workQueue.ts'
import { kitSkills, skillsText } from './skills.ts'
import { PLACE_TOKEN, unavailable, born, byToken, homeOf, isPlaceless, placeAt, projectRoot, readPlaces, readSettings, type NamedPlace, type Places } from './record.ts'
import { type ContextNeeds, FILE_TRIES, FILE_EVERY, type HookAnswer, EVENTS, readTold, SELF, heldFor, type Started } from './contextHistory.ts'
export { type Started, type ContextNeeds, type ContextEvent, type HookAnswer, type Told, type Said, SELF, RESEARCH_LINE, readTold, boardToldOf, toldWords } from './contextHistory.ts'

/** A place filed under a key, with the names the record and the place it was started at know it by. */
function named(key: string, places: Places, started: NamedPlace): NamedPlace | null {
  return namedPlace(key, places, started, placeAt, placeKey)
}

/**
 * File a conversation this module started under the place it was started at, when the record
 * files it nowhere and nobody said otherwise (see "The filing"). True when nothing is left to file:
 * filed now, or a sub-agent's thread whose conversation is filed already.
 */
export async function autoFile(projectPath: string, place: NamedPlace, said: string, token: string, needs: ContextNeeds): Promise<boolean> {
  return fileConversation({
    projectPath, place, said, token, read: readPlaces(projectPath), needs, byToken, placeKey, born, homeOf, isPlaceless,
    settled: () => needs.program.settled(projectPath, said, 0),
    current: () => needs.current?.() !== false,
    placeless: () => needs.startedOf(token)?.placeless === true, prefix: 'codex', command: '$kehikot-here',
  })
}

/** File it now, or a moment later while Codex writes its record of the prompt just sent. */
async function fileSoon(projectPath: string, place: NamedPlace, session: string, token: string, needs: ContextNeeds, left = FILE_TRIES): Promise<void> {
  if (await autoFile(projectPath, place, session, token, needs) || needs.current?.() === false) return
  retryFiling(readPlaces(projectPath), session, left, needs, homeOf,
    () => fileSoon(projectPath, place, session, token, needs, left - 1), FILE_EVERY)
}

/**
 * Answer one hook: file the conversation where it was started if it belongs nowhere yet, and say
 * what it is to be told — everything at a start, what changed at a prompt, or nothing (null).
 */
export async function context(asked: { event: string; session: string; token: string | null }, needs: ContextNeeds): Promise<HookAnswer | null> {
  const request = contextRequest(asked, EVENTS, needs, PLACE_TOKEN, projectRoot)
  if (!request) return null
  const { event, session, token } = request
  if (request.child) return subagentContext(session, token, needs)
  const { started, projectPath } = request

  /* A prompt was sent: the conversation exists, or is about to. A start of one the record holds already (resumed, woken) is filed at once. */
  if (event === 'UserPromptSubmit') await fileSoon(projectPath, started.place, session, token, needs)
  else if (event !== 'PostToolUse') await autoFile(projectPath, started.place, session, token, needs)

  if (needs.current?.() === false) return null
  const { place, key, kehikko, answer, hostDoor } = await contextAt(projectPath, session, started, token, needs)
  if (needs.current?.() === false) return null

  /* The guards of the modules placed there (protocol 2.61.0), for the shell hook: asked anyway, kept fresh at every prompt. */
  if (answer) needs.keepGuards?.(token, answer.guards ?? [])
  /* What the host had for it is handed now; between tool calls it waits for a knock or the minute again. */
  if (answer) needs.between?.told(token)

  const { file, told, listed, notes, restarted } = promptNotes({
    projectPath, session, token, needs, SELF, place, key, kehikko, answer, hostDoor, readSettings, event,
    kitSkills, restartedSince, boot: BOOT, held: (listed) => heldFor(listed, answer),
  })
  const note = event === 'UserPromptSubmit' && restarted ? restartNote((await needs.workQueue?.().catch(() => null)) ?? null, RECONNECT) : null
  if (needs.current?.() === false) return null
  let text = notes.text
  if (text === null) return note ? { hookSpecificOutput: { hookEventName: event, additionalContext: note } } : null
  /* Sub-space-driven work (Jalez/kehikko#579): a start names the space's sub-spaces by path and where work that belongs to one goes, the same line in every agent module (`kehikot-agent-kit/serve/sub-spaces`). */
  if (notes.kind === 'start' && place) {
    const subSpaces = subSpacesNote((await needs.spacesTree?.(projectPath).catch(() => null)) ?? null, spaceOf(place), hostDoor)
    if (needs.current?.() === false) return null
    if (subSpaces) text = `${text}\n${subSpaces}`
  }
  return deliverContext({
    event, notes, file, told, text, note,
    catalog: () => listed ? skillsText(listed) : null,
  })
}

function currentPlace(projectPath: string, session: string, started: Started) {
  /* Where it belongs now: the record's say, else where it was started (it is filed there at its first prompt). */
  const read = readPlaces(projectPath)
  const places = read.ok ? read.value : null
  if (!places || unavailable(places, session, placeKey(started.place))) return null
  return filedPlace(places, session, started.place, homeOf, named)
}

async function contextAt(projectPath: string, session: string, started: Started, token: string, needs: ContextNeeds) {
  const { place, key, kehikko, answer, hostDoor } = await mainContext(projectPath, started.projectId, token, needs, currentPlace(projectPath, session, started), placeKey)
  return { place, key, kehikko, answer, hostDoor }
}

/**
 * How the person brings back the MCP servers a session lost, said in the note after a restart: none
 * in Codex. Checked against 0.166.0 (`codex-rs/tui/src/slash_command.rs`, `chatwidget/slash_dispatch.rs`):
 * `/mcp` lists the servers and `/mcp login <name>` signs in to one; nothing reconnects one. A Codex
 * session this module started is resumed, with fresh doors, when its place is next opened.
 */
export const RECONNECT: string | null = null

/* ------------------------------------------------------------------------ *
 * Subagents and guards (protocol 2.61.0)
 * ------------------------------------------------------------------------ */

/**
 * What a subagent the session starts is told (Codex's `SubagentStart`, through `context.sh`; Codex
 * hands a subagent's hooks the parent conversation's `session_id`, and adds `additionalContext` to
 * the subagent's own context as a developer message): the protocol's `subagentNotes` — the place,
 * what each module on the kehikko says to agents, the guards there and the kehikko's skills. A
 * subagent starts with only its task, so without this a module's line never reaches it. Asked of the
 * host WITHOUT messages: those are the session's, and a subagent's notes never count them delivered.
 * Nothing is kept of what was said.
 */
async function subagentContext(session: string, token: string, needs: ContextNeeds): Promise<HookAnswer | null> {
  const where = resolvePlace(session, token, needs, projectRoot, currentPlace)
  if (!where) return null
  const { projectPath, place, kehikko } = where
  const answer = await childContext(needs, token, where)
  if (needs.current?.() === false) return null
  if (answer) needs.keepGuards?.(token, answer.guards ?? [])
  const unread = place.kehikko && !kehikko
  const kit = needs.kitOf?.(token) ?? null
  const listed = kit ? kitSkills(kit) : null
  const text = childNotes(projectPath, place, Boolean(unread), answer, SELF,
    () => listed ? heldFor(listed, answer) : null, () => readTold(needs.toldFile(token)))
  return text ? { hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext: text } } : null
}

/** How long the guards kept for a session are used before the host is asked again. */
export const GUARDS_FRESH_MS = 30_000

/** What a PreToolUse hook prints: the command to run instead, or the refusal. */
export type GuardAnswer =
  | { hookSpecificOutput: { hookEventName: 'PreToolUse'; permissionDecision: 'allow'; updatedInput: Record<string, unknown>; additionalContext: string } }
  | { hookSpecificOutput: { hookEventName: 'PreToolUse'; permissionDecision: 'deny'; permissionDecisionReason: string } }

/**
 * THE ANSWER to one tool call, from Codex's PreToolUse input and the session's guards: pure but for
 * what `files` reads. Every call goes through the protocol's one check (`checkToolCall`, protocol
 * 2.80.0), which applies every guard kind the placed modules declare to whichever of Codex's tools it
 * holds (`CLI_TOOLS.codex`). Codex names its shell tools (`shell`, unified exec's `exec_command`)
 * `Bash` to a hook, and its file edits `apply_patch`, each with its text as `tool_input.command`: a
 * shell guard reads the command, an edit guard every file the patch adds, updates, deletes or moves to
 * (a relative path read against the hook's `cwd`).
 *
 * A rewrite (shell only) gives the whole input back with only `command` changed, under
 * `permissionDecision: 'allow'` — the only shape Codex takes `updatedInput` in (`updatedInput` without
 * it is an error, and the command runs as written). That `allow` only lets the rewrite through: Codex
 * (0.166.0, `codex-rs/core/src/tools/registry.rs`) swaps the call's command and then runs it through
 * the same approval policy and sandbox as any other, so the person's rules judge the command that will
 * run. A deny refuses with the module's words (`guardSays`). Null: run it as written — a tool no guard
 * holds, no guard, or `direct` (KEHIKOT_DIRECT in the session's environment).
 *
 * A rewritten command is handed off (`handedOff`): Codex's shell tool waits for its command to exit.
 */
export function guardAnswer(input: unknown, guards: readonly PlacedGuard[], direct = false, token: string | null = null, files: EditFiles = EDIT_FILES): GuardAnswer | null {
  const said = input && typeof input === 'object' ? (input as { tool_name?: unknown; tool_input?: unknown; cwd?: unknown }) : null
  if (!said || !said.tool_input || typeof said.tool_input !== 'object' || Array.isArray(said.tool_input)) return null
  const toolInput = said.tool_input as Record<string, unknown>
  const cwd = typeof said.cwd === 'string' ? said.cwd : null
  const decision = checkToolCall({ cli: CLI, tool: said.tool_name, input: toolInput, cwd }, guards, { home: files.home, checkoutOf: files.checkoutOf, env: direct ? { KEHIKOT_DIRECT: '1' } : {} })
  if (decision.action === 'pass') return null
  if (decision.action === 'deny') return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: guardSays(decision) } }
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: { ...toolInput, [decision.field]: handedOff(decision.command, token) }, additionalContext: `${guardSays(decision)} ${HANDED_OFF}` } }
}

/** This CLI's name in the protocol's table of agent CLIs' tools. */
export const CLI = 'codex'

/** What the answer reads of this computer: the home folder for `~/` patterns, and which kind of git checkout a file is in (`checkoutOf`). */
export type { EditFiles } from 'kehikot-agent-kit/record/context-place'

export const EDIT_FILES: EditFiles = {
  home: homedir(), // kehikot-storage: allow read-only: the home folder an edit guard's ~/ patterns name
  checkoutOf: (path) => checkoutOf(path),
}

/**
 * The command a guard rewrote, as it runs here. Codex's shell tool waits for its command to exit (it
 * cannot run one in the background and be told when it ends), and a guard's command may wait its turn
 * for many minutes — a work queue's guarded run waits in line. So it is asked to hand the work off and
 * return at once (`KEHIKOT_DETACH=1`), and the module that took it tells this session when it ends,
 * by the session's place token (`KEHIKOT_PLACE`, as a session hands its token to every door it calls).
 * A command that heeds neither runs as before.
 */
export function handedOff(command: string, token: string | null): string {
  return `KEHIKOT_DETACH=1 ${token && PLACE_TOKEN.test(token) ? `KEHIKOT_PLACE=${token} ` : ''}${command}`
}

/** What the agent is told beside a handed-off command. */
export const HANDED_OFF = "Queued work returns at once with its run's id; you'll be notified here when it finishes."

/**
 * What `guard.sh` prints when Kehikot did not answer and the command runs unguarded: one line, kept
 * beside the session's token (`kehikot/unguarded`) and rewritten when the work queue the host names
 * changes, so its words are that queue's own. Without the file the script says only that the guards
 * were not asked.
 */
export function unguardedHook(queue: WorkQueue | null): string {
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: unguardedSaid(queue) } })
}

/** A command that may post was checked and runs as written. The session's hook lets such a command run on nothing less: not on an empty answer, not on none. */
export const CLEAR = { clear: true } as const

export interface GuardNeeds extends Pick<ContextNeeds, 'program' | 'startedOf' | 'host'>, GuardCache {
  /** Whether a command posts a text that names another project of the person's (the kit's `checkPosting`). */
  posting?(command: string, cwd: string | null, vars: PostingAsked['vars']): Promise<Posting>
}

/**
 * The session's shell hook (`guard.sh` → `POST /api/guard`): what becomes of one command, its own or a
 * subagent's, under the guards of the modules placed on its kehikko. The guards kept from the last
 * ask of the host are used while fresh (`GUARDS_FRESH_MS`), else the host is asked again, without
 * messages. Any doubt — no place, no host, a token this module did not give out — is null: the
 * command runs as written.
 *
 * First, and whatever the guards and `direct` say: a command that posts (`gh`, `git push`) is held to the kit's
 * `checkPosting`. Refused when its text names another project of the person's or cannot be read; unknown while the
 * host does not answer.
 */
export async function guard(asked: { session: string; token: string | null; input: unknown; direct?: boolean; posting?: PostingAsked }, needs: GuardNeeds): Promise<GuardAnswer | typeof CLEAR | null | typeof UNKNOWN> {
  const { session, token } = asked
  if (!needs.program.isId(session) || !token || !PLACE_TOKEN.test(token)) return null
  const said = asked.input && typeof asked.input === 'object' ? (asked.input as { tool_name?: unknown; tool_input?: Record<string, unknown> | null; cwd?: unknown }) : null
  if (!toolReading(CLI, said?.tool_name)) return null
  const reading = toolReading(CLI, said?.tool_name)
  const args = said?.tool_input ?? {}
  const command = reading?.kind === 'shell' ? args[reading.command] : undefined
  if (typeof command === 'string') {
    const posting = await (needs.posting ?? ((text, folder, vars) => checkPosting(text, folder, postingPort(vars))))(command, folderOf(args, typeof said?.cwd === 'string' ? said.cwd : null), asked.posting?.vars)
    if (posting.action === 'refuse') return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: posting.why } }
    if (posting.action === 'unknown') return UNKNOWN
  }
  const guards = await sessionGuards(token, needs, GUARDS_FRESH_MS, () => resolvePlace(session, token, needs, projectRoot, currentPlace))
  if (!guards) return UNKNOWN
  return guardAnswer(asked.input, guards, Boolean(asked.direct), token) ?? (asked.posting?.sure && typeof command === 'string' ? CLEAR : null)
}

/** What `guard` answers when the session's guards cannot be known now: `/api/guard` says 503, and the hook asks again while Kehikot restarts. */
export const UNKNOWN = 'unknown' as const
