# Codex — notes for agents

A Kehikot module: a terminal holding the Codex CLI session that belongs to a place (project, space,
kehikko). The sibling of the Claude module (`kehikot.claude`): the same record, page
and doors, with `program.ts` answering for Codex. README.md says what it does and why, and what
Codex can and cannot do here.

## Behaviour is tested end to end

- What the module does is tested by end-to-end scenarios against the real module, and by the protocol's
  shared `agent-conformance.feature` (its steps are the protocol's, given this module's door in `behaviour/conformance.ts`).
  The scenarios are hand-written Gherkin in `behaviour/*.feature`,
  bound to step definitions (the agent kit's shared steps, and this module's own) and run by
  `behaviour/features.test.ts` in the world of `behaviour/world.ts`. A sentence with no definition, or a definition
  no feature uses, fails. There are no unit or integration tests: new behaviour
  comes with its scenario.
- `test/` holds only the stand-in the scenarios run (`test/stand-in/codex`), the shared preload
  (`test/setup.ts`), and checks of the checkout: rows, the agent kit's pin.

## The rules

- **Nothing in `~/.codex` is written.** Everything a session is given is per run: `-c` overrides
  for its hooks, their trust (`hooks.state`), its MCP doors, the project's settings and the Kehikot
  skills it is NOT given (`skills.config`, switched off); its context hook in a 0700 folder under
  this user's temporary directory (`sessionKit`), removed with the session. Never `config.toml`,
  never `--dangerously-bypass-hook-trust`, never a flag that touches the sandbox or approvals
  beyond the person's own "When Codex asks before acting" and "Other folders sessions may work in"
  (one `--add-dir` per folder the person listed, each checked in `folders.ts`; an agent cannot
  change the list), and "Permission mode for runs that spaces start" (`SPACE_RUN_ARGS`, only for a
  conversation Kehikot started for a space, never `--dangerously-bypass-approvals-and-sandbox`).
- **Skills go in `~/.agents/skills`, by `agentSkills.ts` alone.** Codex has no per-run skills
  folder. Only a folder carrying this module's marker (`by: 'kehikot.codex'`) is written or
  removed; one the person made or changed never is. A session holds what it was given (`holders`)
  until it ends; a kehikko-bound skill is installed only while a conversation whose kehikko meets
  its needs holds it, and opens with a check of its place (`guarded`).
- **A hook's trust is its hash** (`hookHash` in program.ts, Codex's `hook_hash`). Change a hook's
  command or timeout and the hash follows; the stand-in (`test/stand-in/codex`) refuses a hook whose
  hash does not match, as Codex does.
- **Project data** lives only in `<project>/.kehikot/codex/` (`record.ts`, the protocol's
  `moduleDir`/`moduleFile`).
- **Tests never reach the real machine**: `test/setup.ts` points HOME, `CODEX_HOME`, the registry
  and PATH at scratch. `test/stand-in/codex` (a Bun script) imitates the CLI as measured on 0.164.0.
- **Never a browser on this Mac.**

## Releasing

Kehikot installs and updates this module from its GitHub releases, not from `main`.
Nobody tags by hand: merging the version bump is the release.

1. Bump `version` in `package.json` (semver). It is the only place the version is written.
2. Write `notes/<version>.md`: what a person notices (see `notes/README.md`).
3. Open a PR with both; merge it.
4. On that push to `main`, `.github/workflows/release.yml` (the shared
   `module-release.yml` in Jalez/kehikko-desktop) sees that `package.json`'s
   version is newer than the latest `v*` tag and that the notes exist, creates
   the annotated tag `v<version>` on the merge commit, checks the notes,
   typechecks and tests, then publishes the release "Codex <version>" in the
   same run. A push that keeps the version releases nothing; a newer version
   without notes fails the run. If a check fails nothing is published: fix it
   in a PR with a newer version.

## Ready-built

`run.sh` serves the built page (`serve.ts`, the protocol's `run`) when `dist/.kehikot-built` names
the commit checked out, and Vite otherwise. `bun run build` makes it; a host runs that at install
and update, never at start. Under Bun the pty is Bun's own (`pty.ts`).

## Where a session is

`run.status` (what Compact, Clear and the message waker wait on, `readiness`) comes from Codex's
OSC 7501 reports on the pty (`status.ts`): `idle` on its first draw, before any hook has run.
Codex has no hook at a resumed session's prompt and no command listing sessions with a status
(README, "Verified against Codex 0.166.0"). The process list never erases `status`.
