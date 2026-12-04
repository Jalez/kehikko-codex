import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { LAND_WITHIN_MS } from 'kehikot-module-protocol'
import { useHost } from 'kehikot-module-protocol/client/react'
import type { Landed } from 'kehikot-agent-kit/page/land-on'
import { onOpenedLand, sessionOf } from 'kehikot-agent-kit/page/session-view'

import { ID } from '../../ids.ts'
import { api as realApi, type Api } from '../api.ts'
import { NOT_OPENED, asksLive, itemSession } from './conversations.ts'
import { TerminalView, keyGate, type Target } from './terminal-view.tsx'

/**
 * `agent.tasks`'s view (protocol 2.88.0, 2.121.0): `/app?session=<id>`, one conversation alone. The host frames it in
 * a dialog while a task it started runs, and in its Spaces Map's side panel for ANY conversation this module keeps,
 * by its own id. It is drawn at once attached to by its id (a conversation running here, as a task's is); when the
 * server says the conversation is not running but kept at a place of the project the host's greeting names
 * (`/api/task`), it is opened there — resumed — as the place itself would. Typing in the terminal reaches it as ever.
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

type Lander = (question: string | null, live: boolean) => Landed | null

export function TaskView({ session, api = realApi }: { session: string; api?: Api }) {
  const lander = useRef<Lander | null>(null) as MutableRefObject<Lander | null>
  const stopLanding = useRef<(() => void) | null>(null)
  const host = useHost(ID, {
    onOpened: (opened) => {
      stopLanding.current?.()
      stopLanding.current = null
      if (!opened.go) return
      /* The host sends this view only its own conversation's items: the question is at the foot for the session's
         own item (a dialog drawn now); anything else is landed in the conversation, saying where the question is. */
      const live = itemSession(opened.item) === session && asksLive(opened.item)
      stopLanding.current = onOpenedLand(opened, () => lander.current?.(null, live) ?? null, { gate: keyGate, notOpened: NOT_OPENED, within: LAND_WITHIN_MS })
    },
  })
  useEffect(() => () => stopLanding.current?.(), [])
  const projectPath = host.projectPath ?? null
  const [target, setTarget] = useState<Target>({ what: 'watch', session })
  useEffect(() => {
    let left = false
    void api
      .task?.(session, projectPath)
      .then((at) => {
        if (left || !at || at.running) return
        setTarget({ what: 'session', projectPath: at.projectPath, place: { ...at.place, kehikkoName: at.place.kehikkoName ?? '' }, session })
      })
      .catch(() => {})
    return () => {
      left = true
    }
  }, [api, session, projectPath])
  return (
    <div className="h-screen w-screen overflow-hidden bg-background" data-task={session} data-task-showing={target.what === 'install' ? undefined : (target.session ?? undefined)}>
      <TerminalView key={target.what} theme={host.theme} target={target} shown watched lander={lander} onDrawn={host.ready} />
    </div>
  )
}
