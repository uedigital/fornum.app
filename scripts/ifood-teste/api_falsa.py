"""iFood falso: token, lojas, eventos, pedidos e ações. Guarda tudo o que recebe em /_log."""
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LOG, ORDERS, EVENTS, MERCHANTS = [], {}, [], [{"id": "loja-hugos-0001", "name": "Loja de teste"}]


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, status, body=None):
        raw = b"" if body is None else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def handle_all(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        path = self.path.split("?")[0]
        if path == "/_log":
            return self.send(200, LOG)
        if path == "/_order":
            o = json.loads(raw)
            ORDERS[o["id"]] = o
            return self.send(200, {})
        if path == "/_push":
            EVENTS.append(json.loads(raw))
            return self.send(200, {})
        LOG.append({"method": self.command, "path": path, "body": raw, "auth": self.headers.get("Authorization")})
        if path.endswith("/oauth/token"):
            return self.send(200, {"accessToken": "token-falso", "type": "bearer", "expiresIn": 21600})
        if self.headers.get("Authorization") != "Bearer token-falso":
            return self.send(401, {})
        if path == "/merchant/v1.0/merchants":
            return self.send(200, MERCHANTS)
        if path.endswith("/status"):
            return self.send(200, [{"operation": "DELIVERY", "available": True, "state": "OK"}])
        if path.endswith("events:polling"):
            return self.send(200, EVENTS) if EVENTS else self.send(204)
        if path.endswith("/acknowledgment"):
            ids = {e["id"] for e in json.loads(raw)}
            EVENTS[:] = [e for e in EVENTS if e["id"] not in ids]
            return self.send(202)
        if path.endswith("/cancellationReasons"):
            return self.send(200, [{"cancelCodeId": "501", "description": "PROBLEMAS DE SISTEMA"}])
        if path.startswith("/order/v1.0/orders/"):
            oid = path.split("/")[4]
            if oid not in ORDERS:
                return self.send(404, {"message": "não achei"})
            return self.send(200, ORDERS[oid]) if self.command == "GET" else self.send(202)
        self.send(404, {})

    do_GET = do_POST = do_PUT = handle_all


ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
