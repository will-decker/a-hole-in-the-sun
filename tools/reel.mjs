// Run after npm run build. Use npm run reel -- --proof for the contact sheet,
// npm run reel -- --quick for a smaller review movie, or npm run reel for 1080p60.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { access, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const proof = process.argv.includes('--proof')
const vertical = process.argv.includes('--vertical')
const quick = process.argv.includes('--quick')
const duration = 15
const fps = quick ? 30 : 60
const count = proof ? 24 : duration * fps
const long = proof ? 640 : quick ? 1280 : 1920
const width = vertical ? (long * 9) / 16 : long
const height = vertical ? long : (long * 9) / 16
const html = 'A Hole in the Sun - Eye Cut.html'
const output = proof
  ? vertical
    ? 'output/playwright/vertical.jpg'
    : 'output/playwright/sequence.jpg'
  : vertical
    ? 'proof/A Hole in the Sun - Eye Cut - portrait' + (quick ? ' - quick' : '') + '.mp4'
    : quick
      ? 'proof/A Hole in the Sun - Eye Cut - quick.mp4'
      : 'proof/A Hole in the Sun - Eye Cut.mp4'

await access(html).catch(() => {
  throw new Error('Missing A Hole in the Sun - Eye Cut.html. Run npm run build first.')
})
await mkdir(dirname(output), { recursive: true })
const temp = await mkdtemp(join(dirname(output), '.reel-'))
const movie = join(temp, proof ? 'sheet.jpg' : 'movie.mp4')
const audio = join(temp, 'surf.wav')

// Drive the in-app camera by exact clock positions, independent of capture speed.
// Stream one JPEG at a time with backpressure instead of writing 900 files.
async function* frames(page) {
  const prefix = 'data:image/jpeg;base64,'
  for (let i = 0; i < count; i++) {
    const time = proof ? (i * (duration - 1 / fps)) / (count - 1) : i / fps
    const data = await page.evaluate((t) => window.shot(t), time)
    if (!data?.startsWith(prefix)) throw new Error('Invalid JPEG at frame ' + i)
    yield Buffer.from(data.slice(prefix.length), 'base64')
    if ((i + 1) % (proof ? 8 : fps * 2) === 0 || i + 1 === count) {
      console.log('Frames', i + 1, '/', count)
    }
  }
}

async function encode(page) {
  if (!proof) {
    const wav = Buffer.from(await page.evaluate((rate) => window.track(rate), fps), 'base64')
    if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('The reel soundtrack is not a WAV')
    }
    await writeFile(audio, wav)
  }
  const settings = proof
    ? [
        '-vf',
        vertical ? 'scale=180:320:flags=lanczos,tile=6x4' : 'scale=320:180:flags=lanczos,tile=4x6',
        '-frames:v',
        '1',
        '-q:v',
        '2',
        '-update',
        '1',
      ]
    : [
        '-i',
        audio,
        '-t',
        String(duration),
        '-vf',
        `scale=${width}:${height}:out_color_matrix=bt709:out_range=tv,setsar=1`,
        '-c:v',
        'libx264',
        '-preset',
        quick ? 'veryfast' : 'fast',
        '-crf',
        quick ? '19' : vertical ? '19' : '16',
        ...(vertical ? ['-maxrate', '12M', '-bufsize', '16M'] : []),
        '-pix_fmt',
        'yuv420p',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
      ]
  const encoder = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-c:v',
      'mjpeg',
      '-i',
      'pipe:0',
      ...settings,
      movie,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const closed = once(encoder, 'close')
  try {
    const [[status, signal]] = await Promise.all([closed, pipeline(frames(page), encoder.stdin)])
    if (status !== 0) throw new Error('ffmpeg exited with ' + (signal || status))
  } finally {
    if (encoder.exitCode === null && !encoder.signalCode) encoder.kill()
    await closed.catch(() => {})
  }
}

let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
  })
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 600))
  })
  await page.goto(pathToFileURL(html).href + '?manual')
  await page.waitForFunction(
    (isProof) =>
      typeof window.shot === 'function' && (isProof || typeof window.track === 'function'),
    proof,
    { timeout: 60000 },
  )
  if (errors.length) throw new Error(errors[0])
  await encode(page)
  if (errors.length) throw new Error(errors[0])
  // Promote only a successfully encoded render, keeping a previous good export intact.
  await rename(movie, output)
  console.log('Saved', output)
} finally {
  await Promise.all([browser?.close(), rm(temp, { recursive: true, force: true })])
}
