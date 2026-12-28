import { restartMarker } from 'kehikot-agent-kit/record/restart-marker'

export { stableAddress, writeKeptGuards, readKeptGuards } from 'kehikot-agent-kit/record/restart-marker'

/**
 * A session that outlived a restart of Kehikot (or of this module) and the tools it lost.
 *
 * When Kehikot restarts, the host and every module go away for a while. A session that keeps
 * running through it has its MCP servers drop. A Codex session this module started is a child of
 * its process and ends with it (it is resumed, with fresh doors, when its place is next opened), so
 * this is the rarer case here: a session that kept running while Kehikot went away and came back.
 * Codex (0.166.0) re-initialises a streamable-HTTP server that answers a call with "session expired"
 * (404), but does not start again one that failed or closed, and has no command that reconnects
 * one (`/mcp` lists, `/mcp login` signs in): the tools can stay gone, and an agent that no longer
 * sees the work queue's tool tends to run the heavy command itself. So at the session's first prompt
 * after this module started again, it is told once (`restartNote` in workQueue.ts): the tools may be
 * gone, the shell path that does the same — the run line of the work queue the host names, when there
 * is one — and how the person brings them back where the CLI has a way (`RECONNECT` in context.ts: Codex has none).
 *
 * "Since its last prompt" is a marker beside what the session was told (`restartedSince`): this
 * process's start, written at every prompt. Another start's marker means this module restarted in
 * between, and so its door, and Kehikot's, were away.
 */
export const { BOOT, restartedSince } = restartMarker()
