"use client";

import { useEffect, useRef, useState } from "react";
import { usePrintPrefs, writePrintPrefs } from "./print-prefs";

/** Seção "Impressão neste computador", aberta pelo quadro de pedidos. */
export function PrintSettingsDialog({ storeUrl, onClose }: { storeUrl: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const prefs = usePrintPrefs();
  const [origin] = useState(() => storeUrl || window.location.origin);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="print-title">
      <div className="modal-head">
        <h2 id="print-title">Impressão neste computador</h2>
      </div>
      <div className="modal-body">
        <label className="check">
          <input type="checkbox" checked={prefs.auto} onChange={(e) => writePrintPrefs({ ...prefs, auto: e.target.checked })} />
          <span>
            Imprimir comanda automaticamente
            <small>Sai quando o pedido é aceito, aqui ou em outro aparelho, ou já chega aceito. Ligue só no computador do caixa e deixe o quadro de pedidos aberto.</small>
          </span>
        </label>
        <fieldset className="field">
          <legend>Vias (também valem para o botão Imprimir comanda)</legend>
          <div className="chips" role="radiogroup" aria-label="Vias">
            {[1, 2, 3].map((n) => (
              <button key={n} type="button" role="radio" className="btn btn--ghost" aria-checked={prefs.vias === n} aria-pressed={prefs.vias === n} onClick={() => writePrintPrefs({ ...prefs, vias: n })}>{n}</button>
            ))}
          </div>
        </fieldset>
        <div className="print-help">
          <h3>Imprimir direto, sem a janela de confirmação</h3>
          <ol>
            <li>No Windows, deixe a Elgin como impressora padrão.</li>
            <li>Crie um atalho na área de trabalho com este destino:</li>
          </ol>
          <code>{`"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --kiosk-printing --user-data-dir="C:\\FornumCaixa" ${origin}/loja/pedidos`}</code>
          <p className="muted">Abra o Fornum sempre por esse atalho. Na primeira vez, entre com seu login e ligue a impressão automática nessa janela.</p>
        </div>
      </div>
      <div className="modal-foot">
        <button type="button" className="btn btn--primary" onClick={onClose}>Fechar</button>
      </div>
    </dialog>
  );
}
