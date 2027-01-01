"use client";

// Peças animadas da página de vendas. Só transform e opacity; com "reduzir movimento" ficam paradas.

import { animate, motion, MotionConfig, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Wheel } from "@/app/c/[loja]/wheel";
import { AreaIcon, type AreaIconName } from "@/components/area-icons";

export function Motion({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Entrada ao rolar. */
export function Reveal({ children, delay = 0, className = "" }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={`v-reveal ${className}`} initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.6, delay, ease: [0.16, 1, 0.3, 1] }}>
      {children}
    </motion.div>
  );
}

/** Ícone de área que se anima quando aparece na tela (e de novo no toque ou mouse). */
export function LiveIcon({ name, size = 44, label }: { name: AreaIconName; size?: number; label?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.8 });
  return (
    <button ref={ref} type="button" className="v-icon" tabIndex={-1} aria-hidden={label ? undefined : true}>
      <AreaIcon name={name} size={size} active={seen} />
      {label && <span>{label}</span>}
    </button>
  );
}

/** Preço descendo do normal para o de lançamento. O texto do servidor já é o preço certo. */
export function Price({ cheio, novo }: { cheio: number; novo: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.8 });
  const still = useReducedMotion();
  useEffect(() => {
    if (!seen || still || !num.current) return;
    const el = num.current;
    const c = animate(cheio, novo, { duration: 1.4, delay: 0.3, ease: "easeOut", onUpdate: (v) => (el.textContent = String(Math.round(v))) });
    return () => {
      c.stop();
      el.textContent = String(novo);
    };
  }, [seen, still, cheio, novo]);
  return (
    <span ref={ref} className="v-price">
      <span className="sr-only">De R$ {cheio} por R$ {novo} por mês.</span>
      <span className="v-price-old" aria-hidden="true">de R$ {cheio}</span>
      <span className="v-price-new" aria-hidden="true">
        <small>R$</small>
        <span ref={num} className="num">{novo}</span>
        <small>/mês</small>
      </span>
    </span>
  );
}

/** Cardápio inteiro rolando dentro do celular. Para com o mouse em cima, no botão ou com "reduzir movimento". */
export function MenuScroll() {
  const [paused, setPaused] = useState(false);
  return (
    <figure className="v-rolagem">
      <div className="v-device">
        <div className={paused ? "v-tela is-paused" : "v-tela"}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/vendas/cardapio-completo-390.webp" srcSet="/vendas/cardapio-completo-390.webp 390w, /vendas/cardapio-completo-520.webp 520w" sizes="250px" width={520} height={14151} loading="lazy" decoding="async" alt="Cardápio online no celular, com fotos, preços e categorias" />
        </div>
      </div>
      <figcaption className="v-caption">Exemplo: cardápio da Hugo’s Pizza</figcaption>
      <button type="button" className="v-pausa" onClick={() => setPaused((v) => !v)}>{paused ? "Continuar rolagem" : "Pausar rolagem"}</button>
    </figure>
  );
}

const PREMIOS = ["10% off", "20% off", "R$ 25 off", "Frete grátis"];
const FATIAS = [...PREMIOS, ...PREMIOS]; // 8 fatias, como no cardápio

/** A roleta do cardápio em demonstração: sorteia só na tela, sem API e sem gravar nada. */
export function RouletteDemo() {
  const [turn, setTurn] = useState(0);
  const [win, setWin] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const still = useReducedMotion();
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const spin = () => {
    const i = Math.floor(Math.random() * FATIAS.length);
    const seg = 360 / FATIAS.length;
    // próxima volta múltipla de 360 mais o meio da fatia sorteada (o ponteiro fica no alto)
    setTurn((t) => (Math.ceil(t / 360) + (still ? 0 : 5)) * 360 + 360 - (i + 0.5) * seg);
    setWin(i);
    setSpinning(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSpinning(false), still ? 50 : 4200);
  };
  return (
    <div className="v-roleta">
      <Wheel slices={FATIAS} turn={turn} spinning={spinning} winner={spinning ? null : win} />
      <button type="button" className="v-girar" onClick={spin} disabled={spinning}>{spinning ? "Girando…" : "Girar"}</button>
      <p role="status">{win !== null && !spinning ? `Caiu: ${FATIAS[win]}. ` : ""}Demonstração: nada é gravado.</p>
    </div>
  );
}

/** Mapa do Google só depois do clique: antes disso nada é pedido ao Google (nem cookies). */
export function MapaRota({ src }: { src: string }) {
  const [on, setOn] = useState(false);
  return (
    <div className="v-mapa">
      {on ? (
        <iframe src={src} title="Google Maps: exemplo de rota de entrega em Novo Hamburgo/RS, da Praça do Imigrante à Rua Bento Gonçalves" referrerPolicy="no-referrer-when-downgrade" tabIndex={0} />
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/vendas/rota-640.webp" width={640} height={300} loading="lazy" alt="Desenho ilustrativo da rota entre a loja e o cliente" />
          <button type="button" className="v-btn" onClick={() => setOn(true)}>Ver mapa da rota</button>
          <p>Desenho ilustrativo. O mapa é carregado do Google ao clicar.</p>
        </>
      )}
    </div>
  );
}
