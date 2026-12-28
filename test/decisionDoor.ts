import { join } from 'node:path'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { decisionDoor as listen } from 'kehikot-agent-kit/behaviour/decision-steps'
import { answer } from '../doors.ts'

export const promptShell = {
  join, copyFileSync, mkdirSync, writeFileSync, source: join(import.meta.dir, '..', 'context.sh'),
  decisionDoor: () => listen(answer, options => Bun.serve(options)),
  execute: (hook: string, input: string) => Bun.spawn(['/bin/sh', hook, 'UserPromptSubmit'], { stdin: new Blob([input]) }).exited,
}
