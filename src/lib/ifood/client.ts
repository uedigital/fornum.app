// Cliente da Merchant API do iFood (app centralizado). Só no servidor.
// Referência: docs/ifood-api.md. Credenciais só por variável de ambiente; sem elas, tudo fica desligado.

import { createHash } from "node:crypto";
import { getSecret, setSecret } from "@/lib/data/secrets";

const base = () => (process.env.IFOOD_API_BASE ?? "https://merchant-api.ifood.com.br").replace(/\/+$/, "");
export const ifoodOn = () => !!process.env.IFOOD_CLIENT_ID && !!process.env.IFOOD_CLIENT_SECRET;

export class IfoodError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

const BACKOFF_MS = [300, 1000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch com nova tentativa para 429, 5xx e queda de rede. */
async function request(url: string, init: RequestInit): Promise<Response> {
  for (let i = 0; ; i++) {
    let res: Response | null = null;
    try {
      res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    } catch (e) {
      if (i >= BACKOFF_MS.length) throw new IfoodError(`O iFood não respondeu (${e instanceof Error ? e.message : "rede"}).`);
    }
    if (res && res.status !== 429 && res.status < 500) return res;
    if (res && i >= BACKOFF_MS.length) return res;
    const after = Number(res?.headers.get("retry-after")) * 1000;
    await sleep(after > 0 ? Math.min(after, 3000) : BACKOFF_MS[i]);
  }
}

// ---------- token (vale 6 h; guardado no banco, criptografado, para todos os servidores) ----------

interface Token { token: string; exp: number; key: string }
const g = globalThis as typeof globalThis & { __fornumIfoodToken?: Token };
const TOKEN_NAME = "ifood_token";
const fingerprint = () => createHash("sha256").update(`${base()}|${process.env.IFOOD_CLIENT_ID}|${process.env.IFOOD_CLIENT_SECRET}`).digest("hex").slice(0, 16);
const valid = (t: Token | undefined | null): t is Token => !!t && t.key === fingerprint() && t.exp - 60_000 > Date.now();

async function accessToken(fresh = false): Promise<string> {
  if (!ifoodOn()) throw new IfoodError("As credenciais do app do iFood não estão configuradas.");
  if (!fresh) {
    if (valid(g.__fornumIfoodToken)) return g.__fornumIfoodToken.token;
    try {
      const saved = JSON.parse((await getSecret("_sistema", TOKEN_NAME)) ?? "null") as Token | null;
      if (valid(saved)) return (g.__fornumIfoodToken = saved).token;
    } catch {
      /* cache ilegível: pede um novo */
    }
  }
  const res = await request(`${base()}/authentication/v1.0/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grantType: "client_credentials", clientId: process.env.IFOOD_CLIENT_ID!, clientSecret: process.env.IFOOD_CLIENT_SECRET! }).toString(),
  });
  const body = (await res.json().catch(() => null)) as { accessToken?: string; access_token?: string; expiresIn?: number; expires_in?: number } | null;
  const token = body?.accessToken ?? body?.access_token;
  if (!res.ok || !token) throw new IfoodError(`O iFood recusou as credenciais do app (${res.status}).`, res.status);
  const t: Token = { token, exp: Date.now() + (body!.expiresIn ?? body!.expires_in ?? 21600) * 1000, key: fingerprint() };
  g.__fornumIfoodToken = t;
  // o cache é só economia: se não gravar, segue
  await setSecret("_sistema", TOKEN_NAME, JSON.stringify(t)).catch(() => undefined);
  return t.token;
}

async function api(path: string, init: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<{ status: number; data: unknown }> {
  const call = async (token: string) =>
    request(`${base()}${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), ...init.headers },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  let res = await call(await accessToken());
  if (res.status === 401) res = await call(await accessToken(true));
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* corpo que não é JSON */
  }
  if (!res.ok) {
    const e = data as { error?: { message?: string }; message?: string } | null;
    throw new IfoodError(`O iFood respondeu ${res.status}${e?.error?.message || e?.message ? `: ${e.error?.message ?? e.message}` : ""}`.slice(0, 300), res.status);
  }
  return { status: res.status, data };
}

const enc = encodeURIComponent;

export interface Merchant { id: string; name: string }

export async function listMerchants(): Promise<Merchant[]> {
  const out: Merchant[] = [];
  for (let page = 1; page <= 10; page++) {
    const { data } = await api(`/merchant/v1.0/merchants?page=${page}&size=100`);
    const list = (Array.isArray(data) ? data : ((data as { merchants?: unknown[] } | null)?.merchants ?? [])) as { id?: string; merchantId?: string; name?: string; corporateName?: string }[];
    const before = out.length;
    for (const m of list) {
      const id = m.id ?? m.merchantId;
      if (id && !out.some((x) => x.id === id)) out.push({ id, name: m.name ?? m.corporateName ?? "" });
    }
    if (list.length < 100 || out.length === before) break;
  }
  return out;
}

/** Situação da loja no iFood, em texto curto. */
export async function merchantStatus(merchantId: string): Promise<{ ok: boolean; text: string }> {
  const { data } = await api(`/merchant/v1.0/merchants/${enc(merchantId)}/status`);
  const list = (Array.isArray(data) ? data : data ? [data] : []) as { available?: boolean; state?: string; operation?: string; message?: { title?: string; subtitle?: string } }[];
  if (!list.length) return { ok: false, text: "O iFood não informou a situação da loja." };
  const s = list.find((x) => x.operation?.toUpperCase() === "DELIVERY") ?? list[0];
  const ok = s.available ?? ["OK", "WARNING"].includes((s.state ?? "").toUpperCase());
  const msg = [s.message?.title, s.message?.subtitle].filter(Boolean).join(". ");
  return { ok, text: msg || (ok ? "Loja aberta no iFood." : "Loja fechada no iFood.") };
}

export async function pollEvents(merchantIds: string[]): Promise<unknown[]> {
  const { status, data } = await api("/events/v1.0/events:polling", { headers: { "x-polling-merchants": merchantIds.join(",") } });
  return status === 204 || !Array.isArray(data) ? [] : data;
}

export async function acknowledge(ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 1000) await api("/events/v1.0/events/acknowledgment", { method: "POST", body: ids.slice(i, i + 1000).map((id) => ({ id })) });
}

export async function fetchOrder(orderId: string): Promise<unknown> {
  const { data } = await api(`/order/v1.0/orders/${enc(orderId)}`);
  if (!data || typeof data !== "object") throw new IfoodError("O iFood devolveu o pedido vazio.");
  return data;
}

export async function orderAction(orderId: string, action: "confirm" | "startPreparation" | "readyToPickup" | "dispatch"): Promise<void> {
  await api(`/order/v1.0/orders/${enc(orderId)}/${action}`, { method: "POST" });
}

/** Código que o cliente vê no app do iFood (entrega própria). Certo, o iFood conclui o pedido e manda o CON. */
export async function verifyDeliveryCode(orderId: string, code: string): Promise<boolean> {
  try {
    const { data } = await api(`/order/v1.0/orders/${enc(orderId)}/verifyDeliveryCode`, { method: "POST", body: { code } });
    const r = (data ?? {}) as { valid?: boolean; success?: boolean };
    return (r.valid ?? r.success) !== false;
  } catch (e) {
    if (e instanceof IfoodError && (e.status === 400 || e.status === 422)) {
      console.warn("[ifood] código de entrega recusado:", e.message);
      return false;
    }
    throw e;
  }
}

export interface CancelReason { code: string; description: string }

export async function cancellationReasons(orderId: string): Promise<CancelReason[]> {
  const { data } = await api(`/order/v1.0/orders/${enc(orderId)}/cancellationReasons`);
  const list = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
  return list
    .map((r) => ({ code: String(r.cancelCodeId ?? r.cancellationCode ?? r.code ?? ""), description: String(r.description ?? r.reason ?? "") }))
    .filter((r) => r.code && r.description);
}

export async function requestCancellation(orderId: string, reason: CancelReason): Promise<void> {
  await api(`/order/v1.0/orders/${enc(orderId)}/requestCancellation`, { method: "POST", body: { reason: reason.description, cancellationCode: reason.code } });
}

/** Negociação: accept, reject ou alternatives/{id}. */
export async function answerDisputeApi(disputeId: string, path: string, body?: unknown): Promise<void> {
  await api(`/order/v1.0/disputes/${enc(disputeId)}/${path}`, { method: "POST", body });
}

/** Foto da negociação. O token só vai para endereço do iFood, sem seguir redirecionamento, e só volta imagem. */
export async function fetchEvidence(url: string): Promise<{ body: ArrayBuffer; type: string } | null> {
  const u = new URL(url);
  const ours = u.origin === new URL(base()).origin || (u.protocol === "https:" && /(^|\.)ifood\.com\.br$/.test(u.hostname));
  if (!ours) return null;
  const res = await fetch(u, { headers: { Authorization: `Bearer ${await accessToken()}` }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!res.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type)) return null;
  const body = await res.arrayBuffer();
  return body.byteLength <= 10_000_000 ? { body, type } : null;
}
