import { randomBytes } from 'node:crypto'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ID } from './manifest.ts'
import { LAUNCH_SECRET_ENV } from 'kehikot-module-protocol/serve'
import { sessionDoors, type SessionDoor, configRemover, serverName } from 'kehikot-agent-kit/serve/host-place'
export { hostChangesOf, kehikkoSkillsOf, onStartingHost, type DoorsAsked, type ModuleOn, type SessionDoor, type HostPlace } from 'kehikot-agent-kit/serve/host-place'

/**
 * A session's Kehikot doors, each carrying its place (protocol 2.4.0).
 *
 * When this module starts or resumes a conversation it asks the host for the
 * doors the session should have — the host's own and those of the modules on
 * the place's kehikko — with the conversation's token on every URL
 * (`?kehikot-place=<token>`), and hands them to Codex for that one
 * process with `-c mcp_servers.<name>=…` (`doorArgs`). Every door the session calls then knows
 * which conversation is calling, and answers from this module's record of it
 * (`/api/kehikot/place`), whatever the person has switched the screen to.
 *
 * ## The names
 *
 * Each door goes under the name the person's agent config ALREADY uses for it
 * (the host reads that), so the session's entry replaces theirs by name — no
 * second copy of the same tools — and the person's other servers are kept. A door the person never connected is
 * added under the name the container's plug would give it.
 */

/** The name this module's own door goes under in a session's config when the host did not hand it (`withOwnDoor`): the one the notes name. */
export const OWN_DOOR = 'kehikko-codex'
export const { withOwnDoor, hostOrigins, launchKey, hostDoors, hostPlace } = sessionDoors(ID, OWN_DOOR, () => process.env)
export const removeConfig = configRemover(rmSync)
export const freshToken = (): string => randomBytes(32).toString('base64url')

/** A door's name as Codex takes one for an MCP server: letters, digits, `_` and `-` (a dot would split the `-c` path). */
export { serverName }

/**
 * The `-c` arguments that give one Codex process these doors: `mcp_servers.<name>={ url = … }`,
 * Codex's own MCP table in the session-flags layer (measured on 0.164.0: the server connects, and
 * `/mcp` lists it beside the person's own). A door under a name the person's `config.toml` also
 * uses replaces its address for this process; their other servers are kept.
 *
 * ## The token is on the command line
 *
 * Codex takes MCP servers for one process only as `-c` values (or as a file in `~/.codex`, which
 * this module never writes), so the door's address — and the place token in it — is in this
 * process's arguments, which other processes of this user can list. The token is a pointer, not a
 * credential (protocol 2.4.0, `PLACE_PARAM`): it names one conversation's record and grants
 * nothing a call could not do by naming the place. The Claude module keeps it in a 0600 file
 * because Claude Code can read one; Codex cannot.
 *
 * ## The launch key is NOT on the command line
 *
 * A host that keeps a launch secret (protocol 2.148.0) answers a door only with it, as the bearer
 * token. Each door names the variable that holds it instead, `bearer_token_env_var =
 * "KEHIKOT_LAUNCH_SECRET"` (Codex's config reference: "Environment variable sourcing the bearer token
 * for an MCP HTTP server"): the session runs with this module's environment (`personEnv` keeps the
 * variable), which is not listed like its arguments are. Without a secret (an older host) the doors
 * are as they were.
 */
export function doorArgs(doors: readonly SessionDoor[], secret: string | null = launchKey()): string[] {
  const seen = new Set<string>()
  const args: string[] = []
  const bearer = secret ? `,bearer_token_env_var=${JSON.stringify(LAUNCH_SECRET_ENV)}` : ''
  for (const door of doors) {
    const name = serverName(door.name)
    if (seen.has(name)) continue
    seen.add(name)
    args.push('-c', `mcp_servers.${name}={url=${JSON.stringify(door.url)}${bearer}}`)
  }
  return args
}

/** Where a session's folders are kept: this user's temporary folder, readable by this user alone. */
export function configDirOf(base = tmpdir()): string {
  return join(base, `kehikot-codex-${process.getuid?.() ?? 'user'}`)
}
