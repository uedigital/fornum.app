"""Login falso só para o teste: responde quem é o dono do token. Porta 3997."""
import base64, json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class H(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            p = self.headers["Authorization"].split(".")[1]
            c = json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))
            code, body = 200, {"id": c["sub"], "email": c["email"], "email_confirmed_at": "2026-01-01T00:00:00Z", "factors": [], "identities": [], "aud": "authenticated"}
        except Exception:
            code, body = 401, {"msg": "sem token"}
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def log_message(self, *a):
        pass


ThreadingHTTPServer(("127.0.0.1", 3997), H).serve_forever()
