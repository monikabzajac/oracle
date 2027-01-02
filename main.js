import {createOracle, validateState} from './lib/oracle-gl.js';

const params = new URLSearchParams(location.search);
const root = document.documentElement;
if (params.get('bg') === '0') root.dataset.transparent = '';
const canvas = document.querySelector('#oracle');
const fallback = document.querySelector('#fallback');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const exportStill = params.get('still') === '1';
const stillTime = Number(params.get('t') ?? 8);
const time = Number.isFinite(stillTime) ? stillTime : 8;
const ballParam = Number(params.get('ball'));
const share = ballParam > .2 && ballParam <= 1 ? ballParam : .72;
const gallery = root.hasAttribute('data-gallery');
const stateUrl = new URL(params.get('state') || 'state/latest.json', document.baseURI);
let oracle, latest, latestBase, signature, timer, loading = false, disposed = false, lost = false;
let fetchController, fallbackVersion = 0, buildVersion = 0;
const report = error => { root.dataset.error = error instanceof Error ? error.message : String(error); };

// `base` in a public manifest is relative to the publishing root, i.e. the
// directory before /state/. Without that convention a custom manifest uses its own directory.
function resolveBase(state, url) {
  const marker = url.pathname.lastIndexOf('/state/');
  const publication = new URL(marker < 0 ? './' : url.pathname.slice(0, marker + 1), url);
  return state.base ? new URL(state.base, publication).href : new URL('./', url).href;
}
async function showFallback() {
  canvas.hidden = true;
  if (!latest?.still) { report(new Error('Oracle fallback still is missing')); return; }
  const version = ++fallbackVersion;
  fallback.src = new URL(latest.still, latestBase).href;
  try {
    await fallback.decode();
    if (version !== fallbackVersion || disposed) return;
    fallback.hidden = false;
    if (exportStill) root.dataset.ready = '1';
  } catch (error) { report(new Error(`Unable to load Oracle fallback: ${fallback.src}`)); }
}
async function build() {
  const version = ++buildVersion;
  oracle?.destroy(); oracle = null;
  canvas.hidden = false;
  try {
    const instance = await createOracle(canvas, latest, {baseUrl: latestBase, dprMax: 2, still: exportStill || reduced.matches, ball: share, opaque: params.get('bg') !== '0'});
    if (version !== buildVersion || disposed) { instance.destroy(); return; }
    oracle = instance; lost = false;
    oracle.renderAt(time);
    root.dataset.live = '1';  // the Android app swaps its stored still for the live ball on this
    canvas.hidden = false; fallback.hidden = true; ++fallbackVersion;
    if (exportStill) root.dataset.ready = '1';
    else if (!reduced.matches && !document.hidden) oracle.start();
    return true;
  } catch (error) { report(error); if (!exportStill) await showFallback(); return false; }
}
async function loadLatest() {
  if (loading || disposed) return;
  loading = true; fetchController = new AbortController();
  try {
    let state, base;
    if (gallery && !params.has('state')) {
      const url = new URL('./samples.json', document.baseURI);
      const response = await fetch(url, {cache: 'no-cache', signal: fetchController.signal});
      if (!response.ok) throw new Error(`Samples ${response.status}: ${url}`);
      const samples = await response.json();
      const name = params.get('s') || 'storm';
      if (!samples[name]) throw new Error(`Unknown Oracle sample: ${name}`);
      state = samples[name]; base = new URL('./', url).href;
    } else {
      const response = await fetch(stateUrl, {cache: 'no-cache', signal: fetchController.signal});
      if (!response.ok) throw new Error(`State ${response.status}: ${stateUrl}`);
      state = await response.json(); base = resolveBase(state, new URL(response.url));
    }
    validateState(state);
    const nextSignature = JSON.stringify([state, base]);
    if (signature === nextSignature) return;
    if (oracle && !lost) {
      await oracle.setState(state, base);
      latest = state; latestBase = base;
      // Reduced motion holds its existing frame until the next resize.
    } else {
      latest = state; latestBase = base;
      if (lost) await showFallback(); else if (!await build()) return;
    }
    signature = nextSignature;
  } catch (error) { if (error.name !== 'AbortError') report(error); }
  finally { loading = false; }
}
function visibility() {
  if (document.hidden) oracle?.stop();
  else { if (!reduced.matches && !exportStill) oracle?.start(); }
  if (!exportStill) void loadLatest();
}
function resize() { if (!exportStill) oracle?.resize(); }
function motion() { if (!exportStill && latest) void build(); }
function contextLost(event) {
  event.preventDefault(); lost = true; oracle?.stop();
  report(new Error('Oracle WebGL context lost')); void showFallback();
}
function contextRestored() { if (latest) void build(); }
function cleanup() {
  disposed = true; ++buildVersion; ++fallbackVersion; clearInterval(timer); fetchController?.abort(); oracle?.destroy();
  window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', visibility);
  reduced.removeEventListener('change', motion);
  canvas.removeEventListener('webglcontextlost', contextLost); canvas.removeEventListener('webglcontextrestored', contextRestored);
}
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', visibility);
reduced.addEventListener('change', motion);
canvas.addEventListener('webglcontextlost', contextLost);
canvas.addEventListener('webglcontextrestored', contextRestored);
window.addEventListener('pagehide', event => { if (!event.persisted) cleanup(); else oracle?.stop(); });
window.addEventListener('pageshow', event => { if (event.persisted) visibility(); });
await loadLatest();
if (!exportStill) timer = setInterval(loadLatest, 30 * 60 * 1000);
