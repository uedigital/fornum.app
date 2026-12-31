// Cliente do padrão Open Delivery (Abrasel), servido pela 99Food em /v4/opendelivery. Só no servidor.
// Na 99Food o token é por loja: client_id = "AppID_AppShopId". Endpoints e campos: docs/99food-api.md.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getSecret, setSecret } from "@/lib/data/secrets";
import type { OdAppId } from "./apps";
import { odConfig } from "./config";

export class OdError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

interface Token { token: string; exp: number; fp: string }
const cache = ((globalThis as { __odTokens?: Map<string, Token> }).__odTokens ??= new Map());

/** Os ids da 99Food são inteiros de 64 bits: vira texto antes do JSON.parse, que arredondaria. */
export function parseBig(text: string): unknown {
  return JSON.parse(text.replace(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (m) => (/^-?\d{16,}$/.test(m) ? `"${m}"` : m)));
}

async function send(url: string, init: RequestInit): Promise<Response> {
  for (let i = 0; ; i++) {
    let res: Response | null = null;
    try {
      res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    } catch (e) {
      if (i >= 2) throw new OdError(`Sem resposta (${e instanceof Error ? e.name : "rede"}).`);
    }
    if (res && (i >= 2 || (res.status !== 429 && res.status < 500))) return res;
    await new Promise((r) => setTimeout(r, 400 * (i + 1)));
  }
}

export function openDelivery(app: OdAppId, shopId: string) {
  const cfg = odConfig(app);
  if (!cfg) throw new OdError("Integração sem as credenciais do app.", 503);
  const name = cfg.name;
  const key = `od_${app}_token_${shopId}`;
  // trocar o segredo ou o endereço descarta o token guardado
  const fp = createHash("sha256").update(`${cfg.base}|${cfg.clientId}|${cfg.clientSecret}`).digest("hex").slice(0, 16);

  async function newToken(): Promise<Token> {
    const res = await send(`${cfg!.base}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: `${cfg!.clientId}_${shopId}`, client_secret: cfg!.clientSecret }),
    });
    const b = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; title?: string };
    if (!res.ok || !b.access_token) throw new OdError(`A ${name} recusou o acesso a esta loja (${res.status}${b.title ? `: ${String(b.title).slice(0, 120)}` : ""}).`, res.status);
    const t: Token = { token: b.access_token, exp: Date.now() + Math.max(60, (b.expires_in ?? 3600) - 120) * 1000, fp };
    cache.set(key, t);
    await setSecret("_sistema", key, JSON.stringify(t)).catch(() => undefined);
    return t;
  }

  async function token(force = false): Promise<string> {
    if (!force) {
      let t = cache.get(key);
      if (!t) {
        const saved = await getSecret("_sistema", key).catch(() => null);
        if (saved) t = JSON.parse(saved) as Token;
      }
      if (t && t.fp === fp && t.exp > Date.now()) {
        cache.set(key, t);
        return t.token;
      }
    }
    return (await newToken()).token;
  }

  async function call(method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; data: unknown }> {
    const run = async (force: boolean) =>
      send(`${cfg!.base}${path}`, {
        method,
        headers: { Authorization: `Bearer ${await token(force)}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    let res = await run(false);
    if (res.status === 401) res = await run(true);
    const text = await res.text().catch(() => "");
    let data: unknown = null;
    try {
      data = text ? parseBig(text) : null;
    } catch {
      if (res.ok) throw new OdError(`A ${name} respondeu algo que não dá para ler.`);
    }
    if (!res.ok) {
      const title = (data as { title?: unknown } | null)?.title;
      throw new OdError(`A ${name} recusou (${res.status}${typeof title === "string" ? `: ${title.slice(0, 160)}` : ""}).`, res.status);
    }
    return { status: res.status, data };
  }

  const order = (id: string, action: string, body?: unknown) => call("POST", `/v1/orders/${encodeURIComponent(id)}/${action}`, body);

  return {
    /** Confere o vínculo: a loja só tem token depois de ligada ao app na plataforma. */
    check: () => token(true).then(() => undefined),
    async poll(types: string[], fromTime: Date): Promise<unknown[]> {
      const q = new URLSearchParams({ fromTime: fromTime.toISOString().replace(/\.\d{3}Z$/, "Z") });
      for (const t of types) q.append("eventType", t);
      const { status, data } = await call("GET", `/v1/events:polling?${q}`);
      return status === 204 || !Array.isArray(data) ? [] : data;
    },
    ack: (events: { id: string; orderId: string; eventType: string }[]) => call("POST", "/v1/events/acknowledgment", events),
    order: async (id: string) => (await call("GET", `/v1/orders/${encodeURIComponent(id)}`)).data,
    /** 422 = já tinha sido confirmado: segue. */
    async confirm(id: string, createdAt: string, orderExternalCode: string) {
      try {
        await order(id, "confirm", { createdAt, orderExternalCode });
      } catch (e) {
        if (!(e instanceof OdError && e.status === 422)) throw e;
      }
    },
    ready: (id: string) => order(id, "readyForPickup"),
    dispatch: (id: string) => order(id, "dispatch"),
    delivered: (id: string) => order(id, "delivered"),
    pickedUp: (id: string) => order(id, "pickedUp"),
    requestCancellation: (id: string, code: string, reason: string) => order(id, "requestCancellation", { code, reason, mode: "MANUAL" }),
    acceptCancellation: (id: string) => order(id, "acceptCancellation"),
    denyCancellation: (id: string, code: "DISH_ALREADY_DONE" | "OUT_FOR_DELIVERY", reason: string) => order(id, "denyCancellation", { code, reason }),
    /** Síncrono: 200 = código certo; 400 = errado. */
    async validateCode(id: string, code: string): Promise<boolean> {
      try {
        await order(id, `validateCode?deliveryCode=${encodeURIComponent(code)}`);
        return true;
      } catch (e) {
        if (e instanceof OdError && e.status === 400) return false;
        throw e;
      }
    },
  };
}

/** X-App-Signature: HMAC-SHA256 do corpo bruto com o client secret (a doc não diz a codificação: hex ou base64). */
export function signed(app: OdAppId, body: Buffer, header: string | null): boolean {
  const cfg = odConfig(app);
  if (!cfg || !header) return false;
  const mac = createHmac("sha256", cfg.clientSecret).update(body).digest();
  const got = header.trim().replace(/^sha256=/i, "");
  const given = /^[0-9a-f]{64}$/i.test(got) ? Buffer.from(got, "hex") : Buffer.from(got, "base64");
  return given.length === mac.length && timingSafeEqual(given, mac);
}
