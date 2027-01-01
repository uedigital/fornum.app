"""Login falso só para o teste: diz que o Google está ligado. Porta 3996."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class H(BaseHTTPRequestHandler):
    def do_GET(self):
        ok = self.path.startswith("/auth/v1/settings")
        self.send_response(200 if ok else 401)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"external": {"google": True}} if ok else {"msg": "sem token"}).encode())

    def log_message(self, *a):
        pass


ThreadingHTTPServer(("127.0.0.1", 3996), H).serve_forever()
