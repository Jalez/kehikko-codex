# What the Codex module is for

> **Draft for the person to review.** An agent wrote this list from the README and the code; nothing in it has been
> decided yet. Reword, merge, split or strike a line. Every use case gets an end-to-end Gherkin scenario in
> `behaviour/`, tagged `@UC-CODEX-…`; until a use case has one it is listed as uncovered, and that list only shrinks.

The use cases, in the person's words, and the ones an agent has. An id is for good: reword a line freely, never reuse or
rename its id. "Covered" means a scenario walks the use case, not that every word of the line is tested.

## A space's conversation

- **UC-CODEX-1** Opening a space opens its one conversation; its other conversations are said and can be deleted, and runs leave by themselves.
- **UC-CODEX-2** A space with no conversation yet starts a new one in the project's folder, and it becomes that space's own once I send my first prompt in it.
- **UC-CODEX-3** I connect a Codex conversation I started elsewhere with `$kehikot-here`, make it the space's own, or disconnect it; a disconnected one stays off every space until I connect it again.
- **UC-CODEX-4** A conversation I `/resume` or `/clear`, or one Codex carries on under a new id, stays the space's conversation.
- **UC-CODEX-5** A conversation already running in another process is marked, and I am asked before a copy is opened; "Open it here anyway" leaves Codex to offer retry or fork.

## The terminal

- **UC-CODEX-6** I use Codex's own terminal in the container: type, answer its questions, and see what it is doing.
- **UC-CODEX-7** My conversation keeps running when I reload the page, and I come back to the same screen; after a restart of Kehikot it is resumed by id when I open its space.
- **UC-CODEX-8** A small container shows what the conversation is doing at a glance: working, needs me, finished.
- **UC-CODEX-9** If Codex is not installed I am told, and one press installs it, without admin rights.

## What the conversation is doing

- **UC-CODEX-10** I see how full the context is and the model, and I compact or clear the conversation with a press, only while Codex waits at its prompt.
- **UC-CODEX-11** I am told in the Inbox when a conversation needs me, asks a decision, or finished, and opening the item lands on the question.
- **UC-CODEX-12** A conversation cut off by a restart is told what happened when I next open its space, or said once in the Inbox, never silently lost.

## Settings

- **UC-CODEX-13** I choose the model, the reasoning effort, when Codex asks before acting, the permission mode for runs that spaces start, and the other folders sessions may work in.
- **UC-CODEX-14** I turn resuming after a restart, waking on messages, acting on messages and the reminder to say how a turn ended on or off, and no agent can press them.

## Agents

- **UC-CODEX-15** A conversation is told its place and the modules on its kehikko from its first turn, and again when they change.
- **UC-CODEX-16** Another agent session's message is typed into mine when it is safe to, and waits when I am busy or mid-answer; an idle one is resumed with it.
- **UC-CODEX-17** An agent lists the places and conversations of a project, with their state and context, through the module's door.
- **UC-CODEX-18** An agent says how its turn ended (done, research complete, needs a decision) and the person is told accordingly; a turn that said nothing is reminded once, not sent back.
- **UC-CODEX-19** A space started for a step or a task opens its conversation with the brief, adds each turn to the step's record, and I can stop it.
- **UC-CODEX-20** I place a module on the kehikko and the shell commands it guards (a test run, a build) are run through it or refused with its reason, in the conversation and its subagents; the skills of the modules there, and the ones I wrote for the kehikko, are in that conversation's `$` menu, and a conversation on another kehikko is not given them.

## Writing a test

- A new test is a scenario in `behaviour/` that names the use cases it covers as `@UC-CODEX-…` tags.
- One happy path through the use case, plus at most one failure: the one that matters to the person.
- Nothing about layout: steps say what the person or the agent can tell.
