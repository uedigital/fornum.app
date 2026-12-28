"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { IconCheck, IconInfo } from "@/components/icons";
import { MoneyField } from "@/components/money-field";
import { closeCourier } from "@/lib/courier";
import { money } from "@/lib/money";
import type { Settlement, StoreCourier } from "@/lib/data/couriers";
import type { CourierPayRule, Shift } from "@/lib/types";
import { acertar, salvarRegra } from "./actions";

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function ShiftTable({ rule: initialRule, couriers, shift, settlements, canEditRule }: { rule: CourierPayRule; couriers: StoreCourier[]; shift: Shift; settlements: Settlement[]; canEditRule: boolean }) {
  const empty = useSearchParams().get("estado") === "vazio";
  const router = useRouter();
  const [rule, setRule] = useState(initialRule);
  // motoboys de exemplo: o acerto é só na tela
  const [settled, setSettled] = useState<Record<string, boolean>>(
    Object.fromEntries(shift.couriers.map((c) => [c.courierId, c.settled])),
  );
  const [ask, setAsk] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [pending, start] = useTransition();
  const ruleDirty = rule.dailyCents !== initialRule.dailyCents || rule.minimumCents !== initialRule.minimumCents;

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
  const waiting = rows.filter((r) => !settled[r.courier.id]).length;

  return (
    <>
      <section className="panel rule-box" aria-label="Regra da loja">
        <fieldset className="plain-fieldset" disabled={!canEditRule} style={{ display: "contents" }}>
          <MoneyField label="Diária por turno" cents={rule.dailyCents} onChange={(c) => setRule({ ...rule, dailyCents: c })} />
          <MoneyField label="Mínimo garantido por turno" cents={rule.minimumCents} onChange={(c) => setRule({ ...rule, minimumCents: c })} />
        </fieldset>
        <div className="field">
          <span>Repasse por entrega</span>
          <a href="/loja/entrega" className="btn" style={{ justifyContent: "flex-start" }}>pela faixa de km</a>
        </div>
        <div className="explain">
          <strong>Como fecha o turno.</strong> O motoboy recebe o maior valor entre a diária mais os repasses e o mínimo garantido.
          {" "}Só o Administrador muda estes valores.
          {canEditRule && ruleDirty && (
            <button
              type="button"
              className="btn btn--sm btn--primary"
              style={{ marginTop: 8 }}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await salvarRegra(rule.dailyCents, rule.minimumCents);
                  setMsg(r.erro ? { erro: r.erro } : { ok: "Regra salva. Vale para os próximos acertos." });
                  if (!r.erro) router.refresh();
                })
              }
            >
              Salvar regra
            </button>
          )}
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 12 }} aria-labelledby="turno">
        <div className="page-head">
          <div>
            <h2 id="turno" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>{shift.label}</h2>
            <p>Entregas finalizadas e ainda sem acerto. {waiting ? `${waiting} acerto${waiting > 1 ? "s" : ""} pendente${waiting > 1 ? "s" : ""}.` : rows.length ? "Todos acertados." : ""} O pagamento sai como saída do caixa aberto.</p>
          </div>
        </div>
        {msg.erro && <p className="notice notice--alert" role="alert">{msg.erro}</p>}
        {msg.ok && <p className="notice notice--ok" role="status">{msg.ok}</p>}

        {rows.length === 0 ? (
          <div className="panel empty">{settlements.length ? "Nenhuma entrega esperando acerto. As próximas aparecem aqui quando o motoboy finalizar." : "Nenhuma entrega finalizada ainda. Quando um motoboy finalizar uma entrega, ele aparece aqui."}</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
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
                    <td><strong>{courier.name}</strong>{courier.example && <span className="cell-sub">exemplo</span>}</td>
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
                      ) : ask === courier.id ? (
                        <span className="inline-confirm">
                          <button
                            type="button"
                            className="btn btn--sm btn--strong"
                            disabled={pending}
                            onClick={() => {
                              if (courier.example) {
                                setSettled({ ...settled, [courier.id]: true });
                                return setAsk(null);
                              }
                              start(async () => {
                                const r = await acertar(courier.id);
                                setAsk(null);
                                setMsg(r);
                                if (!r.erro) router.refresh();
                              });
                            }}
                          >
                            {pending ? "Acertando…" : "Confirmar"}
                          </button>
                          <button type="button" className="btn btn--sm btn--ghost" onClick={() => setAsk(null)}>Voltar</button>
                        </span>
                      ) : (
                        <button type="button" className="btn btn--sm" aria-label={`Acertar com ${courier.name}`} onClick={() => setAsk(courier.id)}>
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

      {settlements.length > 0 && (
        <section className="panel" aria-labelledby="acertos" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 id="acertos" style={{ fontSize: "var(--t-lg)", fontWeight: 600 }}>Acertos feitos</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Hora</th><th>Motoboy</th><th className="r">Pago</th><th className="r">Dinheiro entregue</th></tr></thead>
              <tbody>
                {settlements.map((x) => (
                  <tr key={x.id}>
                    <td className="nowrap">{hhmm(x.settledAt)}</td>
                    <td>{x.courierName}<span className="cell-sub">{x.orderCodes.join(", ")}. Acertado por {x.settledBy}</span></td>
                    <td className="r nowrap">{money(x.dueCents)}</td>
                    <td className="r nowrap">{money(x.cashCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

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
              <strong>Dinheiro das entregas: {money(totals.cash)} com os motoboys.</strong> No acerto, o motoboy entrega esse dinheiro e a loja paga o que ele tem a receber; a coluna Acerto mostra a diferença. Pedidos pagos pelo Mercado Pago não entram aqui.
            </span>
          </div>
        </section>
      )}
    </>
  );
}
