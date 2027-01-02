import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { LEGACY_SPACE_HERE, SPACE_HERE } from 'kehikot-agent-kit/page/space-here'
import { skillPath, skillTextIssue } from 'kehikot-module-protocol'

import { agentsSkillsDir, codexSkillsDir, keep } from '../agentSkills.ts'
import { MANIFEST } from '../doorProtocol.ts'
import { filesFor, removeKit, sessionKit, skillsText } from '../skills.ts'
import { skillAt } from '../skillTemplates.ts'

test('both connection commands advertise and serve this provider’s guarded transport', () => {
  expect(MANIFEST.declares?.skills?.map((skill) => skill.name)).toEqual([SPACE_HERE, LEGACY_SPACE_HERE])
  for (const name of [SPACE_HERE, LEGACY_SPACE_HERE]) {
    const served = skillAt(skillPath(name))
    expect(served?.name).toBe(name)
    expect(skillTextIssue(served!.text, name)).toBeNull()
    expect(served!.text).toContain('Only a person runs it, by typing $' + name)
    expect(served!.text).toContain('disconnect this conversation while keeping its history')
    if (name === SPACE_HERE) expect(served!.text).not.toContain('$kehikot-here')
    expect(served!.text).toContain('CODEX_THREAD_ID')
  }
})

test('both commands are person-invoked in sessions', async () => {
  const base = mkdtempSync(join(tmpdir(), 'connection-skills-'))
  const kit = await sessionKit([], { base, agentsDir: join(base, 'agents'), personal: [] })
  try {
    expect(kit.skills.map((skill) => [skill.name, skill.implicit])).toEqual([
      [SPACE_HERE, false],
      [LEGACY_SPACE_HERE, false],
    ])
  } finally {
    removeKit(kit.dir, join(base, 'agents'))
    rmSync(base, { recursive: true, force: true })
  }
})

test('the Codex-specific root gets the new command and an edited shared alias stays intact', async () => {
  const base = mkdtempSync(join(tmpdir(), 'connection-roots-'))
  const shared = agentsSkillsDir()
  const alias = join(shared, LEGACY_SPACE_HERE, 'SKILL.md')
  const edited = '---\nname: kehikot-here\ndescription: Custom legacy instructions.\n---\nLocal instructions.\n'
  const original = skillAt(skillPath(LEGACY_SPACE_HERE))!.text
  keep([{ name: LEGACY_SPACE_HERE, module: 'kehikot.codex', text: original, yaml: null, bound: false, everywhere: true }], { root: shared, holder: null, everywhere: null })
  writeFileSync(alias, edited)
  const kit = await sessionKit([], { base })
  try {
    expect(readFileSync(alias, 'utf8')).toBe(edited)
    expect(kit.skills.find((skill) => skill.name === LEGACY_SPACE_HERE)?.state).toBe('edited')
    expect(skillsText(kit.skills)).toContain('`$kehikot-here`: edited local copy')
    expect(existsSync(join(shared, SPACE_HERE, 'SKILL.md'))).toBe(false)
    expect(readFileSync(join(codexSkillsDir(), SPACE_HERE, 'SKILL.md'), 'utf8')).toContain('CODEX_THREAD_ID')
    expect(readFileSync(join(codexSkillsDir(), SPACE_HERE, 'agents', 'openai.yaml'), 'utf8')).toContain('allow_implicit_invocation: false')
    expect(filesFor(original, LEGACY_SPACE_HERE)).toBeNull()
  } finally {
    removeKit(kit.dir)
    rmSync(join(shared, LEGACY_SPACE_HERE), { recursive: true, force: true })
    rmSync(base, { recursive: true, force: true })
  }
})
