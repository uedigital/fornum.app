// Regras de endereço do app. Sem dependência do Electron, para dar para testar com o Node.
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

const parse = (value) => {
  try { return new URL(value); } catch { return null; }
};

const isFornumHost = (host) => host === "fornum.vercel.app" || host === "fornum.com.br" || host.endsWith(".fornum.com.br");

/** Página do próprio Fornum. `dev` libera localhost (só em desenvolvimento). */
function isFornumUrl(value, dev = false) {
  const u = parse(value);
  if (!u) return false;
  if (dev && LOCAL.has(u.hostname)) return u.protocol === "http:" || u.protocol === "https:";
  return u.protocol === "https:" && !u.port && isFornumHost(u.hostname);
}

/** O painel do Fornum pode navegar até aqui: o próprio Fornum e o que o login usa. */
function canNavigateFornum(value, dev = false) {
  if (isFornumUrl(value, dev)) return true;
  const u = parse(value);
  if (!u || u.protocol !== "https:") return false;
  const h = u.hostname;
  return h === "accounts.google.com" || h === "challenges.cloudflare.com" || h.endsWith(".supabase.co");
}

/** O que o usuário digitou vira a origem da loja (https://...), ou null se não for do Fornum. */
function parseStoreAddress(input, dev = false) {
  const text = String(input ?? "").trim();
  if (!text) return null;
  const u = parse(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  if (!u || u.username || u.password || !isFornumUrl(u.href, dev)) return null;
  return u.origin;
}

/** Telefone para o openWhatsApp: só dígitos, DDI 55 + DDD + número. */
const isValidPhone = (phone) => typeof phone === "string" && /^55[1-9]\d{9,10}$/.test(phone);

const isWhatsAppPage = (value) => {
  const u = parse(value);
  return !!u && u.protocol === "https:" && u.hostname === "web.whatsapp.com";
};

/**
 * Link de WhatsApp (wa.me, api.whatsapp.com, web.whatsapp.com) convertido para o WhatsApp Web.
 * Devolve null se não for um link que o WhatsApp Web saiba abrir.
 */
function toWhatsAppUrl(value) {
  const u = parse(value);
  if (!u || (u.protocol !== "https:" && u.protocol !== "http:")) return null;
  const h = u.hostname;
  if (h === "web.whatsapp.com") return `https://web.whatsapp.com${u.pathname}${u.search}`;
  let phone = null;
  const path = u.pathname.replace(/\/+$/, "");
  if (h === "wa.me" && /^\/\+?\d+$/.test(path)) phone = path.replace(/\D/g, "");
  else if ((h === "wa.me" && (path === "" || path === "/send")) || (h === "api.whatsapp.com" && path === "/send")) {
    phone = (u.searchParams.get("phone") ?? "").replace(/\D/g, "");
  } else return null;
  const query = [];
  if (phone) query.push(`phone=${phone}`);
  const text = u.searchParams.get("text");
  if (text) query.push(`text=${encodeURIComponent(text)}`);
  return query.length ? `https://web.whatsapp.com/send?${query.join("&")}` : "https://web.whatsapp.com/";
}

/** Só estes esquemas saem para o navegador ou programa padrão do Windows. */
const canOpenExternal = (value) => {
  const u = parse(value);
  return !!u && ["https:", "http:", "mailto:", "tel:"].includes(u.protocol);
};

module.exports = { isFornumUrl, canNavigateFornum, parseStoreAddress, isValidPhone, isWhatsAppPage, toWhatsAppUrl, canOpenExternal };
