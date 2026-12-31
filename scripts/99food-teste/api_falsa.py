"""99Food (Open Delivery) de mentira: só o que o Fornum chama. Controle do teste em /_push, /_order, /_log e /_set."""
import json, sys, time, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

EVENTS, ORDERS, LOG, STATE = {}, {}, [], {"linked": True}
BASE = "/v4/opendelivery"


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, status, body=None, raw=None):
        data = raw.encode() if raw is not None else b"" if body is None else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == "/_log":
            return self.send(200, LOG)
        LOG.append({"method": "GET", "path": u.path, "query": urllib.parse.parse_qs(u.query)})
        if u.path == BASE + "/v1/events:polling":
            return self.send(200, list(EVENTS.values())) if EVENTS else self.send(204)
        if u.path.startswith(BASE + "/v1/orders/"):
            raw = ORDERS.get(u.path.rsplit("/", 1)[1])
            return self.send(200, raw=raw) if raw else self.send(404, {"title": "não achou", "status": 404})
        self.send(404)

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        text = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        if u.path == "/_push":
            e = json.loads(text)
            EVENTS[e["eventId"]] = e
            return self.send(204)
        if u.path == "/_order":
            b = json.loads(text)
            ORDERS[b["id"]] = b["raw"]
            return self.send(204)
        if u.path == "/_set":
            STATE.update(json.loads(text))
            return self.send(204)
        if u.path == BASE + "/oauth/token":
            form = urllib.parse.parse_qs(text)
            LOG.append({"method": "POST", "path": u.path, "body": {k: v[0] for k, v in form.items() if k != "client_secret"}})
            if not STATE["linked"]:
                return self.send(401, {"title": "invalid client", "status": 401})
            return self.send(200, {"access_token": f"t{time.time_ns()}", "token_type": "bearer", "expires_in": 3600})
        body = json.loads(text) if text else None
        LOG.append({"method": "POST", "path": u.path, "query": urllib.parse.parse_qs(u.query), "body": body, "auth": (self.headers.get("Authorization") or "")[:7]})
        if u.path == BASE + "/v1/events/acknowledgment":
            for a in body:
                EVENTS.pop(a["id"], None)
            return self.send(202)
        if u.path.endswith("/validateCode"):
            ok = urllib.parse.parse_qs(u.query).get("deliveryCode") == ["123456"]
            return self.send(200) if ok else self.send(400, {"title": "wrong code", "status": 400})
        if u.path.startswith(BASE + "/v1/orders/"):
            return self.send(202)
        self.send(404)


ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
