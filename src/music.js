// Arka plan müziği: "Jingle Bells" (J. Pierpont, 1857; telifi dolmuş) melodisinin
// davullu, kızak zilli hareketli yorumu; nakaratla başlar. Ses dosyası yok, tarayıcı bir kez üretip döngüye alır.
const BEAT = 60 / 200;
// Her öğe: gam derecesi + vuruş (d = 1,5; h = 0,5).
const DEGREE = { a: 67, b: 69, c: 71, 1: 72, 2: 74, 3: 76, 4: 77, 5: 79, 6: 81 }; // a,b,c = alttaki 5,6,7
const VERSE = 'a1 31 21 11 a4 a1 31 21 11 b4 b1 41 31 21 c4 51 51 41 21 34 ' +
  'a1 31 21 11 a4 a1 31 21 11 b4 b1 41 31 21 51 51 51 51 61 51 41 21 12 52';
const HALF = '31 31 32 31 31 32 31 51 1d 2h 34 41 41 4d 4h 41 31 31 3h 3h ';
const CHORUS = HALF + '31 21 21 31 22 52 ' + HALF + '51 51 41 21 14';
const LENGTH = { d: 1.5, h: .5 };
export const MELODY = `${CHORUS} ${VERSE}`.split(' ').map(([n, l]) => [DEGREE[n], LENGTH[l] ?? Number(l)]);
const TRIAD = { C: [48, 55, 60, 64], F: [53, 57, 60, 65], G: [43, 55, 59, 65], D: [50, 54, 60, 66] };
export const CHORDS = [...'CCCCFCDG' + 'CCCCFCGC' + 'CCCFFGGC' + 'CCCFFGGC']; // her ölçüye bir akor

const hz = (n) => 440 * 2 ** ((n - 69) / 12);
export async function renderLoop(rate = 44100) {
  const beats = CHORDS.length * 4, length = beats * BEAT;
  const off = new OfflineAudioContext(1, Math.ceil((length + 2) * rate), rate);
  const mix = off.createDynamicsCompressor();
  mix.threshold.value = -14; mix.ratio.value = 4; mix.attack.value = .004; mix.release.value = .12;
  mix.connect(off.destination);
  const tone = (type, from, to, at, vol, dur, dest = mix) => {
    const o = off.createOscillator(), g = off.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + dur * .6);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + .005);
    g.gain.exponentialRampToValueAtTime(.0001, at + dur);
    o.connect(g).connect(dest); o.start(at); o.stop(at + dur);
  };
  const noise = off.createBuffer(1, rate, rate), d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const filter = (type, freq) => { const f = off.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.connect(mix); return f; };
  const bells = filter('highpass', 7000), snare = filter('bandpass', 1900), soft = filter('lowpass', 1900);
  const hit = (dest, at, vol, dur) => {
    const n = off.createBufferSource(), g = off.createGain();
    n.buffer = noise;
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(.0001, at + dur);
    n.connect(g).connect(dest); n.start(at, (at * 7) % .5); n.stop(at + dur);
  };

  // Melodi: parlak çan, nakaratta bir oktav yukarıdan destekli.
  let beat = 0;
  for (const [n, l] of MELODY) {
    const at = beat * BEAT, ring = .35 + l * .3;
    tone('triangle', hz(n), hz(n), at, .34, ring);
    tone('sine', hz(n + 12), hz(n + 12), at, .2, ring);
    tone('sine', hz(n) * 5.4, hz(n) * 5.4, at, .05, .09);
    if (beat < beats / 2) tone('sine', hz(n + 24), hz(n + 24), at, .07, ring * .6);
    beat += l;
  }
  CHORDS.forEach((c, bar) => {
    const at = (k) => (bar * 4 + k) * BEAT, [root, , ...upper] = TRIAD[c], low = root - 12;
    // Yürüyen bas: kök, beşli.
    [low, low + 7, low + 12, low + 7].forEach((n, k) => tone('triangle', hz(n), hz(n), at(k), k % 2 ? .3 : .42, BEAT * .95));
    // Vuruş aralarında kısa akorlar: zıplama hissi.
    for (const k of [.5, 1.5, 2.5, 3.5]) for (const n of [root + 12, ...upper]) tone('sawtooth', hz(n), hz(n), at(k), .045, .13, soft);
    // Davul: 1 ve 3 kalın, 2 ve 4 trampet; her dört ölçünün sonunda kısa geçiş.
    for (const k of [0, 2]) tone('sine', 150, 48, at(k), .5, .2);
    for (const k of [1, 3]) { hit(snare, at(k), .4, .13); tone('triangle', 210, 160, at(k), .18, .08); }
    if (bar % 4 === 3) for (const k of [2.5, 3.25, 3.5, 3.75]) hit(snare, at(k), .2 + k * .05, .08);
    // Kızak zilleri: sekizlik, vuruşlarda güçlü.
    for (let k = 0; k < 4; k += .5) hit(bells, at(k), k % 1 ? .14 : .3, k % 1 ? .06 : .12);
  });
  const full = (await off.startRendering()).getChannelData(0);
  // Son notaların tınısı başa eklenir, döngüde kesinti duyulmaz.
  const loop = full.slice(0, Math.round(length * rate));
  for (let i = loop.length; i < full.length; i++) loop[i - loop.length] += full[i];
  const top = loop.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return loop.map((v) => .85 * Math.tanh(v * 2.4 / top)); // tepeler yumuşar, melodi öne çıkar
}

const KEY = 'cekilis:muzik';
const VOLUME = .45;
let ctx, gain, ready, ducked = false;
let wanted = true;
try { wanted = localStorage.getItem(KEY) !== '0'; } catch { /* kayıt kapalı */ }
let notify = () => {};

export const isDucked = () => ducked;
export const playing = () => wanted && ctx?.state === 'running' && !ducked;

async function apply() {
  if (!ctx) return;
  const on = wanted && !ducked && !document.hidden;
  // Tarayıcı ilk dokunuşa kadar sesi engellerse resume beklemede kalır; bir sonraki dokunuşta yeniden denenir.
  if (on) ctx.resume().catch(() => {}); else ctx.suspend().catch(() => {});
  if (!on || ready) return;
  ready = true;
  try {
    const data = await renderLoop();
    const buffer = ctx.createBuffer(1, data.length, 44100);
    buffer.copyToChannel(data, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    src.connect(gain).connect(ctx.destination);
    src.start();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(VOLUME, ctx.currentTime + 2.5);
  } catch { ready = false; }
}
export function initMusic(onChange) {
  const Ctx = window.AudioContext;
  if (!Ctx || !window.OfflineAudioContext) return false;
  notify = onChange;
  ctx = new Ctx();
  gain = ctx.createGain();
  gain.gain.value = 0;
  ctx.addEventListener('statechange', () => notify());
  document.addEventListener('visibilitychange', apply);
  for (const ev of ['pointerup', 'click', 'keydown']) {
    document.addEventListener(ev, (e) => { if (!e.target.closest?.('#sound') && ctx.state !== 'running') apply(); }, { passive: true });
  }
  apply();
  return true;
}
export function toggleMusic() {
  wanted = !playing();
  try { localStorage.setItem(KEY, wanted ? '1' : '0'); } catch { /* kayıt kapalı */ }
  apply();
  notify();
}
// Video oynarken müzik susar.
export function duck(on) { ducked = on; apply(); notify(); }
