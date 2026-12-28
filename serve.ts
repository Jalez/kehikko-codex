#!/usr/bin/env bun
import { serveModule } from 'kehikot-agent-kit/serve/module-start'
import { inRecordedFolders } from './runFolder.ts'
import { run } from 'kehikot-module-protocol/run'
import * as doors from './doors.ts'
import { hostDoor } from './hostServices.ts'
import * as live from './live.ts'
import { PROGRAM } from './program.ts'
import * as manifest from './manifest.ts'

await serveModule(run, import.meta.dirname, manifest, doors, live,
  log => hostDoor(() => ({ program: inRecordedFolders(PROGRAM), runs: live.theRuns(log) })),
)
