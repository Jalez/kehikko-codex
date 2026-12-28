import { securityStepsFor } from 'kehikot-agent-kit/behaviour/security-steps'
import type { SecurityWorld } from './security-world.ts'

export const securitySteps = securityStepsFor<SecurityWorld>('$kehikot-here', define => {
  define('the module gives a conversation the doors Kehikot hands it', (w) => w.writesDoors())
  define('every door takes the launch key from the conversation’s environment', (w) => w.doorsTakeKeyFromEnvironment())
  define('the launch key is not on the conversation’s command line', (w) => w.keyNotOnCommandLine())
  define('the conversation’s environment carries the launch key', (w) => w.environmentCarriesKey())

  define('Codex runs {string} in the project', (w, title) => w.runsIn(String(title), 'the project'))
  define('a conversation {string} that Codex does not list, and no project has a record of', (w, title) => w.stranger(String(title)))
  define('{string} patches to {word} {string} in the main checkout', (w, title, how, file) => w.patches(String(title), String(how), String(file), 'the main checkout'))
  define('{string} patches to {word} {string} by a path relative to the main checkout', (w, title, how, file) => w.patches(String(title), String(how), String(file), 'the main checkout', { relative: true }))
  define('{string} patches to {word} {string} in the worktree {string}', (w, title, how, file, worktree) => w.patches(String(title), String(how), String(file), `the worktree ${worktree}`))
  define('{string} patches to {word} {string} outside any checkout', (w, title, how, file) => w.patches(String(title), String(how), String(file), 'outside any checkout'))
  define('{string} patches to move {string} from the worktree {string} into the main checkout', (w, title, file, worktree) => w.patches(String(title), 'update', String(file), `the worktree ${worktree}`, { to: 'the main checkout' }))
})
