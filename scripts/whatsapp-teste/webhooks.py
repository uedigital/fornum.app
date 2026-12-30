#!/usr/bin/env python3
"""Dispara webhooks assinados como os da Meta.

Uso: META_APP_SECRET=segredo-de-teste python3 webhooks.py http://localhost:3100 mensagem 5551991234567 "Oi"
Tipos: mensagem <wa_id> <texto> | eco <wa_id> <texto> | status <wamid> <sent|delivered|read|failed> | modelo <nome> <EVENTO>"""
import hashlib, hmac, itertools, json, os, sys, time, urllib.error, urllib.request

WABA, PNID, NUMBER = "100000000000001", "200000000000002", "555130000000"
_n = itertools.count(1)


def wamid():
    return f"wamid.TESTE{time.time_ns()}{next(_n)}"


def payload(field, value):
    if field not in ("message_template_status_update", "account_update"):
        value = {"messaging_product": "whatsapp", "metadata": {"display_phone_number": NUMBER, "phone_number_id": PNID}, **value}
    return {"object": "whatsapp_business_account", "entry": [{"id": WABA, "changes": [{"field": field, "value": value}]}]}


def message(wa_id, text, name="Perfil de teste", at=None, mid=None):
    return payload("messages", {"contacts": [{"wa_id": wa_id, "profile": {"name": name}}],
                                "messages": [{"from": wa_id, "id": mid or wamid(), "timestamp": str(int(at or time.time())), "type": "text", "text": {"body": text}}]})


def echo(wa_id, text):
    return payload("smb_message_echoes", {"message_echoes": [{"from": NUMBER, "to": wa_id, "id": wamid(), "timestamp": str(int(time.time())), "type": "text", "text": {"body": text}}]})


def status(mid, st, code=None):
    s = {"id": mid, "status": st, "timestamp": str(int(time.time())), "recipient_id": "55"}
    if code:
        s["errors"] = [{"code": code, "title": "Falhou", "error_data": {"details": "Número sem WhatsApp"}}]
    return payload("messages", {"statuses": [s]})


def template(name, event):
    return payload("message_template_status_update", {"event": event, "message_template_name": name, "message_template_language": "pt_BR", "reason": "NONE"})


def post(base, data, secret=None, signature=None):
    body = json.dumps(data).encode()
    sig = signature or "sha256=" + hmac.new((secret or os.environ.get("META_APP_SECRET", "segredo-de-teste")).encode(), body, hashlib.sha256).hexdigest()
    req = urllib.request.Request(base + "/api/whatsapp/webhook", body, {"Content-Type": "application/json", "X-Hub-Signature-256": sig})
    try:
        return urllib.request.urlopen(req, timeout=20).status
    except urllib.error.HTTPError as e:
        return e.code


if __name__ == "__main__":
    base, kind, *args = sys.argv[1:]
    make = {"mensagem": message, "eco": echo, "status": status, "modelo": template}[kind]
    print(post(base, make(*args)))
