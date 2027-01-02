import { spaceHereCommand } from 'kehikot-agent-kit/page/space-here'
import { hereWords, moduleHere, type HereNeeds as Needs, recordedFolder } from 'kehikot-agent-kit/serve/here'

import { freshToken } from './doorConfig.ts'
import { placeOf, projectIdAt, rememberPlaced, type Showing } from './live.ts'
import { ID } from './manifest.ts'
import { placeKey } from './place.ts'
import { placeSpace } from './spaces.ts'
import { folderOfRecord, type Program } from './program.ts'
import * as record from './record.ts'

/**
 * `$kehikot-here`: a person types it in a Codex conversation, and that conversation is
 * assigned to the kehikko they have on screen.
 *
 * A conversation started from a Codex container does not need it: it is filed under the place it
 * was started at by itself, the same way (`autoFile` in context.ts). `$kehikot-here` is for one
 * started anywhere else, and for moving one.
 *
 * ## Why a skill can, where the MCP door cannot
 *
 * Codex never tells an MCP server which conversation is calling. A command it runs is different:
 * Codex sets `CODEX_THREAD_ID` to the conversation's own id for every command (measured on
 * 0.164.0). The skill (`plugin/skills/kehikot-here/SKILL.md`, in Codex's format) has the model run
 * one `curl` to `POST /api/here?session=$CODEX_THREAD_ID&say=<words>` on this module's port —
 * outside the sandbox, which blocks loopback, so the person approves it — and repeat the answer.
 * Its `agents/openai.yaml` keeps the model from using it unasked.
 *
 * ## What the door believes, and what it does not
 *
 * Anything on this machine can reach the door without a ticket, so the id it is given is a claim.
 * It is believed only for a conversation a Codex process holds RIGHT NOW (its lock file, `active`
 * in program.ts), and only in that conversation's own folder: the folder its record names is the
 * project, and it must be a project the host holds. When that cannot be asked, the record's folder
 * has to be a project this server knows. An id nothing has seen is refused.
 *
 * The target is never guessed: the place a framed page of this module has on screen in that
 * project, with a Codex container on the open kehikko (`Runs.showingIn`). None, or more than one,
 * is said with the kehikot to choose from (`kehikko: <key>`), and nothing is written.
 *
 * What it can do is what "Assign here" in the container does: file one conversation under one
 * place of its own project, and make it that place's own when it had none or `own` was said. It
 * starts, ends and types nothing, and what it writes is undone the same way as a press.
 *
 * `$kehikot-here off` is the container's "Disconnect this conversation" for a conversation that is
 * on screen in none (one in an outside terminal): it is taken off every place, and stays off until
 * somebody assigns it again.
 */

export type HereNeeds = Needs<Program, Showing, NodeJS.ProcessEnv>

export function here(id: string, say: string, needs: HereNeeds): Promise<string> {
  return moduleHere<record.NamedPlace, record.Places['places'][string], record.Places>(id, say, needs, {
    words: hereWords(spaceHereCommand('$'), 'Codex', 'a'),
    where: (one) => recordedFolder(one, needs, folderOfRecord),
    module: ID, record, freshToken, projectIdAt, rememberPlaced, placeOf, placeKey, placeSpace,
  })
}
