import { build } from 'esbuild'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { extname } from 'node:path'

// Produce a single file that may be opened over file:// without cross-origin
// loads, package installation or a local server.
const [html, css, bundle, files, license] = await Promise.all([
  readFile('index.html', 'utf8'),
  readFile('src/style.css', 'utf8'),
  build({
    entryPoints: ['src/main.js'],
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2020',
    write: false,
    legalComments: 'inline',
  }),
  readdir('public', { recursive: true, withFileTypes: true }),
  readFile('node_modules/three/LICENSE', 'utf8'),
])
const assets = {}
for (const entry of files) {
  if (!entry.isFile()) continue
  const path = (entry.parentPath + '/' + entry.name).replaceAll('\\', '/').slice('public/'.length)
  const type =
    { '.jpg': 'image/jpeg', '.png': 'image/png' }[extname(path)] ?? 'application/octet-stream'
  assets[path] = 'data:' + type + ';base64,' + (await readFile('public/' + path, 'base64'))
}
const script = 'window.packagedAssets=' + JSON.stringify(assets) + ';' + bundle.outputFiles[0].text
const portable = html
  .replace(/<script>if\(location\.protocol.*?<\/script>/, () => '<!--\n' + license + '\n-->')
  .replace('<link rel="stylesheet" href="./src/style.css">', () => '<style>' + css + '</style>')
  .replace(
    '<script type="module" src="./src/main.js"></script>',
    () => '<script>' + script + '</script>'
  )
await mkdir('dist', { recursive: true })
await writeFile('dist/ShadowLab.html', portable)
console.log(
  'dist/ShadowLab.html',
  Object.keys(assets).length,
  'assets,',
  (Buffer.byteLength(portable) / 1048576).toFixed(1),
  'MiB'
)
