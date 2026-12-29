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
