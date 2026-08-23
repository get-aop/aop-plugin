import { build } from 'esbuild'
import { execFile } from 'node:child_process'
import { readFile, rm } from 'node:fs/promises'
import { promisify } from 'node:util'

const run = promisify(execFile)
const outputCss = 'lib/client/.aop-tailwind.css'
await run('node_modules/.bin/tailwindcss', ['-i', 'src/client/styles.css', '-o', outputCss, '--minify'])
// Tailwind's prefix leaves its internal --tw-* properties global. Rename the
// complete declaration/use graph so this plugin cannot collide with another Tailwind runtime.
const css = (await readFile(outputCss, 'utf8')).replaceAll('--tw-', '--aop-tw-')
await rm(outputCss, { force: true })

// Lazy CJS module handoff, mirroring the Harness client-bundle preset:
// executing the file only REGISTERS the factory through
// `window.__ModuleLoader__.load({ id, factory })`; every side effect (CSS
// injection included) runs when the factory is materialized by the module
// table, which hands in the `require` resolving the shell-seeded externals.
await build({
  entryPoints: ['src/client/index.ts'],
  outfile: 'lib/client/index.js',
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: ['es2020'],
  sourcemap: 'external',
  // Harness injects every rc.8 client package; keep one shared service/type
  // graph instead of bundling duplicate Cordis/runtime copies.
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/*'],
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{
    name: 'aop-css-text',
    setup(plugin) {
      plugin.onResolve({ filter: /^\.\/styles\.css$/ }, args => ({ path: args.path, namespace: 'aop-css' }))
      plugin.onLoad({ filter: /.*/, namespace: 'aop-css' }, () => ({ contents: `export default ${JSON.stringify(css)}`, loader: 'js' }))
    },
  }],
  banner: { js: 'window.__ModuleLoader__.load({ id: "@get-aop/aop-plugin", factory: (require) => { var module = { exports: {} }; var exports = module.exports;' },
  footer: { js: 'return module.exports; } });' },
})
