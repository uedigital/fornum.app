// Credenciais do app do Fornum em cada plataforma (variáveis de ambiente). Só no servidor.

import { APP_NAME, type OdAppId } from "./apps";

interface Config { id: OdAppId; name: string; codePrefix: string; base: string; clientId: string; clientSecret: string }

const ENV: Record<OdAppId, { prefix: string; base: string; codePrefix: string }> = {
  "99food": { prefix: "FOOD99", base: "https://openapi.99food.com/v4/opendelivery", codePrefix: "99" },
};

export const OD_APPS = Object.keys(ENV) as OdAppId[];

/** null = app sem credenciais: tudo dele fica desligado. */
export function odConfig(app: OdAppId): Config | null {
  const e = ENV[app];
  const clientId = process.env[`${e.prefix}_CLIENT_ID`]?.trim();
  const clientSecret = process.env[`${e.prefix}_CLIENT_SECRET`]?.trim();
  if (!clientId || !clientSecret) return null;
  const base = (process.env[`${e.prefix}_BASE_URL`]?.trim() || e.base).replace(/\/+$/, "");
  return { id: app, name: APP_NAME[app], codePrefix: e.codePrefix, base, clientId, clientSecret };
}

export const odOn = (app: OdAppId) => !!odConfig(app);

export function pollMinMs(app: OdAppId, fallback: number) {
  const raw = process.env[`${ENV[app].prefix}_POLL_MIN_MS`];
  const v = Number(raw);
  return raw && Number.isFinite(v) ? v : fallback;
}
