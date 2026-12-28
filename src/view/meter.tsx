import { inUse, contextLine, compactionRow, requestRows } from 'kehikot-agent-kit/page/context-line'
export { ARMED_MS, type Command } from 'kehikot-agent-kit/page/context-controls'
import { contextWords, costSaid, percentOf, tokensSaid, type Context } from '../../meter.ts'
import { CLEAR_MEANS, COMPACT_MEANS } from './footer.ts'
import { Button } from '@/components/ui/button'

export const CLEAR_ARMED = 'Clear starts this session over as a new conversation. This one is kept: reopen it from the View menu or with /resume. Press Clear again to clear.'
export const NO_SPLIT = 'How the window splits into instructions, tools and messages is not written anywhere Codex keeps: its transcript carries totals.'

const number = (value: number) => value.toLocaleString('en-US')

function describe(context: Context) {
  const words = contextWords(context)
  const rows: [string, string][] = [
    ['In use', inUse(context, words.percent, 'nothing sent yet')],
    ['Window', `${number(context.window)} tokens — ${context.windowSure ? 'as Codex itself said: the model’s window less the room Codex keeps' : 'not said yet'}`],
    ['Compacts', `by itself at about ${number(context.compactAt)} (${percentOf(context.compactAt, context.window)}%): Codex compacts at 90% of the model’s whole window, unless your config says less. This line says “compacts soon” from about ${number(context.warnAt)}`],
  ]
  rows.push(...requestRows(context, 'Last request', 'none since the last compaction: the figure is what it compacted to'))
  rows.push(['Cost', context.cost ? costSaid(context.cost.usd) : 'not reported: Codex writes tokens, not money'])
  rows.push(compactionRow(context.compacted, tokensSaid, 'no compaction in what was read'))
  return rows
}

export const ContextLine = contextLine<Context>({
  Button, program: 'Codex', empty: 'Nothing has been sent in this conversation yet: Codex counts the window from its first request.',
  describe, percentOf, contextWords, tokensSaid, costSaid, CLEAR_ARMED, NO_SPLIT, COMPACT_MEANS, CLEAR_MEANS,
})
