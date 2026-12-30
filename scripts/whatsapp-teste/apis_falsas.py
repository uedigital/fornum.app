#!/usr/bin/env python3
"""API Messages (Anthropic) e Google Maps falsos, em http://127.0.0.1:3201, para os testes do atendente.

A "resposta do modelo" segue um roteiro pela última linha que o cliente escreveu. GET /_log devolve os pedidos recebidos."""
import itertools, json, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ids = itertools.count(1)
log = []


def tool(name, inp):
    return {"type": "tool_use", "id": f"toolu_{next(ids)}", "name": name, "input": inp}


def text(t):
    return {"type": "text", "text": t}


def script(req):
    msgs = req["messages"]
    start = max(i for i, m in enumerate(msgs) if m["role"] == "user" and isinstance(m["content"], str))
    said = msgs[start]["content"].split("\n")[-1].lower()
    results = [json.loads(b["content"]) for m in msgs[start + 1:] if m["role"] == "user" for b in m["content"]]
    n = sum(1 for m in msgs[start + 1:] if m["role"] == "assistant")
    if "calabresa" in said:
        if n == 0:
            return [tool("buscar_no_cardapio", {"texto": "calabresa"})]
        if n == 1:
            pizza = next(p for p in results[0]["produtos"] if p["pizza"] and p["disponivel"])
            entrada = {"itens": [{"produto_id": pizza["id"], "quantidade": 2}]}
            if "entregar na " in said:
                entrada["endereco"] = said.split("entregar na ")[1]
            return [tool("montar_sacola", entrada)]
        return [text("Montei sua sacola.\n\nConfira no link.")]
    if "falar com alguém" in said:
        return [tool("chamar_atendente", {"motivo": "Cliente pediu uma pessoa"})] if n == 0 else [text("Já chamei alguém da loja.")]
    if "como pago" in said:
        return [tool("info_da_loja", {})] if n == 0 else [text("Pagamento: " + json.dumps(results[0]["pagamento"], ensure_ascii=False))]
    if "lento" in said:
        time.sleep(3)
    return [text(f"Resposta para: {said}")]


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, data):
        out = json.dumps(data).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def do_GET(self):
        if self.path.startswith("/maps/api/geocode"):
            return self.send({"status": "OK", "results": [{"formatted_address": "Rua de Teste, 100, Centro", "types": ["street_address"], "geometry": {"location": {"lat": -29.7, "lng": -51.1}, "location_type": "ROOFTOP"}}]})
        self.send(log)

    def do_POST(self):
        req = json.loads(self.rfile.read(int(self.headers["content-length"])))
        if self.path.startswith("/directions/"):
            return self.send({"routes": [{"distanceMeters": 2000}]})
        entry = {"system": "\n".join(b["text"] for b in req["system"]), "messages": req["messages"], "ini": time.time()}
        content = script(req)
        entry["fim"] = time.time()
        log.append(entry)
        self.send({"id": f"msg_{next(ids)}", "type": "message", "role": "assistant", "model": req["model"], "content": content,
                   "stop_reason": "tool_use" if any(b["type"] == "tool_use" for b in content) else "end_turn", "stop_sequence": None,
                   "usage": {"input_tokens": 1000, "output_tokens": 100}})


ThreadingHTTPServer(("127.0.0.1", 3201), H).serve_forever()
