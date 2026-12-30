const test = require("node:test");
const assert = require("node:assert/strict");
const r = require("../src/urls");

test("endereço da loja", () => {
  assert.equal(r.parseStoreAddress(" hugos-pizza.fornum.com.br "), "https://hugos-pizza.fornum.com.br");
  assert.equal(r.parseStoreAddress("https://WWW.fornum.com.br/loja/pedidos?x=1"), "https://www.fornum.com.br");
  assert.equal(r.parseStoreAddress("fornum.vercel.app"), "https://fornum.vercel.app");
  for (const bad of ["", "http://www.fornum.com.br", "google.com", "fornum.com.br.evil.com", "evilfornum.com.br", "outra.vercel.app",
    "https://a@www.fornum.com.br", "www.fornum.com.br:8080", "file:///etc/passwd", "javascript:alert(1)", "http://localhost:3000"]) {
    assert.equal(r.parseStoreAddress(bad), null, bad);
  }
  assert.equal(r.parseStoreAddress("http://localhost:3000", true), "http://localhost:3000");
});

test("navegação do painel do Fornum", () => {
  for (const ok of ["https://x.fornum.com.br/loja", "https://accounts.google.com/o/oauth2", "https://abc.supabase.co/auth/v1/authorize", "https://challenges.cloudflare.com/a"]) {
    assert.equal(r.canNavigateFornum(ok), true, ok);
  }
  for (const no of ["https://google.com", "http://accounts.google.com", "https://supabase.co.evil.com", "http://127.0.0.1/"]) {
    assert.equal(r.canNavigateFornum(no), false, no);
  }
});

test("telefone", () => {
  assert.equal(r.isValidPhone("5551999990000"), true);
  assert.equal(r.isValidPhone("558533334444"), true);
  for (const no of ["51999990000", "+5551999990000", "55 51 999990000", "5551999990000&text=oi", "555199999000000", 5551999990000, undefined]) {
    assert.equal(r.isValidPhone(no), false, String(no));
  }
});

test("links de WhatsApp", () => {
  const web = "https://web.whatsapp.com/send?phone=5585999990000";
  assert.equal(r.toWhatsAppUrl("https://wa.me/5585999990000"), web);
  assert.equal(r.toWhatsAppUrl("https://api.whatsapp.com/send?phone=+55 85 99999-0000"), web);
  assert.equal(r.toWhatsAppUrl(web), web);
  assert.equal(r.toWhatsAppUrl("https://wa.me/?text=Ol%C3%A1%20%26%20tchau"), "https://web.whatsapp.com/send?text=Ol%C3%A1%20%26%20tchau");
  assert.equal(r.toWhatsAppUrl("https://wa.me/message/ABC123"), null);
  assert.equal(r.toWhatsAppUrl("https://wa.me.evil.com/5585999990000"), null);
});

test("só esquemas seguros saem do app", () => {
  assert.equal(r.canOpenExternal("https://exemplo.com"), true);
  for (const no of ["file:///c:/x.exe", "javascript:1", "ms-msdt:x", "x"]) assert.equal(r.canOpenExternal(no), false, no);
});
