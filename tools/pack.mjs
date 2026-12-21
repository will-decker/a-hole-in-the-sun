import { readFileSync as read, writeFileSync as write } from 'node:fs'
const dir = 'dist/'
const data = (f) =>
  'data:' +
  (f.endsWith('.glb') ? 'model/gltf-binary' : 'image/jpeg') +
  ';base64,' +
  read(dir + f).toString('base64')
const output = read(dir + 'index.html', 'utf8')
  .replace(
    /<link rel="stylesheet" crossorigin href="\/(.+?)">/,
    (_, file) => '<style>' + read(dir + file, 'utf8') + '</style>',
  )
  .replace(/<script type="module" crossorigin src="\/(.+?)"><\/script>/, (_, file) => {
    let code = read(dir + file, 'utf8')
    for (const asset of ['architecture.glb', 'figures.glb', 'starling.glb', 'wings.glb'])
      code = code.replaceAll('/' + asset, () => data(asset))
    return '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>'
  })
if (output.includes('/assets/') || !output.includes('data:model/gltf-binary'))
  throw new Error('Check asset bundle')
const license = read('node_modules/three/LICENSE', 'utf8')
write('A Hole in the Sun - Eye Cut.html', output + '\n<!--\n' + license + '\n-->')
write(dir + 'NOTICE.txt', license)

// Keep the offline HTML self-contained. The hosted version uses immutable,
// content-addressed gzip streams even on hosts that don't compress GLB files.
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { unlinkSync } from 'node:fs'
let html = read(dir + 'index.html', 'utf8')
const script = html.match(/<script type="module" crossorigin src="\/(.+?)">/)[1]
let js = read(dir + script, 'utf8')
for (const name of ['architecture', 'figures', 'starling', 'wings']) {
  const file = name + '.glb'
  const bytes = read(dir + file)
  const packed = gzipSync(bytes, { level: 9 })
  if (!gunzipSync(packed).equals(bytes) || !js.includes('/' + file)) throw Error(file)
  const key = createHash('sha256').update(packed).digest('hex').slice(0, 12)
  const url = '/assets/' + name + '-' + key + '.bin'
  write(dir + url.slice(1), packed)
  js = js.replaceAll('/' + file, url)
  if (name === 'architecture' || name === 'figures')
    html = html.replace('</head>', '<link rel="preload" as="fetch" crossorigin href="' + url + '">\n</head>')
  unlinkSync(dir + file)
}
const hashed = 'assets/main-' + createHash('sha256').update(js).digest('hex').slice(0, 12) + '.js'
write(dir + hashed, js)
// Only the public demo sends page views. Keep the offline export, local
// builds, previews and copies hosted by other people out of this data.
const analytics = `<script>
if (location.hostname === 'a-hole-in-the-sun.vercel.app') {
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments) }
  const script = document.createElement('script')
  script.src = '/_vercel/insights/script.js'
  script.async = true
  document.head.appendChild(script)
}
</script>`
html = html.replace('</body>', analytics + '\n</body>')
write(dir + 'index.html', html.replace(script, hashed))
unlinkSync(dir + script)
