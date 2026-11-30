/* Painel de Gerenciamento de riscos — Fase 1
   Mercado (câmbio, PTAX, Brent, diesel) + mapa das rotas + viagens do Painel PSS.
   Somente LEITURA no Supabase: nenhum insert/update/delete existe neste arquivo. */
(() => {
const C = window.CONFIG, $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const nf = (v, d = 2) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const TZ = "America/Sao_Paulo";
const hhmm = (d) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const ddmm = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const H = 3600e3;
const horasMin = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m} min`);
const tempo = (ms) => (ms >= 48 * H ? `${Math.round(ms / (24 * H))} dias` : `${Math.round(ms / H)} h`);

/* ---------------- saúde das fontes ----------------
   Cada fonte registra aqui o último sucesso e o último erro. O alertas.js mostra o card
   "Fonte fora do ar" e o servidor.py recebe uma cópia (/api/saude) para o monitor de hora em hora. */
const SAUDE = (window.SAUDE = {});
window.FONTE = (id, nome, maxMin, ok, msg) => {
  const f = (SAUDE[id] ||= { nome, maxMin, ok: null, erro: null, msg: "" });
  f.nome = nome; f.maxMin = maxMin;
  if (ok) { f.ok = Date.now(); f.erro = null; f.msg = ""; } else { f.erro = Date.now(); f.msg = String(msg || "sem resposta"); }
  dispatchEvent(new Event("saude"));
};

/* ---------------- relógio ---------------- */
function relogio() {
  const n = new Date();
  $("#hora").textContent = hhmm(n);
  $("#data").textContent = n.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: TZ });
}
relogio(); setInterval(relogio, 15e3);

/* ---------------- mercado ---------------- */
function card(id, val, det) { const c = $(id); c.querySelector(".val").innerHTML = val; c.querySelector(".det").innerHTML = det; }
const seta = (p) => (p > 0 ? `<b class="up">▲ ${nf(p)}%</b>` : p < 0 ? `<b class="dn">▼ ${nf(Math.abs(p))}%</b>` : `${nf(0)}%`);

async function cambio() {
  const F = (ok, m) => window.FONTE("cambio", "Câmbio (AwesomeAPI)", C.atualizar.cambio * 3, ok, m);
  try {
    const j = await fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL").then((r) => r.json());
    for (const [k, id] of [["USDBRL", "#c-usd"], ["EURBRL", "#c-eur"]]) {
      const q = j[k], t = new Date(+q.timestamp * 1000);
      card(id, `R$ ${nf(q.bid, 4)}`, `${seta(+q.pctChange)} no dia · mín ${nf(q.low, 4)} · máx ${nf(q.high, 4)}<br>AwesomeAPI · ${ddmm(t)} ${hhmm(t)}`);
    }
    F(true);
  } catch (e) { F(false, e.message); }
}
async function ptax() {
  // Procura a PTAX mais recente nos últimos 7 dias (fim de semana e feriado não têm boletim).
  try {
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.now() - i * 864e5);
      const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "2-digit", day: "2-digit", year: "numeric" }).format(d).replace(/\//g, "-");
      const u = `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarDia(dataCotacao=@d)?@d='${p}'&$format=json`;
      const v = (await fetch(u).then((r) => r.json())).value;
      if (v && v.length) {
        const q = v[v.length - 1], t = new Date(q.dataHoraCotacao.replace(" ", "T") + "-03:00");
        card("#c-ptax", `R$ ${nf(q.cotacaoVenda, 4)}`, `venda · compra ${nf(q.cotacaoCompra, 4)}<br>Banco Central · boletim ${ddmm(t)} ${hhmm(t)}`);
        window.FONTE("ptax", "PTAX (Banco Central)", C.atualizar.ptax * 3, true);
        return;
      }
    }
    throw new Error("nenhum boletim nos últimos 7 dias");
  } catch (e) { window.FONTE("ptax", "PTAX (Banco Central)", C.atualizar.ptax * 3, false, e.message); }
}
async function brent() {
  if (!C.eiaApiKey) {
    card("#c-brent", "—", `<span class="cfg">Falta a chave gratuita da EIA.</span><br>Cadastro em eia.gov/opendata → colar em config.js`);
    return;
  }
  try {
    const u = `https://api.eia.gov/v2/petroleum/pri/spt/data/?api_key=${encodeURIComponent(C.eiaApiKey)}&frequency=daily&data[0]=value&facets[series][]=RBRTE&sort[0][column]=period&sort[0][direction]=desc&length=2`;
    const d = (await fetch(u).then((r) => r.json())).response.data;
    const [a, b] = d, p = b ? ((a.value - b.value) / b.value) * 100 : 0;
    card("#c-brent", `US$ ${nf(a.value)}`, `${seta(p)} vs ${b ? b.period.split("-").reverse().join("/") : "—"}<br>EIA · Dated Brent (spot) · ${a.period.split("-").reverse().join("/")}`);
    window.FONTE("brent", "Brent (EIA)", C.atualizar.brent * 3, true);
  } catch (e) { window.FONTE("brent", "Brent (EIA)", C.atualizar.brent * 3, false, e.message); }
}
/* Diesel S10 na bomba, estado do RJ: planilha semanal da ANP, lida pelo servidor.py (/api/diesel).
   A ANP publica uma vez por semana; o painel pergunta de hora em hora. */
const dbr = (iso) => iso.split("-").reverse().join("/");
function addDias(iso, n) { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
async function diesel() {
  const F = (ok, m) => window.FONTE("diesel", "Diesel RJ (ANP)", 9 * 24 * 60, ok, m);
  let j;
  try {
    const r = await fetch(window.FONTE_DADOS("diesel"));
    j = await r.json();
    if (!r.ok || j.erro) throw new Error(j.erro || r.status);
  } catch (e) { F(false, e.message); return; }
  const sr = j.serie, ult = sr.at(-1), ant = sr.at(-2), ano = sr.find((x) => x.fim >= addDias(ult.fim, -365));
  // Semana mais velha que 9 dias = a ANP não publicou a última semana (ou o servidor não conseguiu baixar).
  if (Date.now() - new Date(ult.fim + "T23:59:00-03:00") > 9 * 864e5) F(false, `última semana publicada pela ANP termina em ${dbr(ult.fim)}`);
  else if (j.aviso) F(false, j.aviso); else F(true);
  window.DIESEL = {
    fonte: "ANP — semanal por estado (RJ)", url: j.url, postos: ult.postos,
    semana: `${dbr(ult.inicio).slice(0, 5)} a ${dbr(ult.fim)}`,
    varSemanal: ant ? ((ult.preco - ant.preco) / ant.preco) * 100 : 0,
    var12m: ano ? ((ult.preco - ano.preco) / ano.preco) * 100 : null,
    serie: sr.slice(-8).map((x) => [dbr(x.fim), x.preco]),
  };
  const D = window.DIESEL, s = D.serie;
  card("#c-diesel", `R$ ${nf(ult.preco)}<small style="font-size:.45em"> /L</small>`, `${seta(D.varSemanal)} na semana${D.var12m != null ? ` · ${D.var12m > 0 ? "+" : ""}${nf(D.var12m)}% em 12 meses` : ""}<br>ANP · RJ · ${D.semana} · ${D.postos} postos`);
  dispatchEvent(new Event("diesel"));
  const vs = s.map((x) => x[1]), mn = Math.min(...vs), mx = Math.max(...vs), r = mx - mn || 1;
  const pts = vs.map((v, i) => `${(i / (vs.length - 1)) * 100},${26 - ((v - mn) / r) * 22}`).join(" ");
  $("#c-diesel .spark").innerHTML = `<polyline points="${pts}" fill="none" stroke="#3fb6dc" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
}
cambio(); ptax(); brent(); diesel();
setInterval(diesel, 60 * 60e3);
setInterval(cambio, C.atualizar.cambio * 60e3);
setInterval(ptax, C.atualizar.ptax * 60e3);
setInterval(brent, C.atualizar.brent * 60e3);

/* ---------------- mapa ---------------- */
const P = window.PONTOS, R = window.ROTAS;
// Destinos fora do mapa (Belém, Itajaí): viagem de dias, ficam numa caixa no canto e fora da consulta de trânsito.
const longe = (k) => !!(P[k.split("-").pop()] || {}).longe;
window.LONGE = longe;
const mapa = L.map("mapa", { zoomControl: false, attributionControl: true });
// Mapa base do OpenStreetMap: gratuito e sem chave (o CARTO passou a exigir chave).
// O tom escuro vem de um filtro CSS (.leaflet-tile-pane), não do servidor.
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 18,
  attribution: "© OpenStreetMap · rotas OSRM",
}).addTo(mapa);
const camadaRotas = L.layerGroup().addTo(mapa);
window.MAPA = mapa; // alertas.js desenha a área dos avisos de clima
for (const [k, p] of Object.entries(P)) {
  if (p.longe) continue;
  L.circleMarker([p.lat, p.lon], { radius: p.tipo === "origem" ? 8 : 7, color: "#fff", weight: 2, fillColor: p.tipo === "origem" ? "#00a3d9" : "#f2b234", fillOpacity: 1 })
    .bindTooltip(p.nome, { permanent: true, direction: k === "fundao" ? "left" : "right", className: "rotulo", offset: [k === "fundao" ? -8 : 8, 0] })
    .addTo(mapa);
}
const enquadrar = () => mapa.fitBounds(L.latLngBounds(Object.entries(P).filter(([, p]) => !p.longe).map(([, p]) => [p.lat, p.lon])).pad(0.12));
enquadrar();
// A área do mapa muda de tamanho quando a faixa de alertas aparece ou some (não só quando a janela muda).
// Sem recalcular, o mapa fica com o tamanho antigo: parte sem desenho e fora de enquadramento.
let tMapa;
new ResizeObserver(() => { clearTimeout(tMapa); tMapa = setTimeout(() => { mapa.invalidateSize(); enquadrar(); }, 150); }).observe(document.getElementById("mapa"));

const COR = { ok: "#3fb6dc", at: "#f2b234", cr: "#ef5a4f", in: "#4b6c78" };
// Dica ao passar o mouse: segue o cursor, abre para cima, quebra linha e não passa da largura do mapa.
const DICA = { sticky: true, direction: "top", offset: [0, -12], className: "dica" };
function desenharRotas(porRota) {
  camadaRotas.clearLayers();
  for (const [k, r] of Object.entries(R)) {
    if (longe(k)) continue;
    const u = porRota[k];
    const cor = u ? COR[u.nivel] : COR.in;
    L.polyline(r.coords, { color: cor, weight: u ? 6 : 2.5, opacity: u ? 0.95 : 0.55, dashArray: u ? null : "6 6" })
      .bindTooltip(`<b>${P[k.split("-")[0]].nome} → ${P[k.split("-")[1]].nome}</b><br>${r.km} km · ~${nf(r.horas, 1)} h sem trânsito${u ? `<br>${u.n} ${u.n > 1 ? "viagens" : "viagem"}` : ""}`, DICA)
      .addTo(camadaRotas);
  }
  // Trechos com trânsito (TomTom) por cima das rotas ativas.
  const TR = (window.TRANSITO && window.TRANSITO.estado) || {};
  const corTrecho = { JAM: "#ef5a4f", ROAD_CLOSURE: "#b0001e", ROAD_WORK: "#f2b234", OTHER: "#f2b234" };
  for (const [k, e] of Object.entries(TR)) {
    if (!porRota[k] || longe(k)) continue;
    for (const t of e.trechos || []) {
      if (!t.coords || t.coords.length < 2) continue;
      L.polyline(t.coords, { color: corTrecho[t.cat] || corTrecho.OTHER, weight: 10, opacity: 0.95 })
        .bindTooltip(`<b>${esc(cap(window.TRANSITO.CAT[t.cat] || "ocorrência"))}${t.via ? " · " + esc(t.via) : ""}</b>` +
          `<br>${nf(t.km, 1)} km${t.atrasoMin ? ` · +${t.atrasoMin} min` : ""}` +
          `${t.motivo ? `<br>Motivo: ${esc(motivoTxt(t.motivo))}` : ""}`, DICA)
        .addTo(camadaRotas);
      // Ponto da ocorrência que causa o trânsito (acidente, quebra, obra...).
      if (t.motivo && t.motivo.ponto && t.motivo.cat !== 6)
        L.circleMarker(t.motivo.ponto, { radius: 9, color: "#fff", weight: 2, fillColor: "#b0001e", fillOpacity: 1 })
          .bindTooltip(`⚠ ${cap(t.motivo.tipo)}${t.motivo.onde ? " · " + t.motivo.onde : ""}`, { permanent: true, direction: "top", className: "rotulo" })
          .addTo(camadaRotas);
    }
  }
  const el = $("#belem"), blocos = [];
  for (const d of Object.keys(P).filter((k) => P[k].longe)) {
    const b = Object.keys(porRota).filter((k) => k.endsWith("-" + d));
    if (!b.length) continue;
    const n = b.map((k) => porRota[k].n).reduce((a, c) => a + c, 0);
    const cols = [...new Set(b.flatMap((k) => porRota[k].coletas))].sort((x, y) => x - y).map((t) => new Date(t)).map((d) => `${ddmm(d)} ${hhmm(d)}`);
    blocos.push(`<b>${esc(P[d].nome)}</b> · ${n} ${n > 1 ? "viagens programadas" : "viagem programada"}${cols.length ? ` · coleta ${cols.join(", ")}` : ""}<br><span class="mut">Destino fora do mapa · ${R[b[0]].km.toLocaleString("pt-BR")} km</span>`);
  }
  el.hidden = !blocos.length;
  $("#belem-txt").innerHTML = blocos.join("<hr style=\"border:0;border-top:1px solid #1d5266;margin:6px 0\">");
  // Trajeto no mini-mapa: toda rota para destino "longe" com trajeto ligado no config.js que tenha viagem programada agora.
  desenharMini(Object.keys(porRota).filter((k) => longe(k) && P[k.split("-")[1]].trajeto && R[k]).map((k) => [k, porRota[k]]));
}

/* Mini-mapa do trajeto para destino fora do mapa (Belém). Fica dentro da caixa do canto e só aparece com viagem programada. */
let mini, miniCamada;
function desenharMini(ativas) {
  const caixa = $("#belem-mini");
  caixa.hidden = !ativas.length;
  if (!ativas.length) return;
  if (!mini) {
    mini = L.map(caixa, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 8 }).addTo(mini);
    miniCamada = L.layerGroup().addTo(mini);
  }
  miniCamada.clearLayers();
  const pts = [];
  for (const [k, u] of ativas) {
    const r = R[k], [o, d] = k.split("-");
    L.polyline(r.coords, { color: COR[u.nivel] || COR.ok, weight: 4, opacity: 0.95 })
      .bindTooltip(`<b>${P[o].nome} → ${P[d].nome}</b><br>${r.km.toLocaleString("pt-BR")} km · ~${nf(r.horas, 1)} h sem trânsito<br>${u.n} ${u.n > 1 ? "viagens" : "viagem"}`, DICA)
      .addTo(miniCamada);
    for (const [pt, esq] of [[P[o], true], [P[d], false]])
      L.circleMarker([pt.lat, pt.lon], { radius: 5, color: "#fff", weight: 2, fillColor: pt === P[o] ? "#00a3d9" : "#f2b234", fillOpacity: 1 })
        .bindTooltip(pt.nome, { permanent: true, direction: esq ? "left" : "right", className: "rotulo", offset: [esq ? -6 : 6, 0] })
        .addTo(miniCamada);
    pts.push(...r.coords);
  }
  mini.invalidateSize();
  mini.fitBounds(L.latLngBounds(pts).pad(0.2));
}
desenharRotas({});

/* ---------------- viagens (Painel PSS) ---------------- */
function destinoDo(local) {
  const t = norm(local);
  if (!t) return { destino: null, confirmado: false, nota: "local em branco" };
  for (const r of window.LOCAIS) if (r.re.test(t)) return r;
  return { destino: null, confirmado: false, nota: "local sem rota cadastrada" };
}
const dt = (s) => (s ? new Date(s) : null); // datetime-local do Painel PSS = horário de Brasília
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const motivoTxt = (m) => (m.cat === 6 ? "volume de tráfego, sem acidente registrado" : `${m.tipo}${m.desc && m.desc.toLowerCase() !== m.tipo ? ` (${m.desc})` : ""}`);

function classificar(it, agora) {
  const origem = window.origemDo(it.boat), m = destinoDo(it.local);
  const coleta = dt(it.coleta), atrac = dt(it.conf || it.prev);
  const chave = m.destino && m.destino !== origem ? `${origem}-${m.destino}` : null;
  const rota = chave ? R[chave] : null;
  const v = { it, origem, m, coleta, atrac, chave, rota, avisos: [], nivel: "ok" };
  const add = (txt, cr) => { v.avisos.push({ txt, cr }); if (cr) v.nivel = "cr"; else if (v.nivel !== "cr") v.nivel = "at"; };

  if (!m.destino) add(`Local "${it.local || "em branco"}" sem rota: ${m.nota}.`);
  v.vencido = +it.stage === 3 && atrac && agora - atrac > C.horasParaAvisoCadastro * H;
  if (v.vencido)
    add(`Atracação era ${ddmm(atrac)} (há ${tempo(agora - atrac)}) e o Painel PSS ainda marca "Coleta realizada": se já foi entregue, concluir lá.`);
  // Checagens de prazo só valem antes da coleta: depois dela a janela já passou.
  if (+it.stage >= 3) {}
  else if (coleta && atrac && atrac < coleta) add(`Coleta (${ddmm(coleta)} ${hhmm(coleta)}) depois da atracação (${ddmm(atrac)} ${hhmm(atrac)}): conferir datas.`, true);
  else if (coleta && atrac && rota) {
    const janela = (atrac - coleta) / H;
    if (janela < rota.horas) add(`Prazo apertado: janela de ${nf(janela, 1)} h, rota de referência leva ~${nf(rota.horas, 1)} h sem trânsito.`, true);
  }
  // Trânsito agora (Fase 2): só quando a rota tem consulta recente.
  // Só para quem está na estrada ou coleta nas próximas horas: trânsito de agora não diz nada sobre depois de amanhã.
  const relevante = (+it.stage === 3 && !v.vencido) ||
    (coleta && coleta - agora <= C.transito.horasAntesColeta * H && coleta - agora >= -6 * H);
  const tr = relevante && chave && window.TRANSITO && window.TRANSITO.estado[chave];
  if (tr && Date.now() - tr.quando < 45 * 60e3) {
    v.tr = tr;
    const T = C.transito, CAT = window.TRANSITO.CAT;
    const fechada = tr.trechos.find((t) => t.cat === "ROAD_CLOSURE");
    if (fechada) add(`Via interditada${fechada.via ? " na " + fechada.via : ""}, a ${fechada.aKm} km da origem.`, true);
    // Ocorrência séria no caminho (acidente, veículo quebrado, via/faixa fechada, alagamento) vira aviso mesmo com atraso pequeno.
    const serios = tr.trechos.filter((t) => t.motivo && [1, 14, 8, 7, 11].includes(t.motivo.cat));
    for (const t of serios)
      add(`${cap(t.motivo.tipo)}${t.via ? " na " + t.via : ""}${t.motivo.onde ? ` (${t.motivo.onde})` : ""}, a ${t.aKm} km da origem: +${t.atrasoMin} min.`, t.motivo.cat !== 7);
    if (!serios.length && tr.atrasoMin >= T.atrasoAvisoMin) {
      const pior = [...tr.trechos].sort((a, b) => b.atrasoMin - a.atrasoMin)[0];
      add(`Trânsito: +${tr.atrasoMin} min na rota${pior ? ` (${CAT[pior.cat]}${pior.via ? " na " + pior.via : ""}, ${nf(pior.km, 1)} km${pior.motivo ? "; motivo: " + motivoTxt(pior.motivo) : ""})` : ""}.`);
    }
    // Antes da coleta: com o trânsito de agora, chega antes da atracação?
    if (+it.stage < 3 && coleta && atrac && atrac > coleta && +coleta + tr.minutos * 60e3 > +atrac)
      add(`Com o trânsito de agora (${horasMin(tr.minutos)}), saindo ${hhmm(coleta)} chega depois da atracação de ${hhmm(atrac)}.`, true);
  }
  if (!m.destino && v.nivel === "at") v.nivel = "sr";
  return v;
}

function ativo(it, agora) {
  if (+it.stage >= 4) return false;
  if (+it.stage === 3) return true; // coleta realizada: caminhão na estrada (ou cadastro não concluído)
  const ref = dt(it.coleta) || dt(it.prev);
  if (!ref) return false;
  return ref - agora >= -C.janela.horasAntes * H && ref - agora <= C.janela.horasDepois * H;
}

let ITENS = [];
function render() {
  const agora = new Date();
  const vs = ITENS.filter((i) => !/^ex\d/.test(String(i.id))).filter((i) => ativo(i, agora)).map((i) => classificar(i, agora))
    .sort((a, b) => (+b.it.stage === 3) - (+a.it.stage === 3) || (a.coleta || a.atrac || 0) - (b.coleta || b.atrac || 0));

  const porRota = {};
  for (const v of vs) if (v.chave) {
    const u = (porRota[v.chave] ||= { n: 0, nivel: "ok", coletas: [] });
    u.n++;
    if (v.coleta) u.coletas.push(+v.coleta);
    if (v.nivel === "cr" || (v.nivel === "at" && u.nivel === "ok")) u.nivel = v.nivel;
  }
  // Rotas que o módulo de trânsito deve consultar: caminhão na estrada (sem cadastro vencido)
  // ou coleta nas próximas horas. Belém fica de fora (viagem de dias: trânsito de agora não diz muito).
  const T = C.transito, ativas = new Set();
  for (const v of vs) {
    if (!v.chave || longe(v.chave) || v.vencido) continue;
    const naEstrada = +v.it.stage === 3;
    const perto = v.coleta && v.coleta - agora <= T.horasAntesColeta * H && v.coleta - agora >= -6 * H;
    if (naEstrada || perto) ativas.add(v.chave);
  }
  const antes = [...(window.ROTAS_ATIVAS || [])].sort().join();
  window.ROTAS_ATIVAS = ativas;
  if ([...ativas].sort().join() !== antes) dispatchEvent(new Event("rotas-ativas"));

  desenharRotas(porRota);

  $("#v-jan").textContent = `· na estrada + coletas até ${C.janela.horasDepois} h`;
  $("#lista").innerHTML = vs.length ? vs.map((v) => {
    const it = v.it, na = +it.stage === 3;
    const quando = na ? (v.vencido ? "Conferir cadastro" : "Na estrada") : v.coleta ? `Coleta ${ddmm(v.coleta)} ${hhmm(v.coleta)}` : "Sem data de coleta";
    const dest = v.m.destino ? P[v.m.destino].nome : `"${esc(it.local || "sem local")}"`;
    const rotaTxt = v.m.destino === v.origem ? "local" : v.rota ? `${v.rota.km} km · ~${nf(v.rota.horas, 1)} h` : "";
    const trTxt = v.tr ? `<div class="tr ${v.tr.atrasoMin >= C.transito.atrasoAvisoMin ? "at" : ""}">🚦 Agora: ${horasMin(v.tr.minutos)} de caminhão · ${v.tr.atrasoMin > 0 ? `+${v.tr.atrasoMin} min de trânsito` : "trânsito livre"} <span class="mut">(${hhmm(new Date(v.tr.quando))})</span>${(() => {
      const p = [...v.tr.trechos].filter((t) => t.motivo).sort((a, b) => b.atrasoMin - a.atrasoMin)[0];
      return p ? `<br><span class="mut">Motivo: ${esc(motivoTxt(p.motivo))}${p.via ? " · " + esc(p.via) : ""}</span>` : "";
    })()}</div>` : "";
    return `<div class="vg ${v.nivel}">
      <div class="l1"><span class="barco">${esc(it.boat)}</span><span class="st ${na ? "estrada" : ""}">${quando}</span></div>
      <div class="rota">${P[v.origem].nome} → ${dest}${v.m.destino && !v.m.confirmado ? ` <span class="q" title="${esc(v.m.nota)}">?</span>` : ""} <span class="mut">${rotaTxt}</span></div>
      <div class="hr">Atracação ${v.atrac ? `${ddmm(v.atrac)} ${hhmm(v.atrac)}${it.conf ? " (confirmada)" : " (prevista)"}` : "sem data"}${it.transp ? ` · ${esc(it.transp)}` : ""}</div>
      ${trTxt}
      ${v.avisos.map((a) => `<div class="av ${a.cr ? "cr" : ""}">⚠ ${esc(a.txt)}</div>`).join("")}
    </div>`;
  }).join("") : `<div class="vazio mut">Nenhuma viagem na estrada nem coleta nas próximas ${C.janela.horasDepois} h.</div>`;

  const av = vs.flatMap((v) => v.avisos.map((a) => ({ ...a, barco: v.it.boat })));
  ticker(av);
}
setInterval(render, 60e3);

/* ---------------- rolagem automática ----------------
   Na TV ninguém rola a tela. Se o conteúdo de uma coluna não couber (TV menor, faixa de alertas aberta),
   ela desce devagar até o fim, para alguns segundos e volta ao topo. Se couber, fica parada. */
function rolagem(el) {
  let fase = "topo", espera = Date.now() + 8000, pos = 0;
  setInterval(() => {
    const sobra = el.scrollHeight - el.clientHeight;
    if (sobra <= 4) { el.scrollTop = 0; pos = 0; fase = "topo"; return; }
    if (Date.now() < espera) return;
    if (fase === "topo") fase = "descendo";
    if (fase === "descendo") {
      pos = Math.min(sobra, pos + 0.6); el.scrollTop = pos;   // ~24 px por segundo
      if (pos >= sobra) { fase = "fim"; espera = Date.now() + 5000; }
    } else if (fase === "fim") { pos = 0; el.scrollTop = 0; fase = "topo"; espera = Date.now() + 10000; }
  }, 25);
}
rolagem($("#mercado"));
rolagem($("#lista"));

/* ---------------- ticker ---------------- */
let avisosSistema = [];
function aviso(t) { if (!avisosSistema.includes(t)) avisosSistema.push(t); }
function statusTransito() {
  const t = window.TRANSITO || {};
  if (t.status === "sem-chave") return "Trânsito em tempo real: falta a chave gratuita da TomTom (config.js).";
  if (t.status === "limite") return "Trânsito: limite diário de consultas desta tela atingido; volta amanhã.";
  if (t.status === "erro") return "Trânsito: TomTom não respondeu na última consulta; nova tentativa em 1 min.";
  return `Trânsito: TomTom, tempo de caminhão, a cada ${C.transito.intervaloMin} min nas rotas com viagem. Rota cinza: OSRM, sem trânsito.`;
}
addEventListener("transito", () => render());
addEventListener("diesel", () => ticker());
function ticker(av = []) {
  const D = window.DIESEL;
  const partes = [
    ...av.map((a) => `<span class="${a.cr ? "c" : "a"}">⚠ ${esc(a.barco)}: ${esc(a.txt)}</span>`),
    ...avisosSistema.map((t) => `<span class="a">${esc(t)}</span>`),
    D ? `<span>Diesel S10 na bomba, RJ: R$ ${nf(D.serie.at(-1)[1])}/L (${esc(D.fonte)}, semana ${esc(D.semana)})</span>` : "",
    `<span class="mut">${statusTransito()}</span>`,
  ];
  $("#tick").innerHTML = partes.join("");
}
ticker();

/* ---------------- Supabase: login e leitura ---------------- */
const sb = supabase.createClient(C.supabaseUrl, C.supabaseKey);
let canal = null;
// O selo só aparece quando algo não está certo (sem login, erro, tempo real caiu).
// Com tudo sincronizado ele fica escondido: a TV não mostra contagem de lançamentos.
const sync = (s, t) => { const e = $("#sync"); e.className = "pill " + s; e.textContent = t; e.hidden = s === "g"; };

async function carregar() {
  const { data, error } = await sb.from("lancamentos").select("id,dados");
  if (error) { sync("r", "⚠ erro ao ler lançamentos"); console.error(error); window.FONTE("pss", "Painel PSS (Supabase)", 15, false, error.message); return; }
  window.FONTE("pss", "Painel PSS (Supabase)", 15, true);
  ITENS = data.map((r) => r.dados);
  sync("g", `● ${ITENS.length} lançamentos · ${hhmm(new Date())}`);
  render();
}
async function entrar(sess) {
  $("#gate").style.display = "none";
  await carregar();
  if (canal) sb.removeChannel(canal);
  canal = sb.channel("painel-mercado-" + Date.now())
    .on("postgres_changes", { event: "*", schema: "public", table: "lancamentos" }, () => carregar())
    .subscribe((s) => {
      if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") { sync("y", "tempo real caiu · relendo a cada 5 min"); window.FONTE("pssRT", "Painel PSS — tempo real", 1e9, false, s); }
      if (s === "SUBSCRIBED") window.FONTE("pssRT", "Painel PSS — tempo real", 1e9, true);
    });
}
setInterval(() => sb.auth.getSession().then(({ data }) => data.session && carregar()), 5 * 60e3);

$("#login").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#l-msg").textContent = "";
  const { data, error } = await sb.auth.signInWithPassword({ email: $("#l-mail").value.trim(), password: $("#l-pass").value });
  if (error) { $("#l-msg").textContent = "Não foi possível entrar: " + error.message; return; }
  entrar(data.session);
});
sb.auth.getSession().then(({ data }) => {
  if (data.session) entrar(data.session);
  else { $("#gate").style.display = "flex"; sync("y", "aguardando login"); window.FONTE("pss", "Painel PSS (Supabase)", 15, false, "painel sem login"); }
});
})();
