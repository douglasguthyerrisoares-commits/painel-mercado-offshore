"""Robô do GitHub: atualiza os arquivos que o painel publicado lê.

Roda de hora em hora pelo GitHub Actions (.github/workflows/robo.yml) e grava:
  dados/noticias.json -> manchetes de greve/paralisação (Google Notícias, RSS), toda hora;
  dados/diesel.json   -> diesel S10 na bomba, estado do RJ (ANP, planilha semanal), no máximo a cada 6 h.
Usa a mesma leitura do servidor.py, para o painel local e o publicado mostrarem o mesmo número.
Se uma fonte falhar, o arquivo antigo fica como está e o painel acende "Fonte fora do ar" quando ele envelhecer.

Uso local:  python robo/atualizar.py
"""
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import servidor  # noqa: E402  (só as funções de leitura; não sobe servidor)

DADOS = RAIZ / "dados"
agora_utc = lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
falhas = []

# ---------- notícias (toda hora) ----------
try:
    n = servidor.buscar_noticias()
    n["atualizado"] = agora_utc()  # com fuso: o computador do GitHub roda em UTC
    (DADOS / "noticias.json").write_text(json.dumps(n, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"notícias: {len(n['itens'])} manchetes")
except Exception as e:
    falhas.append(f"notícias: {e}")

# ---------- diesel RJ (a ANP publica 1×/semana; ler a cada 6 h basta) ----------
arq = DADOS / "diesel.json"
antigo = json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else None
if antigo and time.time() - antigo.get("quando", 0) < 6 * 3600:
    print("diesel: lido há menos de 6 h, mantido")
else:
    try:
        d = servidor._ler_anp()
        d["buscado"] = agora_utc()
        arq.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
        u = d["serie"][-1]
        print(f"diesel: semana até {u['fim']} = R$ {u['preco']}")
    except Exception as e:
        falhas.append(f"diesel: {e}")

for f in falhas:
    print("FALHA", f)
# Não derruba a rodada: o que funcionou é gravado. A falha aparece no painel quando o dado envelhece.
