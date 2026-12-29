// Posição do motoboy: o link dele envia enquanto está aberto (com permissão dele); a loja vê no mapa. Só no servidor.

import { ready } from "@/lib/db";
import type { CourierLocation } from "@/lib/types";
import { courierByToken } from "./couriers";

const g = globalThis as typeof globalThis & { __fornumCourierLoc?: Map<string, { storeSlug: string; lat: number; lng: number; acc: number; at: number }> };
const mem = (g.__fornumCourierLoc ??= new Map());

/** Grava a posição que o link do motoboy mandou. Devolve false se o link não vale. */
export async function saveLocation(token: string, lat: number, lng: number, acc: number): Promise<boolean> {
  const c = await courierByToken(token);
  if (!c || c.example) return !!c;
  const sql = await ready();
  if (!sql) {
    mem.set(c.id, { storeSlug: c.storeSlug, lat, lng, acc, at: Date.now() });
    memOff.delete(c.id);
    return true;
  }
  await sql`update couriers set last_lat = ${lat}, last_lng = ${lng}, last_acc = ${acc}, last_at = now(), loc_off_at = null where token = ${token} and removed_at is null`;
  return true;
}

const memOff = new Map<string, { storeSlug: string; at: number }>();

/** O motoboy desligou a localização: apaga a última posição na hora (o painel deixa de mostrar onde ele estava). */
export async function clearLocation(token: string): Promise<boolean> {
  const c = await courierByToken(token);
  if (!c || c.example) return !!c;
  const sql = await ready();
  if (!sql) {
    mem.delete(c.id);
    memOff.set(c.id, { storeSlug: c.storeSlug, at: Date.now() });
    return true;
  }
  await sql`update couriers set last_lat = null, last_lng = null, last_acc = null, last_at = null, loc_off_at = now() where token = ${token} and removed_at is null`;
  return true;
}

/** Quem desligou a localização nas últimas 3 h (para o painel dizer isso em vez de "sem posição"). */
export async function locationsOff(storeSlug: string): Promise<{ courierId: string; at: string }[]> {
  const sql = await ready();
  if (!sql) return [...memOff.entries()].filter(([, v]) => v.storeSlug === storeSlug && Date.now() - v.at < 3 * 3600_000).map(([id, v]) => ({ courierId: id, at: new Date(v.at).toISOString() }));
  const rows = await sql<{ id: string; at: Date }[]>`select id::text as id, loc_off_at as at from couriers where store_slug = ${storeSlug} and removed_at is null and loc_off_at > now() - interval '3 hours'`;
  return rows.map((r) => ({ courierId: `m${r.id}`, at: r.at.toISOString() }));
}

function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (x: number) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Últimas posições do turno (até 3 h atrás), com o que cada motoboy está levando. */
export async function liveLocations(storeSlug: string, store: { lat: number; lng: number } | null): Promise<(CourierLocation & { accuracy: number; at: string })[]> {
  const sql = await ready();
  type R = { id: string; lat: number; lng: number; acc: number | null; at: Date; code: string | null };
  let rows: R[] = [];
  if (!sql) {
    rows = [...mem.entries()].filter(([, v]) => v.storeSlug === storeSlug && Date.now() - v.at < 3 * 3600_000).map(([id, v]) => ({ id: id.slice(1), lat: v.lat, lng: v.lng, acc: v.acc, at: new Date(v.at), code: null }));
  } else {
    rows = await sql<R[]>`
      select c.id::text as id, c.last_lat as lat, c.last_lng as lng, c.last_acc as acc, c.last_at as at,
        (select o.code from orders o where o.store_slug = c.store_slug and o.courier_id = 'm' || c.id and o.status = 'entrega' order by o.updated_at desc limit 1) as code
      from couriers c
      where c.store_slug = ${storeSlug} and c.removed_at is null and c.last_at > now() - interval '3 hours'`;
  }
  return rows.map((r) => {
    const minutesAgo = Math.max(0, Math.floor((Date.now() - r.at.getTime()) / 60_000));
    const fromStore = store ? Math.round(kmBetween(store, r) * 10) / 10 : 0;
    const status: CourierLocation["status"] = minutesAgo >= 5 ? "sem_sinal" : store && fromStore < 0.15 ? "na_loja" : "em_rota";
    return { courierId: `m${r.id}`, lat: r.lat, lng: r.lng, minutesAgo, status, orderCode: r.code ?? undefined, kmFromStore: fromStore, accuracy: r.acc ?? 0, at: r.at.toISOString() };
  });
}
