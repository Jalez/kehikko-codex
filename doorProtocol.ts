import { manifestSchema, type Manifest } from 'kehikot-module-protocol'
import { establishBuild, hostHasProject, hostProject, NO_HOST_ANSWERED, type Reply } from 'kehikot-module-protocol/serve'
import { MANIFEST as DECLARED, VERSION } from './manifest.ts'
import { isSkillPath, serveFrom, skillDeclarations } from './skills.ts'

/**
 * The manifest as served: the one in manifest.ts with the skills this module offers (skills.ts),
 * written for Codex. It installs them itself (`installsSkills`), so a host shows them and installs
 * none of them for Claude Code.
 */
export const MANIFEST: Manifest = manifestSchema.parse({ ...DECLARED, declares: { ...DECLARED.declares, skills: skillDeclarations() } })

/**
 * Say the origin this process really serves on, once it is listening (vite.config.ts): the skills'
 * text is filled in for it, and the versions the manifest declares follow. In place, because the
 * manifest `doors()` serves is this object's `declares`, read on every request.
 */
export function servingAt(origin: string): void {
  serveFrom(origin)
  const skills = MANIFEST.declares?.skills
  if (skills) skills.splice(0, skills.length, ...skillDeclarations())
}

/** The paths `answer` and `stream` are asked about, under Vite (`doors()`) and the built server (`run`) alike. */
export const ours = (path: string): boolean => path === '/healthz' || path === '/mcp' || path.startsWith('/api/') || isSkillPath(path)

/** The largest body a door reads. */
export const MOST_READ = 64 * 1024

/** Whether the host holds a folder as a project: the protocol's question, here so a test can stand a host in. */
export const hostCheck = {
  has: (folder: string) => hostHasProject(folder),
  /** The same question, with "no host answered" kept apart from "not a project" (`null`): what `$kehikot-here` says (Jalez/kehikko#629). */
  says: async (folder: string): Promise<boolean | null> => {
    const said = await hostProject(folder)
    return said.project ? true : said.why === NO_HOST_ANSWERED ? null : false
  },
}

/** What this process is built from, said in the manifest, at `/healthz`, in the page and on every answer. */
export const BUILD = establishBuild({ version: VERSION, dir: import.meta.dirname })

export const ok = (body: unknown): Reply => ({ status: 200, body })
export const bad = (why: string, status = 400): Reply => ({ status, body: { ok: false, error: why } })
