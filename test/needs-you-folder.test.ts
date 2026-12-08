import { describe, expect, test } from 'bun:test'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { activityItemsSchema } from 'kehikot-module-protocol'
import { CANT_TELL } from 'kehikot-agent-kit/serve/needs-you'

import { activityRows, movedWord, waitingOf, type Run } from '../live.ts'
import { born, recordedFolder, readPlaces } from '../record.ts'

/*
 * A needs-you item says its place and what it waits for (Jalez/kehikko#561), and a conversation keeps the folder it was
 * started in (protocol 2.117.0): the kit's rules, as this module feeds them.
 */

const run = (over: Record<string, unknown>): Run =>
  ({ what: 'session', ended: false, state: 'needs-you', id: 'a', settled: 'a', label: 'draft', at: { epic: 'thesis', parts: ['results'], space: ['thesis', 'results', 'tables'], kehikko: { key: '4072c9e5' } }, stateSince: 1000, background: 0, turned: true, seen: false, looking: new Set(), projectPath: '/p', cwd: '/p', ...over }) as unknown as Run

describe('what a session waits for', () => {
  test('an approval: the tool and its command, from the PermissionRequest hook’s input', () => {
    expect(waitingOf({ tool_name: 'Bash', tool_input: { command: 'git push origin main' } })).toEqual({ permission: { tool: 'Bash', command: 'git push origin main' } })
    expect(waitingOf({ tool_name: 'apply_patch', tool_input: {} })).toEqual({ permission: { tool: 'apply_patch', command: null } })
  })

  test('nothing said: null, and the item says it can’t tell', () => {
    expect(waitingOf(undefined)).toBeNull()
    expect(waitingOf({ tool_input: { command: 'ls' } })).toBeNull()
    expect(activityRows([run({})])[0]!.detail).toBe(CANT_TELL)
  })

  test('the item names the whole space, the tool and its command, and is a question answered in the session', () => {
    const [row] = activityRows([run({ waiting: { permission: { tool: 'Bash', command: 'rm -rf build' } } })])
    expect(row!.place).toEqual({ epic: 'thesis', parts: ['results'], space: ['thesis', 'results', 'tables'], kehikko: '4072c9e5' })
    expect(row!.detail).toBe('waiting for your permission to use Bash: rm -rf build')
    expect(row!.question).toEqual({ text: 'waiting for your permission to use Bash: rm -rf build', to: { module: 'kehikot.codex', session: 'a' } })
    expect(row!.detail).not.toContain('a permission or an answer')
    expect(activityItemsSchema.safeParse([row]).success).toBe(true)
  })
})

describe('the folder a conversation runs in', () => {
  test('is kept at birth and read back; none for one in the project', () => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'kehikko-codex-folder-')))
    try {
      const place = { epic: 'thesis', parts: [], kehikko: null }
      born(project, place as never, '11111111-1111-4111-8111-111111111111', null, { folder: '/somewhere/worktree' })
      born(project, place as never, '22222222-2222-4222-8222-222222222222', null, {})
      expect(recordedFolder(project, '11111111-1111-4111-8111-111111111111')).toBe('/somewhere/worktree')
      expect(recordedFolder(project, '22222222-2222-4222-8222-222222222222')).toBeNull()
      const read = readPlaces(project)
      expect(read.ok && read.value.sessions['22222222-2222-4222-8222-222222222222']!.folder).toBeUndefined()
    } finally {
      rmSync(project, { recursive: true, force: true })
    }
  })

  test('a run in its worktree has not moved; one whose project was renamed has', () => {
    expect(movedWord({ projectPath: '/p', cwd: '/p-wt', folder: '/p-wt' }).moved).toBeNull()
    expect(movedWord({ projectPath: '/q', cwd: '/p', folder: null }).moved).toBe('/q')
  })
})
