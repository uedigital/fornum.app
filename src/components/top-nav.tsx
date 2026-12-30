"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { AreaIcon, type AreaIconName } from "./area-icons";
import { useDismiss } from "./use-dismiss";

type Item = { href: string; label: string; icon: AreaIconName };

/**
 * Menu do topo numa linha só: o que não couber vai para o botão "Mais"
 * (ou "Menu", quando não cabe nenhum).
 */
export function TopNav({ items, path }: { items: readonly Item[]; path: string }) {
  const nav = useRef<HTMLElement>(null);
  const [fit, setFit] = useState<number | null>(null); // null = ainda sem medir
  const { open, setOpen, box, trigger } = useDismiss();
  const keys = items.map((i) => i.href).join();

  useLayoutEffect(() => {
    const el = nav.current!;
    const links = Array.from(el.querySelectorAll<HTMLElement>(":scope > a"));
    const measure = () => {
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      const widths = links.map((a) => a.getBoundingClientRect().width);
      const room = el.getBoundingClientRect().width + 0.5;
      let n = widths.length;
      if (widths.reduce((s, w) => s + w + gap, -gap) > room) {
        let used = box.current!.getBoundingClientRect().width;
        for (n = 0; n < widths.length && used + widths[n] + gap <= room; n++) used += widths[n] + gap;
      }
      setFit(n);
    };
    // observa os itens também: a largura deles muda quando a fonte carrega
    const ro = new ResizeObserver(measure);
    [el, ...links].forEach((x) => ro.observe(x));
    measure();
    return () => ro.disconnect();
  }, [keys, box]);

  const n = fit ?? items.length;
  const rest = items.slice(n);
  const current = (href: string) => (path.startsWith(href) ? "page" : undefined);
  if (open && !rest.length) setOpen(false);

  return (
    <nav className="topnav" aria-label="Seções" ref={nav} data-ready={fit === null ? undefined : ""}>
      {items.map((s, i) => (
        <Link key={s.href} href={s.href} className={i < n ? undefined : "topnav-over"} aria-current={current(s.href)}>
          <AreaIcon name={s.icon} active={!!current(s.href)} />
          {s.label}
        </Link>
      ))}
      <div className={rest.length ? "topnav-more" : "topnav-more topnav-over"} ref={box}>
        <button
          ref={trigger}
          type="button"
          className={rest.some((s) => current(s.href)) ? "topnav-btn topnav-btn--current" : "topnav-btn"}
          aria-expanded={open}
          aria-controls="topnav-panel"
          onClick={() => setOpen(!open)}
        >
          <AreaIcon name="mais" active={open} />
          <span>
            {n === 0 ? "Menu" : "Mais"} <span aria-hidden="true">▾</span>
          </span>
        </button>
        {open && (
          <ul id="topnav-panel" className="topnav-panel">
            {rest.map((s) => (
              <li key={s.href}>
                <Link href={s.href} aria-current={current(s.href)} onClick={() => setOpen(false)}>
                  <AreaIcon name={s.icon} active={!!current(s.href)} />
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </nav>
  );
}
