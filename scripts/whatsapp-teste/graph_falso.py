#!/usr/bin/env python3
"""Graph API falso para testar o WhatsApp sem a Meta. Sobe em http://127.0.0.1:3998.

Controle do teste: POST /_ctl {"aprovar": [nomes], "falhar": n, "codigo": 2, "status": 500, "limpar": true,
"token": novo token válido, "expires_in": segundos ou null, "expires_at": resposta do debug_token (0 = não vence; null = sem validade), "wabas": contas em granular_scopes}
GET /_log devolve as chamadas recebidas."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

WABA, PNID, TOKEN = "100000000000001", "200000000000002", "token-do-negocio"
WABA2, TESTE = "100000000000003", "100000000000009"


def number(i, phone, name, biz=True):
    return {"id": i, "display_phone_number": phone, "verified_name": name, "is_on_biz_app": biz, "platform_type": "CLOUD_API"}


NUMBERS = {WABA: [number(PNID, "+55 51 3000-0000", "Loja de teste")],
           WABA2: [number("200000000000004", "+55 51 3111-1111", "Outra loja de teste")],
           TESTE: [number("200000000000009", "+1 555-012-3456", "Test Number", False)]}
log, templates = [], {}
state = {"falhar": 0, "codigo": 2, "status": 500, "n": 0, "token": TOKEN, "expires_in": None, "expires_at": None, "wabas": [WABA]}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, data):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def error(self, status, code, msg):
        self.send(status, {"error": {"message": msg, "code": code}})

    def route(self, method):
        u = urlparse(self.path)
        parts = [p for p in u.path.split("/") if p]
        size = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(size) or b"null") if size else None
        if parts == ["_log"]:
            return self.send(200, log)
        if parts == ["_ctl"]:
            for name in body.get("aprovar", []):
                templates[name]["status"] = "APPROVED"
            for k in ("falhar", "codigo", "status", "token", "expires_in", "expires_at", "wabas"):
                if k in body:
                    state[k] = body[k]
            if body.get("limpar"):
                log.clear()
            return self.send(200, {"ok": True})
        query = {k: v[0] for k, v in parse_qs(u.query).items()}
        log.append({"method": method, "path": u.path, "query": query, "body": body, "auth": self.headers.get("Authorization")})
        if parts == ["oauth", "access_token"]:
            if query.get("client_secret") != "segredo-de-teste" or query.get("code") != "codigo-de-teste":
                return self.error(400, 100, "code inválido")
            extra = {"expires_in": state["expires_in"]} if state["expires_in"] else {}
            return self.send(200, {"access_token": state["token"], **extra})
        if parts == ["debug_token"]:
            if query.get("access_token") != "123456|segredo-de-teste" or query.get("input_token") != state["token"] or (state["expires_at"] is None and not state["wabas"]):
                return self.error(400, 100, "debug_token indisponível")
            scopes = [{"scope": "business_management", "target_ids": ["999999999999999"]}, {"scope": "whatsapp_business_management", "target_ids": state["wabas"]}]
            extra = {} if state["expires_at"] is None else {"expires_at": state["expires_at"]}
            return self.send(200, {"data": {"is_valid": True, "granular_scopes": scopes, **extra}})
        if self.headers.get("Authorization") != f"Bearer {state['token']}":
            return self.error(401, 190, "token inválido")
        what = parts[-1]
        if what == "phone_numbers" and parts[0] in NUMBERS:
            return self.send(200, {"data": NUMBERS[parts[0]]})
        if what == "subscribed_apps" and method == "GET":
            return self.send(200, {"data": []})
        if what == "subscribed_apps":
            return self.send(200, {"success": True})
        if what == "smb_app_data":
            return self.send(200, {"messaging_product": "whatsapp", "request_id": "req-1"})
        if what == "message_templates" and method == "POST":
            if body["name"] in templates:
                return self.error(400, 100, "Content in this language already exists")
            templates[body["name"]] = {"id": f"t{len(templates) + 1}", "name": body["name"], "status": "PENDING", "category": body["category"], "language": body["language"], "components": body["components"]}
            return self.send(200, {k: templates[body["name"]][k] for k in ("id", "status", "category")})
        if what == "message_templates":
            data = [t for t in templates.values() if "name" not in query or t["name"] == query["name"]]
            return self.send(200, {"data": data})
        if what == "messages" and parts[0] in (PNID, "200000000000009"):
            if state["falhar"] > 0:
                state["falhar"] -= 1
                return self.error(state["status"], state["codigo"], "falha de teste")
            state["n"] += 1
            return self.send(200, {"messaging_product": "whatsapp", "contacts": [{"input": body["to"], "wa_id": body["to"]}], "messages": [{"id": f"wamid.FALSO{state['n']}"}]})
        return self.error(404, 100, f"rota desconhecida {u.path}")

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_DELETE(self):
        self.route("DELETE")


ThreadingHTTPServer(("127.0.0.1", 3998), H).serve_forever()
