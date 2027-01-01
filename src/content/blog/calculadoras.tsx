"use client";

import { useState } from "react";

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** aceita "20.000", "20000", "3,5" e "3.5": ponto seguido de três dígitos é milhar */
const num = (v: string) => Math.max(0, Number(v.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || 0);

function Campo({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label>{label}<input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))} /></label>;
}

/** Custo do mês no aplicativo e no canal próprio, com as taxas que a pessoa digitar. */
export function CalculadoraComissao({ mensalidade }: { mensalidade: number }) {
  const [vendas, setVendas] = useState("20000");
  const [comissao, setComissao] = useState("12");
  const [pagApp, setPagApp] = useState("3,5");
  const [mensApp, setMensApp] = useState("150");
  const [mens, setMens] = useState(String(mensalidade));
  const [pagProprio, setPagProprio] = useState("3,5");
  const app = num(vendas) * (num(comissao) + num(pagApp)) / 100 + num(mensApp);
  const proprio = num(vendas) * num(pagProprio) / 100 + num(mens);
  return (
    <div className="b-calc" role="group" aria-label="Calculadora de comissão">
      <div className="b-campos">
        <Campo label="Vendas no mês (R$)" value={vendas} onChange={setVendas} />
        <Campo label="Comissão do aplicativo (%)" value={comissao} onChange={setComissao} />
        <Campo label="Taxa de pagamento do aplicativo (%)" value={pagApp} onChange={setPagApp} />
        <Campo label="Mensalidade do aplicativo (R$)" value={mensApp} onChange={setMensApp} />
        <Campo label="Mensalidade do sistema próprio (R$)" value={mens} onChange={setMens} />
        <Campo label="Taxa de pagamento no próprio (%)" value={pagProprio} onChange={setPagProprio} />
      </div>
      <p className="b-saida" aria-live="polite">
        <span>No aplicativo: {reais(app)} por mês</span>
        <span>No canal próprio: {reais(proprio)} por mês</span>
        <strong>{app >= proprio ? "O próprio custa menos" : "O aplicativo custa menos"}: {reais(Math.abs(app - proprio))} por mês</strong>
      </p>
    </div>
  );
}

export function CalculadoraCmv() {
  const [inicial, setInicial] = useState("6000");
  const [compras, setCompras] = useState("14000");
  const [final, setFinal] = useState("5000");
  const [vendas, setVendas] = useState("50000");
  const cmv = num(inicial) + num(compras) - num(final);
  const pct = num(vendas) ? (cmv / num(vendas)) * 100 : 0;
  return (
    <div className="b-calc" role="group" aria-label="Calculadora de CMV">
      <div className="b-campos">
        <Campo label="Estoque no começo do mês (R$)" value={inicial} onChange={setInicial} />
        <Campo label="Compras do mês (R$)" value={compras} onChange={setCompras} />
        <Campo label="Estoque no fim do mês (R$)" value={final} onChange={setFinal} />
        <Campo label="Vendas do mês (R$)" value={vendas} onChange={setVendas} />
      </div>
      <p className="b-saida" aria-live="polite">
        <span>CMV: {reais(cmv)}</span>
        <strong>{pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% das vendas</strong>
      </p>
    </div>
  );
}
