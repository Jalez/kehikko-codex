import { expect, test } from 'bun:test'
import { TURN_REMINDER } from 'kehikot-module-protocol'
import { movedOn } from '../cutoff.ts'

test('neither generation of turn reminder counts as a new prompt after a cutoff', () => {
  const prompt = (text: string) => JSON.stringify({
    type: 'event_msg', timestamp: '2026-12-30T12:00:00Z',
    payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ text }] } },
  })
  const old = "[Kehikot] Your turn ended without saying how. If the work is done, call tell_finished with done; if you need the person, call tell_finished with needs-decision and the question; if you're waiting on something, set up a wake. Then stop."
  const history = [prompt(old), prompt(' ' + TURN_REMINDER + '\n')].join('\n')
  expect(movedOn(history, 0)).toBe(false)
  expect(movedOn(history + '\n' + prompt(TURN_REMINDER + ' What does this mean?'), 0)).toBe(true)
})
