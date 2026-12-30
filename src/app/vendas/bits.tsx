"use client";

// Peças animadas da página de vendas. Só transform e opacity; com "reduzir movimento" ficam paradas.

import { animate, motion, MotionConfig, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { AreaIcon, type AreaIconName } from "@/components/area-icons";
import { PRECO } from "@/lib/vendas";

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

/** Preço descendo de 249 para 149. O texto do servidor já é o preço certo. */
export function Price({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.8 });
  const still = useReducedMotion();
  useEffect(() => {
    if (!seen || still || !num.current) return;
    const el = num.current;
    const c = animate(PRECO.cheio, PRECO.lancamento, { duration: 1.4, delay: 0.3, ease: "easeOut", onUpdate: (v) => (el.textContent = String(Math.round(v))) });
    return () => {
      c.stop();
      el.textContent = String(PRECO.lancamento);
    };
  }, [seen, still]);
  return (
    <span ref={ref} className={`v-price ${className}`}>
      <span className="sr-only">Preço original R$ {PRECO.cheio} por mês. No lançamento, R$ {PRECO.lancamento} por mês.</span>
      <span className="v-price-old" aria-hidden="true">R$ {PRECO.cheio}</span>
      <span className="v-price-new" aria-hidden="true">
        <small>R$</small>
        <span ref={num} className="num">{PRECO.lancamento}</span>
        <small>/mês</small>
      </span>
    </span>
  );
}

const COLS = ["Em análise", "Em preparo", "Pronto", "Em entrega"];
const DISHES = ["Calabresa", "Portuguesa", "Frango", "Margherita", "Quatro queijos", "Combo família"];
type Card = { n: number; col: number };
const START: Card[] = [{ n: 27, col: 3 }, { n: 28, col: 2 }, { n: 29, col: 1 }, { n: 30, col: 1 }, { n: 31, col: 0 }];

/** Quadro de pedidos de demonstração: os cartões andam pelas colunas. */
export function Board() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { amount: 0.4 });
  const still = useReducedMotion();
  const [cards, setCards] = useState(START);
  const step = useRef(0);
  useEffect(() => {
    if (!seen || still) return;
    const t = setInterval(() => {
      const turn = step.current++ % 4; // 0: entrega sai; 1: pronto; 2: preparo; 3: análise. Depois chega um novo.
      setCards((list) => {
        const col = 3 - turn;
        const first = list.filter((c) => c.col === col).sort((a, b) => a.n - b.n)[0];
        if (!first) return list;
        if (col === 3) return [...list.filter((c) => c !== first), { n: Math.max(...list.map((c) => c.n)) + 1, col: 0 }];
        return list.map((c) => (c === first ? { ...c, col: col + 1 } : c));
      });
    }, 1700);
    return () => clearInterval(t);
  }, [seen, still]);
  return (
    <div ref={ref} className="v-board" role="img" aria-label="Demonstração do quadro de pedidos: os pedidos passam por Em análise, Em preparo, Pronto e Em entrega.">
      {COLS.map((title, col) => (
        <div key={title} className="v-col" aria-hidden="true">
          <p>{title}</p>
          {cards.filter((c) => c.col === col).sort((a, b) => a.n - b.n).map((c) => (
            <motion.div key={c.n} layoutId={`p${c.n}`} layout="position" className={`v-card v-card--${col}`} initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 28 }}>
              <strong>#{c.n}</strong>
              <span>{DISHES[c.n % DISHES.length]}</span>
            </motion.div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Rota de entrega: o motoboy vai da loja ao cliente. */
export function Route() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { amount: 0.5 });
  const still = useReducedMotion();
  return (
    <div ref={ref} className="v-route" aria-hidden="true">
      <span className="v-route-line" />
      <span className="v-route-pin v-route-pin--a">Loja</span>
      <span className="v-route-pin v-route-pin--b">Cliente</span>
      <motion.span className="v-route-run" initial={{ x: "0%" }} animate={seen && !still ? { x: ["0%", "100%"] } : { x: "45%" }} transition={seen && !still ? { duration: 3.6, repeat: Infinity, repeatDelay: 0.8, ease: "easeInOut" } : { duration: 0 }}>
        <i><AreaIcon name="entrega" size={44} /></i>
      </motion.span>
    </div>
  );
}

/** Roleta de prêmios girando até parar. */
export function Wheel() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const still = useReducedMotion();
  return (
    <div ref={ref} className="v-wheel" aria-hidden="true">
      <motion.div className="v-wheel-disc" initial={{ rotate: 0 }} animate={seen && !still ? { rotate: 1110 } : { rotate: 30 }} transition={{ duration: still ? 0 : 3.2, ease: [0.12, 0.8, 0.2, 1] }} />
      <span className="v-wheel-hub" />
      <span className="v-wheel-pin" />
    </div>
  );
}

/** Conversa de exemplo no WhatsApp. */
export function Chat({ lines }: { lines: { from: "cliente" | "loja"; text: string }[] }) {
  return (
    <motion.ul className="v-chat" initial="off" whileInView="on" viewport={{ once: true, amount: 0.4 }} transition={{ staggerChildren: 0.45 }} aria-label="Exemplo de conversa">
      {lines.map((l) => (
        <motion.li key={l.text} className={`v-reveal v-msg v-msg--${l.from}`} variants={{ off: { opacity: 0, y: 14 }, on: { opacity: 1, y: 0 } }}>
          <span className="sr-only">{l.from === "cliente" ? "Cliente: " : "Loja: "}</span>
          {l.text}
        </motion.li>
      ))}
    </motion.ul>
  );
}
