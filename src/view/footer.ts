import { commandWords } from 'kehikot-agent-kit/page/footer'
import { sessionFooter, type FooterState as State } from 'kehikot-agent-kit/page/footer'
import { contextWords, costSaid, tokensSaid, type Context } from '../../meter.ts'
import { HERE_COMMAND, NONE_CONNECTED, STARTED_HERE } from './conversations.ts'
import { MARKS } from './places.ts'

export { FOOT, SAID_MS, WORKING, STATE_WORDS, clip, contextLevel } from 'kehikot-agent-kit/page/footer'
export type FooterState = State<Context>
export const { COMPACT_MEANS, CLEAR_MEANS } = commandWords('Codex')

export const { footerWords, footerItems, sessionItem } = sessionFooter<Context>({
  program: 'Codex', runs: 'Codex', compactMeans: COMPACT_MEANS, clearMeans: CLEAR_MEANS,
  hereCommand: HERE_COMMAND, noneConnected: NONE_CONNECTED, startedHere: STARTED_HERE,
  marks: MARKS, contextWords, tokensSaid, costSaid,
})
