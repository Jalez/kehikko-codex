import { PERSON_FRAME, promptHistory, rows } from 'kehikot-agent-kit/record/cutoff'
import { TURN_REMINDER, isResumeLine } from 'kehikot-module-protocol'
export { PERSON_FRAME, type CutOff, type CutKind, cutOffs, cutOffWords } from 'kehikot-agent-kit/record/cutoff'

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

export const SUMMARY_CHARS = 90

interface Row {
  type?: unknown
  timestamp?: unknown
  payload?: { type?: unknown; item?: { type?: unknown; content?: unknown } } | null
}

const said = (row: Row): string => {
  const content = row.payload?.item?.content
  return Array.isArray(content) ? content.map((part: unknown) => (typeof part === 'object' && part !== null ? String((part as { text?: unknown }).text ?? '') : '')).join('') : ''
}

// Older rollouts still contain the reminder from before protocol 2.219.
const previousReminder =
  '[Kehikot] Your turn ended without saying how. If the work is done, call tell_finished with done; if you need the person, '
  + "call tell_finished with needs-decision and the question; if you're waiting on something, set up a wake. Then stop."

/** A prompt Kehikot typed into the conversation, and not for the person: a module's report, another session's note, its own reminder. It wakes the conversation, and is not the person saying something. */
export function typedNotice(said: string): boolean {
  const text = said.trim()
  return text === TURN_REMINDER || text === previousReminder || (said.startsWith('\u27e6') && !said.includes(PERSON_FRAME))
}

/**
 * When the person last said something in the conversation: a prompt they typed. A line of this
 * module's own (`except`) is not the person. Negative infinity for none.
 */
export const { lastPromptSaid, lastPrompt, movedOn } = promptHistory<Row>((row) => {
  if (row.type !== 'event_msg' || row.payload?.type !== 'item_completed' || row.payload.item?.type !== 'UserMessage') return null
  const words = said(row).trim()
  if (!words || isResumeLine(words) || typedNotice(words)) return null
  return words
})

/** Whether the conversation's last turn was still under way when its record stopped growing. */
export function midTurn(text: string): boolean {
  let open = false
  for (const row of rows<Row>(text)) {
    if (row.type !== 'event_msg') continue
    const kind = row.payload?.type
    if (kind === 'task_started') open = true
    else if (kind === 'task_complete' || kind === 'turn_aborted') open = false
  }
  return open
}
