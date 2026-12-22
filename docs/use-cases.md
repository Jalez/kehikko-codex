# Codex use cases

The README and module help describe these journeys. behaviour/features.test.ts discovers the features and checks step coverage. The conversation and placement scenarios use the module with a stand-in CLI. program-steps.ts checks the adapter and the header and footer produced by dev/rows.ts. It needs no account.

The same suite runs the pinned protocol’s testing/agent-conformance.feature through behaviour/conformance.ts for keyed messaging, completion reports, host task starts and failures, worktree isolation, resume, read-only runs and idle host traffic.

Run `bun test` as in module CI. Each scenario below names a journey in its linked feature.

## UC-CODEX-1 [One conversation per space](../behaviour/one-conversation.feature)

- A space opens its own conversation, not the run Root started there
- A space opens its own conversation, whatever an older release left as its last open
- A run that ends done leaves the space by itself, and is not said in the Inbox
- A run waiting for the person stays until it is answered
- Another conversation of the space is said in the Inbox, and deleted after one question
- Delete is refused while the conversation is working

## UC-CODEX-2 [Keep edits in the right checkout](../behaviour/edit-guards.feature)

- A patch in the project's main checkout is refused with the module's words
- Patches in a worktree, or outside any checkout, go through

## UC-CODEX-3 [Authenticate Kehikot and protect its launch key](../behaviour/launch-key.feature)

- The module answers a program only with Kehikot's launch key
- A conversation's doors carry the launch key, never on its command line

## UC-CODEX-4 [Control who can place or identify a conversation](../behaviour/placement.feature)

- Only Kehikot may file a conversation through the module
- Only Kehikot may ask which conversations worked on a change
- Kehikot never takes a conversation filed under another space
- $kehikot-here refuses a conversation nothing has seen
- $kehikot-here refuses a conversation in a folder Kehikot does not hold
- A conversation cannot send a message as another by giving its key

## UC-CODEX-5 [Disconnect and reconnect a conversation](../behaviour/connections.feature)

- Recover the same session after disconnecting it

## UC-CODEX-6 [Prepare, start and resume a session](../behaviour/program.feature)

- Start and resume the selected conversation
- Prepare without changing the project
- Keep an ambiguous brief out of command parsing

## UC-CODEX-7 [Follow a turn and respond to interruptions](../behaviour/program.feature)

- Follow the turn through a request for help
- Tell a restart from an intentional interruption
- Keep a wake message out of the step record

## UC-CODEX-8 [Choose settings and permissions for a session](../behaviour/program.feature)

- Use a supported space setting and fall back on older versions
- Apply project model settings on launch

## UC-CODEX-9 [Discover and invoke a skill](../behaviour/program.feature)

- Read the invocation rule for a manual skill

## UC-CODEX-10 [Find conversations and manage context](../behaviour/program.feature)

- Choose another conversation and control context
- Read the context meter after cached input

## UC-CODEX-11 [Connect a session to its project](../behaviour/program.feature)

- Connect an unplaced conversation
- Recover after the project moves

## UC-CODEX-12 [Retry a failed installation](../behaviour/program.feature)

- Inspect a failed installation and retry

## UC-CODEX-13 [Answer a specific decision](../behaviour/decisions.feature)

- Keep separate questions open across unrelated prompts, wake-ups and restarts.
- Reply in chat or the Inbox, cancel a question or confirm which later question replaces it.
