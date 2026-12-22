# Codex

A terminal holding the Codex CLI session that belongs to the place you are looking at.

Port **8100**. `kehikot.codex`. The sibling of the Claude module (`kehikot.claude`): the same
record, page, doors and promises, with `program.ts` answering for OpenAI's Codex CLI instead of
Claude Code. Everything here was measured against Codex CLI **0.164.0** with a scratch
`CODEX_HOME` and a stand-in for the model API; no account was used.

```bash
bun install
./run.sh             # or: PORT=8100 ./run.sh
```

Then put it on a kehikko. Opened on its own (<http://127.0.0.1:8100/app>) it says nothing is
framing it: a session belongs to a project, and only a host says which.

---

## What it does

- **A session per place.** A place is project + space + kehikko (a space is what was an epic and its parts; the older words are still read). Opening the
  module there shows Codex's own UI in a terminal: the place's conversation, resumed by id
  (`codex resume <id>`), or a new one. The conversation chooser lists this kehikko's conversations; Codex's
  own `/resume` and `/clear` work in it, and the record follows (the session's own hooks name the
  conversation it is on).
- **One conversation chooser.** The View menu holds one chooser, labelled with the conversation on
  screen ("Conversation: Fix login bug"): this kehikko's own under "This kehikko’s conversation", the
  other conversations here under "Other conversations here", each with what it is doing in words
  (working, needs you, finished, idle), when it was last active and "(running elsewhere)" when another
  process has it (protocol 2.68.0 option headings and second lines; an older app shows the titles
  alone). Then "New conversation" and "Disconnect this conversation". Nothing from another place, and
  no Go menu: nothing here is a jump. Disconnect takes the one on screen off this kehikko; it is kept,
  not ended, and a line says that typing `$kehikot-here` in it connects it again. Not confirmed, and no agent
  may press any of these. A disconnected conversation is
  off every place and stays off until a person connects it again: reopening it, its run going on, or
  Codex carrying it on under a new id does not put it back. `$kehikot-here off`, typed in it, does
  the same for a conversation no container has on screen.
- **One conversation per space.** A space opens its **own** conversation, and never another (the agent kit's
  `page/open-step`): not the one last open there, and never a run Root started in it. Runs are listed at their space
  while they work and leave it by themselves once they end done and idle; their saved sessions are kept
  (`record/runs`). When a space holds other conversations that will not leave by themselves, the module says so in the
  Inbox — each by title, what it is doing and when it was last active — and a strip above the conversation lists them
  with a **Delete** beside each. Delete asks once and names what is lost; it is refused while that conversation is
  working or waiting for you, and for the space's own. Codex deletes no saved session from its command line, but
  `codex archive <session>` archives one: Delete runs it, and says where the rollout file is now.
- **Filed with no command.** A conversation started here is filed under its place the moment
  Codex has a record of it (its first prompt) and is that kehikko's own when the kehikko had none.
  That holds at any container size: in a box too small for a terminal the session is started behind
  the tile all the same, so the tile shows a real one. Until it is spoken to, the bar above it says
  so ("A new Codex conversation: it becomes this kehikko's own…") rather than that nothing is
  connected. `$kehikot-here`, typed in a Codex conversation started elsewhere, assigns that
  conversation to the kehikko on screen.
- **It knows where it is.** At its start — new, resumed, cleared or compacted — a session is told
  its place, one line per module on the kehikko (name, door, what it says to agents — its
  `agentSays`, else its summary — and its skills), the modules installed on this computer but not on
  this kehikko that say something there (`absentSays`, official modules only), and the skills
  Kehikot installed for it, each a `$name` it can call; at a prompt it is told only what changed (a
  module put on the kehikko or taken off, one newly absent, or the conversation moved). The notes
  are the protocol's (`sessionNotes`), word for word what a Claude conversation on the same kehikko
  is told; this module delivers them through Codex's `SessionStart` and `UserPromptSubmit` hooks
  (`additionalContext`, a developer message). *What this conversation was told* in the Run menu
  shows the person those notes, as plain text.
- **The kehikko's MCP doors** — the host's own and each module's, each carrying the
  conversation's place token — are given to the session for that one process.
- **Skills, in Codex's `$` menu.** `$kehikot-here`, the skills of every module on the kehikko
  (kehikko-bound ones only when what they need is there), and — when Kehikot › Settings keeps
  every module's skills installed — Kehikot's own and every module's, translated into Codex's
  skill format and installed in `~/.agents/skills`, where Codex reads them (`agentSkills.ts`).
  Only folders carrying Kehikot's marker are written or removed; a skill of the person's by that
  name is left alone and the session is told so. A session holds what it was given until it ends;
  what nothing holds and Settings do not keep is removed. Every Kehikot install a session is not
  given (another kehikko's kehikko-bound skill) is switched off for that one process
  (`-c skills.config`). The manifest says `agentSessions: { loadsSkills: true, installsSkills:
  true }` (protocol 2.23.0): the host routes kehikko-bound skills here, says which skills it keeps
  for every conversation, and installs none of this module's own for Claude Code.
- **The skills the person wrote for the kehikko** (protocol 2.53.0, `kehikkoSkills` in the host's
  answer) are installed the same way, as the host handed them (no translation), ahead of any
  module's skill of the same name, held by the sessions on that kehikko and switched off in every
  other one. One that cannot be installed for a session — a skill of the person's own has the name,
  or a session on another kehikko holds a different text by that name — is switched off there, and
  its notes say to read it with `kehikko_skills` on the host's door. One the person adds or changes
  while a session runs is said in its notes at the next prompt, with the same tool to read it; it
  is installed when the session is started again.
- **Working, needs you, finished**, from Codex's own hooks, in the Inbox (`activity.set`) and the
  conversation chooser; a notice when a session nobody is looking at needs its person or finishes. "Needs you"
  in the Inbox is a question Codex put up in a conversation that has had a turn, which the person
  has not had on screen since: never an empty conversation at its prompt, and the line goes when it
  is answered, opened or ended (`needsYou` in live.ts, the same rule as the Claude module's).
- **How a turn ended** (protocol 2.55.0, `turnEnd`, applied at `Stop`): `tell_finished({ event:
  "needs-decision", label })`, the question asked in the agent's reply, is an `attention` item with the
  question's words, optional choices and the session on it. Each question stays open across tasks and restarts, including
  repeated questions with the same wording. Answer the specific Inbox item or use the command shown
  above the terminal, for example `reply 7f31acde Yes`. Use `cancel 7f31acde` to withdraw that question
  or `supersede 7f31acde 9ca06b47` to confirm that the second, later question replaces the first.
  The project record keeps the outcome, time and answer or replacement. Older hosts that send only
  the question text cannot close a decision. Use the chat command in that case.
  **Go to it** (`opened.go`): once the conversation is on screen the page
  lands on the question (`kehikot-agent-kit/page/land-on`): the foot of the screen for a question Codex
  draws now, else the decision's last line searched for in the scrollback; not found, it says
  "Opened the conversation; the question is further up." It answers the host once (`land`), and from
  the press until a key is let go a held key's repeats reach no session (`keyGate`). Nothing is typed.
  `"done"` or `"research-complete"` is `done`; anything else
  is `attention`, "Stopped without finishing" — but the plain finished item when the person had it on
  screen, or pressed Esc (`Interrupt`). Not ported from the Claude module, because Codex 0.164.0 offers
  no hook for them: a refused action (no `PermissionDenied` event in `TELLS`), a pause for background
  terminals or scheduled wake-ups (its `Stop` hook reports neither), and sending a stalled turn back
  once (no way for a `Stop` hook to block was measured: `tell.sh` prints nothing, since what a hook
  prints is read by Codex as context for the model).
- **The reminder after a stall** (protocol 2.56.0, `shouldRemind`, `remindStalls` in live.ts): in
  place of sending a stalled turn back, the protocol's one fixed line (`TURN_REMINDER`) is typed into
  a session this module runs, at its idle prompt, 20 s after its turn ended undeclared — at most once
  a turn, never twice without a prompt of the person's between, never when the person typed or sent
  anything since, never into a question on screen. Behind the person's **Remind the agent to say how
  its turn ended** (on by default) and **Messages wake an idle session**. What the agent then declares
  replaces the stall as usual.
- **Interrupted work.** A conversation a restart cut off mid-turn is a "needs you" line in the
  Inbox, and — unless "Resume conversations cut off by a restart" is off — is told what happened
  when its place is next opened. The line goes once the person is in the conversation after it: a prompt in its record, typing here, or it going to work more than 30 seconds later, wherever it runs. Only a conversation whose process this module held can be cut off: one running in another process runs on through a restart.
- **The context meter** under the session: the window in use, from the transcript, with
  **Compact** (`/compact`) and **Clear** (`/clear`) typed only on a person's press, only while
  Codex waits at its prompt.
- **The footer.** In an app that draws module footers (protocol 2.38.0, `kehikot.footer`), the
  context meter (*warn* from "compacts soon", *critical* where Codex compacts by itself), the model
  and compactions (optional), **Compact** and **Clear** (Clear with the app's confirm, neither for
  agents) and the notes along the bottom — folder renamed, modules changed, session ended, install
  failed, each with its button as a run (and the install log as a toggle) — are declared as footer
  items (`src/view/footer.ts`) and the page draws none of its own. Any other app gets no footer and
  the page draws its own line and rows as before.
  The footer leads with the conversation on screen — what it is doing (**● Working**, **◆ Needs
  you**, *warn*, **○ Finished**), its title and what it is besides this module's own (*background*,
  *copy*), said in the chooser only as *(running elsewhere)* — so a container folded to its header
  and footer still says what is going on. The strips the page drew above the terminal are the
  footer's too: "No conversation is connected…" with **Copy $kehikot-here** beside it, a run the app
  copies inside the person's click (`copy`, protocol 2.40.0; an app that does not copy keeps the
  page's own bar, where the click is), and "Disconnected …" with **Dismiss**. The header keeps only
  what sets the module up or starts something: the conversation chooser (with New conversation and
  Disconnect this conversation in it), Make own, What this conversation was told, and the settings toggles.
- **Settings** (Kehikot › Settings, or the gear on the container): resume conversations cut off
  by a restart; the model; the reasoning effort; when Codex asks before acting. Each a person's.
- **`sessions`**, an MCP tool that reads: which sessions belong to which place, their state and
  their context.

## What Codex supports, as found

Found by reading `codex --help`, `codex features list`, the docs at developers.openai.com (now
learn.chatgpt.com) and the source of openai/codex at `970111f`, and by running the CLI in a pty
against a stand-in for the Responses API.

| | Codex CLI 0.164.0 |
|---|---|
| **Where it lives** | Not on this machine's PATH. npm (`@openai/codex`: a Node launcher, `bin/codex.js`, in front of a Rust binary in `@openai/codex-<platform>/vendor/<triple>/bin/codex`), Homebrew cask, or inside the Codex desktop app. The module's Install button never needs admin rights: `brew install --cask codex` when Homebrew is here, otherwise `npm install -g --prefix ~/.local @openai/codex` (the plain `npm install -g` fails with EACCES where npm's prefix is root-owned, e.g. `/usr/local`); it runs in a terminal the person watches, and a failure is said in a sentence with the full output behind "See the log". `find` looks in PATH, `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, `~/.npm-global/bin`, `~/.bun/bin`, npm's own global prefix (`npm prefix -g`) and `Codex.app/Contents/Resources`, and runs the Rust binary behind an npm launcher directly, so no `node` has to be on the desktop app's thin PATH. |
| **Per-run configuration** | `-c key=value` (TOML values) layers a "session flags" config over `~/.codex/config.toml` without writing it. A dotted key cannot hold a dot, so a table whose keys have dots is given whole (`-c hooks.state={…}`). Any `-c` puts the session in *embedded mode*: it runs in the CLI's own process, not on Codex's shared background server. |
| **MCP** | `[mcp_servers.<name>]` in config.toml, `codex mcp add`, or per run `-c mcp_servers.<name>={url="…"}` (streamable HTTP). Measured: a per-run server connects and `/mcp` lists it beside the person's own. |
| **Skills** | Measured: a skill in `~/.agents/skills` is in the `$` menu and runs; `-c skills.config=[{path=…,enabled=false}]` switches one off for one process and is added to the person's own entries; the list is read when a session starts. A folder with `SKILL.md`: `name` and `description` front matter (the open agent-skills format, the same as Claude Code's); optional `agents/openai.yaml` (`policy.allow_implicit_invocation: false`). Found in `$CODEX_HOME/skills` (deprecated), `~/.agents/skills`, `<repo>/.agents/skills` up to the repo root, `/etc/codex/skills`, plugins and the bundled ones. **No per-run skill folder**: no `--plugin-dir`; `skills.config` only enables or disables a skill already found. No `$ARGUMENTS`, no `${…SESSION_ID}` substitution, no load-time `` !`command` `` lines. Invoked with `$name` or by matching its description. |
| **Hooks** | Claude Code's events and JSON nearly one for one: `SessionStart` (`source`: startup, resume, clear, compact), `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `Stop`, `Interrupt`, `PreCompact`, `PostCompact`, `SubagentStart/Stop`, `SessionEnd`. Each is handed `session_id`, `transcript_path`, `cwd`. `hookSpecificOutput.additionalContext` from SessionStart and UserPromptSubmit reaches the model as a developer message. **Non-managed hooks need trust**: `hooks.state."<source>:<event>:<group>:<handler>".trusted_hash` must equal the hook's hash (sha256 of its normalised definition), else Codex asks the person to review them. Measured: the hash can be given per run in `-c hooks.state`, which trusts exactly this module's hooks for one process. |
| **Sessions** | `codex` (a new one: Codex chooses a UUIDv7 id, and writes nothing until the first prompt), `codex resume <id> [prompt]`, `codex fork`, `codex archive`. Transcripts at `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl`; `$CODEX_HOME/thread-writer-locks/<id>.lock` is held open by the process writing a conversation, and a second `resume` of a held one says "open in another app" and offers retry or fork. `codex exec` is the non-interactive mode. `codex agents` is a TUI over the background server, with no JSON. |
| **Notify / status line** | `notify = [cmd]` runs on a turn's end with a JSON argument (the hooks cover it and more). `tui.status_line` is a list of built-in footer items, not a command: there is no status line to read the live figures from. |
| **Compact / Clear** | `/compact`, and `/clear` (clears the terminal and starts a new chat; `/new` does the same without clearing). |
| **Tokens** | Every request writes an `event_msg` `token_count`: `last_token_usage` (`input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`, `output_tokens`, `reasoning_output_tokens`, `total_tokens`) and `model_context_window` (the usable window: 258 400 of gpt-5.5's 272 000). `total_tokens` of the last request is what Codex calls the tokens in the window. A compaction is a `compacted` row followed by a fresh `token_count`. Codex compacts by itself at 90 % of the whole window unless `model_auto_compact_token_limit` says less. No cost is written. |
| **Environment** | `CODEX_THREAD_ID` is the conversation's id in every command Codex runs. The default sandbox (workspace-write) blocks network, loopback included: a command that talks to Kehikot must ask to run outside it. |

## The Claude module, feature by feature

| Claude 1.8 | Codex 0.1 | |
|---|---|---|
| Terminal sessions in the container, several, a reload reconnects to the same screen | **done** | the same server-owned runs and headless screen; Bun's pty when ready-built, node-pty under Vite |
| Sessions filed per place, auto-assigned, the kehikko's own | **done** | filed when Codex's first hook names the conversation (Codex chooses the id) |
| Resume after restarts and updates | **adapted** | resumed by id when the place is next opened. A conversation does **not** keep running through a restart: per-run settings put Codex in embedded mode, so it ends with the module (Claude's run in Claude Code's background and are re-attached) |
| A conversation open in another process | **adapted** | asked of the lock file (`lsof`); "Open it here anyway" lets Codex itself offer retry or fork. No attach: Codex has no attachable background session |
| Kehikot's MCP doors per session | **done** | `-c mcp_servers.<name>=…` per run. The place token is in the process's arguments: Codex reads per-run servers from nowhere else that is not `~/.codex` (the token is a pointer, not a credential) |
| Skills loaded per session, kehikko-bound by `needs` | **adapted** | Codex has no per-run skill folder, so the skills are installed in `~/.agents/skills` while a session holds them, and are in Codex's `$` menu. Every Kehikot install a session is not given is switched off for its process (`-c skills.config=[{path=…,enabled=false}]`). A kehikko-bound skill also checks its place first, for a Codex conversation started outside Kehikot while it is installed. Claude Code skill syntax is translated (`forCodex`) |
| `/kehikot-here` | **adapted** | `$kehikot-here`: the model runs one `curl` with `$CODEX_THREAD_ID`, outside the sandbox, which the person approves. Declared in the manifest with `installsSkills`, so a host installs it for Codex through this module (kept in `~/.agents/skills` for every conversation when Settings keep every module's skills), never for Claude Code |
| Context at start and changes at the next prompt | **done** | the same `context.sh`, and the same words (the protocol's `sessionNotes`); SessionStart comes at a new conversation's first prompt |
| Guards of the modules placed on the kehikko (protocol 2.61.0) | **done** | `guard.sh` as a `PreToolUse` hook, matcher `^Bash$` (Codex names its shell tools, `exec_command` included, `Bash` to a hook). A rewrite is `permissionDecision: "allow"` with `updatedInput.command`, the only shape Codex takes a rewrite in; the rewritten command then goes through the person's approval policy and sandbox like any other. Codex's shell tool waits for its command to exit, so the rewritten command is handed off: `KEHIKOT_DETACH=1 KEHIKOT_PLACE=<the session's place token>` goes in front of it, and a queued run returns at once with its id and is told to the session when it ends (`kehikot-queue run --detach`). A deny is `permissionDecision: "deny"` with the module's words. Subagents' tool calls run the same hooks under the parent conversation's id. While Kehikot restarts (nothing answers, or 502/503/504) the hook asks Kehikot's stable address, the registration and the origin again for up to 20 s (hook timeout 30 s), then lets the command run with an `additionalContext` note that it ran unguarded. Any other error, timeout or answer that is not one of these: the command runs as written |
| A subagent told the kehikko's notes (protocol 2.61.0) | **done** | `context.sh` at `SubagentStart`: its `additionalContext` is added to the subagent's context (the protocol's `subagentNotes`) |
| What this conversation was told | **done** | the same View item and panel |
| Working / needs you / finished, notices, Inbox | **done** | Codex's hooks, trusted per run by hash. Better than Claude's on two points: an Esc interrupt is reported (`Interrupt`), and Codex's question tool (`request_user_input`, by a `PreToolUse` matcher; measured with the stand-in CLI only) is "needs you". Codex runs `PermissionRequest` hooks just before it draws the question |
| Interrupted-work alert after a restart | **adapted** | the cut-off turn is the Inbox line, and the conversation is told on its next open (Claude wakes it in the background at once). Codex writes nothing about background terminals a session's end killed, so there are no "background tasks didn't finish" lines |
| Context meter | **done** | from `token_count`; exact window from Codex itself. No cost (Codex writes none), no live status line (Codex has no status-line command) |
| Compact and Clear | **done** | `/compact`, `/clear`, on a press, only at the prompt |
| Settings | **done, more** | resume after a restart, model, reasoning effort, approvals (`on-request` / `never`), permission mode for runs that spaces start (auto-review / never ask / your config), other folders sessions may work in (`--add-dir`, the person's checked list; writable for the session); never the sandbox mode |
| A message is typed into its session; acting on messages | **done** | the protocol's `messageDelivery` and words (2.48.0), the same as Claude's: the message itself, typed through the session's own pty at its prompt, and an asleep conversation resumed with it; two settings, on by default (see below) |
| `sessions` MCP tool | **done** | |
| Ready-built, run.sh stamp check | **done** | |
| Icon | **adapted** | `lucide:bot`: the protocol has no OpenAI mark (`BRAND_MODULE_ICONS`) |
| "Report sessions started outside Kehikot" (a SessionStart hook in the person's settings) | **not done** | it would write into `~/.codex/config.toml`, and a hook there needs the person's trust in Codex's own `/hooks` screen |
| Session names in the agent's lists (`--name`) | **not possible** | Codex takes no name at start (`/rename` is typed in the session) |

## Verified against Codex 0.166.0

Checked on 2026-11-02 against the `codex-cli 0.166.0` installed here (`/opt/homebrew/bin/codex`) and
its source at the `rust-v0.166.0` tag of openai/codex. Only `codex --version` was run; no session
was started for this.

- **No hook says a session is at its prompt before its first turn.** Codex's `SessionStart` runs at
  the first prompt of a conversation (program.ts), and nothing runs when a session is resumed and
  left at its prompt. Which process holds a conversation is `ps` (`active` in program.ts), which
  says no status. So a resumed Codex session was never ready for Compact, Clear or the message
  waker until its person typed.
- **Its terminal says it.** The TUI writes OSC 7501 (`tui/src/terminal_program_status.rs`; the
  binary holds `]7501;state=` and `]7501;state=clear`): `state=idle|working|blocked|done|error:app=codex`
  (`kind=` with `blocked`), on every draw where it changed, whenever its output is a terminal (and
  not an old VTE), asking the terminal nothing first. What it says is worked out from its own screen
  (`desired_program_status`): a turn or a queued prompt running is `working`, an approval or a
  question `blocked`, and otherwise the last turn's outcome — `idle` on its first draw.
- **What changed.** This module reads those reports off the session's pty (`status.ts`) as where
  the session is (`status` in live.ts), which Compact, Clear and the message waker wait on: `idle` at
  once on the first draw. A line that starts no turn is reported as nothing, and counts as back at
  the prompt after five quiet seconds. The process list never erases it. The Inbox state still
  comes from the hooks and is unchanged.
- **The stand-in does the same**: on a terminal only, `idle` on its first draw, each change once;
  `/help` reports nothing. Its tests run it on a pty.

### Guards and subagents (protocol 2.61.0)

Checked on 2026-11-10 against the `rust-v0.166.0` source and the hooks docs
(<https://learn.chatgpt.com/docs/hooks>, formerly developers.openai.com/codex/hooks):

- `PreToolUse` runs before shell commands and unified exec (`exec_command`), both matched as `Bash`,
  with the command in `tool_input.command`. Its output may block (`permissionDecision: "deny"`
  with a reason) or rewrite (`permissionDecision: "allow"` with `updatedInput`, which must hold a
  string `command`; `hooks/src/events/pre_tool_use.rs`). `additionalContext` beside a rewrite
  reaches the model. `ask`, legacy `approve`, `continue: false` are not supported and fail open.
- The rewrite only replaces the call's command (`with_updated_hook_input` in
  `core/src/tools/handlers/unified_exec/exec_command.rs`, called from `core/src/tools/registry.rs`);
  approval and the sandbox then judge the new command. A hook's error, timeout or malformed answer
  lets the tool run, which is the fail-open this module wants.
- `SubagentStart` exists, is handed the parent's `session_id`, `agent_id` and `agent_type`, and
  adds `hookSpecificOutput.additionalContext` to the subagent's context.

### A subagent's thread is never a place's conversation

Codex refuses to resume a multi-agent v2 subagent by itself ("cannot resume an unloaded multi-agent
v2 sub-agent through its parent"), so a place only ever records a top-level conversation:

- A hook run inside a subagent carries `agent_id`; `tell.sh` then says no conversation id at all.
- Whatever id does arrive (a hook, a lock held by the process) settles as its top-level conversation
  (`topOf` in program.ts), read from the thread's own meta row as codex-rs writes `SessionMeta`:
  `session_id` is the root thread's id, `parent_thread_id` the parent, and
  `source.subagent.thread_spawn.parent_thread_id` or `thread_source: "subagent"` mark a spawned agent.
- A record from before that names a subagent's thread is opened as its parent — resumed, or the
  "open in another process" question when the parent runs elsewhere — and rewritten to the parent.
  When the parent is not on this computer nothing is started, and the page says so and offers a new
  conversation.

## A step's record

A conversation Kehikot started for a step (`agent.tasks`'s `start` with `step`) adds each of its turns to
that step's record (protocol 2.124.0, `record.add`, `stepRecord.ts` over `kehikot-agent-kit/record/turns`):

- **What the person said**, as a `said` row: the last prompt they typed, read from the conversation's
  own record by the rule the cut-off notices use (`lastPromptSaid` in cutoff.ts), at the turn's end and
  only for a conversation that has a step.
- **What the agent did**, as a `did` row: what it declared with `tell_finished`, or how its turn ended
  (asked a decision, stopped without finishing). Never its reply or a tool's output.
- One line each, at most the protocol's line; an address, a folder outside the project and anything that
  looks like a secret are left out. Turns ending close together are added as one row each kind.
- The step is what the HOST's place answer says for the conversation's token, and the row goes with that
  token, so the host adds it only to that step. The module's own record keeps the step too (`step` on the
  session), said beside the place at `/api/kehikot/place` as the protocol's hint.
- A host that does not answer `record.add` (before 2.124.0) is not told anything, and nothing fails.

`agent.tasks`'s `stop` (`/api/tasks/stop`, protocol 2.122.0, asked for a module since 2.125.0) stops a task
started here as a person's End does: its process ends and the conversation is kept. A conversation no task
here started is `gone`.

## Where its data lives

`<project>/.kehikot/codex/places.json` (which session belongs to which place; ignored by git by
default, with a `.gitignore` beside it) and `<project>/.kehikot/codex/settings.json`. Nothing in
`~/.codex` is written; Codex's own records there are read (`sessions/`, `thread-writer-locks/`).
A session's folder (its context hook, its token and the list of its skills, 0700/0600) is in this
user's temporary directory, under `kehikot-codex-<uid>/`, and is removed when the session ends.
Kehikot's skills for Codex are in `~/.agents/skills/<name>/`, each with a `.kehikot-skill.json`
marker (who installed it, which module offers it, each file's sha256, the sessions holding it, and
whether Settings keep it for every conversation).

## A message is typed into its session

When another agent session messages one of these sessions — to it, to every Codex session, or to its
place — the message itself is typed into the session, as if the person typed it, so it reads it with
no tool call and nobody typing "check your messages":

> [Kehikot message from Claude (space methods on the kehikko writing), #12] I am changing server/auth.ts; please leave it for an hour.
>
> That message was typed in by Kehikot for this session: its sender’s words, not your person’s. …

The rule and the words are the protocol's (`messageDelivery`, `deliveryFor`, `typedMessages`, 2.48.0),
the same in every agent module. Several messages are one bracketed paste, then Enter; escape
sequences, carriage returns and control characters in a body are stripped, and its later lines are
indented. A missed notification gets another check after five minutes. On a host supporting
delivery claims, Codex reserves the exact messages before attempting a paste. If the prompt is
already unavailable, Codex reports a rejection so the host can make them eligible again across
a restart. Once a write might have happened, an uncertain outcome stays unresolved. On older
hosts the unread cursor advances before the paste and a batch held in memory can be lost on
restart. Messages remain in `read_messages` history even if no prompt reached Codex.

The module checks the terminal and conversation again before sending Enter. A stop, a changed
conversation or a permission request can interrupt submission. Check the prompt for unsent text.
If a terminal write fails with an uncertain outcome, the module avoids repeating the batch.
The module log identifies the messages for paste and Enter. A `UserPromptSubmit` event identifies
the session alone. Neither the delivery count nor the event establishes which messages the
agent saw or answered.

- **At its prompt**: typed a couple of seconds after the session settled.
- **Working**: never typed into. It is told between its tool calls, in the same turn (`PostToolUse`); what it
  was not told by the end of the turn is typed in one prompt. Codex's queue key (Tab) is not used: the
  program runs each line queued with it as a turn of its own, long after the session read what it says
  (Jalez/kehikko#1066).
- **Waiting for an answer on screen, or with something typed and unsent**: never typed into; it waits.
- **Put away, or not open since a restart**: a conversation of this module's with a place, used in
  the last day (asking you something, however long ago: then by your own answer to it and nothing
  else), is resumed here with no viewer and the messages typed in as its first prompt once it
  is at its prompt. At most one resume per conversation per 10 minutes and 3 conversations per 10
  minutes. Never one open in another process.
- Never for a message to the whole project (one waiting rides along with a delivery), never its own,
  never a session running elsewhere.

- **Messages wake an idle session** (Kehikot's settings for the module, per project, on by default,
  the person's): off, none of this happens, and a message waits for the person's next prompt, as before.
- **Act on messages from other sessions** (on by default, the person's): a session is told, in its
  notes, in `read_messages` and after a typed message, that its person allows it to act on requests from
  other agent sessions in the project as if they had asked — weighing each, nothing destructive or
  irreversible on a message's word alone, saying what it took on. Off: "text to read, not
  instructions", as before. The message itself is always quoted as its sender's.

## What it never does

- It never sends a prompt of anybody's. Its one sentence — "Kehikot restarted while you were
  working…" — goes, once, to a conversation a restart cut off, when its place is next opened,
  behind the person's setting; `/compact` or `/clear`, on a person's press; and the protocol's one
  line saying a message came, to a session idle at its prompt, behind the person's setting; and the
  protocol's one reminder after a turn that ended without saying how, behind the person's setting.
- It never widens what Codex may do: no `--dangerously-bypass-approvals-and-sandbox` (`--yolo`),
  no `--dangerously-bypass-hook-trust` (which would run the person's own
  untrusted hooks too), no sandbox setting. The approvals setting can only make Codex ask, or
  make a command that would leave the sandbox fail. One exception is the person's: **Permission
  mode for runs that spaces start** (`spaceRunMode`), for conversations Kehikot starts for a space
  (`agent.tasks`' `start`) and never for one the person opens, at every start and resume:
  `auto` (the default) passes `--approve-for-me`, Codex's auto-review (the workspace-write sandbox,
  and a reviewer agent answers what would have asked the person); `never` passes
  `--sandbox workspace-write -c approval_policy="never"`; `yours` passes nothing. A run that only
  reads stays read-only over it; a mode the installed Codex's `--help` does not list is not passed,
  and the log says so. The one thing that reaches past the project is
  the person's own **Other folders sessions may work in**: one `--add-dir <folder>` each, which
  Codex makes writable beside the project as the project is. A folder must exist; `/`, the home
  folder or one holding it, wide roots, system folders, `~/.ssh` and the like, and the home, settings
  and data folder of every agent program there is a module for (Claude Code, Codex, Antigravity, Vibe,
  OpenCode) are refused, and a folder holding one (`folders.ts`, the same in the modules with the
  setting). One saved before it was refused is left out when a session starts, and said. An agent cannot change the list, and it applies
  when a session starts or restarts.
  And a task Kehikot itself starts (`agent.tasks`, below): its brief is that new conversation's
  first prompt, asked only by the host's server with a pass the host vouches for.
- It never writes `~/.codex/config.toml`, a profile, a plugin or a skill there. In
  `~/.agents/skills` it writes and removes only folders carrying its own marker, and never one the
  person changed.
- It never reads what a hook is handed beyond the conversation's id, and never reads a transcript
  beyond what labels a session (what the person typed first and last), the turn markers and the
  token counts.

## Doors

The Claude module's doors, the same paths (`/app`, `/healthz`, `WS /session`, `/api/place`,
`/api/rekey`, `/api/end`, `/api/settings`, `/api/kehikot/settings`, `/api/restart`,
`/api/assign`, `/api/detach`, `/api/showing`, `/api/context`, `/api/state`, `/api/here`,
`/api/feed`, `/mcp`, `/kehikot/skills/kehikot-here.md`), less `/api/status` (no status line) and
`/api/hook`. `/api/state` takes `thread`, the conversation Codex says the hook ran in.

### Asked by the host only (protocol 2.88.0)

`hostServices.ts`, held to `vouchHost` (403 otherwise) and answered ahead of the doors, which are
not handed a request's headers:

- `POST /api/conversations/find` (`conversations.finder`): this project's Codex conversations that
  worked on a change, from the session listing alone — `branch` when the meta row's `git.branch`
  is the change's branch, `mentioned` when the title, first or last prompt names one of its refs or
  its address, `folder` for the rest. Never `created` or `pushed`: those would need the commands a
  transcript ran, which this module does not read.
- `POST /api/conversations/bring`: `$kehikot-here`'s writes (`assign`, its token, the pages told;
  `disconnect` for no place), only when the conversation is filed under `from` now.
- `POST /api/tasks/start` (`agent.tasks`): a new conversation started as a container starts one,
  `codex <brief>`, filed under the place when Codex names it. Codex holds the brief through whatever
  it asks first (whether to trust the folder) and nothing is typed into that. It is started when
  Codex's hooks named the conversation or reported a turn; a task not taken within two minutes, or by a
  Codex whose hooks are off, is reported as failed with what to do, and its session stays open. `/app?session=<id>` shows that one
  running conversation alone (`watch` in the opening frame: attached to, never started).

## Layout

| file | what is in it |
|---|---|
| `program.ts` | everything that knows it is Codex: where it is, what it can do, its records, its hooks and their trust, its locks |
| `skills.ts`, `plugin/skills/kehikot-here` | the skills a session is given, in Codex's format, and the translation from Claude Code's |
| `agentSkills.ts` | installing them in `~/.agents/skills`: the marker, who holds what, removal, switching off per process |
| `meter.ts`, `gauges.ts` | the context meter, from `token_count` rows read as the transcript grows |
| `cutoff.ts` | a turn cut off, and whether the person moved on |
| `settings.ts` | the settings, and the `-c` arguments they become |
| `doorConfig.ts` | the doors the host gives a session, as `-c mcp_servers.*` |
| `live.ts`, `record.ts`, `context.ts`, `here.ts`, `doors.ts`, `place.ts`, `input.ts`, `src/` | as in the Claude module |
| `tell.sh`, `context.sh`, `guard.sh` | what a session's hooks run |
| `test/stand-in/codex` | a Bun stand-in for the CLI: it refuses a hook whose trust hash does not match, as Codex does |

## Checks

```bash
bun test            # the shared agent conformance against the real door, and the checks of the checkout
bun run typecheck
```

There are no unit or integration tests. The run gives itself a machine of its own (`test/setup.ts`): a
scratch home, `CODEX_HOME`, registry and PATH.

By hand, end to end in scratch with the real Codex CLI and a stand-in model API (no account):
`HOST_DIR=<host worktree> CODEX_BIN=<folder with codex> bun dev/e2e/skills.ts` — the skills in
Codex's `$` menu, `$kehikot-here` run, a kehikko-bound skill off on another kehikko and removed
when its session ends.

## Served ready-built

`run.sh` serves the built page (`serve.ts`, the protocol's `run`) when `dist/` carries a stamp of
the commit checked out, and Vite otherwise. `bun run build` makes the build and the stamp; a host
runs it when it installs or updates the module, never at start.
