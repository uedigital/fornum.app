"use client";

/** Sinal sonoro de pedido novo, gerado na hora (sem arquivo de áudio). */
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  return ctx;
}

/** O navegador só libera som depois de um clique ou tecla na página. */
export async function unlockSound(): Promise<boolean> {
  const c = context();
  if (!c) return false;
  if (c.state === "suspended") {
    try { await c.resume(); } catch { /* segue bloqueado */ }
  }
  return c.state === "running";
}

export function soundReady(): boolean {
  return ctx?.state === "running";
}

function note(c: AudioContext, freq: number, start: number, dur: number, peak: number) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

/** Dois toques "plim-plom", repetidos uma vez: dá para ouvir com a cozinha cheia. */
export function playChime(volume = 0.5) {
  const c = context();
  if (!c || c.state !== "running") return false;
  const t = c.currentTime + 0.02;
  for (const off of [0, 0.7]) {
    note(c, 988, t + off, 0.35, volume);
    note(c, 1319, t + off + 0.18, 0.5, volume);
  }
  return true;
}

/** Campainha de telefone dos anos 80: martelinho batendo no sino (~20 batidas por segundo). */
export function playRing(seconds = 1.8, volume = 0.45, start?: number) {
  const c = context();
  if (!c || c.state !== "running") return false;
  const t = start ?? c.currentTime + 0.02;
  const bell = c.createGain();
  bell.gain.value = 0;
  // tremolo do martelinho: onda quadrada de 20 Hz abre e fecha o som
  const lfo = c.createOscillator();
  lfo.type = "square";
  lfo.frequency.value = 20;
  const depth = c.createGain();
  depth.gain.value = volume / 2;
  lfo.connect(depth).connect(bell.gain);
  const offset = c.createConstantSource();
  offset.offset.value = volume / 2;
  offset.connect(bell.gain);
  // envelope geral (entra e sai sem estalo)
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(1, t + 0.03);
  env.gain.setValueAtTime(1, t + seconds - 0.08);
  env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  bell.connect(env).connect(c.destination);
  // parciais metálicos do sino
  const parts: Array<[number, number]> = [[1180, 0.55], [1420, 0.4], [2360, 0.18], [3540, 0.08]];
  const oscs = parts.map(([f, g]) => {
    const o = c.createOscillator();
    o.type = "triangle";
    o.frequency.value = f;
    const gg = c.createGain();
    gg.gain.value = g;
    o.connect(gg).connect(bell);
    return o;
  });
  for (const n of [lfo, offset, ...oscs]) { n.start(t); n.stop(t + seconds + 0.05); }
  return true;
}

/** Recados de voz gravados para a loja. */
export type Voice = "pedido-chegou" | "loja-aberta" | "loja-fechada";
const clips = new Map<Voice, AudioBuffer>();
const loading = new Map<Voice, Promise<AudioBuffer | null>>();

function loadVoice(v: Voice): Promise<AudioBuffer | null> {
  const c = context();
  if (!c) return Promise.resolve(null);
  const hit = clips.get(v);
  if (hit) return Promise.resolve(hit);
  let p = loading.get(v);
  if (!p) {
    p = fetch(`/sons/${v}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => c.decodeAudioData(b))
      .then((buf) => { clips.set(v, buf); return buf; })
      .catch(() => { loading.delete(v); return null; });
    loading.set(v, p);
  }
  return p;
}

/** Baixa os recados antes do primeiro uso, para o aviso não atrasar. */
export function preloadVoices() {
  for (const v of ["pedido-chegou", "loja-aberta", "loja-fechada"] as Voice[]) void loadVoice(v);
}

export async function playVoice(v: Voice, delaySeconds = 0, volume = 1) {
  const c = context();
  if (!c || c.state !== "running") return false;
  const startAt = c.currentTime + delaySeconds;
  const buf = await loadVoice(v);
  if (!buf) return false;
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = volume;
  src.connect(g).connect(c.destination);
  src.start(Math.max(startAt, c.currentTime + 0.02));
  return true;
}

/** Pedido novo: telefone tocando e, 2 s depois do início, o recado "Um pedido chegou agora". */
export function playOrderAlert() {
  if (!playRing(1.8)) return false;
  void playVoice("pedido-chegou", 2);
  return true;
}
