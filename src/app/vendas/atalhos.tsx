"use client";

// Atalhos da página de vendas: links no cabeçalho, trilho de ícones ao lado das dobras (computador)
// e a lista "Recursos" em popover (celular). Tudo âncora comum, funciona sem script no cabeçalho.

import { useEffect, useState } from "react";
import { AreaIcon, type AreaIconName } from "@/components/area-icons";
import { FornumSymbol } from "@/components/brand";

/** `id` é a âncora da seção em src/app/page.tsx. `topo` entra também no cabeçalho do computador. */
const SECOES: { id: string; nome: string; icone?: AreaIconName; sinal?: string; topo?: boolean }[] = [
  { id: "cardapio", nome: "Cardápio", icone: "cardapio", topo: true },
  { id: "pedidos", nome: "Pedidos e cozinha", icone: "pedidos" },
  { id: "garcom", nome: "Garçom", icone: "mesas", topo: true },
  { id: "entrega", nome: "Entrega", icone: "motoboys", topo: true },
  { id: "financeiro", nome: "Financeiro", icone: "financeiro", topo: true },
  { id: "atendente", nome: "Atendente IA", icone: "atendente", topo: true },
  { id: "clientes", nome: "Clientes", icone: "clientes" },
  { id: "premios", nome: "Cashback e roleta", icone: "mais" },
  { id: "integracoes", nome: "Integrações", icone: "integracoes" },
  { id: "preco", nome: "Preço", sinal: "R$", topo: true },
  { id: "duvidas", nome: "Dúvidas", sinal: "?", topo: true },
];

const MENU = "v-recursos";

/**
 * Encosta a seção no topo. As dobras fora da tela têm altura estimada (content-visibility) e só ganham a real
 * quando aparecem, o que empurra o destino: por isso repete por alguns quadros, até assentar.
 */
function alinhar(el: Element | null, vezes = 5) {
  if (!el) return;
  el.scrollIntoView();
  if (vezes > 1) requestAnimationFrame(() => alinhar(el, vezes - 1));
}

const Sinal = ({ s }: { s: (typeof SECOES)[number] }) =>
  s.icone ? <AreaIcon name={s.icone} size={24} /> : <span className="v-sinal" aria-hidden="true">{s.sinal}</span>;

export function AtalhosTopo() {
  return (
    <nav className="v-topo" aria-label="Recursos">
      {SECOES.filter((s) => s.topo).map((s) => <a key={s.id} href={`#${s.id}`}>{s.nome}</a>)}
    </nav>
  );
}

/** Abre a lista de recursos (celular). */
export function BotaoRecursos({ className = "" }: { className?: string }) {
  return <button type="button" className={`v-abre-recursos ${className}`} popoverTarget={MENU}>Recursos</button>;
}

export function Atalhos() {
  const [fora, setFora] = useState(false); // já passou da 1ª dobra
  const [atual, setAtual] = useState("");

  useEffect(() => {
    const hero = document.querySelector(".v-hero");
    const topo = new IntersectionObserver(([e]) => setFora(e.intersectionRatio < 0.4), { threshold: [0, 0.4, 1] });
    if (hero) topo.observe(hero);
    // a seção que passa pelo meio da tela
    const meio = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setAtual(e.target.id)), { rootMargin: "-49% 0px -49% 0px" });
    SECOES.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) meio.observe(el);
    });
    const clique = (e: MouseEvent) => {
      const href = (e.target as Element).closest?.('a[href^="#"]')?.getAttribute("href")?.slice(1);
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey && SECOES.some((s) => s.id === href)) requestAnimationFrame(() => alinhar(document.getElementById(href!)));
    };
    document.addEventListener("click", clique);
    // quem chega com a âncora no endereço
    const hash = window.location.hash.slice(1);
    if (SECOES.some((s) => s.id === hash)) alinhar(document.getElementById(hash));
    return () => {
      document.removeEventListener("click", clique);
      topo.disconnect();
      meio.disconnect();
    };
  }, []);

  return (
    <>
      <nav className={fora ? "v-trilho is-on" : "v-trilho"} aria-label="Ir para o recurso">
        <a href="#inicio" aria-label="Início"><FornumSymbol size={22} /><span className="v-dica">Início</span></a>
        {SECOES.map((s) => (
          <a key={s.id} href={`#${s.id}`} aria-label={s.nome} aria-current={atual === s.id ? "location" : undefined}>
            <Sinal s={s} /><span className="v-dica">{s.nome}</span>
          </a>
        ))}
      </nav>
      <div id={MENU} popover="auto" className="v-recursos" role="dialog" aria-label="Recursos">
        <div className="v-recursos-topo">
          <p>Ir direto para</p>
          <button type="button" popoverTarget={MENU} popoverTargetAction="hide">Fechar</button>
        </div>
        <ul>
          {SECOES.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} aria-current={atual === s.id ? "location" : undefined} onClick={() => document.getElementById(MENU)?.hidePopover()}>
                <Sinal s={s} />{s.nome}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/** Links de divulgação: abre a página já na seção da chamada. Com #âncora ou rolagem restaurada, não mexe. */
export function AbrirEm({ secao }: { secao: string }) {
  useEffect(() => {
    if (!window.location.hash && window.scrollY < 10) alinhar(document.getElementById(secao));
  }, [secao]);
  return null;
}
