"""Teste de ponta a ponta da importação de clientes, só com dados fictícios. Rode por rodar.sh."""
import base64, csv, io, json, os, subprocess, time
from playwright.sync_api import sync_playwright, expect

BASE, DB, HERE = "http://localhost:3100", os.environ["TESTE_DB"], os.path.dirname(os.path.abspath(__file__))
STORE = "hugos-pizza"
SHOTS = os.environ.get("TESTE_FOTOS", "/tmp/importar")
BRENDI, GENERIC = HERE + "/brendi-ficticio.csv", HERE + "/generico-ficticio.csv"
os.makedirs(SHOTS, exist_ok=True)


def ok(cond, what):
    if not cond:
        raise AssertionError(what)
    print("ok  ", what)


def sql(q):
    r = subprocess.run(["psql", DB, "-qtAX", "-v", "ON_ERROR_STOP=1", "-c", q], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr)
    return r.stdout.strip()


def cookie(who, role):
    """Sessão no formato do Supabase; o Administrador já com a 2ª etapa."""
    uid = f"00000000-0000-0000-0000-0000000000{'01' if role == 'admin' else '02'}"
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    exp = int(time.time()) + 3600
    jwt = f"{b({'alg': 'HS256'})}.{b({'sub': uid, 'email': who, 'exp': exp, 'aal': 'aal2', 'amr': []})}.c2ln"
    s = {"access_token": jwt, "refresh_token": "x", "expires_at": exp, "expires_in": 3600, "token_type": "bearer", "user": {"id": uid, "email": who}}
    return {"name": "sb-127-auth-token", "value": "base64-" + b(s), "url": BASE}


def send(ctx, path, confirm=False, name=None, data=None, who="todos"):
    data = data if data is not None else open(path, "rb").read()
    form = {"arquivo": {"name": name or os.path.basename(path), "mimeType": "text/csv", "buffer": data}}
    if confirm:
        form["confirmar"] = "1"
    form["quem"] = who
    r = ctx.request.post(BASE + "/api/clientes/importar", multipart=form)
    return r.status, r.json()


SNAPSHOT = "select string_agg(t::text, '|' order by phone) from (select id, phone, first_name, last_name, email, source, marketing_opt_in, opt_in_at, ext_source, ext_orders, ext_last_order, ext_segment, ext_products, tags, updated_at from customers) t"


def no_scroll(page, what):
    over = page.evaluate("""() => [document.documentElement, ...document.querySelectorAll('dialog[open], dialog[open] .modal-body, .table-wrap, main')]
        .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.tagName + '.' + e.className)""")
    if over and os.environ.get("TESTE_DEBUG"):
        print(page.evaluate("""() => [...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('dialog')).slice(0, 8).map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right))"""))
    ok(not over, f"sem rolagem horizontal: {what} {over or ''}")


with sync_playwright() as p:
    browser = p.chromium.launch()
    admin, manager, anon = browser.new_context(), browser.new_context(), browser.new_context()
    admin.add_cookies([cookie("dona@exemplo.test", "admin")])
    manager.add_cookies([cookie("gerente@exemplo.test", "gerente")])
    admin.request.get(BASE + "/loja/clientes")  # cria as tabelas
    sql(f"""insert into store_members (store_slug, email, role, status) values ('{STORE}', 'dona@exemplo.test', 'admin', 'ativo'), ('{STORE}', 'gerente@exemplo.test', 'gerente', 'ativo');
        update store_members set user_id = case role when 'admin' then '00000000-0000-0000-0000-000000000001'::uuid else '00000000-0000-0000-0000-000000000002'::uuid end;
        insert into store_settings (store_slug, data) values ('{STORE}', '{{"demo": false}}') on conflict (store_slug) do update set data = store_settings.data || '{{"demo": false}}';
        insert into customers (store_slug, phone, first_name, last_name, email, marketing_opt_in, opt_in_at, opt_in_text)
          values ('{STORE}', '51900000003', 'Nome', 'Do Cardápio', 'bruno@exemplo.test', true, '2026-01-02', 'texto do aceite');
        insert into customers (store_slug, phone, first_name, last_name, email, source) values ('{STORE}', '5180000006', '', '', '', 'loja')""")

    ok(send(anon, BRENDI, True)[0] == 401, "sem login não importa")
    st, body = send(manager, BRENDI, True)
    ok(st == 403 and sql("select count(*) from customers") == "2", "Gerente bloqueado no servidor")
    page = manager.new_page()
    page.goto(BASE + "/loja/clientes")
    expect(page.get_by_role("cell", name="Nome Do Cardápio").first).to_be_visible()
    ok(page.get_by_role("button", name="Importar planilha").count() == 0, "Gerente não vê o botão")
    ok(page.get_by_role("button", name="Exportar lista").count() == 0, "Gerente não exporta a lista")

    st, prev = send(admin, BRENDI)
    print(st, prev) if st != 200 else None
    s = prev["summary"]
    ok(st == 200 and s["format"] == "brendi", "formato do Brendi detectado")
    ok((s["total"], s["created"], s["updated"], s["unchanged"], s["invalid"], s["repeated"], s["noName"]) == (13, 8, 2, 0, 2, 1, 2), f"prévia: {s}")
    ok(sql("select count(*) from customers") == "2" and sql("select count(*) from customer_imports") == "0", "prévia não grava nada")
    o = prev["options"]
    ok((o["pedidos"]["ordered"], o["pedidos"]["chatted"]) == (7, 3) and (o["pedidos"]["created"], o["pedidos"]["updated"], o["todos"]["created"], o["todos"]["updated"]) == (6, 1, 8, 2), f"totais por grupo: {o}")

    # padrão: só quem já pediu
    s = send(admin, BRENDI, True, who="pedidos")[1]["summary"]
    ok((s["who"], s["created"], s["updated"]) == ("pedidos", 6, 1) and sql("select count(*) from customers") == "8", "só quem já pediu: quem nunca pediu fica de fora")
    ok(sql("select count(*) from customers where 'Brendi: já pediu' = any(tags)") == "7" and sql("select count(*) from customers where 'Brendi: só conversou' = any(tags)") == "0", "etiqueta de quem já pediu")

    for w, h in ((1366, 768), (390, 844)):
        sql("delete from customers where source = 'brendi'; update customers set ext_source = null, ext_orders = null, ext_last_order = null, ext_segment = null, ext_products = null, tags = '{}'; delete from customer_imports")
        page = admin.new_page()
        page.set_viewport_size({"width": w, "height": h})
        page.goto(BASE + "/loja/clientes")
        page.get_by_role("button", name="Importar planilha").click()
        page.screenshot(path=f"{SHOTS}/1-escolher-{w}.png")
        page.locator("dialog input[type=file]").set_input_files(BRENDI)
        expect(page.get_by_text("Conferir antes de importar")).to_be_visible()
        expect(page.get_by_text("não recebem campanhas")).to_be_visible()
        no_scroll(page, f"prévia {w}")
        page.screenshot(path=f"{SHOTS}/2-previa-{w}.png")
        page.locator("dialog .modal-body").evaluate("e => e.scrollIntoView({block: 'end'})")
        page.locator("dialog").evaluate("e => e.scrollTop = e.scrollHeight")
        page.screenshot(path=f"{SHOTS}/3-previa-fim-{w}.png")
        expect(page.get_by_role("radio", name="Só quem já fez pelo menos 1 pedido (7)")).to_be_checked()
        expect(page.get_by_role("button", name="Importar 7 clientes")).to_be_visible()
        page.get_by_role("radio", name="Todos (10)").check()
        page.locator("dialog").evaluate("e => e.querySelector('.modal-body').scrollTop = 0")
        page.get_by_role("button", name="Importar 10 clientes").click()
        expect(page.get_by_text("Importação concluída")).to_be_visible()
        no_scroll(page, f"resultado {w}")
        page.screenshot(path=f"{SHOTS}/4-resultado-{w}.png")
        page.locator("dialog .modal-foot button").click()
        page.get_by_label("Filtrar por origem").select_option("brendi")
        expect(page.get_by_role("button", name="Ana Exemplo")).to_be_visible()
        no_scroll(page, f"lista {w}")
        page.screenshot(path=f"{SHOTS}/5-lista-{w}.png", full_page=True)
        with page.expect_download() as d:
            page.get_by_role("button", name="Exportar lista").click()
        raw = open(d.value.path(), "rb").read()
        lines = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline=""), delimiter=";"))
        shown = page.get_by_role("button", name="Exportar lista").inner_text().split()[-1]
        cad = next(r for r in lines if r["Nome"] == "Nome Do Cardápio")
        ok(raw[:3] == b"\xef\xbb\xbf" and len(lines) == int(shown) == 10, f"exporta só a lista filtrada ({len(lines)})")
        ok((cad["E-mail"], cad["Aceita promoções"], cad["Pedidos antes do Fornum"]) == ("bruno@exemplo.test", "Sim", "3"), f"colunas da exportação: {cad}")
        back = send(admin, None, False, "exportado.csv", raw)[1]["summary"]
        ok((back["format"], back["total"], back["created"], back["invalid"]) == ("generico", 10, 0, 0), f"a planilha exportada volta pela importação: {back}")
        page.get_by_role("button", name="Nome Do Cardápio").click()
        expect(page.get_by_text("Antes do Fornum (Brendi)")).to_be_visible()
        no_scroll(page, f"detalhe {w}")
        page.screenshot(path=f"{SHOTS}/6-detalhe-{w}.png")
        page.get_by_role("button", name="Fechar").click()
        page.get_by_label("Filtrar por etiqueta").select_option("Brendi: só conversou")
        page.get_by_role("button", name="Selecionar os 3 desta lista para etiquetar").click()
        page.get_by_label("Nome da etiqueta").fill("Perguntou de pizza")
        page.get_by_role("button", name="Aplicar").click()
        expect(page.get_by_text("Etiqueta aplicada a 3 clientes.")).to_be_visible()
        expect(page.get_by_label("Filtrar por etiqueta").locator("option", has_text="Perguntou de pizza")).to_have_count(1)
        no_scroll(page, f"etiquetas {w}")
        page.screenshot(path=f"{SHOTS}/8-etiquetas-{w}.png", full_page=True)
        page.close()

    r = sql("select first_name, last_name, email, marketing_opt_in, opt_in_text, source, ext_source, ext_orders from customers where phone = '51900000003'")
    ok(r == "Nome|Do Cardápio|bruno@exemplo.test|t|texto do aceite|cardapio|brendi|3", "existente mantém nome, e-mail e aceite; ganha o histórico")
    ok(sql("select first_name || ' ' || last_name || '|' || source from customers where phone = '5180000006'") == "Elisa de Mentira|loja", "cadastro sem o nono dígito é o mesmo cliente e ganha o nome")
    ok(sql("select count(*) from customers where marketing_opt_in") == "1", "importados entram sem aceite")
    ok(sql("select count(*) from orders") == "0", "nenhum pedido do Fornum é criado")
    ok(sql("select ext_orders || ' ' || ext_last_order from customers where phone = '51900000001'") == "14 2026-12-12", "telefone repetido fica com o maior histórico")
    ok(sql("select created_by || ' ' || (totals->>'created') from customer_imports") == "dona@exemplo.test 8", "importação registrada com autoria e totais")

    ok(sql("select count(*) from customers where 'Brendi: só conversou' = any(tags) and ext_orders = 0 and ext_last_order is null and ext_products is null") == "3", "só conversou entra como contato, sem histórico")
    one = sql("select id from customers where phone = '51900000002'")
    tag = lambda ctx, name, remove=False: ctx.request.post(BASE + "/api/clientes/etiquetas", data={"ids": [one], "etiqueta": name, "remover": remove}).status
    ok(tag(manager, "Gerente") == 403 and tag(anon, "Anônimo") == 401, "etiqueta só pelo Administrador")
    ok(tag(admin, "Brendi: falsa") == 400, "nome reservado não entra na mão")
    ok(tag(admin, "VIP") == 200 and tag(admin, "VIP", True) == 200, "aplica e tira etiqueta")
    ok(sql("select created_by || ' ' || total from customer_tag_log order by id desc limit 1") == "dona@exemplo.test 1", "etiqueta registrada com autoria")
    before = sql(SNAPSHOT)
    s = send(admin, BRENDI, True)[1]["summary"]
    ok((s["created"], s["updated"], s["unchanged"]) == (0, 0, 10) and sql(SNAPSHOT) == before, "reimportar Todos não altera, mesmo com data e produto em quem tem 0 pedidos")
    s = send(admin, BRENDI, True, who="pedidos")[1]["summary"]
    ok((s["created"], s["updated"], s["unchanged"]) == (0, 0, 7) and sql(SNAPSHOT) == before, "reimportar só quem pediu não mexe em nada")
    st, again = send(admin, BRENDI, True)
    s = again["summary"]
    ok((s["created"], s["updated"], s["unchanged"]) == (0, 0, 10) and sql(SNAPSHOT) == before, "reimportar não duplica nem altera")

    st, gen = send(admin, GENERIC, True)
    s = gen["summary"]
    ok(st == 200 and s["format"] == "generico" and (s["created"], s["updated"], s["unchanged"]) == (2, 1, 1), f"CSV genérico: {s}")
    ok(sql("select first_name || ' ' || last_name || '|' || ext_orders from customers where phone = '51900000001'") == "Ana Exemplo|14", "genérico não troca nome nem apaga histórico")
    ok(sql("select first_name || '|' || source || '|' || coalesce(ext_source, '-') from customers where phone = '51900000012'") == "Iara|planilha|-", "origem Planilha")
    s = send(admin, GENERIC, True)[1]["summary"]
    ok((s["created"], s["updated"]) == (0, 0), "genérico também é idempotente")

    aud = lambda t: admin.request.post(BASE + "/api/configuracoes/whatsapp/campanhas", data={"acao": "publico", "publico": "etiqueta", "etiqueta": t}).json()
    ok(aud("Brendi: já pediu") == {"total": 1} and aud("Brendi: só conversou") == {"total": 0}, "campanha por etiqueta só conta quem aceitou promoções")

    sql(f"""insert into wa_accounts (store_slug, waba_id, phone_number_id) values ('{STORE}', '1', '2');
        insert into wa_templates (store_slug, name, kind, label, category, body, status) values ('{STORE}', 'teste', 'marketing', 'Modelo de teste', 'MARKETING', 'Texto fictício de teste', 'APPROVED')""")
    for w, h in ((1366, 900), (390, 844)):
        page = admin.new_page()
        page.set_viewport_size({"width": w, "height": h})
        page.goto(BASE + "/loja/clientes/campanhas")
        page.get_by_label("Público").select_option("etiqueta")
        page.get_by_label("Etiqueta", exact=False).last.select_option("Brendi: já pediu")
        expect(page.get_by_test_id("estimativa")).to_contain_text("1 pessoa")
        no_scroll(page, f"campanhas {w}")
        page.screenshot(path=f"{SHOTS}/9-campanhas-{w}.png", full_page=True)
        page.close()

    total = sql("select count(*) from customers")
    for name, data, what in (
        ("foto.png", b"\x89PNG\r\n\x1a\n\0\0", "outra extensão"),
        ("x.csv", b"PK\x03\x04\0\0\0", "binário com nome .csv"),
        ("x.csv", b"produto;preco\nPizza;10\n", "CSV sem nome e telefone"),
        ("x.csv", b"nome;telefone\n", "só cabeçalho"),
        ("x.csv", b"nome;telefone\n" + b"a" * (5 * 1024 * 1024), "acima de 5 MB"),
    ):
        st, body = send(admin, None, True, name, data)
        ok(st in (400, 413) and body.get("erro"), f"arquivo recusado ({what}): {body.get('erro')}")
    latin = "Nome;Telefone\nJoão Latino;51900000014\n".encode("cp1252")
    send(admin, None, True, "excel.csv", latin)
    ok(sql("select first_name from customers where phone = '51900000014'") == "João", "CSV do Excel (Latin-1) lido com acento")
    ok(int(sql("select count(*) from customers")) == int(total) + 1, "arquivos recusados não gravaram nada")

    page = admin.new_page()
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(BASE + "/loja/clientes")
    page.get_by_role("button", name="Importar planilha").click()
    page.locator("dialog input[type=file]").set_input_files({"name": "errado.csv", "mimeType": "text/csv", "buffer": b"produto;preco\nPizza;10\n"})
    expect(page.locator("dialog [role=alert]")).to_be_visible()
    no_scroll(page, "arquivo errado 390")
    page.screenshot(path=f"{SHOTS}/7-arquivo-errado-390.png")
    browser.close()
print("tudo certo")
