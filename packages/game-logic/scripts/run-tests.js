const { spawnSync } = require('child_process')
const path = require('path')

// This box's node binary SIGABRTs on natural exit (post Nov-2026 apt upgrades),
// so `node --test` would report 134 even when all tests pass. Run tests in a
// child and exit explicitly with the child's real status.
const pkgRoot = path.join(__dirname, '..')
const r = spawnSync('node', ['--test'], {
  cwd: pkgRoot,
  stdio: 'inherit',
})
process.exit(r.status === null ? 1 : r.status)
