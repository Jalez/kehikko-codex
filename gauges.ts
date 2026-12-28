import { TranscriptGauges } from 'kehikot-agent-kit/record/gauges'
import { emptyGauge, readLines, type Gauge } from './meter.ts'

export { TAIL } from 'kehikot-agent-kit/record/gauges'

export class Gauges extends TranscriptGauges<Gauge> {
  // Viewer, exit and background checks share the incremental cursor.
  private readonly pending = new Map<string, Promise<Gauge | null>>()

  override async read(file: string | null): Promise<Gauge | null> {
    if (!file) return null
    const next = (this.pending.get(file) ?? Promise.resolve()).then(() => super.read(file))
    this.pending.set(file, next)
    try {
      return await next
    } finally {
      if (this.pending.get(file) === next) this.pending.delete(file)
    }
  }

  constructor() {
    super(emptyGauge, readLines)
  }
}
