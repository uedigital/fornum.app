"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconUpload, IconX } from "@/components/icons";
import { FORMAT_LABEL, MAX_CSV } from "@/lib/customer-csv";
import type { ImportResult, Who } from "@/lib/data/customer-import";

/** Lista dos que ficaram de fora, montada no próprio navegador. */
function downloadInvalid(rows: ImportResult["invalid"]) {
  // aspas, e apóstrofo no que a planilha leria como fórmula
  const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@\t]/, "'$&").replace(/"/g, '""')}"`;
  const csv = [["Linha", "Nome", "Telefone", "Motivo"], ...rows.map((r) => [r.line, r.name, r.phone, r.reason])].map((r) => r.map(cell).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = "clientes-nao-importados.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

export function ImportButton() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<ImportResult | null>(null);
  const [done, setDone] = useState(false);
  const [who, setWho] = useState<Who>("pedidos");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reset = () => {
    setFile(null);
    setData(null);
    setDone(false);
    setWho("pedidos");
    setError("");
  };

  async function send(f: File, confirm: boolean) {
    setError("");
    if (f.size > MAX_CSV) return setError("Arquivo grande demais. Envie até 5 MB.");
    setBusy(true);
    const form = new FormData();
    form.set("arquivo", f);
    if (confirm) {
      form.set("confirmar", "1");
      form.set("quem", who);
    }
    try {
      const res = await fetch("/api/clientes/importar", { method: "POST", body: form });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.summary) throw new Error(body?.erro ?? "Não foi possível enviar o arquivo. Tente de novo.");
      setFile(f);
      setData(body as ImportResult);
      setDone(confirm);
      if (confirm) router.refresh();
    } catch (e) {
      setError(e instanceof TypeError ? "Sem conexão. Tente de novo." : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const s = data && (done ? data.summary : data.options[who]);
  const changes = s ? s.created + s.updated : 0;

  return (
    <>
      <button type="button" className="btn" onClick={() => { reset(); dialog.current?.showModal(); }}>
        <IconUpload size={15} /> Importar planilha
      </button>
      <dialog ref={dialog} className="modal modal--import" aria-labelledby="imp-title" onCancel={(e) => busy && e.preventDefault()}>
        <div className="modal-head">
          <h2 id="imp-title">{done ? "Importação concluída" : data ? "Conferir antes de importar" : "Importar planilha de clientes"}</h2>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => dialog.current?.close()} disabled={busy} aria-label="Fechar"><IconX size={16} /></button>
        </div>
        <div className="modal-body">
          {!data && (
            <>
              <p>Aceita a <strong>lista completa do Brendi</strong> (Relatórios, Clientes, Exportar CSV) ou um CSV com as colunas <strong>nome</strong> e <strong>telefone</strong>.</p>
              <label className="drop">
                <IconUpload size={20} />
                <span>{busy ? "Lendo o arquivo…" : "Escolher arquivo .csv (até 5 MB)"}</span>
                <input
                  className="sr-only"
                  type="file"
                  accept=".csv,text/csv"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void send(f, false);
                  }}
                />
              </label>
              <p className="muted">O arquivo é lido e descartado. Só os clientes ficam gravados.</p>
            </>
          )}

          {s && (
            <>
              <p className="imp-format"><span className="tag tag--accent">{FORMAT_LABEL[s.format]}</span> <span className="muted">{file?.name}</span></p>
              {done && <p className="notice notice--ok" role="status">{changes ? "Os clientes já aparecem na lista." : "Nada mudou: a lista já estava igual à planilha."}</p>}
              {!done && s.format === "brendi" && (
                <fieldset className="imp-who">
                  <legend>Quem importar</legend>
                  <label className="check">
                    <input type="radio" name="quem" checked={who === "pedidos"} onChange={() => setWho("pedidos")} disabled={busy} />
                    <span>Só quem já fez pelo menos 1 pedido ({s.ordered})</span>
                  </label>
                  <label className="check">
                    <input type="radio" name="quem" checked={who === "todos"} onChange={() => setWho("todos")} disabled={busy} />
                    <span>Todos ({s.ordered + s.chatted}): {s.ordered} já pediram e {s.chatted} só conversaram</span>
                  </label>
                </fieldset>
              )}
              <dl className="imp-totals">
                <div><dt>Linhas na planilha</dt><dd>{s.total}</dd></div>
                <div><dt>{done ? "Novos cadastrados" : "Novos"}</dt><dd>{s.created}</dd></div>
                <div><dt>{done ? "Já existentes atualizados" : "Já existentes a atualizar"}</dt><dd>{s.updated}</dd></div>
                <div><dt>Já existentes sem mudança</dt><dd>{s.unchanged}</dd></div>
                <div><dt>Não importados</dt><dd>{s.invalid}</dd></div>
                <div><dt>Sem nome</dt><dd>{s.noName}</dd></div>
                {s.repeated > 0 && <div><dt>Telefones repetidos, juntados</dt><dd>{s.repeated}</dd></div>}
              </dl>

              {!done && data.sample.length > 0 && who === "pedidos" && (
                <section>
                  <h3>Amostra</h3>
                  <ul className="imp-list">
                    {data.sample.map((r) => (
                      <li key={r.phone}>
                        <span><strong>{r.name || "Sem nome"}</strong> <span className="num muted">{r.phone}</span></span>
                        <span className="muted">
                          {r.isNew ? "Novo" : "Já existe"}
                          {r.orders !== null && `, ${r.orders} ${r.orders === 1 ? "pedido" : "pedidos"}`}
                          {r.lastOrder && `, último em ${r.lastOrder}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {data.invalid.length > 0 && (
                <section>
                  <h3>Não importados</h3>
                  <ul className="imp-list">
                    {data.invalid.slice(0, 5).map((r) => (
                      <li key={r.line}>
                        <span>Linha {r.line}: <strong>{r.name || "Sem nome"}</strong> <span className="num muted">{r.phone}</span></span>
                        <span className="muted">{r.reason}</span>
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="link-btn" onClick={() => downloadInvalid(data.invalid)}>Baixar os {data.invalid.length} não importados (.csv)</button>
                </section>
              )}

              {!done && <p className="notice"><span>Os clientes importados <strong>não recebem campanhas</strong> até aceitarem promoções num pedido pelo cardápio do Fornum.</span></p>}
            </>
          )}

          {error && <p className="notice notice--alert" role="alert">{error}</p>}
        </div>
        {data && (
          <div className="modal-foot">
            {done ? (
              <button type="button" className="btn btn--primary" onClick={() => dialog.current?.close()}>Fechar</button>
            ) : (
              <>
                <button type="button" className="btn" onClick={reset} disabled={busy}>Trocar arquivo</button>
                <button type="button" className="btn btn--primary" onClick={() => file && void send(file, true)} disabled={busy || !changes}>
                  {busy ? "Importando…" : changes ? `Importar ${changes} ${changes === 1 ? "cliente" : "clientes"}` : "Nada a importar"}
                </button>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
