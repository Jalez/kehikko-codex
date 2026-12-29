import { checkConversationRows } from 'kehikot-agent-kit/behaviour/rows'
import { expect, test } from 'bun:test'
import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PROGRAM } from '../program.ts'
import { placeKey } from '../place.ts'
import { assign, attach, detach, follow, note, readPlaces, rename } from '../record.ts'
import { change } from '../recordStorage.ts'

const root = { epic: null, parts: [], kehikko: null }
const key = placeKey(root)
test('rename and remove a historical row without changing the open conversation', () => checkConversationRows({
  project: realpathSync(mkdtempSync(join(tmpdir(), 'conversation-rows-'))),
  target: PROGRAM.newId(), active: PROGRAM.newId(),
  placeKey, assign, attach, detach, note, readPlaces, rename, change, expect,
}))

test('Codex keeps the custom name when the program continues under a new id', () => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'conversation-follow-')))
  const active = PROGRAM.newId()
  const target = PROGRAM.newId()
  expect(assign(project, root, active, { own: true }).ok).toBe(true)
  expect(rename(project, key, active, 'My name').ok).toBe(true)
  const moved = follow(project, active, target, { label: 'Program title', expectedHome: key })
  if (!moved.ok) throw new Error(moved.error)
  expect(moved.value.sessions[target]?.customName).toBe('My name')
  expect(rename(project, key, active, 'Old id').ok).toBe(false)
})
