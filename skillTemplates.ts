import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { skillPath, skillTextIssue, type ModuleSkill } from 'kehikot-module-protocol'
import { askedHosts, launchSecretFile, originFor, preferred } from 'kehikot-module-protocol/serve'
import { PREFERRED_PORT } from './manifest.ts'

/**
 * The skills a Codex session started here is given, in Codex's own format.
 *
 * ## Codex's skills, as found (0.164.0, its docs and its source)
 *
 * A Codex skill is the same thing as a Claude Code one: a folder with a `SKILL.md` whose front
 * matter has `name` and `description` (the open agent skills format), optionally
 * `agents/openai.yaml` (`policy.allow_implicit_invocation: false` keeps the model from using it
 * unasked). Codex lists every skill it finds — name, description and the file's path — in a
 * `<skills_instructions>` block it gives the model, which opens the SKILL.md when the person names
 * the skill (`$name`) or the task matches. It finds them in `$CODEX_HOME/skills`, `~/.agents/skills`,
 * the project's `.agents/skills` up to its root, `/etc/codex/skills`, installed plugins and its own
 * bundled ones — and in no folder given for one process: there is no `--plugin-dir`, and
 * `skills.config` only turns a skill it already found on or off.
 *
 * ## So, installed where Codex reads them, and switched off where they do not belong
 *
 * Measured on 0.164.0 against a scratch `CODEX_HOME`: Codex lists a skill in its `$` menu, and runs
 * `$name`, only for a skill it found itself. So the skills a session is given are installed in
 * `~/.agents/skills` (agentSkills.ts), the user-wide folder that is not Codex's own configuration,
 * before the session starts, and held by it until it ends. `skills.config` from `-c` is ADDED to the
 * person's own entries (`[[skills.config]]` in their config.toml stays), and switches a skill off by
 * its path for that one process — a path not there yet included — so every Kehikot install a
 * session is not given is off in it (`disabled`, `disabledArgs`). Codex reads the list when the
 * session starts; a skill installed later does not appear in a running one.
 *
 * The session is still told its skills at its start (`skillsText`, said by context.ts through its
 * SessionStart hook): each as a `$name` it can call, and what was not installed and why.
 *
 * ## Which skills
 *
 * This module's own (`kehikot-here`), every skill of every module on the session's kehikko (those
 * whose door the host gave it), read at that module's origin, and the skills the host keeps for
 * every conversation (`everywhere`, protocol 2.23.0: Kehikot's own `kehikot-module` and every
 * module's, when the person's Settings say "Install every module's skills"). A kehikko-bound skill
 * (protocol 2.12.0, `needs`) only when every need is met by a module on the kehikko — judged on
 * their manifests (protocol 2.21.0), so a need for "a module that keeps an epic's steps" is met by
 * whichever does. A name a skill of the person's already has (`~/.agents/skills/<name>` without
 * Kehikot's marker, or `$CODEX_HOME/skills/<name>`) is not installed.
 *
 * ## The skills the person wrote for the kehikko
 *
 * The host hands them with the session's doors (protocol 2.53.0, `kehikkoSkills`), each a whole
 * SKILL.md in the open format Codex reads. They are taken first, so a name the person chose is
 * theirs and a module's skill by it is left out; written as the host gave them (no `forCodex`: the
 * person wrote them for any agent); and installed like a kehikko-bound skill, held by this session
 * (`KEHIKKO_OWN` in agentSkills.ts). The context does not list them among the modules' skills: the
 * notes say them under the kehikko's own heading, and which of them this session has (`kitHolds`).
 *
 * ## Written for Claude Code, given to Codex
 *
 * The modules' skills are written for Claude Code, which fills some things in when a skill loads
 * that Codex does not (`forCodex`): `${CLAUDE_SESSION_ID}` becomes `$CODEX_THREAD_ID`, which Codex
 * sets for every command it runs (measured); a `` !`command` `` line, which Claude Code runs
 * before the model reads the skill, becomes an instruction to run that command first — asking to
 * run it outside the sandbox, which blocks loopback (measured: `curl 127.0.0.1` fails inside it);
 * `$ARGUMENTS` is said to be what the person typed after the skill's name; `/name` is `$name`;
 * Claude Code's own front matter (`allowed-tools`, `argument-hint`, …) goes, and
 * `disable-model-invocation: true` becomes `allow_implicit_invocation: false`.
 */

/** This module's own skill templates: `plugin/skills/<name>/SKILL.md`, with the origin filled in. */
export const PLUGIN_DIR = join(import.meta.dirname, 'plugin')

export const ORIGIN_SLOT = '{{origin}}'
export const VERSION_SLOT = '{{version}}'
/**
 * Where the host's launch key file goes (protocol 2.152.0, `launchSecretFile`): `$kehikot-here`'s curl
 * reads the key from it into its `Authorization` header (`--variable`/`--expand-header`), so a
 * conversation Kehikot did not start can still reach this module's doors, and the key is never in the
 * skill, in argv, or printed. The file is the host's, 0600; nothing here reads or copies it.
 */
export const LAUNCH_KEY_SLOT = '{{launchKey}}'

/** The launch key file of the host this module answers to: the one that started it, else the first it would ask. */
export function launchKeyFile(env: Record<string, string | undefined> = process.env): string {
  const file = launchSecretFile(askedHosts(env)[0], env)
  /* The path sits in single quotes in the skill: one that holds a quote is left out (curl then says it cannot read it). */
  return file && !file.includes("'") ? file : ''
}

interface Offered {
  name: string
  summary: string
}

const OFFERED: readonly Offered[] = [
  {
    name: 'kehikot-here',
    summary: 'Type $kehikot-here in a Codex conversation to assign that conversation to the kehikko on screen in Kehikot.',
  },
]

const LOOPBACK_ORIGIN = /^http:\/\/127\.0\.0\.1:\d{1,5}$/

export let served = originFor(preferred(PREFERRED_PORT))

/** Say the origin this process is really on (`http://127.0.0.1:<port>`). Refuses anything else. */
export function serveFrom(origin: string): void {
  if (!LOOPBACK_ORIGIN.test(origin)) throw new Error(`not a loopback origin: ${JSON.stringify(origin)}`)
  served = origin
}

export const servedOrigin = (): string => served

export function skillTemplate(name: string): string | null {
  if (!OFFERED.some((one) => one.name === name)) return null
  return readFileSync(join(PLUGIN_DIR, 'skills', name, 'SKILL.md'), 'utf8')
}

const sha12 = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 12)

export function fill(template: string, origin: string, launchKey: string = launchKeyFile()): { text: string; version: string } {
  const placed = template.replaceAll(ORIGIN_SLOT, origin).replaceAll(LAUNCH_KEY_SLOT, launchKey)
  const version = sha12(placed)
  return { text: placed.replaceAll(VERSION_SLOT, version), version }
}

export function skillText(name: string, origin = served): string | null {
  const template = skillTemplate(name)
  return template === null ? null : fill(template, origin).text
}

/**
 * This module's skills, with their versions: the manifest's `declares.skills` (doors.ts). Written
 * for Codex, and the manifest says this module installs them itself (`installsSkills`, protocol
 * 2.23.0), so a host shows them and installs none of them for Claude Code. A session started here
 * is given them; one started elsewhere has them when the host keeps them for every conversation.
 */
export function skillDeclarations(origin = served): ModuleSkill[] {
  return OFFERED.map((one) => ({ name: one.name, summary: one.summary, version: fill(skillTemplate(one.name)!, origin).version }))
}

export function skillAt(path: string): { name: string; text: string } | null {
  for (const one of OFFERED) {
    if (skillPath(one.name) !== path) continue
    const text = skillText(one.name)
    if (text === null || skillTextIssue(text, one.name)) return null
    return { name: one.name, text }
  }
  return null
}

export const isSkillPath = (path: string): boolean => OFFERED.some((one) => skillPath(one.name) === path)

/* ------------------------------------------------------------------------ *
 * A Claude Code skill, said for Codex
 * ------------------------------------------------------------------------ */

/** What a skill is, once it is Codex's: its text, and what its list entry says. */
export interface CodexSkill {
  name: string
  description: string
  /** False when the skill is only for the person to run (`disable-model-invocation: true`). */
  implicit: boolean
  text: string
}

export const FRONT = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

/** The front matter's simple `key: value` lines; a quoted value is unquoted. */
function frontOf(text: string): { fields: Map<string, string>; body: string } {
  const match = FRONT.exec(text)
  const fields = new Map<string, string>()
  if (!match) return { fields, body: text }
  for (const raw of match[1]!.split(/\r?\n/)) {
    const said = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(raw)
    if (!said) continue
    let value = said[2]!.trim()
    if (value.startsWith('"') && value.endsWith('"') && value.length > 1) {
      try {
        value = JSON.parse(value) as string
      } catch {
        value = value.slice(1, -1)
      }
    } else if (value.startsWith("'") && value.endsWith("'") && value.length > 1) value = value.slice(1, -1).replaceAll("''", "'")
    fields.set(said[1]!.toLowerCase(), value)
  }
  return { fields, body: text.slice(match[0].length) }
}

/** A YAML double-quoted scalar. */
const yamlString = (text: string): string => JSON.stringify(text.replace(/[\r\n]+/g, ' '))

const LOADED_COMMAND = /^!`([^`]+)`\s*$/gm

/**
 * A skill written for Claude Code, as Codex is given it (see "Written for Claude Code, given to
 * Codex" above). Pure. A text that has none of Claude Code's own syntax is the same text with
 * Codex's front matter.
 */
export function forCodex(text: string, name: string): CodexSkill {
  const { fields, body } = frontOf(text)
  const implicit = fields.get('disable-model-invocation')?.toLowerCase() !== 'true'
  const own = (said: string) => said.replace(new RegExp(`(^|[\\s\`(“"'])/${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_-])`, 'g'), `$1$$${name}`)
  const description = own(fields.get('description') ?? '').slice(0, 1000)
  let said = own(body).replaceAll('${CLAUDE_SESSION_ID}', '$CODEX_THREAD_ID')
  let commands = 0
  said = said.replace(LOADED_COMMAND, (_line, command: string) => {
    commands += 1
    return [
      `Run this command first, with your shell tool, before going on (Claude Code runs it when the skill loads; Codex does not). It talks to Kehikot on this computer, at 127.0.0.1, which the sandbox blocks, so ask to run it outside the sandbox (\`sandbox_permissions: "require_escalated"\`, justification: "Ask Kehikot on this computer"). What it prints is what stands here:`,
      '',
      '```sh',
      command,
      '```',
    ].join('\n')
  })
  const notes: string[] = []
  if (said.includes('$ARGUMENTS')) notes.push(`\`$ARGUMENTS\` below is whatever the person wrote after \`$${name}\` (nothing, when they wrote nothing). Put their words in its place, quoted for the shell, in any command you run from this skill.`)
  if (commands) notes.push('A fenced command that says to run it first stands where Claude Code would have put its output: run it, then read on.')
  if (!implicit) notes.push(`Only the person runs this skill, by typing \`$${name}\`. Never use it on your own.`)
  const front = ['---', `name: ${name}`, `description: ${yamlString(description)}`, '---', ''].join('\n')
  const note = notes.length ? `> For Codex: ${notes.join(' ')}\n\n` : ''
  return { name, description, implicit, text: `${front}${note}${said.replace(/^\s*\n/, '')}` }
}
