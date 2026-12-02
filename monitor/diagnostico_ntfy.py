"""Responde ao pedido "Diagnóstico" que Douglas manda no app ntfy (pedido dele, 02/12/2026).

Dois jeitos de rodar, que se completam:
  python monitor/diagnostico_ntfy.py              -> olha uma vez os últimos 30 min e responde o que estiver pendente
                                                     (usado pelo robô diagnostico.yml no GitHub, a cada 5 min)
  python monitor/diagnostico_ntfy.py --escutar    -> fica ligado escutando o canal e responde em ~1 min
                                                     (usado no computador de Douglas, ligado no logon)

O nome do canal vem da variável NTFY_TOPICO ou de --canal-arquivo <arquivo>. Ele não fica no código
porque o repositório é público.

Só LÊ e RESPONDE: nenhuma mensagem do ntfy manda o monitor alterar código ou consertar nada.
Para não responder duas vezes, cada resposta termina com "pedido <id>"; quem achar essa marca no canal pula.
"""
import json
import os
import subprocess
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
NTFY = "https://ntfy.sh"


def canal():
    if "--canal-arquivo" in sys.argv:
        return Path(sys.argv[sys.argv.index("--canal-arquivo") + 1]).read_text(encoding="utf-8-sig").strip()
    return os.environ.get("NTFY_TOPICO", "").strip()


def normal(t):
    t = unicodedata.normalize("NFD", (t or "").strip().lower())
    return "".join(c for c in t if unicodedata.category(c) != "Mn").strip(" .!?")


def e_pedido(m):
    return (m.get("event") == "message" and normal(m.get("message")) == "diagnostico"
            and not (m.get("title") or "").startswith("Painel"))


def mensagens(topico, desde="30m"):  # janela curta: pedido mais antigo que isso já perdeu o sentido
    with urllib.request.urlopen(f"{NTFY}/{topico}/json?poll=1&since={desde}", timeout=30) as r:
        return [json.loads(l) for l in r.read().decode("utf-8").splitlines() if l.strip()]


def ja_respondido(topico, mid):
    return any(f"pedido {mid}" in (m.get("message") or "") for m in mensagens(topico))


def publicar(topico, titulo, corpo, tags):
    # título e tags vão na URL (cabeçalho HTTP não aceita acento com segurança)
    q = urllib.parse.urlencode({"title": titulo, "tags": tags})
    req = urllib.request.Request(f"{NTFY}/{topico}?{q}", data=corpo.encode("utf-8"), method="POST")
    urllib.request.urlopen(req, timeout=30).read()


def responder(topico, pedidos):
    p = subprocess.run([sys.executable, str(AQUI / "monitor.py"), "--site"], capture_output=True,
                       text=True, encoding="utf-8", errors="replace", timeout=600)
    rel = (AQUI / "relatorio-ultimo.md").read_text(encoding="utf-8")
    quebras = [l.replace("**", "").lstrip("- ").strip() for l in rel.splitlines() if l.startswith("- **")]
    hora = datetime.now(timezone(timedelta(hours=-3))).strftime("%H:%M")  # Brasília (no GitHub o relógio é UTC)
    onde = "GitHub" if os.environ.get("GITHUB_ACTIONS") else "computador"
    marca = "\n\n(" + onde + " · " + ", ".join(f"pedido {m['id']}" for m in pedidos) + ")"
    if p.returncode == 0 and not quebras:
        publicar(topico, f"Painel: diagnóstico {hora} - tudo certo",
                 "Tudo certo: painel, robô (notícias e diesel), ANP, Painel PSS, Supabase e todas as fontes externas." + marca,
                 "white_check_mark")
    else:
        corpo = "\n".join(q[:200] for q in quebras[:6]) or "O monitor não rodou direito; a rodada de hora em hora vai olhar."
        publicar(topico, f"Painel: diagnóstico {hora} - {len(quebras)} quebra(s)", corpo + marca, "warning")
    print("respondido:", " ".join(m["id"] for m in pedidos), flush=True)


def uma_vez(topico):
    msgs = mensagens(topico)
    feitos = {m.get("message", "") for m in msgs}
    pend = [m for m in msgs if e_pedido(m) and not any(f"pedido {m['id']}" in t for t in feitos)]
    if pend:
        responder(topico, pend)
    else:
        print("sem pedido")


def escutar(topico):
    while True:
        try:
            uma_vez(topico)  # pega o que chegou enquanto estava desligado
            with urllib.request.urlopen(f"{NTFY}/{topico}/json", timeout=120) as r:  # ntfy manda "keepalive" a cada ~45 s
                for linha in r:
                    m = json.loads(linha)
                    if e_pedido(m):
                        time.sleep(2)
                        if not ja_respondido(topico, m["id"]):
                            responder(topico, [m])
        except Exception as e:  # sem rede, computador acordando etc.: espera e reconecta
            print("reconectando:", e, flush=True)
            time.sleep(30)


if __name__ == "__main__":
    t = canal()
    if not t:
        print("sem canal (NTFY_TOPICO)")
        sys.exit(0)
    escutar(t) if "--escutar" in sys.argv else uma_vez(t)
