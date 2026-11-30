"""Monitor do Painel PSS e do Painel de Gerenciamento de riscos (roda de hora em hora).

Dois modos:
  python monitor/monitor.py           -> painel no servidor.py deste computador (notebook da TV)
  python monitor/monitor.py --site    -> painel publicado (GitHub Pages + robô do GitHub)

Confere, sem alterar nada:
  1. publicado: o site do painel abre e o robô do GitHub atualizou diesel e notícias há pouco;
     local: o servidor.py está de pé e o navegador da TV mandou a saúde das fontes há pouco;
  3. o site do Painel PSS responde e o Supabase (login e tabela lancamentos) responde;
  4. cada fonte externa responde direto daqui: AwesomeAPI, Banco Central, EIA, TomTom, INMET, Open-Meteo.

Saída: monitor/relatorio-ultimo.md (sempre) e uma linha em monitor/historico.log.
Código de saída 0 = tudo certo; 1 = tem quebra (o relatório diz o quê e o que fazer).
"""
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
PAINEL = AQUI.parent
SERVIDOR = "http://127.0.0.1:8765"
LOCAL = "--site" not in sys.argv  # padrão: servidor.py neste computador (notebook da TV)
SITE = "https://douglasguthyerrisoares-commits.github.io/painel-mercado-offshore/"
ACAO_ROBO = ("abrir o repositório painel-mercado-offshore no GitHub → aba Actions → \"Robô do painel\" → "
             "Enable workflow (o GitHub desliga o robô após 60 dias sem atividade); se ele estiver ligado, abrir a última rodada e ver o erro")
PSS_SITE = "https://douglasguthyerrisoares-commits.github.io/PainelPSS-CargaProgramada/"
SAUDE_MAX_MIN = 10  # o painel manda a saúde a cada 2 min

cfg = (PAINEL / "config.js").read_text(encoding="utf-8")
def chave(nome):
    m = re.search(nome + r'\s*:\s*"([^"]*)"', cfg)
    return m.group(1) if m else ""
SB_URL, SB_KEY = chave("supabaseUrl"), chave("supabaseKey")
EIA, TOMTOM = chave("eiaApiKey"), chave("tomtomApiKey")


def pegar(url, headers=None, timeout=40):
    # Falha de rede (sem código HTTP) tenta mais uma vez: evita alarme por soluço de conexão/certificado.
    st, corpo = _pegar(url, headers, timeout)
    if st is None:
        time.sleep(5)
        st, corpo = _pegar(url, headers, timeout)
    return st, corpo


def _pegar(url, headers=None, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (monitor-painel)", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except Exception as e:
        return None, str(e).encode()


problemas, ok = [], []
def checar(nome, cond, falha, acao=""):
    (ok if cond else problemas).append({"nome": nome, "falha": falha, "acao": acao})


# 1a. painel publicado (GitHub Pages + robô)
def idade_h(iso):
    t = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - t).total_seconds() / 3600

if not LOCAL:
    st, _ = pegar(SITE)
    checar("Site do Painel de Gerenciamento de riscos (GitHub Pages)", st == 200, f"respondeu {st}",
           "abrir o repositório no GitHub → Settings → Pages e ver se a publicação está ativa")
    st, corpo = pegar(SITE + "dados/noticias.json")
    try:
        h = idade_h(json.loads(corpo)["atualizado"])
        checar("Robô do GitHub — notícias", st == 200 and h <= 3, f"última atualização há {h:.1f} h", ACAO_ROBO)
    except Exception:
        checar("Robô do GitHub — notícias", False, f"arquivo de notícias não abriu ({st})", ACAO_ROBO)
    st, corpo = pegar(SITE + "dados/diesel.json")
    try:
        j = json.loads(corpo)
        h, ult = idade_h(j["buscado"]), j["serie"][-1]
        dias = (datetime.now() - datetime.fromisoformat(ult["fim"])).days
        checar("Robô do GitHub — diesel RJ", st == 200 and h <= 12, f"última leitura da ANP há {h:.1f} h", ACAO_ROBO)
        checar("Diesel RJ (ANP) — semana nova", dias <= 9, f"última semana da ANP termina em {ult['fim']} ({dias} dias)",
               "conferir se a ANP publicou a semana; se publicou, a planilha pode ter mudado de formato: pedir ajuste")
    except Exception:
        checar("Robô do GitHub — diesel RJ", False, f"arquivo do diesel não abriu ({st})", ACAO_ROBO)

# 1b. servidor.py (modo local)
st, _ = pegar(SERVIDOR + "/", timeout=10) if LOCAL else (None, b"")
if LOCAL:
    checar("Servidor do painel (servidor.py)", st == 200, f"não respondeu em {SERVIDOR} ({st})",
           "abrir o terminal na pasta painel-mercado-offshore e rodar: python servidor.py")
if LOCAL and st == 200:
    st, corpo = pegar(SERVIDOR + "/api/diesel", timeout=150)
    try:
        j = json.loads(corpo)
        ult = j["serie"][-1]
        idade = (datetime.now() - datetime.fromisoformat(ult["fim"])).days
        checar("Diesel RJ (ANP)", st == 200 and idade <= 9,
               f"última semana da ANP termina em {ult['fim']} ({idade} dias)" if st == 200 else j.get("erro", st),
               "se o painel estiver no GitHub: abrir o repositório → aba Actions → escolher o robô → clicar em Enable workflow (o GitHub desliga o robô após 60 dias sem atividade). Se o robô estiver ligado: conferir se a ANP publicou a semana; se a planilha mudou de formato, ajustar a leitura da ANP")
    except Exception:
        checar("Diesel RJ (ANP)", False, f"rota /api/diesel falhou ({st}): {corpo[:200]!r}", "ver o terminal do servidor.py")
    st, corpo = pegar(SERVIDOR + "/api/noticias", timeout=60)
    checar("Notícias de greve (Google Notícias)", st == 200, f"rota /api/noticias falhou ({st}): {corpo[:200]!r}",
           "se o painel estiver no GitHub: aba Actions → robô → Enable workflow; se o robô estiver ligado e repetir por horas, o Google mudou o RSS: pedir ajuste")

# 2. saúde enviada pelo navegador (só no modo local: no site cada tela mostra o próprio card cinza)
arq = AQUI / "saude.json"
if not LOCAL:
    pass
elif not arq.exists():
    checar("Painel aberto na tela", False, "nenhum navegador mandou a saúde ainda",
           f"abrir {SERVIDOR}/ no Chrome do notebook da TV e fazer login")
else:
    s = json.loads(arq.read_text(encoding="utf-8"))
    idade = (datetime.now() - datetime.fromisoformat(s["recebido"])).total_seconds() / 60
    checar("Painel aberto na tela", idade <= SAUDE_MAX_MIN,
           f"última notícia do navegador há {idade:.0f} min (notebook desligado, Chrome fechado, aba descartada ou sem rede)",
           "conferir o notebook da TV: Chrome aberto na aba do painel e sem suspensão")
    if idade <= SAUDE_MAX_MIN:
        for p in s.get("problemas", []):
            acao = "fazer login no painel com a conta do Painel PSS" if "sem login" in p["motivo"] else \
                   "gerar chave nova em my.tomtom.com/keys e colar em config.js (tomtomApiKey)" if "chave TomTom" in p["motivo"] else \
                   "o painel tenta sozinho; se passar de algumas horas, pedir ajuste"
            checar(f"Na tela: {p['nome']}", False, p["motivo"], acao)

# 3. Painel PSS e Supabase
st, corpo = pegar(PSS_SITE)
checar("Site do Painel PSS (GitHub Pages)", st == 200, f"respondeu {st}", "conferir o repositório no GitHub (Pages ativo?)")
st, _ = pegar(f"{SB_URL}/auth/v1/health", {"apikey": SB_KEY})
checar("Supabase — login", st == 200, f"respondeu {st}",
       "abrir supabase.com/dashboard: projeto pausado ou fora do ar? (projeto gratuito pausa após 7 dias sem uso)")
st, corpo = pegar(f"{SB_URL}/rest/v1/lancamentos?select=id&limit=1", {"apikey": SB_KEY, "Authorization": f"Bearer {SB_KEY}"})
checar("Supabase — tabela lancamentos", st == 200, f"respondeu {st}: {corpo[:150]!r}", "abrir o painel do Supabase e ver a tabela/RLS")

# 4. fontes externas, direto
st, _ = pegar("https://economia.awesomeapi.com.br/json/last/USD-BRL")
# No GitHub, a AwesomeAPI responde 429 (limite por IP: os servidores do GitHub são compartilhados).
# O serviço está no ar; a TV consulta do próprio IP. Então 429 rodando no GitHub não conta como quebra.
NO_GITHUB = bool(__import__("os").environ.get("GITHUB_ACTIONS"))
checar("Câmbio (AwesomeAPI)", st == 200 or (NO_GITHUB and st == 429), f"respondeu {st}")
st, _ = pegar("https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/Moedas?$top=1&$format=json")
checar("PTAX (Banco Central)", st == 200, f"respondeu {st}")
st, corpo = pegar(f"https://api.eia.gov/v2/petroleum/pri/spt/data/?api_key={EIA}&frequency=daily&data[0]=value&facets[series][]=RBRTE&length=1")
checar("Brent (EIA)", st == 200, f"respondeu {st}", "se for 403, a chave da EIA venceu: gerar outra em eia.gov/opendata")
# TomTom: 1 consulta leve por hora (24/dia, dentro da cota gratuita de 2.500).
st, corpo = pegar(f"https://api.tomtom.com/search/2/geocode/Niteroi.json?key={TOMTOM}&limit=1&countrySet=BR")
checar("Trânsito (TomTom)", st == 200, f"respondeu {st}: {corpo[:150]!r}",
       "chave recusada: entrar em my.tomtom.com/keys, gerar chave nova e colar em config.js (tomtomApiKey)" if st in (401, 403) else "")
st, _ = pegar("https://apiprevmet3.inmet.gov.br/avisos/ativos")
checar("Clima (INMET)", st == 200, f"respondeu {st}", "se repetir por horas, o INMET mudou o endereço: pedir ajuste no alertas.js")
st, _ = pegar("https://api.open-meteo.com/v1/forecast?latitude=-22.88&longitude=-43.12&current=wind_speed_10m")
checar("Vento e maré (Open-Meteo)", st == 200, f"respondeu {st}")

# ---------- relatório ----------
from datetime import timedelta
agora = datetime.now(timezone(timedelta(hours=-3))).strftime("%d/%m/%Y %H:%M")  # horário de Brasília (no GitHub o relógio é UTC)
linhas = [f"# Monitor dos painéis — {agora}", ""]
if problemas:
    linhas += [f"**{len(problemas)} quebra(s):**", ""]
    for p in problemas:
        linhas.append(f"- **{p['nome']}**: {p['falha']}" + (f"  \n  → {p['acao']}" if p["acao"] else ""))
else:
    linhas.append("Tudo certo.")
linhas += ["", "Funcionando: " + ", ".join(o["nome"] for o in ok)]
(AQUI / "relatorio-ultimo.md").write_text("\n".join(linhas) + "\n", encoding="utf-8")
with open(AQUI / "historico.log", "a", encoding="utf-8") as h:
    h.write(f"{agora} | " + ("OK" if not problemas else "QUEBRA: " + "; ".join(p["nome"] for p in problemas)) + "\n")
sys.stdout.reconfigure(encoding="utf-8")  # terminal do Windows não é UTF-8 por padrão
print("\n".join(linhas))
sys.exit(1 if problemas else 0)
