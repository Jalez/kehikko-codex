import type { ActivityRow } from 'kehikot-agent-kit/run/rows'
import { OUT_OF_USAGE } from './events.ts'
import { folderOfRecord, rollouts } from './programSessions.ts'
import { questionFilter, TELL_ENV, type UpgradeServer, noticeAsks, projectWatcher, SOCKET, sessionProcess, screenOf, TERM, ASLEEP_FOR, CUTOFF_TAIL, RESUME_SETTING } from 'kehikot-agent-kit/serve/session-server'
import { sameProject, tailOfFile, projectIdAt } from 'kehikot-agent-kit/record/live-files'
import { withAddress, SessionRuns, SessionTitles } from 'kehikot-agent-kit/run/session-runs'
import { messageDelivery, askHost, mintTicket, pasted, sameTicket, type DeliverySession } from 'kehikot-module-protocol/serve'
import { CLOSED, opening as parseOpening, type Opening as Frame, type TaskFields, type WatchOpening, type Showing, type Follower as LiveFollower, type Metered as LiveMetered, type RunsOptions as LiveOptions, placementCache, uncheckedLine as unchecked } from 'kehikot-agent-kit/run/opening'
import { sessionActivity, rowPlace } from 'kehikot-agent-kit/record/activity'
import { deliverySessions } from 'kehikot-agent-kit/serve/delivery'
import { type ForegroundRun, sessionDoors, openedTurn, foregroundSession, foregroundLaunch } from 'kehikot-agent-kit/run/lifecycle'

import { type AgentMessage, PREPARE_SAYS, refusalOf, restartOf, resumeLine, type DeliveryState, type RecordedPlaceResult, DECISION_EVENT, STALLED_EVENT, TURN_KINDS, TURN_REMINDER, turnEnd, turnReminder, type TurnEnd, type TurnKind, type PlacedGuard, type TaskStep } from 'kehikot-module-protocol'
import { inboxDecisions, decisionRows, decisionPriority } from './decisions.ts'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Duplex } from 'node:stream'

import { saidName } from './names.ts'
import { sessionServers } from 'kehikot-agent-kit/serve/sockets'
import { ORPHANED } from 'kehikot-agent-kit/serve/top'
import type { PostingAsked } from 'kehikot-agent-kit/serve/posting'
import { inFolders } from 'kehikot-agent-kit/serve/folder'

import { type Notice } from 'kehikot-agent-kit/run/live'

import { hadTurn } from 'kehikot-agent-kit/record/restart'
import { spaceOf } from 'kehikot-agent-kit/page/place'
import { activityPlace, type Waiting } from 'kehikot-agent-kit/serve/needs-you'
import { checkFolder } from './runFolder.ts'

import { Gauges } from './gauges.ts'
import { contextOf, type Context } from './meter.ts'
import { ambiguousHome, attachedIds } from 'kehikot-agent-kit/record/belong'
import { placeKey } from './place.ts'
import { placeSpace } from './spaces.ts'
import { type CutOff, cutOffs, cutOffWords, lastPrompt, lastPromptSaid, midTurn } from './cutoff.ts'
import { StatusReader } from './status.ts'
import { LABEL_CHARS, PROGRAM, TELLS, headOf, home, learnSession, learnedSession, recordFile, type Able, type Active, type ActiveStatus, type HookGroup, type Program, type Running, type State, type Top } from './program.ts'
import { PLACE_TOKEN, reserveStart, releaseStart, unavailable, recordedFolder, assign, attach, born, readsOnly, startedForSpace, byToken, follow, homeOf, isDetached, isPlaceless, placeAt, markSession, markSessions, note, projectRoot, readPlaces, readRefusedFolders, readSettings, recordedIds, sighted, tokenFor, type NamedPlace, type PlaceEntry, type Places } from './record.ts'

import { codexSkillsDir, disabledArgs, resyncEverywhere, sweep } from './agentSkills.ts'
import { readKeptGuards, writeKeptGuards } from './restarted.ts'
import { CONTEXT_EVENTS, GUARD_MATCHER, GUARD_TIMEOUT, contextScriptIn, guardScriptIn, filesFor, removeKit, sessionKit, sweepKits, writeUnguarded } from './skills.ts'
import { askedProviders, keptAt } from './workQueue.ts'
import { SPACE_RUN_YOURS, sessionFlags } from './settings.ts'
import { extraFolders, folderFlags, refusedLine } from './folders.ts'
import { configDirOf, doorArgs, freshToken, hostDoors, withOwnDoor, hostPlace } from './doorConfig.ts'
import { AGENT_ID, AGENT_TYPE, isResearch, subagentTask, type Found, type Told } from './research.ts'
import { CLEAR, type GuardNeeds, context, guard, readTold, unguardedHook, type GuardAnswer, type HookAnswer, type Started } from './context.ts'
import { ID } from './manifest.ts'

import { betweenTools } from 'kehikot-agent-kit/serve/between-tools'

import { fenced } from 'kehikot-agent-kit/run/fence'
export { type Fenced, fenced, sayable } from 'kehikot-agent-kit/run/fence'
import { placeOf } from 'kehikot-agent-kit/run/place'

import { type Viewers } from 'kehikot-agent-kit/run/viewers'

import { type GuardsPort } from 'kehikot-agent-kit/run/tokens'

export { placeName, readPlace, placeOf } from 'kehikot-agent-kit/run/place'
import { type RecordedPlace, type Refusal } from 'kehikot-agent-kit/run/project'
export { type RecordedPlace, type Refusal, movedWord, runHome, type Elsewhere, elsewhereOf } from 'kehikot-agent-kit/run/project'
import { endOf } from 'kehikot-agent-kit/run/rows'
export { type ActivityRow, endOf, needsYou } from 'kehikot-agent-kit/run/rows'
import { type Pty, type Screen, type Viewer, kill } from 'kehikot-agent-kit/run/pty'
export { type Pty, type Spawn, type Screen, type Viewer, type Connection, type Held } from 'kehikot-agent-kit/run/pty'

/** What git says of one folder's work (the protocol's `SessionFacts`). */

/**
 * The sessions that are running, and the socket a page watches one through.
 *
 * ## What is different from Terminal, and it is the point of this file
 *
 * In `kehikko-terminal` a shell lives exactly as long as its socket: the page
 * closes, the socket closes, the pty is killed. That is right for a shell and
 * wrong here. What runs in this pty is an agent that may be twenty minutes
 * into something, and a page reload — which the plumbing does by itself when
 * it finds the page older than its server, and Vite's client does on its own
 * — would end it mid-edit.
 *
 * So a session is owned by THIS PROCESS, not by a socket. A socket is a
 * viewer: it attaches, is sent the screen as it stands, then follows along,
 * and when it goes away nothing else happens. The screen it is sent comes
 * from a second emulator kept here, headless, fed every byte the pty
 * produces — the same arrangement a code editor uses to bring a terminal back
 * after its window reloads. A viewer that returns sees what it would have
 * seen had it never left.
 *
 * A session ends when the program in it exits, when a person ends it from the
 * list, or when this process stops. Never merely because nobody is looking:
 * an agent at work is left to finish.
 *
 * ## There is no limit, and nothing is ever refused for room
 *
 * A place has its session, and going to the place opens it — every time,
 * however many others are running. There used to be a bound here (six), and
 * at it every open was refused and the person was shown a list and asked to
 * end something. Nobody had asked for that, and it locked a person out of
 * their own work: the app does not make a person do its housekeeping. So
 * there is no count anywhere in this file, and no open is refused because of
 * what else is running.
 *
 * What keeps the number of processes down is quiet, and is not a person's
 * business. Two things are ended without anybody choosing, and neither loses
 * anything:
 *
 *  - what was never a session — opened by looking at a place, never typed
 *    into, never recorded — a moment after nobody is looking
 *    (`UNTOUCHED_GRACE`);
 *  - a session nobody is looking at that has been done with its turn for a
 *    long time (`QUIET_REST`). It is a process put away, not a conversation:
 *    a session is resumable by id, and the next visit to its place starts
 *    the program again on the same one, without a question and without a
 *    message.
 *
 * Never one somebody has on screen, never one that is working, and never one
 * that is waiting for an answer.
 *
 * ## Told, not read
 *
 * Whether a session is working, waiting for the person or done with its turn
 * is something the program SAYS (`reports` in program.ts): at each of those
 * moments it runs `tell.sh`, which posts one word to this process over
 * loopback. Nothing here reads a screen to guess at it.
 *
 * What stands behind that word:
 *
 *  - **A secret per run**, minted here when the pty is started and handed to
 *    it in the environment — never on a command line, never in a file. A
 *    report is taken only when it names a running session AND carries that
 *    session's own secret. Everything the program starts inherits the
 *    environment, so the agent in the pty and whatever a project's own hooks
 *    run can read it: the most either can do with it is misstate the state of
 *    the one session they are already inside. It cannot speak for another
 *    session, and it opens no other door — it is not the page's ticket.
 *  - **Only an event's name is heard.** A name this program does not use is
 *    dropped. Nothing a report carries is stored, shown or logged, so a
 *    report cannot put a sentence in front of a person.
 *  - **A report cannot ask for anything.** The most a false one does is move
 *    a dot, send one notice about its own session, or keep its own process
 *    from being put away. Notices are rationed (`NOTICES_AT_ONCE`), so it cannot
 *    fill a panel either.
 *
 * Two things the program does not report are covered from this side, and
 * both are in `program.ts` at length: a person typing into a session that
 * was waiting for them has answered it, and a session called working that
 * has printed nothing for minutes is not (`STALE_WORK`).
 *
 * A program too old to report, or one whose reports never arrive, has no
 * state. Everything else is as it was, including the rule that used to be
 * the only one: put away after a long silence.
 *
 * When this process stops, what stops with it is the pty of each run, and the
 * Codex process in it: a session's hooks and doors are per-run settings, and
 * Codex runs a session with per-run settings in its own process rather than on
 * its shared background server (see `fresh` in program.ts). The next open of
 * the place resumes it by id. What a restart cut off mid-turn is looked for
 * when a project is first named (`recover`).
 *
 * ## A conversation that is already open somewhere else
 *
 * A session this process started is found in `runs`, and a second viewer is
 * put on it. One it did NOT start — open in another terminal, an editor, the
 * Codex app — is asked about before every resume (`active` in program.ts:
 * which process holds the conversation's lock file). Open elsewhere, nothing
 * is started and the page asks; only a person's "open it here anyway" resumes
 * it, and Codex itself then says the conversation is open in another app and
 * offers to retry or fork it. When the program cannot be asked, it is resumed
 * as before, and that is SAID. Nothing here stops, signals or takes over a
 * process this module did not start.
 *
 * ## The fence
 *
 * Unchanged from Terminal, whose `shell.ts` argues it at length: loopback
 * bind, `Origin` and `Host` checked on the upgrade, and the ticket this
 * process printed into its own page carried in the socket's first frame, with
 * nothing started until that frame has been read. It keeps other pages out.
 * It does not keep out a program already running as this user, which could
 * run `codex` itself without asking.
 *
 * What a socket can ask for is narrower than there: not a shell, but this one
 * program, in a folder that exists, on a session id this module minted or the
 * program already holds for that folder — and, once, the vendor's installer
 * when the program is missing. No argument arrives over the wire.
 */

export const TICKET = mintTicket()

/** What the program is told it is running in. */

/** How much of what scrolled past a returning viewer is given back. */

/**
 * How long a session nobody is looking at is left before its process is put
 * away — once it is done.
 *
 * Each running session is an agent holding a few hundred megabytes, and a
 * session keeps running when a person looks elsewhere, so one would
 * accumulate for every place ever worked in. The ones worth keeping are the
 * ones in the middle of something, and which those are is no longer guessed
 * at: the program says (see "Told, not read", and `rest` for the rule). A
 * session that has FINISHED its turn, and has been left alone for this long
 * since, is put away. One that is working, or waiting for an answer, never
 * is.
 *
 * Half an hour, so that a person who stepped away from a place mid-thought
 * comes back to the same process: to the line they had typed and not sent.
 *
 * ## When the program says nothing: silence, as before
 *
 * A copy too old to report, and a session whose reports do not arrive, are
 * judged the way every session used to be — by how long the program has
 * printed nothing:
 *
 *  - Waiting at its prompt, Codex prints NOTHING. Measured on 2.1.296:
 *    started in a pty, brought to its prompt, nothing typed, and every byte
 *    it printed in twenty minutes timed. There were 1133 of them, and the
 *    last came eleven seconds after it started.
 *  - Working, it draws a spinner and a running clock for as long as a turn
 *    or a tool lasts: several writes a second (the numbers are at
 *    `STALE_WORK`, below).
 *
 * There the time is counted from the last byte the program printed, the last
 * thing a person typed, or the moment the last person looked away —
 * whichever is latest. It is the weaker rule and it is known to be: a
 * question left on screen is as silent as a prompt, and under this rule is
 * put away with it. That is what being told is for.
 *
 * What is put away is the process. The conversation is the program's record,
 * and the next visit to the place resumes it by id (`open`, below).
 * `KEHIKOT_CODEX_QUIET_MS` moves it; it is not a limit anybody can run into.
 */
export const QUIET_REST = Math.max(1_000, Math.trunc(Number(process.env.KEHIKOT_CODEX_QUIET_MS) || 30 * 60_000))
/**
 * How long `startTask` waits for Codex to take a new task's brief, and how often it looks. Two minutes:
 * a computer full of builds takes Codex well past the 20 s this was to boot, and a start called failed
 * too early is started again while the first one works. Still bounded, for somebody is to be told that
 * Codex asks something, and far under the hour the host keeps a task for its report.
 */
export const TASK_SETTLE = { ms: 120_000, every: 400 }
/** The size a task's conversation starts at, before anybody views it: a view resizes it. */
const TASK_COLS = 120
const TASK_ROWS = 40
/**
 * How often what is kept for every conversation is re-synced against the modules as they are
 * now (`resyncEverywhere` in agentSkills.ts) — a session start is not when a module is removed.
 */
const RESYNC_EVERY = 5 * 60_000
/** The script a session's program runs to report (see "Told, not read"). */
const TELL = join(import.meta.dirname, 'tell.sh')
/** The environment a report is made from. Read by `tell.sh` and by nothing else. */
export { TELL_ENV }

/** A word in single quotes for `/bin/sh`, whatever is in it. Used for one thing: this module's own path. */
export const quoted = (text: string): string => `'${text.replace(/'/g, `'\\''`)}'`

/** The line the program is to run for one event. The event is a name out of `program.ts`, never anything heard. */
export const tellLine = (event: string, script: string = TELL): string => `/bin/sh ${quoted(script)} ${event}`

/** What Compact and Clear type at the prompt: Codex's own slash commands, exactly as a person types them (both measured on 0.164.0). */
export { COMMANDS, type Command, TYPING_QUIET_MS } from 'kehikot-agent-kit/run/live'
/** How long after a command's text its Enter is typed: Codex's command menu settles on what was typed first (measured on 2.1.310). */
const ENTER_AFTER = 250

/** Evidence at the PTY boundary. Once a write was attempted, rejection is no longer safe. */
type Submission = 'submitted' | 'unknown'
type ReportSubmission = (result: Submission) => void

/** Acceptance of the paste starts the delay. Only the PTY writer can report its outcome. */
async function submission(start: (report: ReportSubmission) => boolean | Promise<boolean>): Promise<Submission | 'rejected'> {
  const { promise, resolve } = Promise.withResolvers<Submission>()
  return await start(resolve) ? promise : 'rejected'
}

/** How long after Kehikot's own submit key the person's keys held meanwhile are handed on: its line is taken first, alone. */
const HELD_AFTER = 100
/** How recently a conversation was used for a message to resume it when it is asleep: older unread messages are never unread (`MESSAGES_UNREAD_MS`). */

/** How long a session resumed for a message is given to come to its prompt before what came is typed. */
const RESUME_READY_MS = 60_000
/**
 * A line sent to a session and taken: how long a sighting of the prompt has to come after the line
 * to count (a status line may still draw the prompt while the turn begins), and how long after the
 * line silence means it is still at its prompt — a line that starts a turn is said to be one at
 * once (its hook or its terminal report), and one that starts none (a command of its own screen) is
 * said as nothing.
 */
const TAKEN_AFTER = 5_000

/**
 * The one sentence this module ever sends a conversation, and only one that a restart cut off
 * mid-turn (see `recover`): once per interruption, behind the person's setting "Resume
 * conversations cut off by a restart", which is on unless they turned it off.
 */
export const RESUME_LINE = resumeLine()
/** The setting's words, as the page draws them. */
/** Said when what a place recorded is a sub-agent's thread whose parent conversation cannot be found (`CLOSED.orphaned`): the agent kit's words. */
export { ORPHANED } from 'kehikot-agent-kit/serve/top'

export { RESUME_SETTING }
/** How often sessions are looked at for the reminder after a stall (`remindStalls`), in ms. */

/** How much of the end of a transcript is read for it. */

/** How long after an Inbox line's `since` a conversation's going to work is still the program's own answer: the agent kit's. */
export { ENGAGED_GRACE } from 'kehikot-agent-kit/run/watch'

/**
 * Why a socket was closed, as a number the page can act on. The sentence
 * beside it is for a person; the number is what decides what is drawn.
 */
export { CLOSED }

/* ------------------------------------------------------------------------ *
 * The fence, as pure functions (see kehikko-terminal/shell.ts for the essays)
 * ------------------------------------------------------------------------ */

/** The first frame a page sends, before anything is started. */
export type Opening = Frame<TaskFields<'brief'>> | WatchOpening

export function opening(raw: unknown, ticket: string = TICKET): Opening | string {
  return parseOpening(raw, ticket, PROGRAM, true)
}

/* ------------------------------------------------------------------------ *
 * The runs
 * ------------------------------------------------------------------------ */

export interface Run extends ForegroundRun<State, Told, Found, Active, ActiveStatus> {
  /** Invalidate pending hook replies even if /resume returns to the original chat. */
  hookGeneration?: number
  /**
   * What it waits for while it needs the person (`PermissionRequest`, tell.sh): the tool and its command. Null when the
   * program did not say, and once it moves on (`become`).
   */
  waiting?: Waiting | null
  /** Kehikot started it for a space (`startTask`): the record keeps it once the conversation is recorded (`task`). */
  task?: true
  pty: Pty & { readonly closed?: boolean }
  /** How long after a line sent this `status` has to be said to count (0: said by the program as it changed; `TAKEN_AFTER`: a sighting). */
  statusTaken: number
  /** Stop requested, even if the PTY has yet to exit. */
  stopping?: boolean
  /** Invalidate an outstanding paste even if Codex goes idle again before Enter. */
  promptGeneration?: number
}

/** The id in `<projectPath>/.kehikot/project.json`, read with the protocol's `readProjectFile`, or null. Never throws. */
export { projectIdAt } from 'kehikot-agent-kit/record/live-files'

/** Whether a run belongs to the project at `root` (the kit's `sameProject`, which says how): the project's id and whether its folder is there, read off this disk. */
export { sameProject } from 'kehikot-agent-kit/record/live-files'

/**
 * The line put on a terminal's first row when a session was resumed without
 * the program having been asked whether it was already running. Dim, one
 * line, and only ever for a copy that cannot be asked.
 */
export { uncheckedLine } from 'kehikot-agent-kit/run/opening'
const uncheckedLine = unchecked

/**
 * Something worth telling a person who is not looking: a session of theirs
 * came to need them, or finished.
 *
 * It is raised here and said by a page, because only a page can speak to a
 * host (the wire is `postMessage`), and it carries no sentence: the page
 * writes one from these fields. What a person wrote — the session's label,
 * the names of the place — is theirs; nothing in it came from a report.
 */
export type { Notice } from 'kehikot-agent-kit/run/live'

/** One session's state, as a feed says it: the agent kit's. */
export type { Stated } from 'kehikot-agent-kit/run/watch'

/**
 * One session as the host's activity list says it (protocol 1.5.0, `activity.set`): the
 * server knows every running session's state, label and place, so it is the one that
 * writes the list, and a page only passes it on. The shape is the protocol's `ActivityItem`.
 */
/**
 * The keys this process gave conversations it placed but does not run (its adopt command, protocol
 * 2.96.0), by key: the project they are in. How `tell_finished` with a `placeToken` (protocol 2.99.0)
 * finds an adopted conversation's record without being told the project. The records are read too.
 */
const { placedKeys, rememberPlaced } = placementCache()

/** A key given to a conversation placed here (here.ts). */
export { rememberPlaced }

/**
 * The COMPLETE list of the sessions whose state is known, most urgent first: needs you,
 * working, then finished by recency. A session with no state said is not in it. More than
 * 64 are cut from the end (the finished, oldest first). The label is clipped here, since
 * the protocol refuses a long one; a place with more than 16 parts leaves them out and
 * keeps the epic and the kehikko.
 */
const { activityRows, currentActivity, recordRows, tellAdopted, tellVouched, tellUnheard } = sessionActivity<Run, Places, CutOff>({
  PLACE_TOKEN, placedKeys, readPlaces, byToken, tokenFor, homeOf,
  module: ID, sameProject, saidName, endOf, placeEntryFor, placeAt, placeSpace,
  decisionRows, decisionPriority, cutOffWords,
  requireOwner: true,
  unavailable,
  livePlace(run) {
    const read = readPlaces(run.projectPath)
    const session = run.settled ?? run.id
    return !read.ok || unavailable(read.value, session, run.key ?? undefined) ? null
      : rowPlace(placeEntryFor(read.value, session)) ?? activityPlace(run.at)
  },
  backgroundPlace(one) {
    const read = readPlaces(one.projectPath)
    return read.ok ? rowPlace(placeEntryFor(read.value, one.session)) ?? null : null
  },
})
export { activityRows, recordRows }

/** A turn's end that needs the person, as a notice says it: the event's words, then its own. */
export { noticeAsks } from 'kehikot-agent-kit/serve/session-server'

/**
 * What a session waits for, from its `PermissionRequest` input (`tool_name`, `tool_input`): the tool and its command, a
 * few words of each (the protocol's `refusalOf`). Null when the input says neither: the item then says it can't tell
 * (the kit's `needsYouDetail`).
 */
export function waitingOf(payload: unknown): Waiting | null {
  const asked = refusalOf(payload)
  return asked ? { permission: { tool: asked.tool, command: asked.action || null } } : null
}

/** Whether a conversation has had a turn: heard working or finishing, or recorded by the program, which it is from its first prompt on (the kit's `record/restart`). */
export { hadTurn }

// A last-open pointer is viewing history. Only a resolved home routes messages.
export function placeEntryFor(places: Places, id: string): PlaceEntry | null {
  const home = homeOf(places, id)
  return home && !unavailable(places, id) ? places.places[home]! : null
}

/** The last `most` bytes of a file, as text. Empty for anything that cannot be read. */

/**
 * A background session that belongs to one of a project's places and that no run here is a view
 * of: the agent kit's (`Unviewed`, run/watch), in the shape the Claude module shares. Codex runs
 * none: `active` never lists a `background` kind, so this list stays empty.
 */
export type { Unviewed } from 'kehikot-agent-kit/run/watch'

/** One page's place, as it said it (see `Runs.show`). */
export type { Showing } from 'kehikot-agent-kit/run/opening'

/** Something following along: every change of state, and — when it asked for them — notices. */
export interface Follower extends LiveFollower<Context> {}

/** A session's context, as it is said to a page: the session, and its context or null for none known. */
export interface Metered extends LiveMetered<Context> {}

/** What the feed's `sessions` event says: the project whose record changed, and — from `$kehikot-here` — where which conversation was connected. */
export type { SessionsChanged } from 'kehikot-agent-kit/run/opening'

export interface RunsOptions extends LiveOptions<Program, GuardNeeds['posting']> {
  subagentTask?(agent: string): Promise<string | null>
  agentsDir?: string
}

export class Runs extends SessionRuns<Run, Places, Context, GuardAnswer | typeof CLEAR> {
  private readonly titles = new SessionTitles(LABEL_CHARS)
  titled(session: string, known: { label: string; firstPrompt?: string } | undefined, kept?: { title?: string }): string {
    return this.titles.titled(session, known, kept)
  }

  protected readonly services = { module: ID, token: PLACE_TOKEN, readPlaces, readSettings,
    tokens: { root: projectRoot, placeKey, placeAt, homeOf, byToken, exists: existsSync, readTold },
    files: { headOf, recordRows: (places: Places, projectPath: string, now: number, titles: ReadonlyMap<string, string>) => {
      void this.restoreLimits(projectPath, places)
      return recordRows(places, projectPath, now, titles)
    }, mark: markSession, markAll: markSessions, entryOf: placeEntryFor, idsOf: recordedIds, transcript: recordFile, stat: (file: string) => stat(file), cutOffs, lastPrompt, midTurn },
    readKeptGuards, writeKeptGuards, placedKeys, byToken, markSession, tellAdopted, tellVouched, tellUnheard, currentActivity,
    subagents: true,  seen: (one: import('kehikot-agent-kit/run/watch').Unviewed) => [one.seen ?? null] }
  /**
   * The flags a conversation started for a space is run with: the person's "Permission mode for runs that spaces start"
   * (`spaceRunMode`), when this copy takes that mode. One it does not take is said in the log, and the run starts in the
   * person's own config rather than not running.
   */
  private spaceRunFlags(projectPath: string, able: Able): string[] {
    const mode = readSettings(projectPath).spaceRunMode
    if (mode === SPACE_RUN_YOURS || !this.program.permits) return []
    const flags = this.program.permits(mode, able)
    if (!flags.length) this.log(`codex: this ${this.program.name} does not take the permission mode "${mode}", so a run for a space starts as your own Codex config says`)
    return flags
  }

  /** When a session asks for news between its tool calls (#558): after the host knocked for its project, or a minute on. */
  readonly between = betweenTools()
  protected readonly program: Program
  /** Opens in flight, by id, so two viewers arriving together get one run and not two. */
  private readonly starting = new Map<string, Promise<Run | Refusal>>()
  private readonly resolving = new Map<string, Promise<Top | Refusal | null>>()
  /** Who has a run on screen, the pages following along, and what a person's keys and looks do (the kit's `Viewers`, over `viewersPort`). */
  protected readonly viewed: Viewers<Run, Places, Follower, Notice, Showing>
  /** Every session's transcript, read as it grows, for its context (meter.ts). */
  // Held independently of viewers and PTYs. Opening the conversation is
  // not recovery. On restart rebuild from the attached transcripts once.
  private readonly limited = new Map<string, ActivityRow & { until: number | null }>()
  private readonly restoring = new Map<string, Promise<void>>()

  private restoreLimits(project: string, places: Places): Promise<void> {
    let pending = this.restoring.get(project)
    if (!pending) {
      const sessions = recordedIds(places).filter(id => !unavailable(places, id) && placeEntryFor(places, id))
      pending = this.checkLimits(sessions.map(session => ({ project, session })))
      this.restoring.set(project, pending)
    }
    return pending
  }

  private readonly observations = new Map<string, { project: string; readings: import('./meter.ts').LimitReading[] }>()

  private async checkLimits(items: { project: string; session: string }[]): Promise<void> {
    if (!items.length && !this.limited.size) return
    const files = items.length ? await rollouts().catch(() => null) : null
    for (const { project, session } of items) {
      const file = files?.get(session)
      if (!file) continue
      const readings = (await this.gauges.read(file))?.limits
      if (readings) this.observations.set(session, { project, readings })
    }
    // Merge by event time, independent of transcript discovery order.
    // Unknown identities are local to their originating conversation.
    const recovered = new Map<string, number>()
    for (const { readings } of this.observations.values()) {
      for (const r of readings) {
        if (!r.account || r.until !== null) continue
        const key = r.window + ':' + r.account
        recovered.set(key, Math.max(recovered.get(key) ?? 0, r.at))
      }
    }
    let changed = false
    for (const [session, { project, readings }] of this.observations) {
      let since = Infinity
      let until = 0
      for (const r of readings) {
        if (!r.until || r.until <= this.now()) continue
        if (r.account && (recovered.get(r.window + ':' + r.account) ?? 0) > r.at) continue
        since = Math.min(since, r.at)
        until = Math.max(until, r.until)
      }
      const old = this.limited.get(session)
      if (!until) {
        if (this.limited.delete(session)) changed = true
      } else if (old?.since !== since || old.until !== until) {
        const read = readPlaces(project)
        const place = read.ok ? rowPlace(placeEntryFor(read.value, session)) : undefined
        this.limited.set(session, {
          id: 'usage:' + session, project, session, since, until, ...(place ? { place } : {}),
          event: OUT_OF_USAGE, state: 'attention', label: 'Codex is out of usage',
          detail: 'Waiting for the Codex usage limit to reset',
        })
        changed = true
      }
    }
    if (changed) this.changed()
  }

  /** Say a run's context, and whether Compact and Clear can be pressed, to its viewers when it changed — and to `viewer` regardless. */
  meters(): Promise<void[]> {
    const sessions = [...this.runs.values()].filter(run => run.what === 'session' && !run.ended && !run.switchedTo)
    const items = sessions.flatMap(run => run.settled ? [{ project: run.projectPath, session: run.settled }] : [])
    for (const row of this.limited.values()) {
      if (row.session && !items.some(item => item.session === row.session)) items.push({ project: row.project, session: row.session })
    }
    return Promise.all([this.checkLimits(items), ...sessions.filter(run => run.viewers.size).map(run => this.meter(run))])
  }

  override async inboxOf(project: string) {
    await super.inboxOf(project)
    await this.restoring.get(project)
    return this.activity(project)
  }
  override activity(project: string | null = null) {
    const limits = [...this.limited.values()].filter(row => (!project || row.project === project) && (row.until === null || row.until > this.now()))
    return [...limits.map(({ until, ...row }) => row), ...super.activity(project).filter(row => !limits.some(limit => limit.session === row.id))]
  }
  private readonly gauges = new Gauges()
  constructor(protected readonly options: RunsOptions) {
    super(options, { prefix: 'codex', name: 'Codex', quiet: QUIET_REST, saidName, noticeAsks, leavingQuestion: run => { run.waiting = null } })
    /* Every conversation is asked of its program in the folder it ran in (the kit's `inFolders`), the project for one with none. */
    this.program = inFolders(options.program ?? PROGRAM, (projectPath, id) => this.folderFor(projectPath, id))
    this.viewed = this.followSessions({ sameProject, root: projectRoot, sight: sighted, took: hadTurn })
    const listing = this.listing(this.program, hostDoors, withOwnDoor, path => extraFolders(readSettings(path).folders, path))
    this.initialize(this.guardsPort(), listing, options,
      [options.services, () => keptAt(join(configDirOf(options.configBase), 'work-queue.json')), unguardedHook, writeUnguarded])
  }

  /** A switch away and back invalidates replies even though the token still matches. */
  private hookCurrent(token: string | null): () => boolean {
    const run = token ? this.sessions().find(one => !one.ended && one.token === token) : undefined
    const generation = run?.hookGeneration
    return () => !run || (!run.ended && !run.switchedTo && run.hookGeneration === generation)
  }

  private guardsPort(): GuardsPort<Run, Places, PlacedGuard, GuardAnswer | typeof CLEAR> {
    return {
      ...this.guardRecord(),
      /* Written for any token; read back only for one this module gives out. */
      guardsFile: (token, to) => (to === 'read' && !PLACE_TOKEN.test(token) ? null : this.keptGuardsFile(token)),
      guarded: (session, token, input, direct, posting) => {
        const current = this.hookCurrent(token)
        return guard(
          { session, token, input, direct, posting },
          {
            program: this.program,
            startedOf: (one) => this.startedOf(one),
            host: (asked) => current() ? (this.options.place ?? hostPlace)(asked) : Promise.resolve(null),
            keptGuards: (one) => this.keptGuards(one),
            keepGuards: (one, guards) => { if (current()) this.keepGuards(one, guards) },
            ...(this.options.posting ? { posting: this.options.posting } : {}),
          },
        )
      },
      guardsWhat: 'command',
    }
  }

  /* ---------------------------------------------------------------- *
   * The context meter, and Compact and Clear
   * ---------------------------------------------------------------- */

  /** A session's context, from its transcript (read as it grows) and its own status line. Null when neither says anything. */
  async contextOf(projectPath: string, session: string): Promise<Context | null> {
    if (!this.program.isId(session)) return null
    const file = await recordFile(projectPath, session)
    return contextOf(await this.gauges.read(file))
  }

  /**
   * Where a run stands, for Compact and Clear (`readiness`) and for a message typed into it
   * (protocol 2.48.0, `DeliveryState`): idle at its prompt, busy with a turn (or a line just sent),
   * asking the person, with text the person typed and has not sent, or not known — with the
   * sentence Compact and Clear say for each.
   */
  standing(run: Run, beforeEnter = false): { state: DeliveryState; why: string } {
    if (run.what !== 'session' || run.ended) return { state: 'unknown', why: 'The session is not running.' }
    if (!run.settled) return { state: 'unknown', why: 'Nothing has been said in this conversation yet.' }
    if (run.prompt.chars > 0) return { state: 'typing', why: 'Something is typed at Codex’s prompt and not sent. Send it or clear it first.' }
    const said: { at: number; idle: boolean; why: string; taken: number; state: DeliveryState }[] = []
    const busy = 'Codex is working. Compact and Clear wait until it is back at its prompt.'
    const asking = 'Codex is waiting for an answer on screen.'
    if (run.state !== null) said.push({ at: run.stateSince, idle: run.state === 'finished', why: run.state === 'needs-you' ? asking : busy, taken: 0, state: run.state === 'needs-you' ? 'asks' : 'busy' })
    if (run.status !== null) {
      said.push({ at: run.statusAt, idle: run.status === 'idle', why: run.status === 'waiting' ? asking : run.status === 'shell' ? 'A shell command is running in it.' : busy, taken: run.statusTaken, state: run.status === 'waiting' ? 'asks' : run.status === 'shell' ? 'unknown' : 'busy' })
    }
    const newest = said.sort((a, b) => b.at - a.at)[0]
    if (!newest) return { state: 'unknown', why: 'It is not known yet whether Codex is waiting at its prompt.' }
    if (!newest.idle) return { state: newest.state, why: newest.why }
    /* At its prompt since the last line: said after it, or nothing said for a while after it. */
    if (!beforeEnter && newest.at <= run.prompt.sentAt + newest.taken && this.now() - run.prompt.sentAt < TAKEN_AFTER) return { state: 'busy', why: 'Codex has not been seen at its prompt since a line was sent to it.' }
    /* Not what it prints: an idle program redraws when its terminal gains or loses the keyboard (measured), so printing says nothing here. */
    return { state: 'idle', why: '' }
  }

  /**
   * The sessions a message may be typed into (protocol 2.48.0, `messageDelivery`), keyed by session
   * id. Every run of a session this process started and holds the terminal of — never a view of one
   * started elsewhere (no token, or `joined` and not `owned`) — where it stands (`standing`). And
   * every conversation of a watched project this module gave a token to, used in the last day, with a
   * place, that no run here holds: asleep (put away, or not open since a restart).
   */
  deliverySessions(): DeliverySession[] {
    const held = new Set<string>()
    return deliverySessions({
      runs: this.runs.values(), held,
      eligible: (run, key) => {
        if (run.stopping || !run.settled || run.switchedTo) return false
        const read = readPlaces(run.projectPath)
        return read.ok && !unavailable(read.value, key, run.key ?? undefined)
      },
      reserve: (run, ids) => { if (run.switchedTo) ids.add(run.switchedTo) },
      state: run => this.deliveryState(run),
      settings: readSettings,
      projects: this.projects,
      read: readPlaces,
      place: placeEntryFor,
      asleep: this.asleep,
      remember: (id, projectPath, at) => this.asleep.set(id, { projectPath, place: placeOf(at) }),
      answersOnly: this.answersOnly,
      wakes: this.wakes,
      unviewed: this.unviewed,
      since: () => this.now() - ASLEEP_FOR,
    })
  }

  /** The run that holds a session now, by its id or the id it was opened as. */
  /**
   * Type Kehikot's own line at the prompt and submit it (#751): `text`, then Enter `ENTER_AFTER` later. The
   * person's keys that come meanwhile are held (`holding`), and handed on `HELD_AFTER` after the submit key, so
   * they begin a line of their own and none of them is sent inside this one. The caller has checked that
   * nothing is at the prompt.
   */
  protected typeAtPrompt(run: Run, text: string, delivery?: string, report?: ReportSubmission): void {
    const session = run.settled
    const pty = run.pty
    const generation = run.promptGeneration
    const held: string[] = [...(run.holding ?? [])]
    run.holding = held
    try {
      run.pty.write(text)
    } catch (error) {
      run.holding = null
      if (!delivery) throw error
      // The transport can fail after accepting bytes. Never replay an ambiguous write.
      run.prompt.chars = text.length
      report?.('unknown')
      this.log(`${delivery}: paste outcome unknown, no Enter`)
      return
    }
    if (delivery) this.log(`${delivery}: paste written, awaiting Enter`)
    setTimeout(() => {
      if (run.holding !== held) return report?.('unknown')
      if (run.ended || run.stopping || run.rested || pty.closed || run.settled !== session || run.pty !== pty || this.runs.get(run.id) !== run) {
        run.holding = null
        report?.('unknown')
        if (delivery) this.log(`${delivery}: session unavailable before Enter`)
        return
      }
      // A permission request can arrive during the paste delay. Never submit to it.
      if (delivery && (generation !== run.promptGeneration || run.state === 'needs-you' || this.standing(run, true).state !== 'idle' || !readSettings(run.projectPath).wakeOnMessages)) {
        run.prompt.chars = text.length
        report?.('unknown')
        this.log(`${delivery}: prompt unavailable before Enter`)
        this.release(run)
        return
      }
      try {
        run.pty.write('\r')
        report?.('submitted')
        if (delivery) this.log(`${delivery}: Enter written, turn unconfirmed`)
      } catch {
        run.prompt.chars = text.length
        report?.('unknown')
        this.log(`${delivery ?? 'codex'}: Enter outcome unknown`)
      }
      setTimeout(() => { if (run.holding === held) this.release(run) }, HELD_AFTER).unref?.()
    }, ENTER_AFTER).unref?.()
  }

  /**
   * Type messages (`typedMessages`: Kehikot's frame around each sender's words) into a session's
   * prompt as one bracketed paste and send it, through the pty the person's keys go to, exactly as
   * Compact and Clear are typed. Only at its prompt. Never while it works: Codex would keep each line queued with
   * Tab and run every one as a turn of its own after the turn, when the session had long read what it
   * says (Jalez/kehikko#1066). A working session hears its messages between its tool calls (`PostToolUse`), and what it was not told is typed
   * together once it is back at its prompt. Never into a question on screen or text the person has not sent.
   * False only before attempting the paste, when the loop can safely retry. True retires the
   * batch even if the PTY write is ambiguous. It does not confirm a turn or an answer.
   */
  deliver(key: string, text: string, messages: readonly AgentMessage[] = [], report?: ReportSubmission): boolean {
    const run = this.runOf(key)
    if (!run || run.switchedTo || run.pty.closed || run.settled !== key || run.rested || run.stopping || run.state === 'needs-you' || !readSettings(run.projectPath).wakeOnMessages) return false
    const read = readPlaces(run.projectPath)
    if (!read.ok || unavailable(read.value, key, run.key ?? undefined)) return false
    if (this.deliveryState(run) !== 'idle' || !text.trim()) return false
    const now = this.now()
    run.prompt = { chars: 0, sentAt: now + ENTER_AFTER }
    run.stirredAt = now
    run.reminder.typed(now)
    this.typeAtPrompt(run, pasted(text), `codex: ${key} messages ${messages.map(one => one.id).join(',')}`, report)
    const session = run.settled
    if (session && messages.some(one => one.answerItem)) this.resolve(run.projectPath, session, entry => inboxDecisions(entry, session, messages, now))
    return true
  }

  /**
   * The reminder after a stall (protocol 2.56.0): for each session this process started and holds
   * the terminal of, when `shouldRemind` says so — the person's "Remind the agent to say how its turn
   * ended" and "Messages wake an idle session" on, its turn ended undeclared a while ago, idle at its
   * prompt, nothing typed or sent by the person since, at most once a turn and never twice without
   * their prompt between — type `TURN_REMINDER` at its prompt, one bracketed paste and Enter, the way
   * a message is. Called on a clock (`REMIND_EVERY`). Returns how many were reminded.
   */
  remindStalls(): number {
    let reminded = 0
    for (const run of this.runs.values()) {
      if (run.what !== 'session' || run.ended || run.rested) continue
      const settings = readSettings(run.projectPath)
      const state = this.deliveryState(run)
      const own = run.token !== null && (run.joined === null || run.owned)
      const decided = run.reminder.decide(this.now(), { on: settings.remindTurnEnd, wake: settings.wakeOnMessages, own, state })
      if (!decided.remind) continue
      const now = this.now()
      run.prompt = { chars: 0, sentAt: now + ENTER_AFTER }
      run.stirredAt = now
      run.reminder.reminded(now)
      this.typeAtPrompt(run, pasted(TURN_REMINDER))
      this.log(`codex: ${run.settled ?? run.id} stopped without saying how its turn ended; reminded once — ${decided.why}`)
      reminded += 1
    }
    return reminded
  }

  /**
   * Resume an asleep session for a message (protocol 2.48.0), the way a place resumes one: opened
   * here with no viewer, and the messages typed in as its first prompt once it is at its prompt.
   * Never one open in another process (`start` refuses it).
   */
  async resumeFor(key: string, text: string, messages: readonly AgentMessage[] = [], report?: ReportSubmission): Promise<boolean> {
    const where = this.asleep.get(key)
    if (!where || this.runOf(key) || !readSettings(where.projectPath).wakeOnMessages) return false
    const read = readPlaces(where.projectPath)
    if (!read.ok || !placeEntryFor(read.value, key)) return false
    const run = await this.start(where.projectPath, key, {
      what: 'session',
      projectPath: where.projectPath,
      projectId: projectIdAt(where.projectPath),
      place: where.place,
      session: key,
      unwatched: true,
      cols: 120,
      rows: 40,
    })
    if ('code' in run) {
      this.log(`codex: a message came for ${key}, which could not be resumed — ${run.why}`)
      return false
    }
    this.log(`codex: a message came for ${key}, asleep; resumed, and it is typed in at its prompt`)
    /* Woken for the question it keeps open: not again for the same one (#694). */
    this.wakes.woke(key)
    const until = this.now() + RESUME_READY_MS
    while (!run.ended && !run.stopping && this.now() < until) {
      if (run.settled && run.settled !== key) return false
      if (this.standing(run).state === 'idle') return this.deliver(key, text, messages, report)
      await new Promise((done) => setTimeout(done, 500))
    }
    return false
  }

  /** The run a session id names — by the id it was opened under or the one it settled as. */
  find(id: string): Run | null {
    for (const run of this.runs.values()) {
      if (run.what === 'session' && (run.id === id || run.settled === id || (!run.settled && learnedSession(run.id) === id))) return run
    }
    return null
  }

  /**
   * The conversation an id stands for: the handle `start` answered (protocol 2.99.0) is its run's own
   * id, and the conversation's is the one its program gave it. Any other id is itself.
   */
  sessionOf(asked: string): string {
    return learnedSession(asked) ?? asked
  }

  /**
   * Open a session for a viewer: attach to it if it is running, start it if
   * it is not. `session: null` is a new one.
   *
   * A new one is started `fresh` under an id minted here. An id that was
   * ASKED for is opened only if the program holds a record for it on this
   * machine, and then it is `resume`d. One it holds nothing for is refused —
   * whatever `places.json` says about it. That file travels with the project
   * and a transcript does not: the id may be a session on another computer,
   * or one whose transcript has been cleaned away here, and starting the
   * program fresh under it would be a new, empty conversation wearing the
   * old one's id — and, back on the other computer, a clash with the real
   * one.
   */
  async open(asked: Extract<Opening, { what: 'session' }>, viewer: Viewer): Promise<Run | Refusal> {
    const root = projectRoot(asked.projectPath)
    if (!root.ok) return { code: CLOSED.refused, why: root.error }
    const projectPath = root.value
    const refused = this.exactLaunchRefusal(projectPath, asked)
    if (refused) return refused
    if (!asked.exact) this.know(projectPath)

    // A reconnect can lose the socket before Codex reports its durable id.
    // Read the attachment here too, even if the page saw an empty listing.
    if (!asked.session) {
      const read = readPlaces(projectPath)
      if (!read.ok) return { code: CLOSED.refused, why: read.error }
      const ids = attachedIds(read.value, placeKey(asked.place))
      if (ids.length > 1) return { code: CLOSED.refused, why: 'Several Codex chats are recorded here. Choose one in View and make it your own.' }
      if (ids[0]) asked = { ...asked, session: ids[0] }
    }

    /* A sub-agent's thread recorded as the place's conversation (as a module before 0.37.22 could):
       never resumed by itself — Codex refuses — but through the conversation that spawned it, which
       the record is rewritten to. One whose parent is not here is said in plain words. */
    if (!asked.exact && asked.session && !this.find(asked.session)) {
      // Two windows may see the same obsolete thread before either has
      // resolved its parent. Share the edit as well as the terminal launch.
      const key = placeKey(asked.place)
      const lookup = JSON.stringify([projectPath, key, asked.session])
      let pending = this.resolving.get(lookup)
      if (!pending) {
        pending = this.topOf(projectPath, asked.session, key).finally(() => this.resolving.delete(lookup))
        this.resolving.set(lookup, pending)
      }
      const top = await pending
      if (top && 'code' in top) return top
      if (top && 'orphan' in top) return { code: CLOSED.orphaned, why: ORPHANED }
      if (top && top.id !== asked.session) {
        viewer.say({ session: top.id })
        asked = { ...asked, session: top.id }
      }
    }

    if (asked.session && this.sessions().some(run => run.switchedTo === asked.session)) {
      return { code: CLOSED.refused, why: 'That chat is open in another terminal. Close it before reopening here.' }
    }
    const running = asked.session ? this.find(asked.session) : null
    if (running) {
      if (running.switchedTo || (running.settled && running.settled !== this.sessionOf(asked.session!))) {
        return { code: CLOSED.refused, why: 'That terminal switched chats. Close it before reopening the original chat.' }
      }
      if (asked.exact) {
        const refused = this.exactAttachRefusal(running, projectPath, asked)
        if (refused) return refused
      } else {
        if (!this.claim(running, projectPath, asked.projectId ?? null)) return { code: CLOSED.refused, why: 'That session is running in another project.' }
        this.remember(running, asked.place)
      }
      this.attach(running, viewer, asked.cols, asked.rows, 'attached', !asked.unwatched)
      return running
    }

    const id = asked.session ?? this.program.newId()
    const run = await this.start(projectPath, id, asked)
    if ('code' in run) {
      /* Said before the socket closes: a close reason is 123 bytes, and this is what the page asks its person with. */
      if (asked.exact && run.elsewhere) return { code: CLOSED.refused, why: run.why }
      if (run.elsewhere) viewer.say({ elsewhere: run.elsewhere, session: id })
      return run
    }
    if (asked.exact) {
      const refused = this.exactLaunchRefusal(projectPath, asked) ?? this.exactAttachRefusal(run, projectPath, asked)
      if (refused) return refused
    }
    this.attach(run, viewer, asked.cols, asked.rows, run.viewers.size ? 'attached' : run.joined && !run.owned ? 'background' : run.copyOf ? 'copy' : run.settled ? 'resumed' : 'new', !asked.unwatched)
    return run
  }

  private exactAttachRefusal(run: Run, projectPath: string, asked: Extract<Opening, { what: 'session' }>): Refusal | null {
    if (run.ended || run.switchedTo || run.copyOf || run.settled !== asked.session || run.projectPath !== projectPath ||
        (run.key && run.key !== placeKey(asked.place)) || (asked.projectId && run.projectId && asked.projectId !== run.projectId)) {
      return { code: CLOSED.refused, why: 'The exact conversation is unavailable.' }
    }
    return null
  }

  /**
   * A NEW conversation for one of Kehikot's own tasks (`agent.tasks`, protocol 2.88.0): started the
   * way a container starts one — `start`, in the project's folder, with its place's doors, hooks and
   * skills — with `brief` as its first prompt, and filed under `place` by `settle` (`born`) like any
   * conversation started at a place. Nobody is looking at it yet: the host frames its view
   * (`watch`).
   *
   * The brief is the first prompt on the command line. Codex may ask the person something before it
   * takes one (whether to trust the folder), and it is Codex that holds the brief until then and takes it
   * once: nothing is typed here, so nothing is ever typed into that question. It has the brief when its
   * hooks named the conversation and Codex recorded it, or reported a turn (`hadTurn`). Not what it says
   * on its terminal (status.ts), which says `working` for more than a turn. One that has not within the
   * wait is a failure, in words, and goes on running for the person to answer; one that ends first (answered
   * no, this module stopping) takes the brief with it. A Codex whose hooks are off says neither, and its
   * task is a failure that says so.
   */
  async startTask(projectPath: string, place: NamedPlace, brief: string, wait: { ms: number; every: number } = TASK_SETTLE, given?: string, title = '', step?: TaskStep, prepare = false, folder?: string | null, placeless = false): Promise<{ session: string; run: Run } | Refusal> {
    const root = projectRoot(projectPath)
    if (!root.ok) return { code: CLOSED.refused, why: root.error }
    this.know(root.value)
    /* The id `start` already answered (protocol 2.99.0): the run is found by it from the start. */
    const id = given ?? this.program.newId()
    /* One that only reads is told so first (protocol 2.126.0); its program's sandbox is what holds it. */
    const said = prepare ? `${PREPARE_SAYS.brief}\n\n${brief}` : brief
    const run = await this.start(root.value, id, { what: 'session', projectPath: root.value, place, session: null, unwatched: true, cols: TASK_COLS, rows: TASK_ROWS, brief: said, ...(prepare ? { prepare: true as const } : {}), task: true, ...(placeless ? { placeless: true as const } : {}), ...(folder ? { folder } : {}) })
    if ('code' in run) return run
    run.title = title
    if (step) run.step = step
    this.taskIds.add(id)
    while (this.taskIds.size > 512) this.taskIds.delete(this.taskIds.values().next().value!)
    this.log(`codex: started ${id} for a task Kehikot asked for, in ${root.value}`)
    const until = this.now() + wait.ms
    for (;;) {
      const ended = run.ended
      await this.settle(run).catch(() => {})
      if (hadTurn(run) && (!run.place || placeless)) return { session: run.settled ?? run.id, run }
      if (ended) return { code: CLOSED.failed, why: `${this.program.name} ended before it took the task. Start the task again.` }
      if (this.now() >= until) break
      await new Promise((done) => setTimeout(done, wait.every))
    }
    this.log(`codex: ${id} has not said within ${Math.round(wait.ms / 1000)} s that it took its task`)
    if (run.secret === null) return { code: CLOSED.failed, why: `This ${this.program.name} does not tell Kehikot what it does (its hooks are off), so it is not known whether it took the task. Open the conversation and look before starting it again.` }
    return { code: CLOSED.failed, why: `${this.program.name} has not said that it took the task. It may be asking you something first, such as whether to trust this folder: open the conversation and answer it, and the task is then given, once. If it ends first, start the task again.` }
  }

  /**
   * The folder a conversation runs in when it is not its project (the kit's `inFolders`): its live run's, else the one
   * its record kept at birth (`folder`), else null — the project, as for every conversation recorded before.
   */
  folderFor(projectPath: string, id: string): string | null {
    for (const run of this.runs.values()) {
      if (run.what === 'session' && (run.settled === id || run.id === id) && run.folder) return run.folder
    }
    return recordedFolder(projectPath, id)
  }

  /** A conversation a host just filed under another place (`bring`, hostServices.ts): the run holding it takes it at once (the kit's `holding`). */
  holding(session: string, place: NamedPlace | null): boolean {
    return this.tokens.holding(session, place)
  }

  /** Where the conversation behind a token was started (the kit's `startedOf`). Null for a token this module never gave out. */
  startedOf(token: string): Started | null {
    if (this.sessions().some(run => run.token === token && run.switchedTo)) return null
    return this.tokens.startedOf(token)
  }

  /**
   * A session's own hook asking what it is to be told (`POST /api/context`, see context.ts): its
   * place and the modules on its kehikko at a start, what changed at a prompt — and the
   * conversation filed under the place it was started at when it belongs nowhere yet.
   */
  async context(event: string, session: string, token: string | null, prompt?: string): Promise<HookAnswer | null> {
    if (event === 'PostToolUse') this.called(token, 'post')
    /* A run here whose process starts another conversation (`/clear`, `/resume` in it) follows it now,
       before the conversation is filed and pages are told: from the hook of its own plugin. */
    const run = token && PLACE_TOKEN.test(token) ? [...this.runs.values()].find((one) => one.what === 'session' && !one.ended && one.token === token) : undefined
    const moving = run && event === 'SessionStart' && this.program.isId(session) && session !== (run.switchedTo ?? run.settled ?? run.id)
      ? this.moveTo(run, session) : null
    const current = this.hookCurrent(token)
    if (moving) await moving.catch(() => {})
    if (!current()) return null
    const addressed = event === 'UserPromptSubmit' ? this.addressPrompt(session, token, prompt) : null
    const notes = await context(
      { event, session, token },
      {
        program: this.program,
        ...this.hookHistory(),
        current,
        host: async (asked) => {
          const answer = await (this.options.place ?? hostPlace)(asked)
          if (!current()) return null
          if (answer?.messages && token) this.received(token, answer.messages)
          return answer
        },
        ...this.hookGuards(this.workQueue),
        between: this.between,
      },
    )
    if (!current()) return null
    return withAddress(notes, addressed)
  }

  /**
   * Where a token's guards are kept on disk: in this user's folder for session folders, by token — not
   * in the session's own folder, which goes with the session, while the token lives on in a resume.
   */
  keptGuardsFile(token: string): string {
    return join(configDirOf(this.options.configBase), 'guards', `${token}.json`)
  }

  /**
   * A session's own shell hook (`POST /api/guard`, see `guard.sh` and `guard` in context.ts): what
   * becomes of one command under the guards of the modules placed on its kehikko (the kit's `guard`).
   * Null: run it as written — and so on any error.
   */
  async guard(session: string, token: string | null, input: unknown, direct: boolean, posting?: PostingAsked): Promise<GuardAnswer | typeof CLEAR | null | 'unknown'> {
    const refused: GuardAnswer = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'Cannot verify this tool call belongs to the original Codex conversation. For a delegated task, report the blocked command and session ID to the starting parent via send_message for retry in the original session. Do not request a person decision or open another terminal.' } }
    // A thread's SessionStart can precede its rollout. Only retry attribution for the
    // exact suspended thread, never by counting terminals or trusting the hook cwd.
    const run = token ? this.sessions().find(one => !one.ended && one.token === token) : undefined
    const owner = run?.settled
    const suspended = run?.switchedTo
    const retry = !!suspended || session !== owner
    const ownsLaunch = () => {
      if (!run || !owner) return true
      const read = readPlaces(run.projectPath)
      return run.token === token && run.settled === owner && read.ok && read.value.sessions[owner]?.token === token
        && (!retry || !unavailable(read.value, owner, run.key ?? undefined))
    }
    if (run && owner && retry) {
      const thread = run.switchedTo ?? session
      const generation = run.hookGeneration
      if (session !== owner && session !== thread) return refused
      try {
        const top = await this.program.topOf(run.projectPath, thread)
        if (!top || 'orphan' in top || top.id !== owner || thread === owner) return refused
        if (!await this.sameLaunchFolder(run, thread)) return refused
        if (run.ended || run.hookGeneration !== generation || run.switchedTo !== suspended || !ownsLaunch()) return refused
        if (run.switchedTo) {
          delete run.switchedTo
          this.changed()
        }
      } catch { return refused }
    }
    // A cached rewrite can embed the launch token without consulting startedOf.
    const current = this.hookCurrent(token)
    if (!current() || !ownsLaunch()) return refused
    const said = await this.guards.guard(session, token, input, direct, posting)
    if (!current() || !ownsLaunch()) return refused
    /* Asked before a guarded tool runs. A refused one is over already; `unknown` is asked again. */
    if (said !== 'unknown') this.called(token, said && 'hookSpecificOutput' in said && said.hookSpecificOutput.permissionDecision === 'deny' ? 'post' : 'pre')
    return said
  }

  /** Where what the conversation behind a token was last told is kept: beside its kit while it runs. */
  toldFileOf(token: string): string {
    return join(this.kitOf(token) ?? join(this.options.configBase ?? tmpdir(), 'kehikot-codex-told'), 'kehikot', 'told.json')
  }

  /** The place a token's conversation belongs to, as the record says — what a Kehikot door is told (the kit's `placeOf`). */
  placeOf(token: string, projectPath: string | null): RecordedPlace | null {
    const place = this.tokens.placeOf(token, projectPath)
    if (!place) return null
    if (this.sessions().some(run => run.token === token && run.switchedTo)) return null
    const run = this.find(place.conversation)
    const read = readPlaces(run?.projectPath ?? projectPath)
    if (!read.ok || unavailable(read.value, place.conversation, run?.key ?? undefined)) return null
    const saved = read.value.sessions[place.conversation]?.token
    return saved && saved !== token ? null : place
  }

  /** What the host is answered about a token (`/api/kehikot/place`, the kit's `recordedPlace`). */
  async recordedPlace(token: string, projectPath: string | null, facts = false): Promise<RecordedPlaceResult> {
    const result = await this.tokens.recordedPlace(token, projectPath, facts)
    if (result.place && this.placeOf(token, projectPath)?.conversation !== result.place.conversation) return { ok: true, place: null }
    return result
  }

  /**
   * The conversation a recorded id is to be opened as (`Program.topOf`): itself, or — for a
   * sub-agent's thread — the conversation that spawned it, which then takes its place wherever
   * the record names it (`follow`). `orphan` when that conversation is not on this computer.
   */
  private async topOf(projectPath: string, id: string, expectedHome: string): Promise<Top | Refusal | null> {
    const top = await this.program.topOf(projectPath, id).catch(() => null)
    if (!top || 'orphan' in top) {
      if (top) this.log(`codex: ${id} is a sub-agent's thread and the conversation that spawned it is not on this computer — nothing was started`)
      return top
    }
    if (top.id === id) return top
    const known = (await this.program.sessions(projectPath, [top.id])).find((one) => one.id === top.id)
    const moved = follow(projectPath, id, top.id, { expectedHome, label: known?.label, lastActive: known?.lastActive })
    if (!moved.ok) return { code: CLOSED.refused, why: moved.error }
    this.log(`codex: ${id} is a sub-agent's thread — opened as the conversation that spawned it, ${top.id}, which the record now names in its place`)
    return top
  }

  private async sameLaunchFolder(run: Run, thread: string): Promise<boolean> {
    try {
      const folder = await folderOfRecord(thread)
      return !!folder && await realpath(folder) === await realpath(run.folder || run.projectPath)
    } catch { return false }
  }

  // Codex keeps a conversation's id (headOf is identity). A real-to-real
  // switch changes the screen only. The original chat keeps its own address.
  protected async moveTo(run: Run, said: string, _running?: Running): Promise<void> {
    if (run.ended || !this.program.isId(said)) return
    const before = run.settled
    if (before) {
      // Suspend routing before awaiting lineage. Never advertise the new
      // chat on the original viewer or assign it the original token.
      if (said === before && !run.switchedTo) return
      const generation = (run.hookGeneration ?? 0) + 1
      run.hookGeneration = generation
      run.switchedTo = said
      const resolved = said === before ? before : await this.program.settled(run.projectPath, said, 0)
      const matches = resolved === before && (said === before || await this.sameLaunchFolder(run, said))
      if (run.ended || run.hookGeneration !== generation || run.switchedTo !== said) return
      if (matches) delete run.switchedTo
      else {
        run.told = null
        run.turnEnd = null
        run.promptGeneration = (run.promptGeneration ?? 0) + 1
      }
      this.changed()
      return
    }
    const now = await this.program.settled(run.projectPath, said, 0)
    if (!now || run.ended || run.settled) return
    learnSession(run.id, now)
    run.settled = now
    if (run.joined) run.joined = { ...run.joined, session: now }
    const known = (await this.program.sessions(run.projectPath, [now])).find(one => one.id === now)
    if (run.ended || run.switchedTo || run.settled !== now) return
    run.label = known?.label ?? ''
    this.questions.fileQuestions(run)
    this.recount(run.projectPath)
    for (const viewer of run.viewers) viewer.say({ exists: true, session: now, label: run.label })
    this.changed()
    void this.meter(run)
  }

  protected async start(projectPath: string, id: string, asked: Extract<Opening, { what: 'session' }>): Promise<Run | Refusal> {
    // Viewer, restart recovery, message wake and host tasks share this guard.
    // A task brief must never be given to a chat already in the space.
    const key = placeKey(asked.place)
    const slot = JSON.stringify([projectPath, key])
    const occupied: Refusal = { code: CLOSED.refused, why: 'This space already has a Codex chat. Open it or disconnect it first.' }
    if (!asked.session && !asked.placeless) {
      const read = readPlaces(projectPath)
      if (!read.ok) return { code: CLOSED.refused, why: read.error }
      if (attachedIds(read.value, key).length) return occupied
      const fresh = this.starting.get(slot) ?? this.sessions().find(one =>
        one.projectPath === projectPath && one.key === key && one.place && !one.placeless && !one.ended)
      if (fresh) return asked.task ? occupied : fresh
    }
    const running = this.find(id)
    if (running) {
      if (running.projectPath !== projectPath || (running.settled && running.settled !== id)) return occupied
      return running
    }
    const pending = this.starting.get(id)
    if (pending) {
      const run = await pending
      return 'code' in run || run.projectPath === projectPath ? run : occupied
    }
    const started = this.spawnSession(projectPath, id, asked)
    this.starting.set(id, started)
    const reserve = !asked.session && !asked.placeless
    if (reserve) this.starting.set(slot, started)
    try {
      return await started
    } finally {
      this.starting.delete(id)
      if (reserve) this.starting.delete(slot)
    }
  }

  private async spawnSession(projectPath: string, id: string, asked: Extract<Opening, { what: 'session' }>): Promise<Run | Refusal> {
    const launch = await foregroundLaunch(projectPath, id, asked, {
      program: this.program, runs: this, closed: CLOSED, checkFolder,
      prepare: asked.prepare, readsOnly, readOnlyIds: this.readOnlyIds,
      missingMode: "it has no --sandbox",
      log: line => this.log(`codex: ${line}`),
      // Background wakes bypass open(). Repair lineage before any launch.
      repair: settled => {
        if (settled === id || learnedSession(id) === settled) return
        const moved = follow(projectPath, id, settled, { expectedHome: placeKey(asked.place) })
        if (!moved.ok) return { code: CLOSED.refused, why: moved.error }
      },
    })
    if ('code' in launch) return launch
    const { file, settled, where, copyOf, unchecked, able, prepare } = launch
    /* A conversation Kehikot started for a space runs in the person's mode for those, at every start and resume; never
       one the person opened, and never one that only reads (`readOnly` wins). */
    const task = asked.task === true || startedForSpace(projectPath, settled)
    const permits = task && !prepare && able.configures ? this.spaceRunFlags(projectPath, able) : []
    /* Asked to report only when this copy runs per-run hooks and there is somewhere to report to.
       Otherwise the session has no state, and everything else is as it was. */
    const port = this.port()
    const tells = port !== null && able.tells
    const secret = tells ? randomBytes(24).toString('hex') : null
    /* The conversation's place, on every Kehikot door it is given (see `doorConfig.ts`). A copy
       that cannot take `-c` — or no host answering — starts with the person's own config. */
    const projectId = asked.projectId ?? projectIdAt(projectPath)
    const { token, doors, present, everywhere, kehikkoSkills } = await sessionDoors(
      able.configures, projectPath, projectId, settled, undefined, {
        tokenFor, freshToken,
        issue: token => this.issue(token, { projectPath, projectId, place: asked.place }),
        kehikko: () => asked.place.kehikko && 'key' in asked.place.kehikko ? asked.place.kehikko.key : null,
        host: () => this.host(), hostPlace, hostDoors, withOwnDoor, options: this.options,
        log: line => this.log(`codex: ${line}`),
      },
    )
    /* Its folder: the skills of every module on the kehikko and its context hook, for this one
       process, removed with it (skills.ts). Only for a copy that runs hooks: they are how the
       session hears of them. */
    const kit = able.plugins ? await sessionKit(doors, { base: this.options.configBase, agentsDir: this.options.agentsDir, fetch: this.options.fetch, log: this.log, token, present, everywhere, kehikkoSkills, unguarded: unguardedHook(await this.workQueue.fresh()) }).catch((error: unknown) => {
      this.log(`codex: the session's skills could not be written — ${error instanceof Error ? error.message : String(error)}`)
      return null
    }) : null
    const hooks: HookGroup[] = tells
      ? TELLS.map((one) => ({ event: one.event, ...(one.matcher ? { matcher: one.matcher } : {}), commands: [{ command: tellLine(one.says), timeout: 5 }] }))
      : []
    if (tells && kit && token) {
      for (const event of CONTEXT_EVENTS) {
        const group = hooks.find((one) => one.event === event && !one.matcher)
        const command = { command: `/bin/sh ${quoted(contextScriptIn(kit.dir))} ${event}`, timeout: 10 }
        if (group) group.commands.push(command)
        else hooks.push({ event, commands: [command] })
      }
      /* Every shell command, the session's own and its subagents', held to the guards of the modules
         placed on its kehikko (protocol 2.61.0). Codex names its shell tools `Bash` to a hook. */
      hooks.push({ event: 'PreToolUse', matcher: GUARD_MATCHER, commands: [{ command: `/bin/sh ${quoted(guardScriptIn(kit.dir))} PreToolUse`, timeout: GUARD_TIMEOUT }] })
    }
    /* The one sentence this module sends a conversation, once, to one a restart cut off mid-turn
       (`recover`), when the person's setting says so. */
    const settings = readSettings(projectPath)
    const line = asked.exact ? undefined : openedTurn(projectPath, settled, readPlaces, markSession, () => this.now(),
      () => settings.resumeCutOff ? resumeLine(restartOf()) : undefined)
    /* The folders beside the project the person gave this project's sessions (folders.ts): writable roots beside it, as the project is. */
    const folders = able.configures ? extraFolders(settings.folders, projectPath) : []
    const refused = able.configures ? readRefusedFolders(projectPath) : []
    const args = [
      ...(settled ? this.program.resume(settled, undefined, line) : this.program.fresh(id, undefined, asked.brief)),
      ...this.program.hookArgs(hooks),
      ...(able.configures ? doorArgs(doors) : []),
      /* Kehikot's installs this session is not given — another kehikko's kehikko-bound skills, a
         module's that is not on this one — switched off for this one process (agentSkills.ts). */
      ...(able.configures && kit ? disabledArgs(kit.disabled) : []),
      /* The project's own choices of model, effort and approvals (settings.ts); nothing about the sandbox. */
      /* A run for a space given its mode leaves the project's approvals out: the mode says when it asks. */
      ...(able.configures ? sessionFlags(permits.length ? { ...settings, approvals: 'default' } : settings) : []),
      /* The person's mode for runs that spaces start (`spaceRunMode`); never with the read-only flags below. */
      ...permits,
      /* Protocol 2.126.0: held to reading, after the project's own approvals so that they cannot widen it. */
      ...(prepare && this.program.readOnly ? this.program.readOnly() : []),
      ...folderFlags(folders),
    ]
    const reservation = !settled && !asked.placeless ? placeKey(asked.place) : null
    if (reservation) {
      const saved = reserveStart(projectPath, reservation, id, token)
      if (!saved.ok) {
        removeKit(kit?.dir ?? null, this.options.agentsDir)
        return { code: CLOSED.refused, why: saved.error }
      }
    }
    const terminal = await this.lifecycle.spawnSession(file, args, asked, {
      cwd: where.cwd, projectPath, name: this.program.name,
      beforeSpawn: () => this.exactLaunchRefusal(projectPath, asked),
      environment: () => ({
        ...this.program.environment(),
        /* Git kept in the folder it runs in (`serve/folder`): nothing for one in the project. */
        ...where.env,
        TERM,
        /* The secret travels here and nowhere else: not in `args`, which any process on the
           machine can list, and not in a file. */
        ...(secret ? { [TELL_ENV.port]: String(port), [TELL_ENV.secret]: secret, [TELL_ENV.session]: id } : {}),
      }),
      rollback: () => {
        if (reservation) releaseStart(projectPath, reservation, id)
        removeKit(kit?.dir ?? null, this.options.agentsDir)
      },
    })
    if ('code' in terminal) return terminal
    const { pty, screen } = terminal

    const run: Run = {
      ...this.lifecycle.session(pty, screen),
      ...foregroundSession({
        id, settled, projectPath, projectId, where,
        place: settled ? null : asked.place, at: asked.place, key: placeKey(asked.place),
        secret, copyOf, unchecked, token, doors, folders, refused, plugin: kit?.dir ?? null,
      }),
      ...(!settled && asked.brief ? { briefed: true as const } : {}),
      ...(prepare ? { prepare: true as const } : {}),
      ...(task ? { task: true as const } : {}),
      ...(asked.placeless ? { placeless: true as const } : {}),
      reminder: turnReminder(),
      statusTaken: 0,
    }
    return this.announce(run, asked.place, {
      exact: asked.exact,
      refusedLine, uncheckedLine: why => uncheckedLine(this.program.name, why),
      file, tells, skills: kit?.skills.length, line, folders,
    })
  }

  /**
   * Record that this run's session belongs to a place — if the session exists.
   * One that does not yet is recorded by `settle` when it does.
   */
  protected remember(run: Run, place: NamedPlace): void {
    run.at = place
    this.changed()
    if (!run.settled) return
    /* Opened here: listed here, and the last opened here. It does not become this place's — that
       is a person's say ("Make this the kehikko's own") — unless it belonged nowhere, when a person
       picking it at this place is the say. */
    const read = readPlaces(run.projectPath)
    /* Disconnected by a person: opening it again is not their say. It stays off every place until
       somebody assigns it (Connect, $kehikot-here). */
    if (!read.ok || isDetached(read.value, run.settled) || read.value.sessions[run.settled]?.cleared) return
    const owners = attachedIds(read.value, placeKey(place))
    if (owners.some(id => id !== run.settled)) return
    const homeless = !homeOf(read.value, run.settled)
    if (ambiguousHome(read.value, run.settled)) return
    /* A task started with no place is listed at the root and never made its own or given a home there by being
       opened (Jalez/kehikko#827): a person's say is Connect or "Make this the kehikko's own". */
    const placelessTask = isPlaceless(read.value, run.settled) && spaceOf(place).length === 0
    const write = homeless && !placelessTask ? assign : attach
    const written = write(run.projectPath, place, run.settled, { label: run.label, lastActive: this.now() })
    if (written.ok && run.token && homeless && !placelessTask) tokenFor(run.projectPath, run.settled, () => run.token!)
    if (!written.ok) this.log(`codex: ${written.error}`)
  }

  protected follow(run: Run): void {
    const status = run.what === 'session' ? new StatusReader() : null
    this.lifecycle.follow(run, chunk => {
      /* Where the session says it is (status.ts, OSC 7501): written as it changes, `idle` on its first draw. */
      if (status && !run.ended) for (const where of status.feed(chunk)) this.statusAt(run, where, 0)
    })
  }

  /** Ask the program whether this session exists yet, and what it is called; record what it says. */
  async settle(run: Run): Promise<void> {
    if (run.what !== 'session' || run.switchedTo) return
    if (!run.settled) {
      const settled = await this.program.settled(run.projectPath, run.id, run.startedAt)
      if (!settled || run.settled) return
      run.settled = settled
      if (run.prepare) this.readOnlyIds.add(run.settled)
      for (const viewer of run.viewers) viewer.say({ exists: true, session: run.settled })
    }
    run.asked += 1
    if (run.title) this.titles.entitle(run.settled, run.title)
    delete run.title
    const id = run.settled
    const known = (await this.program.sessions(run.projectPath, [id])).find(one => one.id === id)
    if (run.switchedTo || run.settled !== id) return
    const record = readPlaces(run.projectPath)
    const label = this.titled(run.settled, known, record.ok && Object.hasOwn(record.value.sessions, run.settled) ? record.value.sessions[run.settled] : undefined)
    if (run.place) {
      /* Started here: it belongs here from its first moment, with its token. */
      if (this.taskIds.has(run.id)) this.taskIds.add(run.settled)
      /* A task started with no place, now or before a restart, is only listed where it opens (Jalez/kehikko#827). */
      const placeless = run.placeless || (record.ok && isPlaceless(record.value, run.settled))
      const written = born(run.projectPath, run.place, run.settled, run.token, { handle: run.id, label, lastActive: known?.lastActive, ...(run.step ? { step: run.step } : {}), ...(run.prepare ? { prepare: true } : {}), ...(run.task ? { task: true } : {}), ...(placeless ? { placeless: true } : {}), title: this.titles.get(run.settled), folder: run.folder ?? null })
      if (!written.ok) {
        this.log(`codex: ${written.error}`)
        return
      }
      run.place = null
      if (run.state) this.markWorking(run.projectPath, run.settled, run.state, !run.joined)
    } else {
      note(run.projectPath, run.settled, { label, lastActive: known?.lastActive })
    }
    /* Asked before the record held it. */
    this.finishRecord(run, label)
  }

  /**
   * The program in a session reported something (see "Told, not read").
   *
   * `session` is the id the pty was started on and `secret` what the report
   * carried. False for anything that is not a running session's own report;
   * the caller answers every such thing the same way, so that what is running
   * cannot be learned by asking.
   */
  heard(session: string, secret: string | null, event: string, thread: string | null = null, agent: { id: string; type: string | null } | null = null, payload?: unknown): boolean {
    const run = this.runs.get(session)
    if (!run || run.what !== 'session' || run.ended || !run.secret || !sameTicket(secret, run.secret)) return false
    if (run.token && (event === 'Stop' || event === 'Interrupt')) this.calls.turnOver(run.token)
    /* A subagent started or finished (research.ts): nothing about the session's own state, and its
       thread is the subagent's, never the conversation's. */
    if (event === 'SubagentStart' || event === 'SubagentStop') {
      if (!agent || !AGENT_ID.test(agent.id)) return true
      if (event === 'SubagentStart') {
        run.agents.set(agent.id, this.now())
        /* Bounded: a subagent whose stop was never heard is forgotten with the oldest. */
        if (run.agents.size > 64) run.agents.delete(run.agents.keys().next().value!)
      } else void this.finishResearch(this.options.subagentTask ?? subagentTask, isResearch, run, agent.id, agent.type && AGENT_TYPE.test(agent.type) ? agent.type : null)
      return true
    }
    if (run.settled && thread && this.program.isId(thread) && thread !== (run.switchedTo ?? run.settled)) {
      void this.moveTo(run, thread).catch(() => {})
    }
    if (run.switchedTo) return true
    /* An approval question on screen (`PermissionRequest`): what it waits for, in the program's own words — the tool
       and its command (`waitingOf`). Its state is the signal's, below. */
    if (event === 'Interrupt' || event === 'PermissionRequest' || event === 'UserPromptSubmit') run.promptGeneration = (run.promptGeneration ?? 0) + 1
    if (event === 'PermissionRequest') run.waiting = waitingOf(payload)
    /* A new prompt: what the last turn was tagged with, or was about to be, is over. A decision
       it was waiting on is not: a typed-in report is a prompt too, and only an addressed reply answers. */
    if (event === 'UserPromptSubmit') {
      this.log(`codex: ${run.settled ?? run.id} UserPromptSubmit (session only)`)
      this.promptBegan(run)
    }
    /* The turn ended: how, by THE RULE (protocol 2.55.0) — what its agent declared, or else a stall.
       Codex's `Stop` hook says nothing of background terminals or scheduled wake-ups (and has no
       refusal event), so nothing is counted as waking it: `run.background` stays as it was. */
    if (event === 'Stop') {
      const told = run.told && (TURN_KINDS as readonly string[]).includes(run.told.event) ? { kind: run.told.event as TurnKind, label: run.told.label, choices: run.told.choices } : null
      run.turnEnd = turnEnd({ told, waking: run.background > 0 ? run.background : null, folder: run.cwd || run.projectPath })
      if (run.turnEnd.event === DECISION_EVENT) this.questions.askDecision(run, run.turnEnd)
      run.told = null
      run.reminder.ended(this.now(), run.turnEnd.event === STALLED_EVENT)
      this.recordTurn(run, run.turnEnd)
    }
    /* Esc interrupted the turn (no `Stop`): the person stopped it, and its item is the plain finished one. Nothing to remind. */
    if (event === 'Interrupt') {
      run.reminder.ended(this.now(), false)
      if (run.turnEnd) run.turnEnd = null
    }
    /* Which conversation the hook was in: a new one's id, which Codex chose (`learnSession`), or
       another one in the same process (`/clear`, `/new`, `/resume` typed in it). */
    if (thread && this.program.isId(thread)) {
      if (!run.settled) {
        learnSession(run.id, thread)
        void this.settle(run).catch(() => {})
      }
    }
    const state = this.program.signal(event)
    if (state) this.become(run, state)
    return true
  }

  /** Hand the program what the page's emulator sent (the kit's `type`). */
  type(run: Run, data: string): void {
    this.viewed.type(run, data)
  }

  /**
   * Run the vendor's installer, in a pty the person is watching.
   *
   * Reached only from a press in the page — there is no other caller, and
   * nothing at server start, in the MCP door or in a project can get here. It
   * is refused outright while a usable copy is installed, so the socket is
   * not a way to run the installer again at will. The command is said on the
   * first line, exactly as it is run, before any of its output.
   */
  protected readonly lifecycle = this.sessionTerminal({
    home,
    environment: () => this.program.installEnvironment(this.program.environment()),
    create: initial => ({ ...initial, reminder: turnReminder(), statusTaken: 0 }),
    remove: run => {
      if (run.what === 'session' && run.settled && !run.switchedTo) void this.checkLimits([{ project: run.projectPath, session: run.settled }])
      removeKit(run.plugin, this.options.agentsDir)
    },
    release: run => {
      if (run.place) releaseStart(run.projectPath, placeKey(run.place), run.id)
    },
  })

  /**
   * End a session because a person chose to. False when nothing by that id is
   * running. The Codex process in its pty ends with it; the conversation is kept, and its place
   * resumes it.
   */
  end(id: string): boolean {
    const run = this.find(id)
    if (!run) return false
    /* A person ended it: whatever it was doing, it was not cut off (`recover`). */
    this.markWorking(run.projectPath, run.settled, 'finished')
    run.stopping = true
    kill(run.pty)
    return true
  }

  /**
   * A turn of a conversation ended: added to its step's record when it was started for one (the agent kit's `stepRecorder`,
   * protocol 2.124.0): what the agent's turn came to, from how it ended. The person's words are read from the conversation's own record only then, and only for a conversation
   * with a step: the last prompt they typed, by the rule `lastPrompt` keeps (cutoff.ts).
   */
  private recordTurn(run: Run, end: TurnEnd): void {
    if (!this.recorder || !run.token) return
    const settled = run.settled
    const projectPath = run.projectPath
    const words = async (): Promise<string | null> => {
      const file = settled ? await recordFile(projectPath, settled) : null
      return file ? (lastPromptSaid(await tailOfFile(file, CUTOFF_TAIL))?.words ?? null) : null
    }
    this.recorder.turn(settled ?? run.id, { token: run.token, end, words })
  }

  /** End everything: this process is stopping, and nothing it started may outlive it. */
  endAll(): void {
    this.toolCalls?.stop()
    for (const run of this.runs.values()) {
      run.stopping = true
      kill(run.pty)
      /* This process is going: the session's folder goes now, not when the pty says it exited. */
      removeKit(run.plugin, this.options.agentsDir)
    }
  }
}

/* ------------------------------------------------------------------------ *
 * The one set of runs this process has, and the socket in front of it
 * ------------------------------------------------------------------------ */

const HELD = Symbol.for('kehikot.codex.runs')

/**
 * This process's runs, found again by whoever asks.
 *
 * On `globalThis` rather than at module scope, because Vite restarts its dev
 * server IN PROCESS when the config or anything it imports changes, and the
 * restarted server imports this file afresh. A registry at module scope would
 * be a second, empty one, with the first one's sessions still running and
 * nothing left that could find or end them.
 */
/**
 * The projects this module keeps its folder in, asked of the host at start and on a slow clock
 * (`projects.mine`, protocol 2.76.0), each taken in as if a page framed in it had asked (`know`).
 * Without it, after a restart, the asleep conversations of a project nobody has opened since are not
 * listed for delivery, so a message to one waits until the person opens that project. A host too
 * old to answer, or one that does not grant `agents:message`, is asked no more: a project is then
 * known when it is opened, as before.
 */
export const keptProjects = projectWatcher(ID, projectRoot)

/**
 * This module's message delivery loop (protocol `messageDelivery`): what it types into a session, and
 * that a working session is not typed into (`queues: false`, Jalez/kehikko#1066). The protocol's loop does not poll the host (2.103.0):
 * it asks when the host knocks (`agent.delivery`), when a session is first listed, and every few minutes as a
 * safety. `sessions` is the runs' own list; the conformance test hands it one session to watch the loop idle.
 */
export function deliveryOf(runs: Runs, log: (line: string) => void = () => {}, sessions: () => DeliverySession[] = () => runs.deliverySessions(), ask: typeof askHost = askHost, now = Date.now) {
  /* What the protocol's delivery keeps of a peek (2.163.0, `messages.peek`: every session due in one question), except for a conversation listed only for its question (`answersOnly`): what wakes
     that one is a word to it alone — the person's, or another conversation's once per question (#694, `answersQuestion`);
     never a module's notice. */
  const filter = questionFilter(runs)
  return messageDelivery({
    module: 'kehikot.codex', queues: false, durable: true, now, sessions, filter, asker: ask,
    type: (key, text, messages) => submission(report => runs.deliver(key, text, messages, report)),
    resume: (key, text, messages) => submission(report => runs.resumeFor(key, text, messages, report)),
    log,
  })
}

export function theRuns(log: (line: string) => void = () => {}): Runs {
  return sessionProcess<Runs>(HELD, ID, log, {
    Runs, headless, askedProviders, deliveryOf, keptProjects, sweepKits,
    load: () => import('./pty.ts'),
    afterProjects() {
      /* Skills a session of a process that stopped without ending them held: let go of now (agentSkills.ts). */
      try {
        for (const line of [...sweep(), ...sweep(codexSkillsDir())]) log(`codex: ${line}`)
      } catch {
        /* Swept when the next session ends. */
      }

      /* And what is kept for every conversation re-synced against the modules as they are now: now,
         and every RESYNC_EVERY while this process runs. */
      const resync = () => {
        resyncEverywhere({ filesFor })
          .then((lines) => {
            for (const line of lines) log(`codex: ${line}`)
          })
          .catch(() => {
            /* Tried again at the next resync. */
          })
      }
      resync()
      setInterval(resync, RESYNC_EVERY).unref?.()
    },
  })
}

/** The headless emulator behind a run, and the addon that writes its screen out. */
export async function headless(cols: number, rows: number): Promise<Screen> {
  return screenOf(cols, rows, Promise.all([import('@xterm/headless'), import('@xterm/addon-serialize')]))
}

/** The least a server has to be for this to attach to it (Vite's may be HTTP/2, which is not `http.Server`). */
export interface Upgradable extends UpgradeServer<IncomingMessage, Duplex, Buffer> {}

/** The path the socket answers on. */
export { SOCKET } from 'kehikot-agent-kit/serve/session-server'

export const { serveSessions, sessionSockets } = sessionServers<Run, Opening, Runs>(
  'codex', SOCKET, fenced, theRuns, opening,
  (runs, said, viewer) => (said.what === 'install' ? runs.install(said, viewer) : said.what === 'watch' ? Promise.resolve(runs.watchOne(said, viewer)) : runs.open(said, viewer)),
)
