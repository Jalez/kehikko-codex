import { TURN_REMINDER, isResumeLine } from 'kehikot-module-protocol'

/**
 * What a conversation's own record says about how it ended: whether its last turn was still under
 * way, and whether the person has moved on since something was said about it.
 *
 * ## What is read, and it is the whole list
 *
 * Codex 0.164.0 writes a conversation as rows of `{ timestamp, type, payload }`. Measured with a
 * scratch `CODEX_HOME` and a stand-in for the model:
 *
 *     a turn begins            event_msg  task_started   { turn_id, … }
 *     a turn ends              event_msg  task_complete  { turn_id, last_agent_message, … }
 *     Esc interrupted it       event_msg  turn_aborted   { turn_id, reason: "interrupted" }
 *     the person said          event_msg  item_completed { item: { type: "UserMessage", content } }
 *
 * A process killed mid-turn — this module's server stopping, which ends the Codex in its pty —
 * leaves a `task_started` with nothing after it. That is the whole of `midTurn`. Of what the person
 * said, only that they said something after a moment is read (`movedOn`), never what.
 *
 * ## What Codex does not have
 *
 * Claude Code writes a `<task-notification>` into a transcript for each background task that a
 * session's end cut off, and the Claude module tells the person about them. Codex's background
 * terminals are the process's own and end with it, and nothing about them is written; so the one
 * kind said here is the turn itself (`turn`), which this module adds when a restart cut one off
 * (`recover` in live.ts). `cutOffs` finds none in a transcript.
 */

/** Which way something did not finish: `turn` is a turn a restart cut off. The others are kept for the record's format. */
export type CutKind = 'turn' | 'ended' | 'stopped' | 'failed'

export interface CutOff {
  /** When it was found, in milliseconds. */
  at: number
  kind: CutKind
  /** One line, for the person. */
  summary: string
  tasks: number
}

export const SUMMARY_CHARS = 90

interface Row {
  type?: unknown
  timestamp?: unknown
  payload?: { type?: unknown; item?: { type?: unknown; content?: unknown } } | null
}

const rows = function* (text: string): Generator<Row> {
  for (const raw of text.split('\n')) {
    const trimmed = raw.trim()
    if (!trimmed.startsWith('{')) continue
    try {
      yield JSON.parse(trimmed) as Row
    } catch {
      /* A tail that began mid-line. */
    }
  }
}

const timeOf = (row: Row): number => (typeof row.timestamp === 'string' ? Date.parse(row.timestamp) : NaN)

/** Background work a transcript says was cut off. Codex writes none (see "What Codex does not have"). */
export function cutOffs(_text: string): CutOff[] {
  return []
}

const said = (row: Row): string => {
  const content = row.payload?.item?.content
  return Array.isArray(content) ? content.map((part: unknown) => (typeof part === 'object' && part !== null ? String((part as { text?: unknown }).text ?? '') : '')).join('') : ''
}

/** What the person's own words start with in what Kehikot types into a conversation (`typedMessages`): an answer from the Inbox is theirs, a module's report or another session's note (under `⟦…⟧` too) is not. */
export const PERSON_FRAME = '\u27e6Your person via '
/** A prompt Kehikot typed into the conversation, and not for the person: a module's report, another session's note, its own reminder. It wakes the conversation, and is not the person saying something. */
export function typedNotice(said: string): boolean {
  return said.trim() === TURN_REMINDER || (said.startsWith('\u27e6') && !said.includes(PERSON_FRAME))
}

/**
 * When the person last said something in the conversation: a prompt they typed. A line of this
 * module's own (`except`) is not the person. Negative infinity for none.
 */
export function lastPrompt(text: string, except: readonly string[] = []): number {
  return lastPromptSaid(text, except)?.at ?? Number.NEGATIVE_INFINITY
}

/**
 * The person's last prompt and when they said it, by the same rule as `lastPrompt`: what a step's record
 * says they said (stepRecord.ts), as a summary line made there. Null for none.
 */
export function lastPromptSaid(text: string, except: readonly string[] = []): { at: number; words: string } | null {
  let last: { at: number; words: string } | null = null
  for (const row of rows(text)) {
    if (row.type !== 'event_msg' || row.payload?.type !== 'item_completed' || row.payload.item?.type !== 'UserMessage') continue
    const words = said(row).trim()
    if (!words || isResumeLine(words) || typedNotice(words) || except.some((line) => words === line)) continue
    const at = timeOf(row)
    if (Number.isFinite(at) && (last === null || at > last.at)) last = { at, words }
  }
  return last
}

/** Whether the person said something in the conversation after `after` (`lastPrompt`). */
export function movedOn(text: string, after: number, except: readonly string[] = []): boolean {
  return lastPrompt(text, except) > after
}

/** Whether the conversation's last turn was still under way when its record stopped growing. */
export function midTurn(text: string): boolean {
  let open = false
  for (const row of rows(text)) {
    if (row.type !== 'event_msg') continue
    const kind = row.payload?.type
    if (kind === 'task_started') open = true
    else if (kind === 'task_complete' || kind === 'turn_aborted') open = false
  }
  return open
}

/** The words for what was cut off: the label's tail, and the detail. */
export function cutOffWords(open: readonly CutOff[]): { said: string; detail: string } {
  if (open.some((one) => one.kind === 'turn')) {
    return { said: 'its turn was cut off when Kehikot restarted', detail: 'Open it to carry on: it is told what happened when you do, unless “Resume conversations cut off by a restart” is off.' }
  }
  const count = open.reduce((sum, one) => sum + one.tasks, 0)
  const tasks = `${count} background task${count === 1 ? '' : 's'}`
  return { said: `${tasks} ${count === 1 ? 'was' : 'were'} cut off or failed`, detail: open.map((one) => one.summary).join('; ') }
}
