// Decodes, measures and draws every sound file in a folder, on a page where a person can also play them.
//
//   node sound-check.mjs <folder>
//
// It prints the page's address and keeps running until it is stopped. The measuring happens in
// that page, because a browser decodes mp3, ogg, m4a and flac without anything being installed.
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, relative, resolve } from 'node:path';

const TYPES = {
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.oga': 'audio/ogg',
  '.opus': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac',
};
const SKIP = new Set(['node_modules', '.git']);

function findSounds(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : findSounds(path);
    return extname(entry.name).toLowerCase() in TYPES ? [path] : [];
  });
}

const root = resolve(process.argv[2] ?? '.');
let paths = findSounds(root).sort();
if (paths.length === 0) {
  console.error(`No sound files in ${root}`);
  process.exit(1);
}

const server = createServer((request, response) => {
  const path = paths[request.url.match(/^\/sound\/(\d+)$/)?.[1]];
  if (path && existsSync(path)) {
    response.writeHead(200, { 'Content-Type': TYPES[extname(path).toLowerCase()], 'Content-Length': statSync(path).size });
    createReadStream(path).pipe(response);
  } else if (request.url === '/') {
    paths = findSounds(root).sort(); // reloading the page picks up sounds that were added or removed
    const sounds = paths.map((p) => ({ name: relative(root, p), bytes: statSync(p).size }));
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(page(sounds));
  } else {
    response.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1', () => {
  console.log(`${paths.length} sounds: http://127.0.0.1:${server.address().port}/`);
});

function page(sounds) {
  const data = JSON.stringify(sounds).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Sound check</title>
<style>
  :root { color-scheme: light dark; font: 15px/1.5 system-ui, sans-serif; }
  body { max-width: 72rem; margin: 2rem auto; padding: 0 1rem; }
  h1 { font-size: 1.4rem; margin: 0; }
  main { display: grid; gap: 1rem; align-items: start; grid-template-columns: repeat(auto-fill, minmax(min(100%, 26rem), 1fr)); }
  article { border: 1px solid color-mix(in srgb, currentColor 25%, transparent); border-radius: 6px; padding: .8rem 1rem; }
  h2 { font-size: 1rem; margin: 0; overflow-wrap: anywhere; }
  p { margin: .3rem 0; }
  ul { margin: .3rem 0 .6rem; padding-left: 1.2rem; color: light-dark(#9a3412, #fdba74); }
  canvas { display: block; width: 100%; border-radius: 3px; }
  audio { display: block; width: 100%; height: 2.4rem; margin-top: .6rem; }
</style>
<h1>Sound check</h1>
<p id="status">Starting...</p>
<p>The numbers and remarks are hints. Whether a sound is pleasant, only ears can tell.</p>
<main></main>
<script type="module">(${measureAll})(${data});</script>
</html>`;
}

// Runs in the browser page, not in Node.
async function measureAll(sounds) {
  const WIDTH = 480, WAVE = 44, SPECTRUM = 88; // size of the pictures, in pixels
  const FFT = 2048, LOW = 50, HIGH = 20000; // hertz covered by the spectrogram
  const decibels = (amplitude) => 20 * Math.log10(amplitude);
  const palette = makePalette();
  const turn = (i) => (2 * Math.PI * i) / FFT;
  const COS = Float32Array.from({ length: FFT / 2 }, (_, i) => Math.cos(turn(i)));
  const SIN = Float32Array.from({ length: FFT / 2 }, (_, i) => Math.sin(turn(i)));
  const WINDOW = Float32Array.from({ length: FFT }, (_, i) => 0.5 - 0.5 * Math.cos(turn(i)));
  const status = document.querySelector('#status');

  const results = [];
  for (const [id, sound] of sounds.entries()) {
    status.textContent = `Measuring ${id + 1} of ${sounds.length}...`;
    const file = await (await fetch(`/sound/${id}`)).blob();
    const measured = await measure(await file.arrayBuffer()).catch((error) => ({ error: error.message }));
    results.push({ ...sound, url: URL.createObjectURL(file), ...measured });
  }
  const levels = results.map((r) => r.loudness).filter(Number.isFinite).sort((a, b) => a - b);
  const typical = levels.length > 2 ? levels[levels.length >> 1] : NaN;
  for (const result of results) document.querySelector('main').append(card(result, remarksOn(result, typical)));
  const flagged = document.querySelectorAll('article:has(ul)').length;
  status.textContent = `Done: ${sounds.length} sounds, ${flagged} with remarks.`;

  async function measure(bytes) {
    // A wav keeps its own sample rate: converting it would round off the flat tops that give clipping away.
    const buffer = await new OfflineAudioContext(1, 1, wavRate(bytes) ?? 48000).decodeAudioData(bytes);
    const rate = buffer.sampleRate, length = buffer.length;
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));

    const peak = channels.reduce((max, x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), max), 0);
    const audible = Math.max(peak * 0.003, 0.0005); // 50 dB below the peak
    let first = length, last = -1, flatTops = 0;
    for (const x of channels) {
      let run = 1;
      for (let i = 0; i < length; i++) {
        const level = Math.abs(x[i]);
        if (level > audible) { first = Math.min(first, i); last = Math.max(last, i); }
        run = i > 0 && level > peak * 0.98 && Math.abs(x[i] - x[i - 1]) < 2e-5 ? run + 1 : 1;
        if (run === 4) flatTops++;
      }
    }

    const mono = new Float32Array(length);
    for (const x of channels) for (let i = 0; i < length; i++) mono[i] += x[i] / channels.length;
    const tail = mono.subarray(-Math.round(rate * 0.005));
    const tailLevel = Math.sqrt(tail.reduce((sum, v) => sum + v * v, 0) / tail.length);
    const columns = spectrogram(mono);
    return {
      seconds: buffer.duration, stereo: channels.length > 1, peak, flatTops,
      before: Math.round((first / rate) * 1000), after: Math.round(((length - 1 - last) / rate) * 1000),
      cut: tailLevel > peak * 0.05,
      loudness: await loudness(buffer), ...tone(columns, rate), picture: draw(mono, columns, rate),
    };
  }

  function wavRate(bytes) {
    const view = new DataView(bytes);
    const tag = (at) => String.fromCharCode(...new Uint8Array(bytes, at, 4));
    if (bytes.byteLength < 28 || tag(0) !== 'RIFF') return undefined;
    for (let at = 12; at + 16 <= bytes.byteLength;) {
      if (tag(at) === 'fmt ') return view.getUint32(at + 12, true);
      const size = view.getUint32(at + 4, true);
      at += 8 + size + (size % 2);
    }
    return undefined;
  }

  // The loudest 400 ms, weighted the way ears hear it (LUFS, ITU-R BS.1770). A mono sound counts as
  // played on both speakers, so that it can be compared with a stereo one.
  async function loudness(buffer) {
    const context = new OfflineAudioContext(2, buffer.length, buffer.sampleRate);
    const source = new AudioBufferSourceNode(context, { buffer });
    source
      .connect(new BiquadFilterNode(context, { type: 'highshelf', frequency: 1682, gain: 4 }))
      .connect(new BiquadFilterNode(context, { type: 'highpass', frequency: 38, Q: -6 }))
      .connect(context.destination);
    source.start();
    const heard = await context.startRendering();
    const size = Math.round(buffer.sampleRate * 0.4), hop = size >> 2;
    let loudest = 0;
    for (let start = 0; start === 0 || start + size <= heard.length; start += hop) {
      let sum = 0;
      for (const c of [0, 1]) {
        const x = heard.getChannelData(c), end = Math.min(start + size, heard.length);
        for (let i = start; i < end; i++) sum += x[i] * x[i];
      }
      loudest = Math.max(loudest, sum / size);
    }
    return 10 * Math.log10(loudest) - 0.691;
  }

  // One column of power per pixel of the picture, evenly spread over the sound.
  function spectrogram(x) {
    return Array.from({ length: WIDTH }, (_, column) => {
      const start = Math.round((column / WIDTH) * x.length) - FFT / 2;
      const re = new Float32Array(FFT), im = new Float32Array(FFT);
      for (let i = 0; i < FFT; i++) re[i] = (x[start + i] ?? 0) * WINDOW[i];
      fft(re, im);
      return Float32Array.from({ length: FFT / 2 }, (_, k) => re[k] ** 2 + im[k] ** 2);
    });
  }

  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let size = 2; size <= n; size *= 2) {
      for (let k = 0; k < size / 2; k++) {
        const c = COS[(k * n) / size], s = -SIN[(k * n) / size];
        for (let i = k; i < n; i += size) {
          const j = i + size / 2;
          const tr = re[j] * c - im[j] * s, ti = re[j] * s + im[j] * c;
          re[j] = re[i] - tr; im[j] = im[i] - ti;
          re[i] += tr; im[i] += ti;
        }
      }
    }
  }

  // How much of the energy sits in one single tone, and how much where ears are most sensitive.
  function tone(columns, rate) {
    const power = new Float64Array(FFT / 2);
    for (const column of columns) column.forEach((v, k) => { power[k] += v; });
    const total = power.reduce((a, b) => a + b, 0) || 1;
    const top = power.indexOf(Math.max(...power));
    const share = (from, to) => power.slice(Math.max(from, 0), to + 1).reduce((a, b) => a + b, 0) / total;
    const bin = (hertz) => Math.round((hertz * FFT) / rate);
    return { toneHertz: Math.round((top * rate) / FFT / 10) * 10, toneShare: share(top - 3, top + 3), sharpShare: share(bin(2000), bin(5000)) };
  }

  function remarksOn(r, typical) {
    if (r.error) return [`Could not be decoded: ${r.error}`];
    if (r.peak < 0.0005) return ['This file is silent.'];
    const difference = r.loudness - typical;
    return [
      r.flatTops >= 5 && 'Flat tops in the waveform: clipped, so it sounds distorted (a square wave looks the same).',
      r.peak > 1.02 && 'Peaks above full scale: distorts at full volume.',
      Number.isNaN(typical) && r.peak < 0.1 && 'Very quiet file: hardly audible unless it is turned up.',
      r.seconds < 3 && r.before > 50 && `${r.before} ms of silence at the start: feels late.`,
      r.seconds > 10 && r.after > 50 && `${r.after} ms of silence at the end: leaves a gap if it loops.`,
      r.cut && 'Stops abruptly: clicks at the end, unless it loops.',
      r.toneShare > 0.9 && r.toneHertz > 200 && `Almost a single bare tone (about ${r.toneHertz} Hz), like a test beep.`,
      r.sharpShare > 0.7 && 'Most of its energy is at 2-5 kHz, where ears are most sensitive: tiring if it repeats often.',
      Math.abs(difference) > 10 && `${Math.abs(difference).toFixed(0)} dB ${difference > 0 ? 'louder' : 'quieter'} than the typical sound here: check the volume it is played at.`,
    ].filter(Boolean);
  }

  function draw(x, columns, rate) {
    const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: WAVE + SPECTRUM });
    const g = canvas.getContext('2d');
    g.fillStyle = '#111';
    g.fillRect(0, 0, WIDTH, WAVE);
    g.fillStyle = '#8fd3ff';
    for (let column = 0; column < WIDTH; column++) {
      const from = Math.floor((column / WIDTH) * x.length), to = Math.max(from + 1, Math.floor(((column + 1) / WIDTH) * x.length));
      let min = 0, max = 0;
      for (let i = from; i < to; i++) { min = Math.min(min, x[i]); max = Math.max(max, x[i]); }
      g.fillRect(column, (WAVE / 2) * (1 - Math.min(max, 1)), 1, Math.max(1, (WAVE / 2) * (Math.min(max, 1) - Math.max(min, -1))));
    }
    const strongest = columns.reduce((max, column) => Math.max(max, ...column), 1e-12);
    const image = g.createImageData(WIDTH, SPECTRUM);
    for (let row = 0; row < SPECTRUM; row++) {
      const hertz = HIGH * (LOW / HIGH) ** (row / (SPECTRUM - 1));
      const k = Math.min(FFT / 2 - 1, Math.round((hertz * FFT) / rate));
      for (let column = 0; column < WIDTH; column++) {
        const shade = Math.max(0, 1 + (10 * Math.log10(columns[column][k] / strongest + 1e-12)) / 70);
        image.data.set(palette[Math.round(shade * 255)], (row * WIDTH + column) * 4);
      }
    }
    g.putImageData(image, 0, WAVE);
    g.font = '10px system-ui';
    for (const [hertz, label] of [[100, '100 Hz'], [1000, '1 kHz'], [10000, '10 kHz']]) {
      const y = WAVE + (Math.log(hertz / HIGH) / Math.log(LOW / HIGH)) * SPECTRUM;
      g.fillStyle = 'rgb(255 255 255 / 25%)';
      g.fillRect(0, y, WIDTH, 1);
      g.fillStyle = 'rgb(0 0 0 / 65%)';
      g.fillRect(0, y - 12, 38, 12);
      g.fillStyle = '#fff';
      g.fillText(label, 4, y - 3);
    }
    return canvas;
  }

  function makePalette() {
    const g = Object.assign(document.createElement('canvas'), { width: 256, height: 1 }).getContext('2d');
    const ramp = g.createLinearGradient(0, 0, 256, 0);
    ['#111', '#3b1a5a', '#b8324f', '#f59a2f', '#fff7c2'].forEach((color, i) => ramp.addColorStop(i / 4, color));
    g.fillStyle = ramp;
    g.fillRect(0, 0, 256, 1);
    const { data } = g.getImageData(0, 0, 256, 1);
    return Array.from({ length: 256 }, (_, i) => data.slice(i * 4, i * 4 + 4));
  }

  function card(r, remarks) {
    const add = (parent, tag, text = '') => parent.appendChild(Object.assign(document.createElement(tag), { textContent: text }));
    const article = document.createElement('article');
    add(article, 'h2', r.name);
    const size = `${Math.max(1, Math.round(r.bytes / 1024))} KB`;
    add(article, 'p', r.error ? size : r.peak === 0 ? `${r.seconds.toFixed(2)} s, ${size}` : [
      `${r.seconds.toFixed(2)} s`, `loudest ${r.loudness.toFixed(1)} LUFS`, `peak ${decibels(r.peak).toFixed(1)} dB`,
      `silence ${r.before} ms before, ${r.after} ms after`, r.stereo ? 'stereo' : 'mono', size,
    ].join(', '));
    if (remarks.length > 0) {
      const list = add(article, 'ul');
      for (const remark of remarks) add(list, 'li', remark);
    }
    if (r.picture) article.append(r.picture);
    Object.assign(add(article, 'audio'), { controls: true, preload: 'none', src: r.url });
    return article;
  }
}
