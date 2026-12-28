import { bunPty, nodePty, underBun, type RuntimePty, type PtyOptions } from 'kehikot-agent-kit/run/pty'

export { underBun, type PtyOptions }
export interface Pty extends RuntimePty { readonly closed?: boolean }

/** Native node-pty must only load under Node. Bun uses its own terminal. */
export async function spawnPty(file: string, args: string[], options: PtyOptions): Promise<Pty> {
  if (underBun) return bunPty((argv, opts) => Bun.spawn(argv, opts), true, file, args, options, 'Bun.spawn returned no terminal')
  const native = await import('node-pty')
  return nodePty(native.spawn(file, args, options))
}
