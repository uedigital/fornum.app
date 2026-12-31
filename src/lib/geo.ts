// Distância pela rua, da loja até o cliente, com o Google Maps. Só no servidor.
// O celular do cliente nunca decide a distância: o servidor calcula, guarda em cache
// por endereço (cliente que repete pedido não gera chamada nova) e é isso que vale.

import { geoText, hasUf } from "@/lib/address";
import { ready } from "@/lib/db";

const KEY = () => process.env.GOOGLE_MAPS_API_KEY ?? "";
// para testes locais com um servidor falso
const GEO_BASE = () => process.env.GOOGLE_GEOCODE_BASE ?? "https://maps.googleapis.com";
const ROUTES_BASE = () => process.env.GOOGLE_ROUTES_BASE ?? "https://routes.googleapis.com";

export const mapsOn = () => !!KEY();

export interface Point {
  lat: number;
  lng: number;
  /** endereço como o Google entendeu */
  formatted: string;
}

export class GeoError extends Error {}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Endereço → ponto no mapa. Só aceita resultado com rua (não só bairro ou cidade). */
export async function geocode(address: string, cityHint: string): Promise<Point> {
  if (!mapsOn()) throw new GeoError("O cálculo de distância ainda não está ligado nesta loja.");
  const q = new URLSearchParams({ address: cityHint ? `${address}, ${cityHint}` : address, region: "br", language: "pt-BR", components: "country:BR", key: KEY() });
  const res = await fetch(`${GEO_BASE()}/maps/api/geocode/json?${q}`, { signal: AbortSignal.timeout(6000) });
  const body = (await res.json().catch(() => null)) as {
    status?: string;
    results?: { formatted_address: string; types: string[]; partial_match?: boolean; geometry: { location: { lat: number; lng: number }; location_type: string } }[];
  } | null;
  if (!body || body.status === "ZERO_RESULTS" || !body.results?.length) throw new GeoError("Não encontramos esse endereço. Confira a rua e o número.");
  if (body.status !== "OK") {
    console.error("[geocode]", body.status);
    throw new GeoError("O Google Maps não respondeu. Tente de novo em instantes.");
  }
  const r = body.results[0];
  const street = r.types.some((t) => ["street_address", "premise", "subpremise", "route"].includes(t)) || r.geometry.location_type !== "APPROXIMATE";
  if (!street) throw new GeoError("Informe a rua e o número, não só o bairro ou a cidade.");
  return { lat: r.geometry.location.lat, lng: r.geometry.location.lng, formatted: r.formatted_address };
}

/** Distância pela rua (rota de carro, a que o Google calcula em todo o Brasil), em km com uma casa. */
export async function routeKm(from: Point, to: Point): Promise<number> {
  if (!mapsOn()) throw new GeoError("O cálculo de distância ainda não está ligado nesta loja.");
  const res = await fetch(`${ROUTES_BASE()}/directions/v2:computeRoutes`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY(), "X-Goog-FieldMask": "routes.distanceMeters" },
    body: JSON.stringify({
      origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
      destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
      travelMode: "DRIVE",
      languageCode: "pt-BR",
      regionCode: "BR",
    }),
    signal: AbortSignal.timeout(6000),
  });
  const body = (await res.json().catch(() => null)) as { routes?: { distanceMeters?: number }[] } | null;
  const m = body?.routes?.[0]?.distanceMeters;
  if (!res.ok || typeof m !== "number") {
    console.error("[routes]", res.status, JSON.stringify(body).slice(0, 300));
    throw new GeoError("Não conseguimos calcular a rota até esse endereço. Confira o endereço ou tente de novo.");
  }
  return Math.round(m / 100) / 10;
}

/** Rota com o desenho (polyline) para mostrar no mapa. Só para a tela da loja, não entra no cache do pedido. */
export async function routeLine(from: Point, to: Point): Promise<{ km: number; polyline: string }> {
  if (!mapsOn()) throw new GeoError("O cálculo de distância ainda não está ligado nesta loja.");
  const res = await fetch(`${ROUTES_BASE()}/directions/v2:computeRoutes`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY(), "X-Goog-FieldMask": "routes.distanceMeters,routes.polyline.encodedPolyline" },
    body: JSON.stringify({
      origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
      destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
      travelMode: "DRIVE",
      languageCode: "pt-BR",
      regionCode: "BR",
    }),
    signal: AbortSignal.timeout(6000),
  });
  const body = (await res.json().catch(() => null)) as { routes?: { distanceMeters?: number; polyline?: { encodedPolyline?: string } }[] } | null;
  const r = body?.routes?.[0];
  if (!res.ok || typeof r?.distanceMeters !== "number" || !r.polyline?.encodedPolyline) throw new GeoError("Não conseguimos desenhar a rota até esse endereço.");
  return { km: Math.round(r.distanceMeters / 100) / 10, polyline: r.polyline.encodedPolyline };
}

const g = globalThis as typeof globalThis & { __fornumGeo?: Map<string, { km: number; formatted: string }> };
const mem = (g.__fornumGeo ??= new Map());

/**
 * Distância da loja até o endereço, com cache por loja + endereço normalizado.
 * `origin` é o ponto da loja, salvo pelo Administrador em Entrega.
 */
export async function distanceTo(storeSlug: string, origin: Point, address: string, cityHint: string): Promise<{ km: number; formatted: string }> {
  const text = geoText(address);
  const key = `${storeSlug}|${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}|${norm(text)}`;
  const sql = await ready();
  if (sql) {
    const [hit] = await sql<{ km: string; formatted: string }[]>`select km, formatted from geo_cache where key = ${key} and created_at > now() - interval '180 days'`;
    if (hit) return { km: Number(hit.km), formatted: hit.formatted };
  } else if (mem.has(key)) return mem.get(key)!;
  const to = await geocode(text, hasUf(text) ? "" : cityHint);
  const km = await routeKm(origin, to);
  const out = { km, formatted: to.formatted };
  if (sql) await sql`insert into geo_cache (key, km, formatted) values (${key}, ${km}, ${to.formatted}) on conflict (key) do update set km = excluded.km, formatted = excluded.formatted, created_at = now()`;
  else mem.set(key, out);
  return out;
}

/** Limite de consultas por IP (10 minutos), contra quem tentar gastar a cota do Google. */
export async function tooManyLookups(ip: string | null, max = 30): Promise<boolean> {
  const sql = await ready();
  if (!sql || !ip) return false;
  await sql`insert into geo_hits (ip) values (${ip})`;
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from geo_hits where ip = ${ip} and at > now() - interval '10 minutes'`;
  if (Math.random() < 0.02) await sql`delete from geo_hits where at < now() - interval '1 day'`;
  return r.n > max;
}

/**
 * Ponto de saída da loja. Se o endereço já está cadastrado mas ainda não foi
 * localizado (a chave do Google entrou depois), localiza agora e guarda.
 */
export async function storeOrigin(storeSlug: string): Promise<Point | null> {
  const { getFlags, setFlags, addressLine } = await import("@/lib/data/flags");
  const f = await getFlags(storeSlug);
  if (f.origin) return f.origin;
  if (!f.address || !mapsOn()) return null;
  const p = await geocode(addressLine(f.address), "");
  await setFlags(storeSlug, { origin: p });
  return p;
}
