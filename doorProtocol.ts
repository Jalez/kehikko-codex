import { doorProtocol } from 'kehikot-agent-kit/serve/dispatch'
import { establishBuild } from 'kehikot-module-protocol/serve'
import { MANIFEST as DECLARED, VERSION } from './manifest.ts'
import { isSkillPath, serveFrom, skillDeclarations } from './skills.ts'

export const { MANIFEST, servingAt, ours, MOST_READ, hostCheck, ok, bad } =
  doorProtocol(DECLARED, { serveFrom, skillDeclarations, isSkillPath })

/** What this process is built from, said in the manifest, at `/healthz`, in the page and on every answer. */
export const BUILD = establishBuild({ version: VERSION, dir: import.meta.dirname })
