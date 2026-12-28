import { recordIgnore, recordStorage } from 'kehikot-agent-kit/record/storage'
import { refusedFolders } from './folders.ts'
import { DEFAULTS, settingsOf } from './settings.ts'
import { ID } from './manifest.ts'
import { tidy, empty } from './recordModel.ts'

export const IGNORE = recordIgnore('Codex', `(Codex's own folder, ~/.codex), so the list means little
# anywhere else, and it holds the first line of what was asked in each.`)

export const { readPlaces, readSettings, readRefusedFolders, writeSettings, flushRecord, recordParses, change, projectRoot } = recordStorage({
  ID, IGNORE, empty, tidy, DEFAULTS, settingsOf, refusedFolders,
  strict: {
    blocked: 'The Codex record path is blocked by a file.',
    check: 'Could not read the Codex record folder.',
    create: 'Could not create the Codex record folder.',
    save: 'Could not save the Codex attachment. Check the project folder and try again.',
  },
})
