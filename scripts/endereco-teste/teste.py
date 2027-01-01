"""Endereço público da loja: o novo abre o cardápio, o antigo dá 301 (menos API e login) e os links saem no novo."""
import http.client, os, subprocess

DB = os.environ["TESTE_DB"]
NOVO, ANTIGO = "hugopizza.fornum.test", "hugos-pizza.fornum.test"


def ok(cond, what):
    if not cond:
        raise AssertionError(what)
    print("ok  ", what)


def pede(host, path, method="GET"):
    c = http.client.HTTPConnection("localhost", 3509, timeout=30)
    c.request(method, path, headers={"Host": host, "X-Forwarded-Proto": "https"})
    r = c.getresponse()
    return r.status, r.getheader("location"), r.read().decode("utf-8", "replace")


status, _, html = pede(NOVO, "/")
ok(status == 200 and "Hugo" in html and "Calabresa" in html, "o endereço novo abre o cardápio da hugos-pizza")
ok(f'rel="canonical" href="https://{NOVO}/' in html and f'property="og:url" content="https://{NOVO}/' in html, "canonical e og:url no endereço novo")
ok(ANTIGO not in html, "nada do endereço antigo na página do cardápio")

for path in ["/", "/cardapio", "/calabresa?utm_campaign=natal", "/bio", "/s/abc123def", "/loja/pedidos", "/c/hugos-pizza/pedido/F-1", "/m/token-x",
             "/entrar?volta=%2Floja", "/feed/hugos-pizza/catalogo.xml", "/sitemap.xml", "/robots.txt", "/llms.txt"]:
    status, to, _ = pede(ANTIGO, path)
    ok(status == 301 and to == f"https://{NOVO}{path}", f"antigo {path} dá 301 para o mesmo caminho ({status} {to})")

for host in (ANTIGO, NOVO):
    for method, path in [("GET", "/api/sacola?id=abc123def"), ("GET", "/api/whatsapp/webhook"), ("POST", "/api/pedidos"), ("POST", "/api/webhooks/mercadopago"), ("GET", "/auth/callback?next=/loja")]:
        status, to, _ = pede(host, path, method)
        ok(status != 301 and NOVO not in (to or ""), f"{host.split('.')[0]}: {method} {path} responde sem ir para outro endereço ({status})")

status, to, _ = pede(NOVO, "/calabresa")
ok(status == 302 and to.startswith("/cardapio?"), "link curto de produto abre no endereço novo")
status, to, _ = pede(NOVO, "/s/abc123def")
ok(status == 302 and to.startswith("/cardapio?sacola=abc123def"), "link da sacola abre no endereço novo")

for path in ["/sitemap.xml", "/robots.txt", "/llms.txt", "/bio", "/feed/hugos-pizza/catalogo.xml"]:
    status, _, body = pede(NOVO, path)
    ok(status == 200 and f"https://{NOVO}" in body and ANTIGO not in body, f"{path} com links no endereço novo")
_, _, body = pede("www.fornum.test", "/c/hugos-pizza")
ok(f'rel="canonical" href="https://{NOVO}/' in body, "no domínio principal o canonical também é o endereço novo")

# campo da loja: vale por cima do padrão, sem mexer no slug
subprocess.run(["psql", DB, "-qtAX", "-v", "ON_ERROR_STOP=1", "-c",
                """insert into store_settings (store_slug, data) values ('hugos-pizza', '{"subdomain":"pizzadohugo"}')
                   on conflict (store_slug) do update set data = store_settings.data || excluded.data"""], check=True)
status, _, body = pede("pizzadohugo.fornum.test", "/")
ok(status == 200 and "Calabresa" in body and "https://pizzadohugo.fornum.test/" in body, "subdomínio cadastrado na loja abre o cardápio e vira o canonical")
status, to, _ = pede(ANTIGO, "/bio")
ok(status == 301 and to == "https://pizzadohugo.fornum.test/bio", "o antigo passa a ir para o cadastrado")
print("tudo certo")
