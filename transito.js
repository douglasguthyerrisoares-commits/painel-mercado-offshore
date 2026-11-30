/* Painel de Gerenciamento de riscos — Fase 2: trânsito em tempo real (TomTom, plano gratuito)
   Uma consulta por rota ATIVA (com viagem na estrada ou coleta próxima) a cada N minutos.
   A mesma consulta traz: tempo com trânsito agora, atraso sobre o fluxo livre e os trechos
   congestionados/interditados ao longo do caminho (sectionType=traffic).
   Cache em localStorage: recarregar a página não gasta cota de novo. */
(() => {
const C = window.CONFIG, T = C.transito, P = window.PONTOS;
const CACHE = "transito-cache-v2", CONT = "transito-contador-v1"; // v2: resultados já com o motivo do trânsito
const ler = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const hojeBR = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

// A TV é o navegador do próprio notebook (127.0.0.1). As telas da chefia, abertas pela rede,
// não consultam a TomTom: leem o resultado que a TV mandou ao servidor.py (/api/transito).
// No site (GitHub Pages) cada tela consulta a TomTom por conta própria, com a trava de limiteDia por tela.
const TV = window.MODO !== "rede";
const estado = TV ? ler(CACHE, {}) : {};          // chave da rota -> resultado
window.TRANSITO = { estado, status: "", tv: TV };

function contador() {
  const c = ler(CONT, { dia: hojeBR(), n: 0 });
  if (c.dia !== hojeBR()) { c.dia = hojeBR(); c.n = 0; }
  return c;
}
function gastar() { const c = contador(); c.n++; localStorage.setItem(CONT, JSON.stringify(c)); return c.n; }

const CAT = { JAM: "congestionamento", ROAD_WORK: "obras", ROAD_CLOSURE: "via interditada", OTHER: "ocorrência" };

// Nome da via no início de um trecho: última instrução de navegação antes dele.
function via(instr, idx) {
  let v = null;
  for (const i of instr) { if (i.pointIndex <= idx) v = i; else break; }
  if (!v) return null;
  return (v.roadNumbers && v.roadNumbers[0]) || v.street || null;
}

function distKm(pts, a, b) {
  let d = 0;
  for (let i = a; i < b && i + 1 < pts.length; i++) {
    const [la1, lo1] = pts[i], [la2, lo2] = pts[i + 1];
    const x = (lo2 - lo1) * Math.cos(((la1 + la2) / 2) * Math.PI / 180), y = la2 - la1;
    d += Math.sqrt(x * x + y * y) * 111.32;
  }
  return d;
}

/* ---------- Motivo do trânsito: TomTom Traffic Incident Details ----------
   Só para trechos que atrasam a viagem (≥ motivoMinAtraso min), no máximo 3 por rota,
   numa caixa pequena em volta do trecho. Procura ocorrências que NÃO sejam a própria
   lentidão (acidente, veículo quebrado, obra, interdição...) a até ~600 m do trecho. */
const ICONE = { 0: "ocorrência", 1: "acidente", 2: "neblina", 3: "condição perigosa", 4: "chuva", 5: "pista com gelo",
  6: "lentidão", 7: "faixa interditada", 8: "via fechada", 9: "obras", 10: "vento forte", 11: "alagamento", 14: "veículo quebrado" };
const PRIORIDADE = [1, 14, 8, 7, 11, 9, 3, 4, 2, 10, 5, 0];
const CAMPOS = "{incidents{geometry{type,coordinates},properties{iconCategory,events{description},from,to,delay,roadNumbers,startTime}}}";

function pertoDoTrecho(geo, coords, maxKm = 0.6) {
  const pts = geo.type === "Point" ? [geo.coordinates] : geo.coordinates; // [lon, lat]
  for (const [lo, la] of pts) for (const [tla, tlo] of coords) {
    const x = (lo - tlo) * Math.cos(la * Math.PI / 180), y = la - tla;
    if (Math.sqrt(x * x + y * y) * 111.32 <= maxKm) return true;
  }
  return false;
}

async function motivos(trechos) {
  const alvo = trechos.filter((t) => t.atrasoMin >= T.motivoMinAtraso).sort((a, b) => b.atrasoMin - a.atrasoMin).slice(0, 3);
  for (const t of alvo) {
    const la = t.coords.map((c) => c[0]), lo = t.coords.map((c) => c[1]), pad = 0.01; // ~1 km
    const bbox = [Math.min(...lo) - pad, Math.min(...la) - pad, Math.max(...lo) + pad, Math.max(...la) + pad].map((v) => v.toFixed(5)).join(",");
    const u = `https://api.tomtom.com/traffic/services/5/incidentDetails?key=${encodeURIComponent(C.tomtomApiKey)}` +
      `&bbox=${bbox}&fields=${encodeURIComponent(CAMPOS)}&language=pt-PT&timeValidityFilter=present`;
    try {
      gastar();
      // Falha na consulta NÃO vira "sem acidente": o trecho fica sem motivo.
      const j = await fetch(u).then((r) => { if (!r.ok) throw new Error(`TomTom ocorrências ${r.status}`); return r.json(); });
      const achados = (j.incidents || []).filter((i) => i.properties.iconCategory !== 6 && pertoDoTrecho(i.geometry, t.coords))
        .sort((a, b) => PRIORIDADE.indexOf(a.properties.iconCategory) - PRIORIDADE.indexOf(b.properties.iconCategory));
      t.motivo = achados.length
        ? { tipo: ICONE[achados[0].properties.iconCategory] || "ocorrência", cat: achados[0].properties.iconCategory,
            desc: (achados[0].properties.events || []).map((e) => e.description).join(" / "),
            onde: achados[0].properties.from || null,
            ponto: (() => { const g = achados[0].geometry, c = g.type === "Point" ? g.coordinates : g.coordinates[0]; return [c[1], c[0]]; })() }
        : { tipo: "volume de tráfego", cat: 6, desc: "sem acidente ou bloqueio registrado" };
    } catch (e) { console.error(e); }
  }
}

async function consultar(chave) {
  const [o, d] = chave.split("-"), A = P[o], B = P[d];
  const u = `https://api.tomtom.com/routing/1/calculateRoute/${A.lat},${A.lon}:${B.lat},${B.lon}/json` +
    `?key=${encodeURIComponent(C.tomtomApiKey)}&traffic=true&sectionType=traffic&travelMode=${T.travelMode}` +
    `&computeTravelTimeFor=all&instructionsType=text&language=pt-BR&routeType=fastest`;
  gastar();
  const r = await fetch(u);
  if (!r.ok) throw new Error(`TomTom ${r.status}`);
  const j = await r.json(), rt = j.routes[0], s = rt.summary;
  const pts = rt.legs.flatMap((l) => l.points.map((p) => [+p.latitude.toFixed(5), +p.longitude.toFixed(5)]));
  const instr = (rt.guidance && rt.guidance.instructions) || [];
  const trechos = (rt.sections || []).filter((x) => x.sectionType === "TRAFFIC").map((x) => ({
    cat: x.simpleCategory || "OTHER",
    atrasoMin: Math.round((x.delayInSeconds || 0) / 60),
    km: +distKm(pts, x.startPointIndex, x.endPointIndex).toFixed(1),
    aKm: Math.round(distKm(pts, 0, x.startPointIndex)),
    via: via(instr, x.startPointIndex),
    vel: x.effectiveSpeedInKmh ?? null,
    causa: x.tec && x.tec.causes && x.tec.causes[0] ? x.tec.causes[0].mainCauseCode : null,
    coords: pts.slice(x.startPointIndex, x.endPointIndex + 1),
  }));
  await motivos(trechos);
  return {
    quando: Date.now(),
    km: Math.round(s.lengthInMeters / 1000),
    minutos: Math.round(s.travelTimeInSeconds / 60),
    semTransitoMin: s.noTrafficTravelTimeInSeconds != null ? Math.round(s.noTrafficTravelTimeInSeconds / 60) : null,
    atrasoMin: Math.round((s.trafficDelayInSeconds || 0) / 60),
    trechos,
  };
}

function horario() {
  const h = +new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" });
  return h >= T.horaInicio && h < T.horaFim;
}

let rodando = false;
async function ciclo() {
  if (rodando) return;
  if (!C.tomtomApiKey) { window.TRANSITO.status = "sem-chave"; dispatchEvent(new Event("transito")); return; }
  const ativas = [...(window.ROTAS_ATIVAS || [])];
  if (!ativas.length || !horario()) return;
  rodando = true;
  let mudou = false;
  try {
    for (const k of ativas) {
      const e = estado[k];
      if (e && Date.now() - e.quando < (T.intervaloMin - 1) * 60e3) continue; // ainda fresco
      const F = (ok, m) => window.FONTE && window.FONTE("tomtom", "Trânsito (TomTom)", 1e9, ok, m);
      if (contador().n >= T.limiteDia) { window.TRANSITO.status = "limite"; F(false, `limite de ${T.limiteDia} consultas/dia desta tela atingido; volta amanhã`); break; }
      try { estado[k] = await consultar(k); estado[k].erro = null; mudou = true; window.TRANSITO.status = "ok"; F(true); }
      catch (err) {
        console.error(err); window.TRANSITO.status = "erro";
        // 401/403 = chave recusada (vencida ou bloqueada): precisa gerar chave nova em my.tomtom.com.
        F(false, /TomTom 40[13]/.test(err.message) ? `chave TomTom recusada (${err.message}): gerar chave nova em my.tomtom.com/keys` : err.message);
      }
    }
    // Rotas que deixaram de ter viagem saem do cache.
    for (const k of Object.keys(estado)) if (!ativas.includes(k) && Date.now() - estado[k].quando > 6 * 3600e3) { delete estado[k]; mudou = true; }
    localStorage.setItem(CACHE, JSON.stringify(estado));
  } finally { rodando = false; }
  if (mudou) { dispatchEvent(new Event("transito")); publicar(); }
}

// TV: entrega o resultado ao servidor para as telas da chefia.
function publicar() {
  if (window.MODO !== "tv") return; // no site não existe servidor para guardar
  fetch("/api/transito", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ estado, quando: Date.now() }) }).catch(() => {});
}
// Tela da chefia: lê o que a TV publicou.
async function ler_tv() {
  const F = (ok, m) => window.FONTE && window.FONTE("tomtom", "Trânsito (lido da TV)", 10, ok, m);
  try {
    const j = await fetch("/api/transito").then((r) => r.json());
    for (const k of Object.keys(estado)) delete estado[k];
    Object.assign(estado, j.estado || {});
    window.TRANSITO.status = "ok";
    F(true);
    dispatchEvent(new Event("transito"));
  } catch (e) { F(false, "servidor da TV não respondeu"); }
}

window.TRANSITO.ciclo = ciclo;
window.TRANSITO.consultasHoje = () => contador().n;
window.TRANSITO.CAT = CAT;
window.TRANSITO.ICONE = ICONE;
if (TV) {
  addEventListener("rotas-ativas", () => ciclo());
  setInterval(ciclo, 60e3); // verifica a cada minuto; só consulta o que passou do intervalo
  setTimeout(publicar, 5e3); setInterval(publicar, 5 * 60e3); // servidor reiniciado recebe o cache de novo
} else {
  ler_tv(); setInterval(ler_tv, 2 * 60e3);
}
})();
