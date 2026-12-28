import { ID } from './ids.ts'
import { recordModel, type Places as RecordPlaces, type SessionEntry as Session } from 'kehikot-agent-kit/record/model'
import type { CutKind } from './cutoff.ts'

export { besideOf, FILE, NO_PROJECT, PLACE_TOKEN, type KeptDecision, type PlaceEntry, type Result } from 'kehikot-agent-kit/record/model'
export type Places = RecordPlaces<CutKind>
export type SessionEntry = Session<CutKind>

export const { empty, tidy, WHERE } = recordModel<CutKind>(ID, {
  kinds: ['turn', 'ended', 'stopped', 'failed'],
})
