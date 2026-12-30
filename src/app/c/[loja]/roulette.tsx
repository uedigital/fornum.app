"use client";

import { useEffect, useRef, useState } from "react";
import type { RouletteOffer, SpinAnswer, WonPrize } from "@/lib/data/roulette";
import { ddmm, WHEELS } from "@/lib/loyalty";
import { money } from "@/lib/money";
import { useCart } from "./cart";
import { formatPhone, onlyDigits, useCustomer } from "./customer";
import { Sheet } from "./sheet";

const SPIN_MS = 4200;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Por onde o cliente chegou: QR da mesa nunca mostra a roleta; o do balcão, só se o dono quiser. Vale pela visita. */
function channel(): string {
  try {
    const q = new URLSearchParams(window.location.search);
    const medium = q.get("utm_source") === "qrcode" ? q.get("utm_medium") : null;
    if (medium === "mesa" || medium === "balcao") sessionStorage.setItem("fornum:canal", medium);
    return sessionStorage.getItem("fornum:canal") ?? "";
  } catch {
    return "";
  }
}

export function Roulette({ offer, categoryNames }: { offer: RouletteOffer; categoryNames: Record<string, string> }) {
  const [canal, setCanal] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- o endereço da visita só existe no navegador
  useEffect(() => setCanal(channel()), []);
  const shown = canal !== null && canal !== "mesa" && (canal !== "balcao" || offer.showOnCounter);

  // abre sozinha uma vez por visita, depois de um tempo parado no cardápio
  useEffect(() => {
    if (!shown || !offer.autoOpen) return;
    const key = "fornum:roleta:aberta";
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      return;
    }
    let id = 0;
    const events = ["pointerdown", "keydown", "scroll", "touchstart"];
    const stop = () => {
      window.clearTimeout(id);
      events.forEach((e) => window.removeEventListener(e, arm, true));
    };
    function arm() {
      window.clearTimeout(id);
      id = window.setTimeout(() => {
        // nunca por cima de um produto ou da sacola abertos
        if (document.querySelector("dialog[open]")) return arm();
        sessionStorage.setItem(key, "1");
        stop();
        setOpen(true);
      }, offer.autoOpenSeconds * 1000);
    }
    events.forEach((e) => window.addEventListener(e, arm, { capture: true, passive: true }));
    arm();
    return stop;
  }, [shown, offer.autoOpen, offer.autoOpenSeconds]);

  if (!shown) return null;
  return (
    <>
      <div className="cx-roulette">
        <Wheel slices={Array.from({ length: 8 }, () => "")} />
        <div>
          <strong>Roleta de prêmios</strong>
          <span>Todo giro ganha um prêmio.</span>
        </div>
        <button type="button" className="cx-roulette-open" onClick={() => setOpen(true)}>Girar</button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Roleta de prêmios">
        {open && <Play offer={offer} canal={canal!} categoryNames={categoryNames} onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function Play({ offer, canal, categoryNames, onClose }: { offer: RouletteOffer; canal: string; categoryNames: Record<string, string>; onClose: () => void }) {
  const slug = useCart().store.slug;
  const { customer } = useCustomer();
  const [phone, setPhone] = useState(() => formatPhone(customer?.phone ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slices, setSlices] = useState<string[] | null>(null);
  const [saved, setSaved] = useState<WonPrize | null>(null);
  const [turn, setTurn] = useState(0);
  const [result, setResult] = useState<WonPrize | null>(null);
  const [landed, setLanded] = useState(false);
  const timer = useRef(0);
  const action = useRef<HTMLButtonElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // o foco segue o passo, para quem usa teclado ou leitor de tela
  useEffect(() => {
    if (slices) action.current?.focus();
  }, [slices, landed]);

  const call = async (acao: "checar" | "girar") => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/roleta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loja: slug, telefone: onlyDigits(phone), acao, canal }) });
      const r = (await res.json()) as SpinAnswer & { erro?: string };
      if (!res.ok) throw new Error(r.erro ?? "Não deu para falar com a roleta.");
      if (!r.ok) {
        setError(r.error);
        setSaved(r.prize ?? null);
        setSlices(null);
        setBusy(false);
        return;
      }
      setSlices(r.slices);
      if (!r.won) return setBusy(false);
      const seg = 360 / r.slices.length;
      // o ponteiro fica no alto: gira até o meio da fatia já sorteada
      setTurn((calm() ? 0 : 360 * 5) + 360 - (r.won.index + 0.5) * seg);
      setResult(r.won.prize);
      timer.current = window.setTimeout(() => {
        setLanded(true);
        setBusy(false);
      }, calm() ? 50 : SPIN_MS);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não deu para falar com a roleta.");
      setBusy(false);
    }
  };

  const phoneOk = [10, 11].includes(onlyDigits(phone).length);

  return (
    <div className="cx-play">
      {!slices && (
        <form
          className="cx-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (phoneOk && !busy) void call("checar");
          }}
        >
          <p>Todo giro ganha um prêmio. Confirme o seu WhatsApp para girar.</p>
          <div className="cx-field">
            <label htmlFor="cx-roleta-fone">WhatsApp</label>
            <input id="cx-roleta-fone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(51) 99999-0000" value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} />
            <small>O prêmio fica guardado neste número.</small>
          </div>
          <button type="submit" className="cx-cta" disabled={!phoneOk || busy}>{busy ? "Conferindo…" : "Continuar"}</button>
        </form>
      )}
      {slices && (
        <>
          <Wheel slices={slices} turn={turn} />
          {!landed && (
            <button ref={action} type="button" className="cx-cta" disabled={busy} onClick={() => void call("girar")}>
              {busy ? "Girando…" : "Girar a roleta"}
            </button>
          )}
        </>
      )}
      <div aria-live="assertive">
        {landed && result && <Prize prize={result} title="Você ganhou" categoryNames={categoryNames} />}
        {error && <p className="cx-alert" role="alert">{error}</p>}
        {saved && <Prize prize={saved} title="Seu prêmio" categoryNames={categoryNames} />}
      </div>
      {(landed || saved) && (
        <button ref={action} type="button" className="cx-cta" onClick={onClose}>Ver o cardápio</button>
      )}
      <details className="cx-how">
        <summary>Como funciona</summary>
        <ul>
          <li>Todo giro ganha um prêmio. {offer.spinAgain ? `Dá para girar de novo a cada ${offer.spinAgainDays} dias.` : "É um giro por WhatsApp."}</li>
          <li>O prêmio fica ligado ao seu WhatsApp e entra sozinho no pagamento, quando as condições baterem.</li>
          <li>Um prêmio por pedido. Cada prêmio tem validade e pode ter compra mínima.</li>
        </ul>
        {offer.chances?.map((w) => (
          <div key={w.wheel}>
            <strong>Chances: {WHEELS.find((x) => x.id === w.wheel)!.label.toLowerCase()}</strong>
            <ul>
              {w.slices.map((s, i) => <li key={i}>{s.label}: {s.chance}%</li>)}
            </ul>
          </div>
        ))}
      </details>
    </div>
  );
}

function Prize({ prize, title, categoryNames }: { prize: WonPrize; title: string; categoryNames: Record<string, string> }) {
  return (
    <div className="cx-won">
      <span>{title}</span>
      <strong>{prize.label}</strong>
      <span>
        Vale até {ddmm(prize.expiresAt)}
        {prize.minCents > 0 ? `, em pedidos a partir de ${money(prize.minCents)} em itens` : ""}
        {prize.pixOnly ? ", pagando no Pix" : ""}
        {prize.notOnPromo ? ", sem item em promoção" : ""}
        {prize.categories.length ? `, com um item de ${prize.categories.map((c) => categoryNames[c] ?? c).join(" ou ")}` : ""}.
      </span>
    </div>
  );
}

const point = (deg: number, r: number) => [100 + r * Math.sin((deg * Math.PI) / 180), 100 - r * Math.cos((deg * Math.PI) / 180)];
const TONES = ["a", "b", "c"];

/** Desenho próprio do Fornum: forno de tijolo, massa e brasa. As fatias têm o mesmo tamanho; a chance é do sorteio. */
function Wheel({ slices, turn = 0 }: { slices: string[]; turn?: number }) {
  const n = slices.length;
  const seg = 360 / n;
  return (
    <svg className="cx-wheel" viewBox="0 0 200 200" role="img" aria-label={slices[0] ? `Roleta com os prêmios: ${slices.join(", ")}` : "Roleta"}>
      <circle cx="100" cy="100" r="98" className="cx-wheel-rim" />
      <g className="cx-wheel-turn" style={{ transform: `rotate(${turn}deg)` }}>
        {slices.map((label, i) => {
          const [x1, y1] = point(i * seg, 90);
          const [x2, y2] = point((i + 1) * seg, 90);
          // três tons para nunca encostar duas fatias iguais
          const tone = i === n - 1 && n % 3 === 1 ? TONES[1] : TONES[i % 3];
          const mid = (i + 0.5) * seg;
          return (
            <g key={i} className={`cx-wheel-${tone}`}>
              <path d={`M100 100 L${x1} ${y1} A90 90 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2} Z`} />
              {label && <text x="100" y="100" transform={`rotate(${mid - 90} 100 100) translate(80 0)`} textAnchor="end" dominantBaseline="middle">{label}</text>}
            </g>
          );
        })}
      </g>
      <circle cx="100" cy="100" r="12" className="cx-wheel-hub" />
      <path d="M92 2 L108 2 L100 18 Z" className="cx-wheel-pin" />
    </svg>
  );
}
