// Wrap src/client.js in DSH's lazy-CJS client module registration.
// Usage: node scripts/build-client.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const body = await readFile(join(root, 'src', 'client.js'), 'utf8')
if (body.includes('</script')) throw new Error('client source must not contain a literal </script sequence')

const output = [
  '// Generated from src/client.js by scripts/build-client.mjs — do not edit lib/client.js directly.',
  'window.__ModuleLoader__.load({',
  "  id: 'dsh-rubbish',",
  '  factory: (require) => {',
  '    var module = { exports: {} };',
  '    var exports = module.exports;',
  body,
  '    return module.exports;',
  '  },',
  '});',
  '',
].join('\n')

await writeFile(join(root, 'lib', 'client.js'), output, 'utf8')
console.log('built lib/client.js')
