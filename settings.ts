import { AGENT_DEFAULTS, MODEL, agentSettingFields, agentSettingIssue, agentSettingsOf, type AgentSettings } from 'kehikot-agent-kit/serve/settings'
import { KEHIKOT_DIR, settingsDeclarationSchema, type SettingField } from 'kehikot-module-protocol'

import { foldersIssue, foldersOf } from './folders.ts'

/**
 * Codex's settings as a host shows them (protocol 2.15.0, `declares.settings`), kept in the
 * project's `.kehikot/codex/settings.json` — the same file the page's toggle writes, in the same
 * format. Pure; the door is in `doors.ts`, the arguments a setting becomes are `sessionFlags`.
 *
 * Each is the person's (`personOnly`): an agent is refused. Resuming a conversation a restart cut
 * off sends a sentence on the person's account; the model and its effort change what a session
 * costs; how often Codex asks before it acts is theirs to say.
 *
 * What is NOT a setting here, on purpose: the sandbox. A session opened here has the sandbox the
 * same `codex` would have in a terminal in that folder (the person's `config.toml`), and nothing
 * on this page or this door can widen it. The approval choice can only make Codex ask, or stop it
 * asking — never let a command out of the sandbox without asking (`--dangerously-bypass-approvals-and-sandbox`
 * is never passed, and `--approve-for-me` only as below).
 *
 * "Permission mode for runs that spaces start" (`spaceRunMode`) is for conversations Kehikot starts for a space
 * (`agent.tasks`'s `start`: start_in_space, a plan's step), never for one the person opens. Nobody watches those, so an
 * approval question stops one until it gives up. `auto` (the default) is Codex's auto-review, `--approve-for-me`: the
 * workspace-write sandbox, and a reviewer agent answers what would have asked the person. `never` is the
 * workspace-write sandbox with approvals `never`: what needs more fails and Codex is told. `yours` is no flag, the
 * person's own config. A run that only reads stays read-only over all of them (`READ_ONLY_ARGS`, last on the line).
 *
 * The one exception, and it is the person's: "Other folders sessions may work in" (`folders`,
 * folders.ts). Each folder becomes one more `--add-dir`, which Codex makes writable beside the
 * project in its workspace-write sandbox, as the project is. Each folder is checked
 * (`folderIssue`); an agent cannot change the list; a command that leaves the sandbox still asks
 * as "When Codex asks before acting" says.
 *
 * The common ones — resume, the model, other folders, the protocol's three — are the agent kit's
 * (`agentSettingFields`), declared in the one order every agent module uses; the effort and the approvals
 * are Codex's own, after the model.
 */

export const SETTINGS_FILE = `${KEHIKOT_DIR}/codex/settings.json`

/** The reasoning efforts Codex 0.164.0 takes (`model_reasoning_effort`), and none: the model's own default. */
const EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh'] as const

/** "Permission mode for runs that spaces start" left to the person's own Codex config: no flag, the behaviour before it. */
export const SPACE_RUN_YOURS = 'yours'

export const SETTINGS: SettingField[] = agentSettingFields(
  {
    resume: 'A conversation a restart stopped mid-turn is told what happened when you open it again, and carries on. Off: it waits for you.',
    model: 'as Codex names it (for example gpt-5.5). Empty: what your Codex config says.',
    folders:
      'Folders outside this project that sessions here may also work in, one absolute path a line. In Codex these folders are writable: its sandbox lets a session edit there as in the project. Commands that leave the sandbox still ask as the approvals setting says. Applies when a session starts or restarts.',
  },
  settingsDeclarationSchema.parse([
    {
      key: 'effort',
      label: 'Reasoning effort',
      description: 'How hard the model thinks before it answers, for sessions started or resumed here. Your Codex config decides when this is left at its default.',
      type: 'choice',
      choices: [{ value: 'default', label: 'Codex config' }, ...EFFORTS.map((one) => ({ value: one, label: one }))],
      default: 'default',
      personOnly: true,
    },
    {
      key: 'approvals',
      label: 'When Codex asks before acting',
      description: 'Ask when it needs to: Codex asks before a command leaves its sandbox. Never ask: such a command fails and Codex is told. Neither lets anything out of the sandbox unasked.',
      type: 'choice',
      choices: [
        { value: 'default', label: 'Codex config' },
        { value: 'on-request', label: 'Ask when it needs to' },
        { value: 'never', label: 'Never ask' },
      ],
      default: 'default',
      personOnly: true,
    },
    {
      key: 'spaceRunMode',
      label: 'Permission mode for runs that spaces start',
      description:
        'For conversations Kehikot starts for a space, never for ones you open. Nobody is watching those, so a question asking for your approval stops one until it gives up. A run that only reads stays read-only whatever this says. Applies when a run starts or resumes.',
      type: 'choice',
      choices: [
        { value: SPACE_RUN_YOURS, label: 'Your default: asks as your Codex config says, so it usually stalls' },
        { value: 'auto', label: 'Auto-review: sandboxed; a reviewer answers what would ask you' },
        { value: 'never', label: 'Never ask: sandboxed; what needs more fails and Codex is told' },
      ],
      default: 'auto',
      personOnly: true,
    },
  ]),
)

/** A project's settings for this module: the agent kit's shape, and Codex's effort and approvals. */
export interface Settings extends AgentSettings {
  effort: string
  approvals: string
  /** The permission mode a conversation Kehikot starts for a space runs in (`SPACE_RUN_YOURS` for the person's own). */
  spaceRunMode: string
}

export const DEFAULTS: Settings = { resumeCutOff: AGENT_DEFAULTS.resumeCutOff, model: AGENT_DEFAULTS.model, effort: 'default', approvals: 'default', spaceRunMode: 'auto',wakeOnMessages: AGENT_DEFAULTS.wakeOnMessages, actOnMessages: AGENT_DEFAULTS.actOnMessages, remindTurnEnd: AGENT_DEFAULTS.remindTurnEnd, folders: [] }

/** Why `value` cannot be setting `key`, or null: the kit's one check, the folders by `foldersIssue`. */
export function settingIssue(key: string, value: unknown): string | null {
  return agentSettingIssue(SETTINGS, key, value, foldersIssue)
}

/** Settings off a file, each value the default where the file says nothing it could be; folders by spelling only. */
export function settingsOf(raw: unknown): Settings {
  return agentSettingsOf(raw, SETTINGS, foldersOf, DEFAULTS)
}

/**
 * The `-c` arguments a project's settings give a session started or resumed here: the model, its
 * effort, and when to ask. Nothing for a setting left at its default — the person's own Codex
 * config then decides, as in any terminal.
 */
export function sessionFlags(settings: Settings): string[] {
  const out: string[] = []
  if (settings.model && MODEL.test(settings.model)) out.push('-c', `model=${JSON.stringify(settings.model)}`)
  if ((EFFORTS as readonly string[]).includes(settings.effort)) out.push('-c', `model_reasoning_effort=${JSON.stringify(settings.effort)}`)
  if (settings.approvals === 'on-request' || settings.approvals === 'never') out.push('-c', `approval_policy=${JSON.stringify(settings.approvals)}`)
  return out
}
