import { useHost } from 'kehikot-module-protocol/client/react'
import { useTaskHost } from 'kehikot-agent-kit/page/session-app'
import { useEffect, useState } from 'react'
import { sessionOf } from 'kehikot-agent-kit/page/session-view'

import { ID } from '../../ids.ts'
import { api as realApi, type Api } from '../api.ts'
import { TerminalView, type Target } from './terminal-view.tsx'

/**
 * `agent.tasks`'s view (protocol 2.88.0, 2.121.0): `/app?session=<id>`, one conversation alone. The host frames it in
 * a dialog while a task it started runs, and in its Spaces Map's side panel for ANY conversation this module keeps,
 * by its own id. The server (`/api/task`) can authorize a view of the current terminal instance, or identify the
 * recorded place for an exact resume in the host's project. Typing in the terminal reaches the conversation as ever.
 *
 * Go to it (protocol 2.120.0): greeted and sent `kehikot.opened` with `go`, the page lands on the question once the
 * conversation is on screen (`onOpenedLand`, `landOn` through the terminal), or says why not. Nothing is typed.
 */

/** A Codex session id. */
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The conversation an `agent.tasks` view names (`/app?session=<id>`), or null for the usual page. */
export function taskSession(search: string = typeof location === 'undefined' ? '' : location.search): string | null {
  return sessionOf(search, (id) => SESSION_ID.test(id))
}


export function TaskView({ session, api = realApi }: { session: string; api?: Api }) {
  const { host, lander } = useTaskHost(useHost, ID, session)
  const projectPath = host.projectPath ?? null
  const [found, setFound] = useState<{ session: string; projectPath: string | null; target: Target | null } | null>(null)
  useEffect(() => {
    let left = false
    const finish = (target: Target | null) => {
      if (!left) setFound({ session, projectPath, target })
    }
    if (!api.task) {
      finish(null)
      return
    }
    void api.task(session, projectPath).then((at) => {
      if (!at) finish(null)
      else if (at.running) finish({ what: 'watch', session, handle: at.watch, settled: at.watchSession })
      else finish({
        what: 'session', projectPath: at.projectPath, session, exact: at.exact,
        place: { ...at.place, kehikkoName: at.place.kehikkoName ?? '' },
      })
    }).catch(() => finish(null))
    return () => {
      left = true
    }
  }, [api, session, projectPath])
  const ready = found?.session === session && found.projectPath === projectPath
  const target = ready ? found.target : null
  useEffect(() => {
    if (ready && !target) host.ready()
  }, [ready, target, host.ready])
  if (!ready) return <div className="h-full" data-task-waiting />
  if (!target) return <div className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground" data-task-failed>This Codex conversation is unavailable here.</div>
  return (
    <div className="h-screen w-screen overflow-hidden bg-background" data-task={session} data-task-showing={session}>
      <TerminalView key={JSON.stringify(target)} theme={host.theme} target={target} shown watched lander={lander} onDrawn={host.ready} />
    </div>
  )
}
