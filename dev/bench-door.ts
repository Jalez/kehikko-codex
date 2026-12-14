/**
 * Time door calls against a running copy of this module: `bun dev/bench-door.ts <origin> [calls] [gapMs] [method] [tool]`.
 *
 *   bun dev/bench-door.ts http://127.0.0.1:21583 600 50 initialize
 *   bun dev/bench-door.ts http://127.0.0.1:21583 200 0 tools/call sessions
 *
 * Each call is POST <origin>/mcp, one at a time, `gapMs` apart. Prints p50, p95, p99 and max, and every
 * call over 15 ms with when it happened (ms from the start), so stalls that come on a clock show up.
 */
const [origin = 'http://127.0.0.1:21583', n = '300', gap = '50', method = 'initialize', tool = 'sessions'] = process.argv.slice(2)
const body = (id: number) =>
  JSON.stringify(
    method === 'tools/call'
      ? { jsonrpc: '2.0', id, method, params: { name: tool, arguments: tool === 'sessions' ? { project: process.env.BENCH_PROJECT ?? process.cwd() } : {} } }
      : { jsonrpc: '2.0', id, method, params: method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '0' } } : {} },
  )
const took: number[] = []
const slow: string[] = []
const start = performance.now()
for (let i = 0; i < Number(n); i++) {
  const t0 = performance.now()
  const res = await fetch(`${origin}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body(i) })
  await res.arrayBuffer()
  const ms = performance.now() - t0
  took.push(ms)
  if (ms > 15) slow.push(`  at ${Math.round(t0 - start)} ms: ${ms.toFixed(1)} ms (${res.status})`)
  if (Number(gap) > 0) await new Promise((done) => setTimeout(done, Number(gap)))
}
const sorted = [...took].sort((a, b) => a - b)
const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]!.toFixed(1)
console.log(`${method}${method === 'tools/call' ? ` ${tool}` : ''}: ${took.length} calls, p50 ${at(50)} ms, p95 ${at(95)} ms, p99 ${at(99)} ms, max ${sorted.at(-1)!.toFixed(1)} ms, total ${took.reduce((a, b) => a + b, 0).toFixed(0)} ms`)
if (slow.length) console.log(`over 15 ms (${slow.length}):\n${slow.join('\n')}`)
