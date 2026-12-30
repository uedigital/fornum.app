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

/** Conversa do WhatsApp pedindo uma pessoa: dois toques curtos e mais baixos, sem confundir com o de pedido. */
export function playHandoff(volume = 0.3) {
  const c = context();
  if (!c || c.state !== "running") return false;
  const t = c.currentTime + 0.02;
  note(c, 660, t, 0.18, volume);
  note(c, 880, t + 0.2, 0.28, volume);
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
  for (const n of [lfo, offset, ...oscs]) { n.start(t); n.stop(t + seconds + 0.05); track(n); }
  return true;
}

// tudo o que está agendado para tocar, para dar para cortar no meio quando alguém aceita o pedido
const live = new Set<AudioScheduledSourceNode>();
function track(n: AudioScheduledSourceNode) {
  live.add(n);
  n.addEventListener("ended", () => live.delete(n));
}

/** Recados de voz gravados para a loja. */
export type Voice = "pedido-chegou" | "loja-aberta" | "loja-fechada" | "whatsapp-chegou";
type Clip = Voice | "telefone";
const clips = new Map<Clip, AudioBuffer>();
const loading = new Map<Clip, Promise<AudioBuffer | null>>();

function loadVoice(v: Clip): Promise<AudioBuffer | null> {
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
  for (const v of ["telefone", "pedido-chegou", "loja-aberta", "loja-fechada", "whatsapp-chegou"] as Clip[]) void loadVoice(v);
}

function voiceAt(c: AudioContext, buf: AudioBuffer, startAt: number, volume: number) {
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = volume;
  src.connect(g).connect(c.destination);
  src.start(Math.max(startAt, c.currentTime + 0.02));
  track(src);
}

export async function playVoice(v: Voice, delaySeconds = 0, volume = VOICE_VOL) {
  const c = context();
  if (!c || c.state !== "running") return false;
  const startAt = c.currentTime + delaySeconds;
  const buf = await loadVoice(v);
  if (!buf) return false;
  voiceAt(c, buf, startAt, volume);
  return true;
}

// volumes: vozes 50% mais altas e telefone 30% mais alto (pedido do lojista); os arquivos têm folga, não distorce
const VOICE_VOL = 1.5;
const PHONE_VOL = 1.04;
const RING_S = 1.8;
const GAP_S = 0.2;

/**
 * Agenda uma sequência de campainha e recado "Um pedido chegou agora", um depois do outro.
 * O recado entra logo depois do toque do telefone. Devolve quantos segundos a sequência dura.
 */
async function sequence(steps: Array<"alarme" | "recado">): Promise<number | null> {
  const c = context();
  if (!c || c.state !== "running") return null;
  const [voice, phone] = await Promise.all([loadVoice("pedido-chegou"), loadVoice("telefone")]);
  const t0 = c.currentTime + 0.05;
  let t = t0;
  for (const step of steps) {
    if (step === "alarme") {
      // toque de telefone dos anos 80 (trim-trim); sem o arquivo, a campainha sintetizada
      if (phone) { voiceAt(c, phone, t, PHONE_VOL); t += phone.duration + GAP_S; }
      else { playRing(RING_S, 0.45, t); t += RING_S + GAP_S; }
    } else if (voice) {
      voiceAt(c, voice, t, VOICE_VOL);
      t += voice.duration + GAP_S;
    }
  }
  return t - t0;
}

/** Corta o que estiver tocando ou agendado. */
export function stopAlerts() {
  for (const n of live) { try { n.stop(); } catch { /* já parou */ } }
  live.clear();
}

/** Pedido novo com aceite automático: um aviso só (alarme, recado, alarme). */
export function playOrderAlert() {
  return sequence(["alarme", "recado", "alarme"]);
}

let loopTimer: number | null = null;
let looping = false;

/** Pedido esperando aceite: alarme, recado, alarme, recado, alarme, recado, alarme; 5 s de pausa; repete até parar. */
export function startOrderLoop() {
  if (looping) return;
  looping = true;
  const round = async () => {
    if (!looping) return;
    const dur = await sequence(["alarme", "recado", "alarme", "recado", "alarme", "recado", "alarme"]);
    if (!looping) return;
    // som ainda bloqueado: tenta de novo daqui a pouco
    loopTimer = window.setTimeout(round, ((dur ?? 0) + 5) * 1000);
  };
  void round();
}

export function stopOrderLoop() {
  looping = false;
  if (loopTimer !== null) window.clearTimeout(loopTimer);
  loopTimer = null;
  stopAlerts();
}

export const orderLoopOn = () => looping;

/**
 * Recado da loja (aberta ou fechada) por cima de tudo: corta o alarme que estiver tocando,
 * fala o recado e, se havia pedido esperando, o alarme volta 1 s depois.
 */
export async function announce(v: Voice) {
  const c = context();
  if (!c || c.state !== "running") return false;
  const wasLooping = looping;
  if (wasLooping) {
    looping = false;
    if (loopTimer !== null) window.clearTimeout(loopTimer);
    loopTimer = null;
  }
  stopAlerts();
  const buf = await loadVoice(v);
  if (buf) voiceAt(c, buf, c.currentTime + 0.05, VOICE_VOL);
  if (wasLooping) {
    looping = true;
    loopTimer = window.setTimeout(() => { looping = false; startOrderLoop(); }, ((buf?.duration ?? 0) + 1) * 1000);
  }
  return !!buf;
}
