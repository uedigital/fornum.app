"""Google Maps falso só para o teste: todo endereço com número vira um ponto a 2,4 km. Porta 3993."""
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse


class H(BaseHTTPRequestHandler):
    def send(self, body):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def do_GET(self):
        address = parse_qs(urlparse(self.path).query).get("address", [""])[0]
        self.send({"status": "OK", "results": [{"formatted_address": address, "types": ["street_address"], "geometry": {"location": {"lat": -29.7, "lng": -51.1}, "location_type": "ROOFTOP"}}]})

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length", 0)))
        self.send({"routes": [{"distanceMeters": 2400}]})

    def log_message(self, *a):
        pass


ThreadingHTTPServer(("127.0.0.1", 3993), H).serve_forever()
