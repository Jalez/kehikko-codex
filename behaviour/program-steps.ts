import { manualSkillSteps, sessionStepsFor, ProgramScenario, connectionStepsFor, menuStepsFor } from 'kehikot-agent-kit/behaviour/program-steps'
import { lastPromptSaid, midTurn } from '../cutoff.ts'
import { readLines, contextOf } from '../meter.ts'
import { sessionFlags, settingsOf } from '../settings.ts'
import { expect } from 'bun:test'
import { defineSteps } from 'kehikot-agent-kit/behaviour/gherkin'

import { placeKey } from '../place.ts'
import { assign, disconnect, isDetached, ownOf, readPlaces } from '../record.ts'
import { rows } from '../dev/rows.ts'
import { PROGRAM, spaceRunFlags, spaceRunModes } from '../program.ts'
import { skillsText } from '../skills.ts'

// CLI arguments and host controls are observable without opening an account.
export class ProgramWorld extends ProgramScenario<(typeof rows)[number]> {
  constructor() { super(rows[0]!) }
}

const startSteps = sessionStepsFor(expect, 'Codex', PROGRAM,
  id => PROGRAM.fresh(id, 'Auth', 'Fix login'),
  () => ['Fix login'], id => ['resume', id],
)

const launchSteps = defineSteps<ProgramWorld>(step => {
  // Prepare without changing the project
  step("the host requests a read-only launch", w => {
    w.args = PROGRAM.readOnly!()
  })
  step("the launch uses the Codex read-only controls", w => {
    expect(w.args).toEqual(['--sandbox', 'read-only', '-c', 'approval_policy="never"'])
  })

  // Follow the turn through a request for help
  step("Codex reports activity, a request and the end of the turn", w => {
    w.events = ['UserPromptSubmit', 'AskUser', 'Interrupt']
  })
  step("the conversation works, needs me and finishes in order", w => {
    expect(w.events.map(event => PROGRAM.signal(event))).toEqual(['working', 'needs-you', 'finished'])
  })

  // Use a supported space setting and fall back on older versions
  step("Codex advertises auto", w => {
    w.text = '--approve-for-me'
  })
  step("a space requests auto", w => {
    w.args = spaceRunFlags('auto', { modes: spaceRunModes(w.text) })
  })
  step("the requested mode is passed", w => {
    expect(w.args).toEqual(["--approve-for-me"])
  })
  step("an older copy advertises no modes", w => {
    w.text = 'usage'
  })
  step("the launch leaves the program default alone", w => {
    expect(w.args).toEqual([])
  })

  // Keep an ambiguous brief out of command parsing
  step("I start with the brief --help", w => {
    w.args = PROGRAM.fresh(w.id, 'Auth', '--help')
  })
  step("the brief is delivered as task text", w => {
    expect(w.args).toEqual(['Task: --help'])
  })
})

const menuSteps = menuStepsFor(rows, '$kehikot-here', expect)

const sessionSteps = defineSteps<ProgramWorld>(step => {
  step("the rollout ends during work", w => {
    w.text = JSON.stringify({ type: 'event_msg', payload: { type: 'task_started' } })
  })
  step("the turn counts as cut off", w => {
    expect(midTurn(w.text)).toBe(true)
  })
  step("I interrupt the turn before restarting", w => {
    w.text += '\n' + JSON.stringify({ type: 'event_msg', payload: { type: 'turn_aborted' } })
  })
  step("the turn no longer needs recovery", w => {
    expect(midTurn(w.text)).toBe(false)
  })

  step("I asked to check the login", w => {
    w.text = JSON.stringify({ type: 'event_msg', timestamp: '2026-01-01T10:00:00Z', payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ text: 'Check login' }] } } })
  })
  step("a wake message follows my prompt", w => {
    w.text += '\n' + w.text.replace('Check login', 'Carry on').replace('10:00', '10:01')
  })
  step("the last personal prompt is still my request", w => {
    expect(lastPromptSaid(w.text, ['Carry on'])?.words).toBe('Check login')
  })

  step("a window of one hundred thousand tokens", w => {
    w.text = '100000'
  })
  step("Codex reports twenty thousand input tokens including five thousand cached", w => {
    w.text = JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { model_context_window: Number(w.text), last_token_usage: { input_tokens: 20000, cached_input_tokens: 5000 } } } })
  })
  step("the meter counts cached tokens once", w => {
    expect(contextOf(readLines(w.text))).toMatchObject({ tokens: 20000, percent: 20 })
  })

  step("I choose a project model", w => {
    w.text = 'gpt-5'
  })
  step("I request approval on demand", w => {
    w.args = sessionFlags(settingsOf({ model: w.text, approvals: 'on-request' }))
  })
  step("Codex gets both overrides", w => {
    expect(w.args).toContain('model="gpt-5"')
    expect(w.args).toContain('approval_policy="on-request"')
  })
})

export const programSteps = [...startSteps, ...manualSkillSteps(expect, '$show-plan', skillsText), ...launchSteps, ...menuSteps, ...sessionSteps]

export const connectionSteps = connectionStepsFor(expect, { readPlaces, ownOf, placeKey, disconnect, isDetached, assign })
