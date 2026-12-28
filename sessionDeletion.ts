import { sessionDeletion } from 'kehikot-agent-kit/serve/session-deletion'
import { type DeletePort } from 'kehikot-agent-kit/serve/delete-extra'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { theRuns } from './live.ts'
import { PROGRAM, recordFile, sessionsRoot } from './program.ts'
import { disconnect, ownOf, readPlaces, sessionsAt } from './record.ts'

/** Runs `codex archive <id>` as the module runs the program (its binary, its environment); true when it archived. */
function archive(id: string): Promise<boolean> {
  const { file } = PROGRAM.find()
  if (!file) return Promise.resolve(false)
  return new Promise((done) => {
    const child = execFile(file, ['archive', id], { timeout: 20_000, env: PROGRAM.environment() }, (error) => done(!error))
    child.on('error', () => done(false))
    child.stdin?.end()
  })
}

/** Where Codex keeps a rollout file once archived (`archived_sessions`, beside `sessions`), else where it is. */
function archivedAt(file: string): string {
  const moved = join(dirname(sessionsRoot()), 'archived_sessions', basename(file))
  return existsSync(moved) ? moved : file
}

/**
 * What Delete needs of this module: the record, what is running, and Codex's own record of the conversation.
 * Codex's `codex archive <session>` archives a saved session by id, and it does not delete the rollout file: Codex
 * moves it aside (`archived_sessions`), so the file is said as left on disk, where it is now.
 */
export function deletePort(): DeletePort {
  return sessionDeletion({
    program: PROGRAM.name,
    readPlaces, sessionsAt, ownOf,
    find: id => theRuns().find(id),
    sessions: (path, ids) => PROGRAM.sessions(path, ids),
    disconnect,
    async wouldForget(projectPath, id) {
      const file = await recordFile(projectPath, id)
      return { removed: [], left: file ? [`Codex archives its saved session (codex archive), and its rollout file is kept, at ${archivedAt(file)}`] : [] }
    },
    async forget(projectPath, id) {
      const file = await recordFile(projectPath, id)
      if (!file) return { removed: [], left: [] }
      if (!(await archive(id))) return { removed: [], left: [file] }
      return { removed: [], left: [`Codex’s saved session is archived, its rollout file kept at ${archivedAt(file)}`] }
    },
  })
}
