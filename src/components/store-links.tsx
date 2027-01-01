"use client";

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { IconCopy } from "./icons";

/**
 * Nome da loja no topo: abre os links para repassar (painel e cardápio digital)
 * e o QR Code do cardápio, com download em PNG 500 x 500.
 * Com NEXT_PUBLIC_FORNUM_DOMAIN (ex.: fornum.com.br), os links usam o subdomínio da loja.
 */
export function StoreLinks({ storeName, city, slug, sub }: { storeName: string; city: string; slug: string; sub: string }) {
  const [open, setOpen] = useState(false);
  const [base, setBase] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const domain = process.env.NEXT_PUBLIC_FORNUM_DOMAIN;

  useEffect(() => {
    setBase(domain ? `https://${sub}.${domain}` : window.location.origin);
  }, [domain, sub]);
  const admin = `${base}/loja`;
  const menu = `${base}/cardapio`;

  useEffect(() => {
    if (!open || !base) return;
    QRCode.toDataURL(menu, { width: 500, margin: 2, errorCorrectionLevel: "M", color: { dark: "#1f1a17", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [open, base, menu]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const out = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", esc);
    document.addEventListener("mousedown", out);
    return () => {
      document.removeEventListener("keydown", esc);
      document.removeEventListener("mousedown", out);
    };
  }, [open]);

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      /* sem permissão: o link continua visível para copiar à mão */
    }
  };

  const Row = ({ label, url, note }: { label: string; url: string; note: string }) => (
    <li>
      <span className="sl-label">{label}</span>
      <a className="sl-url" href={url} target="_blank" rel="noreferrer">{url.replace(/^https?:\/\//, "")}</a>
      <small>{note}</small>
      <button type="button" className="btn btn--sm" onClick={() => copy(url)}>
        <IconCopy size={14} />
        {copied === url ? "Copiado" : "Copiar"}
      </button>
    </li>
  );

  return (
    <div className="topbar-store store-links" ref={box}>
      <button type="button" className="sl-trigger" aria-expanded={open} aria-controls="store-links-panel" onClick={() => setOpen(!open)}>
        <strong>{storeName}</strong>
        <span>{city}</span>
      </button>
      {open && (
        <div id="store-links-panel" className="sl-panel" role="dialog" aria-label={`Links da ${storeName}`}>
          <ul className="sl-list">
            <Row label="Administração" url={admin} note="Para a equipe entrar no painel." />
            <Row label="Cardápio digital" url={menu} note="Para os clientes pedirem. Mande no WhatsApp, no Instagram e no Google." />
          </ul>
          <div className="sl-qr">
            {qr ? <img src={qr} width={160} height={160} alt={`QR Code do cardápio digital da ${storeName}`} /> : <div className="sl-qr-wait" aria-hidden="true" />}
            <div>
              <strong>QR Code do cardápio</strong>
              <small>Para mesa, balcão, panfleto e caixa de pizza.</small>
              {qr && (
                <a className="btn btn--sm btn--primary" href={qr} download={`qrcode-cardapio-${sub}.png`}>
                  Baixar PNG 500 x 500
                </a>
              )}
            </div>
          </div>
          {!domain && <small className="sl-note">Quando o domínio fornum.com.br estiver ligado, os links passam a ser {sub}.fornum.com.br.</small>}
        </div>
      )}
    </div>
  );
}
