"use client";

import { useState } from "react";

/** Reduz no navegador (a Vercel aceita até 4,5 MB por envio). Formatos que o navegador não abre vão como estão. */
async function shrink(file: File, max: number): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : file;
  } catch {
    if (file.size > 4 * 1024 * 1024) throw new Error("Este navegador não abre esse formato e o arquivo passa de 4 MB. Envie em JPG ou PNG.");
    return file;
  }
}

function Field({ kind, label, hint, initial, store }: { kind: "capa" | "logo"; label: string; hint: string; initial: string | null; store: string }) {
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const send = async (file: File | null) => {
    setBusy(true);
    setMsg({});
    try {
      const body = new FormData();
      body.set("loja", store);
      body.set("formato", kind);
      if (file) body.set("foto", await shrink(file, kind === "capa" ? 2000 : 1000));
      else body.set("remover", "1");
      const res = await fetch("/api/cardapio", { method: "POST", body });
      const b = (await res.json().catch(() => ({}))) as { url?: string | null; erro?: string };
      if (!res.ok) throw new Error(b.erro ?? "Não deu para salvar.");
      setUrl(b.url ?? null);
      setMsg({ ok: file ? "Salvo. Já aparece no cardápio." : "Removido do cardápio." });
    } catch (e) {
      setMsg({ erro: e instanceof Error ? e.message : "Não deu para salvar." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="brand-field">
      <span className="brand-label">{label}</span>
      <label className={`photo brand-${kind}${url ? " photo--has" : ""}`} aria-busy={busy || undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt={label} /> : <span>{busy ? "Enviando…" : "Clique para escolher"}</span>}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void send(f); }} />
      </label>
      <span className="muted">{hint}</span>
      {url && <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void send(null)}>Remover</button>}
      {msg.ok && <span className="field-ok" role="status">{msg.ok}</span>}
      {msg.erro && <span className="field-error" role="alert">{msg.erro}</span>}
    </div>
  );
}

/** Capa e logo do cardápio do cliente. */
export function BrandForm({ store, cover, logo }: { store: string; cover: string | null; logo: string | null }) {
  return (
    <div className="brand-form">
      <Field kind="capa" label="Foto de capa" hint="Faixa no topo do cardápio. Use foto deitada (a fachada, o salão, o forno)." initial={cover} store={store} />
      <Field kind="logo" label="Logo" hint="Aparece redondo ao lado do nome. Use imagem quadrada." initial={logo} store={store} />
    </div>
  );
}
