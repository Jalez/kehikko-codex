import { resolve } from 'node:path'
import { devServer } from 'kehikot-agent-kit/serve/dev-server'
import { inRecordedFolders } from './runFolder.ts'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type PluginOption, type Plugin } from 'vite'
import { BUILD, MANIFEST, MOST_READ, TICKET, answer, ours, servingAt, stream } from './doors.ts'
import { hostMiddleware } from './hostServices.ts'
import { serveSessions, theRuns } from './live.ts'
import { PROGRAM } from './program.ts'
import { PREFERRED_PORT } from './manifest.ts'

function hostRoutes(): Plugin {
  return {
    name: 'codex-host-routes',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(hostMiddleware(() => ({ program: inRecordedFolders(PROGRAM), runs: theRuns() })))
    },
  }
}

export default defineConfig(devServer<PluginOption>(resolve(import.meta.dirname, 'src'), PREFERRED_PORT,
  { manifest: MANIFEST, answer, stream, build: BUILD, page: { title: 'Codex', ticket: TICKET }, maxBodyBytes: MOST_READ, ours },
  servingAt, serveSessions,
  { host: hostRoutes(), page: [react(), tailwindcss()] },
))
