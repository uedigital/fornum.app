"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { IconCheck, IconInfo } from "@/components/icons";
import { MoneyField } from "@/components/money-field";
import { closeCourier } from "@/lib/courier";
import { money } from "@/lib/money";
import type { Courier, CourierPayRule, Shift } from "@/lib/types";

export function ShiftTable({ rule: initialRule, couriers, shift }: { rule: CourierPayRule; couriers: Courier[]; shift: Shift }) {
  const empty = useSearchParams().get("estado") === "vazio";
  const [rule, setRule] = useState(initialRule);
  const [settled, setSettled] = useState<Record<string, boolean>>(
    Object.fromEntries(shift.couriers.map((c) => [c.courierId, c.settled])),
  );
  const [closed, setClosed] = useState(false);

  const rows = (empty ? [] : shift.couriers).map((row) => {
    const courier = couriers.find((c) => c.id === row.courierId);
    if (!courier) return null;
    return { courier, row, calc: closeCourier(rule, courier, row) };
  }).filter((r) => r !== null);
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + f(r), 0);
  const totals = {
    deliveries: sum((r) => r.calc.deliveries),
    daily: sum((r) => r.calc.dailyCents),
    payouts: sum((r) => r.calc.payoutsCents),
    due: sum((r) => r.calc.dueCents),
    cash: sum((r) => r.calc.cashReceivedCents),
    settle: sum((r) => r.calc.settlementCents),
    topUp: sum((r) => r.calc.minimumTopUpCents),
  };
  const toppedUp = rows.filter((r) => r.calc.minimumTopUpCents > 0).map((r) => r.courier.name);
  const pending = rows.filter((r) => !settled[r.courier.id]).length;

  return (
    <>
      <section className="panel rule-box" aria-label="Regra da loja">
        <MoneyField label="Diária por turno" cents={rule.dailyCents} onChange={(c) => setRule({ ...rule, dailyCents: c })} />
        <MoneyField label="Mínimo garantido por turno" cents={rule.minimumCents} onChange={(c) => setRule({ ...rule, minimumCents: c })} />
        <div className="field">
          <span>Repasse por entrega</span>
          <a href="/loja/entrega" className="btn" style={{ justifyContent: "flex-start" }}>pela faixa de km</a>
        </div>
        <div className="explain">
          <strong>Como fecha o turno.</strong> O motoboy recebe o maior valor entre a diária mais os repasses e o mínimo garantido.
          A regra vale para todos; um motoboy pode ter diária ou mínimo próprios no cadastro dele.
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="turno">
        <div className="page-head">
          <div>
            <h2 id="turno" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>{shift.label}</h2>
            <p>{shift.openedAt ? `Aberto às ${shift.openedAt}. ` : "Entregas finalizadas nas últimas 18 horas. "}{closed ? "Turno fechado, resumo enviado para cada motoboy." : pending ? `${pending} acerto${pending > 1 ? "s" : ""} pendente${pending > 1 ? "s" : ""}.` : "Todos acertados."}</p>
          </div>
          <div className="page-actions">
            <button type="button" className="btn">Turnos anteriores</button>
            <button type="button" className="btn btn--primary" disabled={closed || rows.length === 0} onClick={() => setClosed(true)}>
              {closed ? "Turno fechado" : "Fechar turno"}
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="panel empty">Nenhum motoboy entrou neste turno. Quando um pedido sair para entrega, o motoboy aparece aqui.</div>
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 900 }}>
              <thead>
                <tr>
                  <th>Motoboy</th>
                  <th className="r">Entregas</th>
                  <th className="r">Diária</th>
                  <th className="r">Repasses</th>
                  <th className="r">A pagar</th>
                  <th className="r">Dinheiro recebido</th>
                  <th className="r">Acerto</th>
                  <th className="r">Situação</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ courier, calc }) => (
                  <tr key={courier.id}>
                    <td><strong>{courier.name}</strong></td>
                    <td className="r">{calc.deliveries}</td>
                    <td className="r">{money(calc.dailyCents)}</td>
                    <td className="r">{money(calc.payoutsCents)}</td>
                    <td className="r">
                      {money(calc.dueCents)}
                      {calc.minimumTopUpCents > 0 && <span className="tag-min">+{money(calc.minimumTopUpCents)} do mínimo</span>}
                    </td>
                    <td className="r">{money(calc.cashReceivedCents)}</td>
                    <td className="r">
                      {calc.settlementCents < 0 ? `Devolve ${money(-calc.settlementCents)}` : `Loja paga ${money(calc.settlementCents)}`}
                    </td>
                    <td className="r">
                      {settled[courier.id] ? (
                        <span className="tag tag--ok" style={{ marginLeft: "auto" }}><IconCheck size={12} />Acertado</span>
                      ) : (
                        <button type="button" className="btn btn--sm" aria-label={`Acertar com ${courier.name}`} onClick={() => setSettled({ ...settled, [courier.id]: true })}>
                          Acertar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="r">{totals.deliveries}</td>
                  <td className="r">{money(totals.daily)}</td>
                  <td className="r">{money(totals.payouts)}</td>
                  <td className="r">{money(totals.due)}</td>
                  <td className="r">{money(totals.cash)}</td>
                  <td className="r">{totals.settle < 0 ? `Motoboys devolvem ${money(-totals.settle)}` : `Loja paga ${money(totals.settle)}`}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {rows.length > 0 && (
        <section className="notes">
          <div className="notice">
            <IconInfo size={18} />
            <span>
              <strong>O mínimo garantido custou {money(totals.topUp)} neste turno.</strong>{" "}
              {toppedUp.length ? `${toppedUp.join(" e ")} fizeram poucas entregas, e a loja completou até ${money(rule.minimumCents)}.` : "Ninguém ficou abaixo do mínimo."}
            </span>
          </div>
          <div className="notice">
            <IconInfo size={18} />
            <span>
              <strong>Dinheiro das entregas: {money(totals.cash)} com os motoboys.</strong> O acerto já desconta esse valor: quem recebeu mais do que tem a receber devolve a diferença. Pedidos pagos pelo Mercado Pago não entram aqui.
            </span>
          </div>
        </section>
      )}
    </>
  );
}
