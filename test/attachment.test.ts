import { expect, test } from 'bun:test'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { CodexWorld } from '../behaviour/world.ts'
import { answer } from '../doors.ts'
import { freshToken, type HostPlace } from '../doorConfig.ts'
import { Runs, TICKET, headless, placeEntryFor } from '../live.ts'
import { placeKey } from '../place.ts'
import { PROGRAM, learnSession, recordFile } from '../program.ts'
import { assign, attach, born, follow, flushRecord, homeOf, isDetached, readPlaces } from '../record.ts'
import { change } from '../recordStorage.ts'

const root = { epic: null, parts: [], kehikko: { key: 'k1a2b3c4' } }
const second = { ...root, kehikko: { key: 'k2a2b3c4' } }

function adapter(world: CodexWorld, failFirst = false, place: () => Promise<HostPlace | null> = async () => null) {
  const commands: string[][] = []
  const runs = new Runs({
    program: { ...PROGRAM, active: async () => ({ known: true, active: [] }) },
    spawn: (_file, args) => {
      commands.push(args)
      if (failFirst && commands.length === 1) throw new Error('spawn failed')
      return { pid: 0, write() {}, resize() {}, kill() {}, onData() {}, onExit() {} }
    },
    port: () => 9, doors: async () => [], place,
    screen: headless, every: null, watchEvery: null, meterEvery: null, log() {},
  })
  const open = (place = root, session: string | null = null) =>
    runs.open({ what: 'session', projectPath: world.project, place, session, cols: 80, rows: 24 }, { output() {}, say() {}, close() {} })
  return { runs, commands, open }
}

test('two windows, reconnect before first prompt, durable id and restart use one chat', async () => {
  const world = new CodexWorld()
  try {
    const { runs, commands, open } = adapter(world)
    const [one, two, task] = await Promise.all([
      open(), open(second), runs.startTask(world.project, root, 'private brief', { ms: 0, every: 1 }),
    ])
    if ('code' in one) throw new Error(one.why)
    expect(two).toBe(one)
    expect(task).toHaveProperty('code')
    expect(await open()).toBe(one)
    const id = world.conversation('Original')
    learnSession(one.id, id)
    await runs.settle(one)
    expect(one.settled).toBe(id)
    expect(await open(second)).toBe(one)
    expect(commands).toHaveLength(1)
    const restarted = adapter(world)
    const [a, b] = await Promise.all([restarted.open(), restarted.open(second, id)])
    expect(a).toBe(b)
    expect(restarted.commands).toHaveLength(1)
    expect(restarted.commands[0]?.slice(0, 2)).toEqual(['resume', id])
    expect(await restarted.runs.startTask(world.project, root, 'new brief', { ms: 0, every: 1 })).toHaveProperty('code')
    expect(restarted.commands).toHaveLength(1)
  } finally { flushRecord(); await world.end() }
})

test('missing rollout never falls back to fresh after blank reconnect', async () => {
  const world = new CodexWorld()
  try {
    const id = randomUUID()
    expect(born(world.project, root, id, null).ok).toBe(true)
    const { open, commands } = adapter(world)
    expect(await open(root, id)).toHaveProperty('code')
    expect(await open(second)).toHaveProperty('code')
    const key = placeKey(root)
    expect(change(world.project, places => {
      places.sessions[id]!.stated = { state: 'needs-you', since: 1 }
    }).ok).toBe(true)
    const disconnect = () => answer('POST', '/api/detach', new URLSearchParams(), {
      projectPath: world.project, key, session: id,
    }, TICKET)
    expect((await disconnect())?.body).toMatchObject({ ok: false })
    expect(change(world.project, places => {
      places.sessions[id]!.stated = { state: 'finished', since: 2 }
    }).ok).toBe(true)
    expect((await disconnect())?.body).toMatchObject({ ok: true })
    const disk = JSON.parse(readFileSync(join(world.project, '.kehikot', 'codex', 'places.json'), 'utf8'))
    expect(isDetached(disk, id)).toBe(true)
    expect(disk.places[key]?.sessions ?? []).not.toContain(id)
    expect(commands).toHaveLength(0)
  } finally { flushRecord(); await world.end() }
})

test('legacy duplicates require explicit selection, preserve both rollouts and revoke the old place', async () => {
  const world = new CodexWorld()
  try {
    const a = world.conversation('A')
    const b = world.conversation('B')
    const key = placeKey(root)
    const token = freshToken()
    const other = freshToken()
    const projectPath = world.project
    expect(born(projectPath, root, a, token).ok).toBe(true)
    expect(assign(projectPath, second, b, { own: true }).ok).toBe(false)
    expect(born(projectPath, second, b, other).ok).toBe(false)
    expect(attach(projectPath, second, b).ok).toBe(false)
    expect(change(projectPath, record => {
      record.sessions[b] = { added: new Date().toISOString(), lastActive: null, label: 'B', token: other, home: key }
      record.places[key]!.sessions.push(b)
      record.places[key]!.current = b
    }).ok).toBe(true)
    const { runs, open, commands } = adapter(world)
    expect(await open()).toHaveProperty('code')
    expect(commands).toHaveLength(0)
    expect(runs.placeOf(token, projectPath)).toBeNull()
    expect(runs.placeOf(other, projectPath)).toBeNull()
    const old = await open(second, a)
    if ('code' in old) throw new Error(old.why)
    old.state = 'working'
    expect(runs.activity(projectPath).find(row => row.session === a)?.place).toBeUndefined()
    expect(runs.deliverySessions().some(row => row.key === a)).toBe(false)
    const replace = (expected: string[]) => answer('POST', '/api/assign', new URLSearchParams(), { projectPath, key, session: b, own: true, replace: expected }, TICKET)
    expect((await replace([a]))?.body).toMatchObject({ ok: false })
    expect((await replace([a, b]))?.body).toMatchObject({ ok: true })
    expect(runs.placeOf(token, projectPath)).toBeNull()
    expect(runs.placeOf(other, projectPath)?.conversation).toBe(b)
    const chosen = await open()
    if ('code' in chosen) throw new Error(chosen.why)
    expect(chosen.settled).toBe(b)
    chosen.state = 'working'
    const rows = runs.activity(projectPath)
    expect(rows.find(row => row.session === a)?.place).toBeUndefined()
    expect(rows.find(row => row.session === b)?.place?.space).toEqual([])
    attach(projectPath, root, a)
    born(projectPath, root, a, token)
    const read = readPlaces(projectPath)
    if (!read.ok) throw new Error(read.error)
    expect(isDetached(read.value, a)).toBe(true)
    expect(homeOf(read.value, a)).toBeNull()
    expect(read.value.places[key]?.sessions).toEqual([b])
    expect(await world.programHas('A')).toBe(true)
    expect(await world.programHas('B')).toBe(true)
  } finally { flushRecord(); await world.end() }
})

test('historical listings cannot disconnect a different space or wake an unresolved chat after restart', async () => {
  const world = new CodexWorld()
  try {
    const path = world.project
    const a = world.conversation('A')
    const b = world.conversation('B')
    const c = world.conversation('C')
    const auth = { ...root, epic: 'auth' }
    const token = freshToken()
    const old = placeKey(root)
    const home = placeKey(auth)
    expect(born(path, auth, a, token).ok).toBe(true)
    expect(born(path, root, b, null).ok).toBe(true)
    expect(change(path, record => {
      record.places[old]!.sessions.push(a)
      record.places[old]!.current = a
    }).ok).toBe(true)
    const disconnect = (key: string) => answer('POST', '/api/detach', new URLSearchParams(), { projectPath: path, key, session: a }, TICKET)
    expect((await disconnect(old))?.body).toMatchObject({ ok: false })
    expect(assign(path, root, c, { own: true, replace: [a, b] }).ok).toBe(false)
    expect(assign(path, root, c, { own: true, replace: [b] }).ok).toBe(true)
    const saved = readPlaces(path)
    if (!saved.ok) throw new Error(saved.error)
    expect(homeOf(saved.value, a)).toBe(home)
    expect(change(path, record => {
      delete record.sessions[a]!.home
      record.places[home]!.current = a
      record.places[old]!.current = c
    }).ok).toBe(true)
    const { runs, open } = adapter(world)
    runs.know(path)
    await runs.recovered(path)
    await runs.inboxOf(path)
    expect(runs.deliverySessions().some(row => row.key === a)).toBe(false)
    expect(runs.placeOf(token, path)).toBeNull()
    expect(await open(root, a)).not.toHaveProperty('code')
    const read = readPlaces(path)
    if (!read.ok) throw new Error(read.error)
    expect(homeOf(read.value, a)).toBeNull()
    expect(placeEntryFor(read.value, a)).toBeNull()
    expect((await disconnect(old))?.body).toMatchObject({ ok: false })
    expect(assign(path, root, b, { own: true, replace: [c] }).ok).toBe(true)
    const after = readPlaces(path)
    if (!after.ok) throw new Error(after.error)
    expect(after.value.places[home]?.sessions).toContain(a)
    expect(isDetached(after.value, a)).toBe(false)
    expect(assign(path, auth, a, { own: true, replace: [] }).ok).toBe(true)
    expect((await disconnect(old))?.body).toMatchObject({ ok: false })
    expect((await disconnect(home))?.body).toMatchObject({ ok: false })
    expect(assign(path, auth, a, { own: true, replace: [a], leaving: old }).ok).toBe(true)
    expect((await disconnect(home))?.body).toMatchObject({ ok: true })
    const restarted = adapter(world)
    restarted.runs.know(path)
    expect(restarted.runs.placeOf(token, path)).toBeNull()
    expect(restarted.runs.deliverySessions().some(row => row.key === a)).toBe(false)
  } finally { flushRecord(); await world.end() }
})

test('blocked record storage refuses manual attachment and blank launch', async () => {
  const world = new CodexWorld()
  try {
    writeFileSync(join(world.project, '.kehikot'), 'blocked')
    const { commands, open } = adapter(world)
    expect(assign(world.project, root, randomUUID()).ok).toBe(false)
    expect(await open()).toHaveProperty('code')
    expect(commands).toHaveLength(0)
  } finally { flushRecord(); await world.end() }
})

test('failed staging and failed spawn leave no owner and retry reserves before Codex chooses its id', async () => {
  const world = new CodexWorld()
  try {
    const file = join(world.project, '.kehikot', 'codex', 'places.json')
    const blocker = `${file}.${process.pid}.tmp`
    mkdirSync(blocker, { recursive: true })
    const { runs, commands, open } = adapter(world, true)
    expect(await open()).toHaveProperty('code')
    expect(commands).toHaveLength(0)
    renameSync(blocker, blocker + '.aside')
    expect(await open()).toHaveProperty('code')
    expect(commands).toHaveLength(1)
    const key = placeKey(root)
    const saved = () => JSON.parse(readFileSync(file, 'utf8'))
    expect(saved().starting?.[key]).toBeUndefined()
    const live = await open(second)
    if ('code' in live) throw new Error(live.why)
    expect(commands).toHaveLength(2)
    expect(saved().starting[key].handle).toBe(live.id)
    expect(assign(world.project, root, randomUUID()).ok).toBe(false)
    const actual = world.conversation('After retry')
    learnSession(live.id, actual)
    await runs.settle(live)
    expect(saved().starting?.[key]).toBeUndefined()
    expect(saved().places[key].sessions).toEqual([actual])
  } finally { flushRecord(); await world.end() }
})

test('failure to commit the real id withholds routing until a successful retry', async () => {
  const world = new CodexWorld()
  try {
    const { runs, commands, open } = adapter(world)
    const live = await open()
    if ('code' in live) throw new Error(live.why)
    const actual = world.conversation('Pending')
    const blocker = join(world.project, '.kehikot', 'codex', `places.json.${process.pid}.tmp`)
    mkdirSync(blocker)
    learnSession(live.id, actual)
    live.state = 'working'
    await runs.settle(live)
    expect(live.token).toBeTruthy()
    expect((await runs.recordedPlace(live.token!, world.project)).place).toBeNull()
    expect(runs.deliverySessions().some(row => row.key === actual)).toBe(false)
    expect(runs.activity(world.project).find(row => row.session === actual)?.place).toBeUndefined()
    expect(await open(second)).toBe(live)
    expect(commands).toHaveLength(1)
    renameSync(blocker, blocker + '.aside')
    await runs.settle(live)
    expect(runs.placeOf(live.token!, world.project)?.conversation).toBe(actual)
    expect(runs.deliverySessions().some(row => row.key === actual)).toBe(true)
  } finally { flushRecord(); await world.end() }
})

async function legacyThread(world: CodexWorld, parent: string) {
  const thread = world.conversation('Legacy thread')
  const file = (await recordFile(world.project, thread))!
  const [first, ...rest] = readFileSync(file, 'utf8').split('\n')
  const meta = JSON.parse(first!)
  Object.assign(meta.payload, { session_id: parent, parent_thread_id: parent, thread_source: 'subagent' })
  writeFileSync(file, [JSON.stringify(meta), ...rest].join('\n'))
  return thread
}

test('thread repair commits one home, token and decision before returning, and rejects stale replay', async () => {
  const world = new CodexWorld()
  try {
    const path = world.project
    const parent = world.conversation('Parent')
    const thread = await legacyThread(world, parent)
    const token = freshToken()
    expect(born(path, root, thread, token).ok).toBe(true)
    const decision = { id: randomUUID(), at: Date.now(), text: 'Which branch?', choices: [] }
    change(path, places => { places.sessions[thread]!.decisions = [decision] })
    flushRecord()
    expect(follow(path, thread, parent).ok).toBe(true)
    const disk = JSON.parse(readFileSync(join(path, '.kehikot', 'codex', 'places.json'), 'utf8'))
    expect(disk.sessions[thread].home).toBeUndefined()
    expect(disk.sessions[thread].token).toBeUndefined()
    expect(disk.sessions[thread].decisions).toBeUndefined()
    expect(disk.sessions[parent]).toMatchObject({ home: placeKey(root), token, decisions: [decision] })
    expect(disk.places[placeKey(root)]).toMatchObject({ sessions: [parent], own: parent, current: parent })
    expect(follow(path, thread, world.conversation('Stale')).ok).toBe(false)
    expect(adapter(world).runs.placeOf(token, path)?.conversation).toBe(parent)
  } finally { flushRecord(); await world.end() }
})

test('repair refuses cross-space parents, ambiguous targets and failed writes before opening a terminal', async () => {
  const world = new CodexWorld()
  try {
    const path = world.project
    const parent = world.conversation('Parent')
    const thread = await legacyThread(world, parent)
    const token = freshToken()
    const auth = { ...root, epic: 'auth' }
    expect(born(path, root, thread, token).ok).toBe(true)
    const { runs, commands, open } = adapter(world)
    const file = join(path, '.kehikot', 'codex', 'places.json')
    const blocker = `${file}.${process.pid}.tmp`
    mkdirSync(blocker)
    expect(await open()).toHaveProperty('code')
    expect(commands).toHaveLength(0)
    renameSync(blocker, blocker + '.aside')
    expect(born(path, auth, parent, null).ok).toBe(true)
    const before = readFileSync(file, 'utf8')
    expect(await open()).toHaveProperty('code')
    expect(commands).toHaveLength(0)
    expect(readFileSync(file, 'utf8')).toBe(before)
    expect(runs.placeOf(token, path)?.conversation).toBe(thread)
    const other = world.conversation('Legacy')
    change(path, places => {
      places.places[placeKey(root)]!.sessions.push(other)
      places.places[placeKey(auth)]!.sessions.push(other)
    })
    expect(follow(path, thread, other).ok).toBe(false)
  } finally { flushRecord(); await world.end() }
})

test('switching a terminal to a different real conversation cannot transfer a token or a place', async () => {
  const world = new CodexWorld()
  try {
    const path = world.project
    const a = world.conversation('Original')
    const b = world.conversation('Other space')
    const token = freshToken()
    const auth = { ...root, epic: 'auth' }
    expect(born(path, root, a, token).ok).toBe(true)
    expect(born(path, auth, b, null).ok).toBe(true)
    const { runs, open } = adapter(world)
    const run = await open()
    if ('code' in run) throw new Error(run.why)
    await runs.context('SessionStart', b, token)
    expect(run.settled).toBe(a)
    expect(runs.sessionOf(a)).toBe(a)
    expect(runs.find(b)).toBeNull()
    expect(await open(second, b)).toHaveProperty('code')
    expect(runs.placeOf(token, path)).toBeNull()
    expect(runs.deliverySessions().some(row => row.key === b)).toBe(false)
    expect(await open()).toHaveProperty('code')
    const read = readPlaces(path)
    if (!read.ok) throw new Error(read.error)
    expect(read.value.sessions[a]?.token).toBe(token)
    expect(read.value.sessions[b]?.token).toBeUndefined()
    expect(homeOf(read.value, a)).toBe(placeKey(root))
    expect(homeOf(read.value, b)).toBe(placeKey(auth))
    expect(adapter(world).runs.placeOf(token, path)?.conversation).toBe(a)
    await runs.context('SessionStart', a, token)
    expect(runs.placeOf(token, path)?.conversation).toBe(a)
  } finally { flushRecord(); await world.end() }
})

test('concurrent windows repair a recorded thread once and restart on its actual parent', async () => {
  const world = new CodexWorld()
  try {
    const parent = world.conversation('Parent')
    const thread = await legacyThread(world, parent)
    const token = freshToken()
    expect(born(world.project, root, thread, token).ok).toBe(true)
    const { runs, commands, open } = adapter(world)
    const [one, two] = await Promise.all([open(), open(second)])
    if ('code' in one) throw new Error(one.why)
    expect(two).toBe(one)
    expect(commands).toHaveLength(1)
    expect(commands[0]?.slice(0, 2)).toEqual(['resume', parent])
    expect(runs.placeOf(token, world.project)?.conversation).toBe(parent)
    one.state = 'working'
    expect(runs.activity(world.project).find(row => row.session === parent)?.place?.space).toEqual([])
    expect(adapter(world).runs.placeOf(token, world.project)?.conversation).toBe(parent)
  } finally { flushRecord(); await world.end() }
})

test('a terminal switch blocks cached queue rewrites and invalidates outstanding hooks even after switching back', async () => {
  const world = new CodexWorld()
  try {
    const a = world.conversation('Original')
    const b = world.conversation('Another')
    const token = freshToken()
    expect(born(world.project, root, a, token).ok).toBe(true)
    const host: HostPlace = {
      doors: [], modules: [], absent: [], everywhere: null, messages: null, messagesMore: 0,
      guards: [{ module: 'kehikot.queue', name: 'Queue', guard: {
        id: 'tests', tool: 'shell', match: { commands: ['bun test'] }, action: 'rewrite', rewrite: 'queue {command}', why: 'Queue tests.',
      } }],
    }
    const waiting = Promise.withResolvers<void>()
    const late = Promise.withResolvers<HostPlace>()
    let delay = false
    const { runs, open } = adapter(world, false, async () => {
      if (!delay) return host
      waiting.resolve()
      return late.promise
    })
    const run = await open()
    if ('code' in run) throw new Error(run.why)
    const guard = (id: string) => runs.guard(id, token, { tool_name: 'Bash', tool_input: { command: 'bun test' } }, false)
    const denied = { hookSpecificOutput: { permissionDecision: 'deny' } }
    expect(JSON.stringify(await guard(a))).toContain(`KEHIKOT_PLACE=${token}`)
    expect(await guard(b)).toMatchObject(denied)
    const thread = await legacyThread(world, a)
    const file = (await recordFile(world.project, thread))!
    renameSync(file, file + '.pending')
    await runs.context('SessionStart', thread, token)
    const blocked = await guard(a)
    expect(blocked).toMatchObject(denied)
    expect(JSON.stringify(blocked)).toContain('starting parent via send_message')
    renameSync(file + '.pending', file)
    expect(await guard(b)).toMatchObject(denied)
    change(world.project, places => { delete places.sessions[a]!.token })
    expect(await guard(thread)).toMatchObject(denied)
    expect(runs.startedOf(token)).toBeNull()
    change(world.project, places => { places.sessions[a]!.token = token })
    expect(JSON.stringify(await guard(a))).toContain(`KEHIKOT_PLACE=${token}`)
    change(world.project, places => { delete places.sessions[a]!.token })
    expect(await guard(a)).toMatchObject(denied)
    change(world.project, places => { places.sessions[a]!.token = token })
    const stale = guard(thread)
    const away = runs.context('SessionStart', b, token)
    await runs.context('SessionStart', a, token)
    await away
    expect(await stale).toMatchObject(denied)
    expect(runs.placeOf(token, world.project)?.conversation).toBe(a)
    // Rollout metadata is immutable. Use a separate thread for the foreign folder.
    const foreign = await legacyThread(world, a)
    const other = (await recordFile(world.project, foreign))!
    const rollout = readFileSync(other, 'utf8')
    writeFileSync(other, rollout.replace(JSON.stringify(world.project), JSON.stringify(join(world.project, '.kehikot'))))
    expect(await guard(foreign)).toMatchObject(denied)
    // An already visible rollout must pass the same checks as a late one.
    await runs.context('SessionStart', foreign, token)
    expect(runs.startedOf(token)).toBeNull()
    expect(await guard(a)).toMatchObject(denied)
    await runs.context('SessionStart', thread, token)
    expect(runs.placeOf(token, world.project)?.conversation).toBe(a)
    expect(JSON.stringify(await guard(thread))).toContain(`KEHIKOT_PLACE=${token}`)
    delay = true
    const context = runs.context('SessionStart', a, token)
    await waiting.promise
    const pending = guard(a)
    await runs.context('SessionStart', b, token)
    expect(await guard(b)).toMatchObject(denied)
    expect(await guard(a)).toMatchObject(denied)
    expect(await pending).toMatchObject(denied)
    delay = false
    await runs.context('SessionStart', a, token)
    const told = readFileSync(runs.toldFileOf(token), 'utf8')
    late.resolve({ ...host, guards: [] })
    expect(await context).toBeNull()
    expect(readFileSync(runs.toldFileOf(token), 'utf8')).toBe(told)
    expect(JSON.stringify(await guard(a))).toContain(`KEHIKOT_PLACE=${token}`)
  } finally { flushRecord(); await world.end() }
})

test('exact opening reaches a pending unlisted asker beside the personal chat', async () => {
  const world = new CodexWorld()
  try {
    const personal = world.conversation('Personal chat')
    const asker = world.conversation('Pending asker')
    const key = placeKey(root)
    const question = { id: 'q1', at: 1, text: 'Which option?', choices: ['A', 'B'] }
    expect(born(world.project, root, personal, freshToken()).ok).toBe(true)
    expect(change(world.project, record => {
      record.sessions[asker] = {
        home: key, label: 'Pending asker', added: new Date().toISOString(), lastActive: null, decisions: [question],
      }
    }).ok).toBe(true)

    const { runs, commands } = adapter(world)
    const viewer = { output() {}, say() {}, close() {} }
    const request = { what: 'session' as const, exact: true as const, projectPath: world.project, place: root, session: asker, cols: 80, rows: 24 }
    expect(await runs.open({ ...request, place: { ...root, epic: 'wrong' } }, viewer)).toHaveProperty('code')
    expect(await runs.open({ ...request, session: null }, viewer)).toHaveProperty('code')
    expect(await runs.open({ ...request, copy: true }, viewer)).toHaveProperty('code')
    expect(commands).toHaveLength(0)

    const opened = await runs.open(request, viewer)
    if ('code' in opened) throw new Error(opened.why)
    expect(opened.settled).toBe(asker)
    expect(await runs.open(request, viewer)).toBe(opened)
    expect(commands).toHaveLength(1)
    expect(commands[0]?.slice(0, 2)).toEqual(['resume', asker])

    const after = readPlaces(world.project)
    if (!after.ok) throw new Error(after.error)
    expect(after.value.places[key]).toMatchObject({ sessions: [personal], current: personal })
    expect(after.value.sessions[asker]).toMatchObject({ home: key, decisions: [question] })

    const otherProject = join(world.project, 'other-project')
    mkdirSync(otherProject)
    expect(runs.taskWatch(asker, otherProject)).toBeNull()
    const watch = runs.taskWatch(asker, world.project)?.watch
    if (!watch) throw new Error('Expected a watch handle for the asker')
    const watchRequest = { what: 'watch' as const, handle: watch, cols: 80, rows: 24 }
    expect(runs.watchOne(watchRequest, viewer)).toBe(opened)
    expect(runs.watchOne({ ...watchRequest, handle: asker }, viewer)).toHaveProperty('code')
    opened.at = second
    expect(runs.watchOne(watchRequest, viewer)).toHaveProperty('code')
    opened.at = root
    opened.switchedTo = personal
    expect(runs.watchOne(watchRequest, viewer)).toHaveProperty('code')
    expect(await runs.open(request, viewer)).toHaveProperty('code')
    opened.ended = true
    expect(runs.watchOne(watchRequest, viewer)).toHaveProperty('code')
    expect(commands).toHaveLength(1)
  } finally { flushRecord(); await world.end() }
})
