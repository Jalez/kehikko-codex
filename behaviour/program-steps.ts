import { lastPromptSaid, midTurn } from '../cutoff.ts'
import { readLines, contextOf } from '../meter.ts'
import { sessionFlags, settingsOf } from '../settings.ts'
import { expect } from 'bun:test'
import { defineSteps } from 'kehikot-agent-kit/behaviour/gherkin'

import { placeKey } from '../place.ts'
import { assign, disconnect, isDetached, ownOf, readPlaces } from '../record.ts'
import type { CodexWorld } from './world.ts'
import { rows } from '../dev/rows.ts'
import { PROGRAM, spaceRunFlags, spaceRunModes } from '../program.ts'
import { skillsText } from '../skills.ts'

// CLI arguments and host controls are observable without opening an account.
export class ProgramWorld {
  id = ''
  args: string[] = []
  events: string[] = []
  controls: (typeof rows)[number] = rows[0]!
  text = ''
  async end() {
    this.events.length = 0
    this.args.length = 0
  }
}

const launchSteps = defineSteps<ProgramWorld>(step => {
  // Start and resume the selected conversation
  step("a new Codex conversation", w => {
    w.id = PROGRAM.newId()
    expect(PROGRAM.isId(w.id)).toBe(true)
  })
  step("I start Auth", w => {
    w.args = PROGRAM.fresh(w.id, 'Auth', 'Fix login')
  })
  step("the initial launch uses the Codex start arguments", w => {
    expect(w.args).toEqual(['Fix login'])
  })
  step("I reopen the recorded conversation", w => {
    w.args = PROGRAM.resume(w.id, 'Auth')
  })
  step("the launch selects its exact session", w => {
    expect(w.args).toEqual(['resume', w.id])
  })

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

  // Read the invocation rule for a manual skill
  step("a module offers a manual skill", w => {
    w.text = 'show-plan'
  })
  step("the session notes list it", w => {
    w.text = skillsText([{ name: w.text, description: 'Read the plan', implicit: false, state: 'callable', by: 'Plans', module: 'plans' }])!
  })
  step("I see the command and who may invoke it", w => {
    expect(w.text).toContain('$show-plan')
    expect(w.text).toContain('Read the plan Only when the person types it.')
  })

  // Keep an ambiguous brief out of command parsing
  step("I start with the brief --help", w => {
    w.args = PROGRAM.fresh(w.id, 'Auth', '--help')
  })
  step("the brief is delivered as task text", w => {
    expect(w.args).toEqual(['Task: --help'])
  })
})

const menuSteps = defineSteps<ProgramWorld>(step => {
  // Choose another conversation and control context
  step("the introduction is open beside a build conversation", w => {
    w.controls = rows[0]!
  })
  step("I inspect the conversation menu", w => {
    const menu = w.controls.header.find(item => item.id === 'conversation')
    if (menu?.kind !== 'switch') throw Error('Missing chooser')
    w.args = menu.options.map(option => option.label)
  })
  step("I can switch, start or disconnect and inspect the notes", w => {
    expect(w.args).toEqual(['Write the intro', 'Fix the build', 'New conversation', 'Disconnect this conversation'])
    expect(w.controls.header).toContainEqual(expect.objectContaining({ id: 'told' }))
  })
  step("I can compact while clearing requires confirmation", w => {
    expect(w.controls.footer).toContainEqual(expect.objectContaining({ id: 'compact' }))
    expect(w.controls.footer).toContainEqual(expect.objectContaining({ id: 'clear', confirm: true }))
  })

  // Connect an unplaced conversation
  step("a new conversation, not connected yet", w => {
    w.controls = rows.find(row => row.name === 'a new conversation, not connected yet')!
  })
  step("I inspect the footer", w => {
    w.args = w.controls.footer.map(item => item.id)
  })
  step("the footer offers copy-here", w => {
    expect(w.controls.footer.find(item => item.id === 'copy-here')).toMatchObject({ copy: { plain: '$kehikot-here' } })
  })

  // Recover after the project moves
  step("the session ended, its folder renamed", w => {
    w.controls = rows.find(row => row.name === 'the session ended, its folder renamed')!
  })
  step("the footer offers restart-moved and dismiss-moved and resume", w => {
    expect(w.args).toEqual(expect.arrayContaining(["restart-moved", "dismiss-moved", "resume"]))
  })

  // Inspect a failed installation and retry
  step("nothing connected, the program missing", w => {
    w.controls = rows.find(row => row.name === 'nothing connected, the program missing')!
  })
  step("the footer offers install-log and try-again", w => {
    expect(w.args).toEqual(expect.arrayContaining(["install-log", "try-again"]))
  })
})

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

export const programSteps = [...launchSteps, ...menuSteps, ...sessionSteps]

const auth = { epic: 'auth', parts: [], kehikko: { key: 'k1a2b3c4' }, kehikkoName: 'Development' }

function record(project: string) {
  const result = readPlaces(project)
  if (!result.ok) throw Error(result.error)
  return result.value
}

export const connectionSteps = defineSteps<CodexWorld>(step => {
  step('I disconnect the own conversation in Auth', w => {
    const id = ownOf(record(w.project), placeKey(auth))
    if (!id) throw Error('Auth has no conversation')
    const result = disconnect(w.project, id)
    if (!result.ok) throw Error(result.error)
  })
  step('Auth has no owner and the disconnected session is kept', w => {
    const places = record(w.project)
    expect(ownOf(places, placeKey(auth))).toBeNull()
    expect(Object.keys(places.sessions).filter(id => isDetached(places, id))).toHaveLength(1)
  })
  step('I reconnect the detached session as the own conversation', w => {
    const places = record(w.project)
    const id = Object.keys(places.sessions).find(id => isDetached(places, id))
    if (!id) throw Error('Missing detached conversation')
    const result = assign(w.project, auth, id, { own: true })
    if (!result.ok) throw Error(result.error)
    expect(isDetached(result.value, id)).toBe(false)
  })
})
