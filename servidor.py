"""Servidor local do Painel de Gerenciamento de riscos.

Entrega os arquivos do painel (como o `python -m http.server`) e tem três rotas extras:
  /api/noticias  ->  Google Notícias (RSS): manchetes de greve/paralisação de caminhoneiros.
  /api/diesel    ->  ANP, planilha semanal por estado: diesel S10 na bomba, estado do RJ.
  /api/saude     ->  o painel aberto NA TV manda (POST) o estado de cada fonte;
                     fica gravado em monitor/saude.json para o monitor de hora em hora ler.
  /api/transito  ->  a TV manda (POST) o resultado da TomTom; as telas da chefia leem (GET).
                     Assim só a TV gasta a cota da TomTom, por mais telas que estejam abertas.

Modo rede (para a chefia abrir do próprio computador):  python servidor.py --rede
  A página fica em http://NOME-DO-NOTEBOOK:8765/ para quem está na rede da empresa.
  Quem chega pela rede só VÊ o painel: não grava saúde nem trânsito, e não enxerga a pasta
  monitor/, o servidor.py nem os .bat/.md. A TV é sempre o navegador do próprio notebook.
O navegador não consegue ler o RSS do Google nem a planilha da ANP direto (bloqueio de
CORS e arquivo de 12 MB), por isso o servidor busca por ele. Só esses dois endereços são
consultados: não é um proxy aberto.

Uso:  python servidor.py          (só neste computador: http://127.0.0.1:8765/)
      python servidor.py --rede   (também na rede da empresa)
"""
import json
import sys
import threading
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORTA = 8765
PASTA = Path(__file__).resolve().parent

# Busca fixa: greve/paralisação + caminhoneiros ou as principais entidades do setor.
BUSCA = ('(greve OR paralisação OR paralisacao) (caminhoneiros OR "transportadores autônomos" '
         'OR CNTA OR Abrava OR CNTTL OR "Sindicato dos caminhoneiros") when:14d')
URL = ("https://news.google.com/rss/search?q=" + urllib.parse.quote(BUSCA)
       + "&hl=pt-BR&gl=BR&ceid=BR:pt-419")
CACHE_SEG = 30 * 60  # 30 min: notícia não muda a cada minuto e poupa o Google
_cache = {"quando": 0, "dados": None}


def buscar_noticias():
    if _cache["dados"] and time.time() - _cache["quando"] < CACHE_SEG:
        return _cache["dados"]
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (painel-mercado-offshore)"})
    with urllib.request.urlopen(req, timeout=20) as r:
        raiz = ET.fromstring(r.read())
    itens = []
    for it in raiz.iter("item"):
        try:
            data = parsedate_to_datetime(it.findtext("pubDate")).isoformat()
        except Exception:
            data = None
        titulo = it.findtext("title") or ""
        fonte = it.findtext("source") or ""
        # O Google acrescenta " - Fonte" no fim do título.
        if fonte and titulo.endswith(" - " + fonte):
            titulo = titulo[: -len(" - " + fonte)]
        itens.append({"titulo": titulo, "fonte": fonte, "link": it.findtext("link"), "data": data})
    itens.sort(key=lambda x: x["data"] or "", reverse=True)
    dados = {"atualizado": time.strftime("%Y-%m-%dT%H:%M:%S"), "busca": BUSCA, "itens": itens}
    _cache.update(quando=time.time(), dados=dados)
    return dados


# ---------------- Diesel S10, estado do RJ (ANP) ----------------
# Planilha "Preços semanais por estado, desde 2013" do Levantamento de Preços da ANP.
# A ANP publica uma vez por semana e o site não informa a data de modificação:
# o servidor baixa de novo a cada 6 h. Ler a planilha leva ~15 s; o resultado fica em disco.
# Em 30/11/2026 a ANP mudou a pasta de ".../precos/" para ".../arquivos-precos/" (o link antigo dá 404).
# Em 07/12/2026 a ANP voltou para ".../precos/" (".../arquivos-precos/" passou a dar 404; link conferido na página).
# Por isso (08/12/2026) a leitura tenta as duas pastas, nesta ordem, e usa a primeira que responder.
# Se as duas derem 404: abrir a página "Série histórica do levantamento de preços" da ANP, copiar o link
# "Estados" e acrescentá-lo a ANP_URLS.
_ANP_ARQ = "precos-revenda-e-de-distribuicao-combustiveis/shlp/semanal/semanal-estados-desde-2013.xlsx"
_ANP_BASE = "https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/"
ANP_URLS = [_ANP_BASE + "precos/" + _ANP_ARQ, _ANP_BASE + "arquivos-precos/" + _ANP_ARQ]
ANP_URL = ANP_URLS[0]  # nome antigo, mantido para quem ainda o importa
ANP_ESTADO, ANP_PRODUTO = "RIO DE JANEIRO", "OLEO DIESEL S10"
DIESEL_SEG = 6 * 3600
MONITOR = PASTA / "monitor"
DIESEL_CACHE = MONITOR / "diesel-cache.json"
_trava_diesel = threading.Lock()


def _ler_anp():
    import io
    import openpyxl  # pip install openpyxl
    erros, conteudo, url_ok = [], None, None
    for url in ANP_URLS:  # a ANP já trocou a pasta da planilha duas vezes; tenta cada endereço conhecido
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (painel-mercado-offshore)"})
            with urllib.request.urlopen(req, timeout=120) as r:
                conteudo, url_ok = r.read(), url
            break
        except Exception as e:
            erros.append(f"{url} -> {e}")
    if conteudo is None:
        raise RuntimeError("ANP: nenhum endereço da planilha respondeu: " + " | ".join(erros))
    wb = openpyxl.load_workbook(io.BytesIO(conteudo), read_only=True)
    ws = wb.worksheets[0]
    cab, serie = None, []
    for linha in ws.iter_rows(values_only=True):
        if cab is None:
            if linha and "ESTADO" in [str(c).strip().upper() for c in linha if c]:
                cab = {str(c).strip().upper(): i for i, c in enumerate(linha) if c}
            continue
        if linha[cab["ESTADO"]] == ANP_ESTADO and linha[cab["PRODUTO"]] == ANP_PRODUTO:
            preco = linha[cab["PREÇO MÉDIO REVENDA"]] if "PREÇO MÉDIO REVENDA" in cab else linha[7]
            serie.append({
                "inicio": linha[cab["DATA INICIAL"]].strftime("%Y-%m-%d"),
                "fim": linha[cab["DATA FINAL"]].strftime("%Y-%m-%d"),
                "preco": float(preco),
                "postos": linha[5],
                "min": linha[9], "max": linha[10],
            })
    wb.close()
    if cab is None or not serie:
        raise ValueError("planilha da ANP mudou de formato: cabeçalho ou linhas do RJ não encontrados")
    serie.sort(key=lambda x: x["fim"])
    return {"fonte": "ANP — Levantamento de Preços, semanal por estado", "url": url_ok,
            "estado": ANP_ESTADO, "produto": ANP_PRODUTO, "buscado": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "quando": time.time(), "serie": serie[-60:]}


def buscar_diesel():
    with _trava_diesel:  # uma leitura por vez, mesmo com várias telas pedindo
        dados = None
        if DIESEL_CACHE.exists():
            dados = json.loads(DIESEL_CACHE.read_text(encoding="utf-8"))
            if time.time() - dados.get("quando", 0) < DIESEL_SEG:
                return dados
        try:
            novo = _ler_anp()
        except Exception:
            if dados:  # ANP fora do ar: devolve o último lido e avisa
                dados["aviso"] = "ANP fora do ar na última tentativa; mostrando a última leitura"
                return dados
            raise
        MONITOR.mkdir(exist_ok=True)
        DIESEL_CACHE.write_text(json.dumps(novo, ensure_ascii=False), encoding="utf-8")
        return novo


_transito = {"dados": None}
BLOQUEADO_REDE = (".py", ".bat", ".md", ".log", ".json")


class Painel(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(PASTA), **k)

    def local(self):
        """True quando o pedido vem do próprio computador (a TV)."""
        return self.client_address[0] in ("127.0.0.1", "::1")

    def _json(self, fn):
        try:
            corpo, status = json.dumps(fn(), ensure_ascii=False).encode("utf-8"), 200
        except Exception as e:  # sem internet, fonte fora do ar etc.
            corpo, status = json.dumps({"erro": str(e)}, ensure_ascii=False).encode("utf-8"), 502
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        rota = self.path.split("?")[0]
        if rota == "/api/noticias":
            return self._json(buscar_noticias)
        if rota == "/api/diesel":
            return self._json(buscar_diesel)
        if rota == "/api/transito":
            return self._json(lambda: _transito["dados"] or {"estado": {}, "quando": 0})
        if not self.local() and (rota.startswith("/monitor") or rota.lower().endswith(BLOQUEADO_REDE)):
            self.send_error(404)
            return
        super().do_GET()

    def do_POST(self):
        # Só aceita gravação vinda do próprio computador (a TV); telas da rede só leem.
        rota = self.path.split("?")[0]
        if rota not in ("/api/saude", "/api/transito"):
            self.send_error(404)
            return
        if not self.local():
            self.send_error(403)
            return
        n = int(self.headers.get("Content-Length") or 0)
        if n > 2_000_000:
            self.send_error(413)
            return
        try:
            dados = json.loads(self.rfile.read(n) or b"{}")
            if rota == "/api/transito":
                _transito["dados"] = dados
                return self._json(lambda: {"ok": True})
            dados["recebido"] = time.strftime("%Y-%m-%dT%H:%M:%S")
            MONITOR.mkdir(exist_ok=True)
            (MONITOR / "saude.json").write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")
            self._json(lambda: {"ok": True})
        except Exception as e:
            self.send_error(400, str(e))

    def end_headers(self):
        # O navegador sempre confere se o painel mudou (evita ficar preso numa versão velha).
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *a):  # silencioso
        pass


if __name__ == "__main__":
    rede = "--rede" in sys.argv
    import socket
    print(f"Painel em http://127.0.0.1:{PORTA}/  (Ctrl+C para parar)")
    if rede:
        print(f"Na rede da empresa: http://{socket.gethostname()}:{PORTA}/")
    ThreadingHTTPServer(("0.0.0.0" if rede else "127.0.0.1", PORTA), Painel).serve_forever()
