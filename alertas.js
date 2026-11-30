/* Painel de Gerenciamento de riscos — cards de alerta (26/11/2026; ajustes 30/11/2026)
   1. Gatilho do diesel contra a base ANTT: alta +4% amarelo, +8% vermelho; queda −4% e −8% em verde.
      Só aparece quando passa do limite.
   2. Alerta de clima (INMET) — só aparece quando a área do aviso cruza uma rota do mapa.
   3. Maré e vento (Open-Meteo) — card fixo.
   4. Notícias de greve de caminhoneiros (Google Notícias via servidor.py) — card fixo.
   5. Fonte fora do ar — aparece quando alguma fonte falha ou para de atualizar.
*/
(() => {
const C = window.CONFIG, $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const nf = (v, d = 2) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const TZ = "America/Sao_Paulo";
const hhmm = (d) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const ddmm = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
const FONTE = (...a) => window.FONTE && window.FONTE(...a);

/* ---------- janela de detalhe (abre ao clicar num card de alerta) ---------- */
function abrir(titulo, html, nivel) {
  const d = $("#det");
  d.className = nivel || "";
  d.querySelector("h3").textContent = titulo;
  d.querySelector(".corpo").innerHTML = html;
  d.showModal();
}
$("#det .fechar").onclick = () => $("#det").close();
$("#det").addEventListener("click", (e) => { if (e.target.id === "det") $("#det").close(); });

const slots = {}; // cards do cabeçalho: diesel, clima
function slot(id, html, nivel, piscar, onclick) {
  let el = slots[id];
  if (!html) { if (el) { el.remove(); delete slots[id]; } return; }
  if (!el) { el = slots[id] = document.createElement("button"); el.className = "alerta"; $("#alertas").appendChild(el); }
  el.className = `alerta ${nivel}${piscar ? " piscar" : ""}`;
  el.innerHTML = html;
  el.onclick = onclick;
}

/* =================== 1. GATILHO DO DIESEL ===================
   Regra de Douglas (30/11/2026): base = preço de referência da ANTT (config.js).
   Alta: +4% amarelo, +8% vermelho (contrato: a partir de +8% o transportador pode pedir ajuste).
   Queda: card verde, não é risco: cabe a nós abrir a negociação; −8% = revisar o custo de transporte. */
function diesel() {
  const G = C.gatilhoDiesel, D = window.DIESEL;
  if (!D) return slot("diesel", null); // ainda sem dado da ANP: o card "fonte fora do ar" avisa se demorar
  const atual = D.serie[D.serie.length - 1][1];
  const v = ((atual - G.base) / G.base) * 100, a = Math.abs(v), sobe = v > 0;
  if (a < G.amarelo) return slot("diesel", null);
  const forte = a >= G.vermelho;
  const nivel = sobe ? (forte ? "cr" : "at") : "vd";
  const titulo = `Diesel ${sobe ? "▲" : "▼"} ${nf(a, 1)}%`;
  const sub = sobe
    ? (forte ? "contrato: transportador pode pedir ajuste" : "alta sobre a base ANTT")
    : (forte ? "revisar custo de transporte" : "queda: preparar negociação");
  slot("diesel", `<b>${titulo}</b><span>${sub}</span>`, nivel, sobe || forte,
    () => abrir(`${titulo} sobre a base ANTT — o que muda no custo de transporte`, detalheDiesel(v, atual), nivel));
}

function detalheDiesel(v, atual) {
  const G = C.gatilhoDiesel, D = window.DIESEL, sobe = v > 0, a = Math.abs(v), forte = a >= G.vermelho;
  const efeito = (a * G.pesoNoFrete) / 100;
  const li = (t) => `<li>${t}</li>`;
  const impactos = sobe ? [
    forte
      ? `<b>Contrato:</b> passou de +${G.vermelho}%. O contrato prevê que, a partir daqui, o transportador pode <b>solicitar ajuste no custo do transporte</b>. Esperar o pedido e conferir o cálculo dele contra esta base.`
      : `<b>Contrato:</b> ainda abaixo dos +${G.vermelho}% em que o contrato permite ao transportador pedir ajuste. Faltam ${nf(G.vermelho - a, 1)} ponto(s) percentual(is), ou seja, diesel a <b>R$ ${nf(G.base * (1 + G.vermelho / 100))}/L</b>.`,
    `<b>Custo do frete:</b> o diesel pesa cerca de ${G.pesoNoFrete}% no custo do transporte rodoviário (NTC&amp;Logística). Uma alta de ${nf(a, 1)}% no diesel equivale a <b>~${nf(efeito, 1)}% a mais no custo do frete</b>, se nada mais mudar.`,
    a > G.gatilhoLegal
      ? `<b>Piso mínimo da ANTT:</b> passou de ${G.gatilhoLegal}%, o limite em que a Lei 13.703/2018 manda a ANTT revisar o piso fora de época. Esperar <b>tabela nova de piso, para cima</b>.`
      : `<b>Piso mínimo da ANTT:</b> ainda abaixo dos ${G.gatilhoLegal}% que obrigam a ANTT a revisar o piso fora de época. Se continuar subindo, vem tabela nova.`,
    `<b>Rotas longas pesam mais:</b> CPVV (~500 km) e Belém (~3.300 km) têm mais diesel por viagem que os trechos locais em Niterói.`,
    `<b>Orçamento:</b> custo de frete previsto pode ficar abaixo do realizado nos próximos meses.`,
  ] : [
    `<b>Não é risco:</b> é uma queda. Cabe a nós <b>retornar com a primeira negociação</b> com as transportadoras; a queda raramente chega sozinha ao preço do frete.`,
    forte
      ? `<b>Revisar o custo de transporte:</b> passou de −${G.vermelho}%. Se o custo foi ajustado quando o diesel subiu ${G.vermelho}%, agora é a hora de revisar esse ajuste.`
      : `<b>Revisão do custo:</b> a revisão do custo de transporte entra em −${G.vermelho}%, com o diesel a <b>R$ ${nf(G.base * (1 - G.vermelho / 100))}/L</b>.`,
    `<b>Custo do frete:</b> com o diesel pesando ~${G.pesoNoFrete}% no custo (NTC&amp;Logística), uma queda de ${nf(a, 1)}% abre espaço para <b>~${nf(efeito, 1)}% a menos no custo do frete</b>.`,
    a > G.gatilhoLegal
      ? `<b>Piso mínimo da ANTT:</b> passou de ${G.gatilhoLegal}% para baixo: pela Lei 13.703/2018 a ANTT deve revisar o piso fora de época. Esperar <b>tabela nova de piso, para baixo</b>.`
      : `<b>Piso mínimo da ANTT:</b> ainda dentro dos ${G.gatilhoLegal}%; sem revisão extraordinária por enquanto.`,
    `<b>Spot:</b> comparar as próximas cotações com as anteriores: quem não repassar a queda fica mais caro que o mercado.`,
  ];
  return `
    <div class="num"><b>R$ ${nf(atual)}/L</b> na bomba (RJ) contra <b>R$ ${nf(G.base)}/L</b> da base ANTT: <b class="${sobe ? "up" : "dn"}">${sobe ? "+" : "−"}${nf(a, 1)}%</b></div>
    <ul>${impactos.map(li).join("")}</ul>
    <p class="mut">Agora: ${esc(D.fonte)}, semana ${esc(D.semana)}, ${esc(D.postos)} postos (a ANP publica uma vez por semana). Base: ${esc(G.baseFonte)} — base a confirmar no Diário Oficial.
    Alta: amarelo a partir de +${G.amarelo}%, vermelho a partir de +${G.vermelho}%. Queda: verde a partir de −${G.amarelo}%, piscando a partir de −${G.vermelho}%. O gatilho legal de ${G.gatilhoLegal}% e o peso de ${G.pesoNoFrete}% vêm de fontes secundárias (Migalhas e NTC&amp;Logística).</p>`;
}

/* =================== 2. ALERTA DE CLIMA (INMET) =================== */
const SEV = { "Perigo Potencial": { nivel: "at", ordem: 1 }, "Perigo": { nivel: "lj", ordem: 2 }, "Grande Perigo": { nivel: "cr", ordem: 3 } };
function dentro([lat, lon], aneis) { // ray casting; anel em [lon, lat]
  let ok = false;
  for (const anel of aneis) for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i], [xj, yj] = anel[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}
function poligonos(p) {
  try { const g = typeof p === "string" ? JSON.parse(p) : p;
    return g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  } catch { return []; }
}
let camadaClima = null;
async function clima() {
  let avisos = [];
  try {
    const j = await fetch("https://apiprevmet3.inmet.gov.br/avisos/ativos").then((r) => { if (!r.ok) throw new Error(`INMET ${r.status}`); return r.json(); });
    const ate = Date.now() + 24 * 3600e3;
    const vistos = new Set(); // o mesmo aviso pode vir em "hoje" e em "futuro"
    avisos = [...(j.hoje || []), ...(j.futuro || [])]
      .filter((a) => new Date(a.inicio.replace(" ", "T") + "-03:00") <= ate)
      .filter((a) => { const k = `${a.id_aviso}-${a.id_sequencia}`; if (vistos.has(k)) return false; vistos.add(k); return true; });
    FONTE("inmet", "Clima (INMET)", C.clima.intervaloMin * 3, true);
  } catch (e) { console.error("INMET", e); FONTE("inmet", "Clima (INMET)", C.clima.intervaloMin * 3, false, e.message); return; }

  const P = window.PONTOS, R = window.ROTAS, achados = [];
  for (const a of avisos) {
    const pol = poligonos(a.poligono);
    const rotas = Object.entries(R).filter(([k]) => !(window.LONGE && window.LONGE(k)))
      .filter(([, r]) => pol.some((aneis) => r.coords.some((pt) => dentro(pt, aneis))))
      .map(([k]) => `${P[k.split("-")[0]].nome} → ${P[k.split("-")[1]].nome}`);
    if (rotas.length) achados.push({ a, pol, rotas });
  }
  // Mapa: desenha a área dos avisos que cruzam as rotas.
  if (window.MAPA) {
    if (camadaClima) camadaClima.remove();
    // Só os avisos que piscam (Perigo e Grande Perigo): o "Perigo Potencial" costuma cobrir meio país e pintaria o mapa todo.
    camadaClima = L.layerGroup(achados.filter(({ a }) => C.clima.piscarEm.includes(a.severidade)).flatMap(({ a, pol }) => pol.map((aneis) =>
      L.polygon(aneis.map((anel) => anel.map(([lo, la]) => [la, lo])), { color: a.aviso_cor || "#f28c28", weight: 2, dashArray: "6 5", fillOpacity: 0.1, interactive: false })))).addTo(window.MAPA);
  }
  if (!achados.length) return slot("clima", null);
  achados.sort((x, y) => (SEV[y.a.severidade]?.ordem || 0) - (SEV[x.a.severidade]?.ordem || 0));
  const pior = achados[0].a, nivel = (SEV[pior.severidade] || SEV["Perigo Potencial"]).nivel;
  // O card mostra o aviso mais grave e só as rotas dentro dele; os mais leves ficam no detalhe.
  const rotasPior = [...new Set(achados.filter((x) => x.a.severidade === pior.severidade).flatMap((x) => x.rotas))];
  const destinos = [...new Set(rotasPior.map((r) => r.split(" → ")[1]))];
  slot("clima",
    `<b>⛈ ${esc(pior.descricao)} · ${esc(pior.severidade)}</b><span>${destinos.map(esc).join(", ")}</span>`,
    nivel, C.clima.piscarEm.includes(pior.severidade),
    () => abrir("Alerta de clima nas rotas — INMET", achados.map(({ a, rotas }) => `
      <div class="aviso ${(SEV[a.severidade] || {}).nivel || "at"}">
        <b>${esc(a.descricao)} · ${esc(a.severidade)}</b> <span class="mut">${esc(a.inicio)} até ${esc(a.fim)}</span>
        <p><b>Rotas afetadas:</b> ${rotas.map(esc).join(" · ")}</p>
        <p><b>Riscos:</b> ${esc([].concat(a.riscos).join(" "))}</p>
        <p><b>No trânsito:</b> pista molhada e visibilidade baixa aumentam o tempo de viagem; risco de alagamento e de queda de árvore ou barreira. Conferir com a transportadora antes de liberar a coleta e combinar ponto de parada seguro.</p>
        <p class="mut"><b>Instruções do INMET:</b> ${esc([].concat(a.instrucoes).join(" "))}</p>
      </div>`).join("") +
      `<p class="mut">Fonte: INMET, avisos meteorológicos ativos (alertas2.inmet.gov.br). Entram só os avisos cuja área cruza o traçado de alguma rota do mapa, de hoje e das próximas 24 h. Os alertas que a Defesa Civil manda para o celular não têm um canal público que o painel consiga ler; quando houver, entram aqui.</p>`, nivel));
}

/* =================== 3. MARÉ E VENTO (card fixo) =================== */
const DIR = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"];
async function marVento() {
  const pts = C.marVento.pontos, lat = pts.map((p) => p.lat).join(","), lon = pts.map((p) => p.lon).join(",");
  try {
    const [mar, vento] = await Promise.all([
      fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}&hourly=sea_level_height_msl&timezone=America%2FSao_Paulo&forecast_days=2`).then((r) => r.json()),
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=kmh&timezone=America%2FSao_Paulo`).then((r) => r.json()),
    ]);
    const M = [].concat(mar), V = [].concat(vento);
    const agoraH = new Date().toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 13).replace(" ", "T");
    const linhas = pts.map((p, i) => {
      const h = M[i].hourly, w = V[i].current;
      const k = Math.max(0, h.time.findIndex((t) => t.startsWith(agoraH)));
      const nivel = h.sea_level_height_msl[k], prox = h.sea_level_height_msl[k + 1];
      let ext = null; // próximo pico ou vale
      for (let t = k + 1; t < h.time.length - 1; t++) {
        const a = h.sea_level_height_msl[t - 1], b = h.sea_level_height_msl[t], c = h.sea_level_height_msl[t + 1];
        if (b == null) continue;
        if ((b >= a && b > c) || (b <= a && b < c)) { ext = { alta: b > c, m: b, t: h.time[t] }; break; }
      }
      const sobe = prox != null && nivel != null ? prox > nivel : null;
      const rajada = w.wind_gusts_10m, forte = rajada >= 50;
      return `<div class="mv">
        <div class="nm">${esc(p.nome)}</div>
        <div class="vt ${forte ? "forte" : ""}"><span class="seta" style="transform:rotate(${w.wind_direction_10m + 180}deg)">↑</span>${Math.round(w.wind_speed_10m)} km/h <span class="mut">raj. ${Math.round(rajada)} · ${DIR[Math.round(w.wind_direction_10m / 45) % 8]}</span></div>
        <div class="mr">${nivel == null ? '<span class="mut">sem dado de maré</span>' : `Maré ${sobe == null ? "" : sobe ? "enchendo ↗" : "vazando ↘"} <span class="mut">${ext ? `${ext.alta ? "preamar" : "baixa-mar"} ${ext.t.slice(11, 16)} (${nf(ext.m, 1)} m)` : ""}</span>`}</div>
      </div>`;
    });
    $("#c-mar .lista").innerHTML = linhas.join("");
    $("#c-mar .det").textContent = `Open-Meteo · ${hhmm(new Date())} · previsão de modelo, não serve para navegação`;
    FONTE("openmeteo", "Vento e maré (Open-Meteo)", C.marVento.intervaloMin * 3, true);
  } catch (e) {
    console.error("mar/vento", e); $("#c-mar .det").textContent = "Maré e vento indisponíveis agora (Open-Meteo).";
    FONTE("openmeteo", "Vento e maré (Open-Meteo)", C.marVento.intervaloMin * 3, false, e.message);
  }
}

/* =================== 4. NOTÍCIAS DE GREVE (card fixo) =================== */
const GREVE = /greve|paralisa|bloqueio|protesto|manifesta/i;
// Greve DECIDIDA (aprovada, anunciada, marcada, começando): vira card piscando no cabeçalho.
// Pedido de Douglas (30/11/2026), a partir da manchete "Rodoviários de Sorocaba e Votorantim aprovam greve".
const DECIDIDA = /aprov(a|am|ou|aram)\b|anunci(a|am|ou|aram)\b|declar(a|am|ou|aram)\b|deflagr|convoc|marca(m|da|do)? greve|inici(a|am|ou)\b|come[cç](a|am|ou)\b|retom(a|am|ar)\b|entr(a|am|aram) em greve|a partir de/i;
const PERTO = /\bRJ\b|Rio de Janeiro|Niter[oó]i|Maca[eé]|Esp[ií]rito Santo|\bES\b|nacional|todo o pa[ií]s|em todo o Brasil|BR-101/i;
async function noticias() {
  const N = C.noticias;
  try {
    const r = await fetch(window.FONTE_DADOS("noticias"));
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    // No site, as notícias vêm do robô do GitHub (de hora em hora). Mais de 3 h sem arquivo novo = robô parado.
    // Arquivo velho: mostra as notícias que tem, mas acende o card "Fonte fora do ar".
    const quando = j.atualizado ? new Date(j.atualizado + (/(Z|[+-]\d\d:?\d\d)$/.test(j.atualizado) ? "" : "-03:00")) : null;
    const velho = quando && Date.now() - quando > 3 * 3600e3
      ? `notícias sem atualizar desde ${ddmm(quando)} ${hhmm(quando)} (robô do GitHub parado?)` : null;
    // Só manchete que fala de greve/paralisação (a busca do Google traz também notícia de estrada em geral).
    const itens = (j.itens || []).filter((i) => !N.ignorar.test(i.titulo) && GREVE.test(i.titulo) && N.fontes.test(i.fonte || ""));
    const recentes = itens.filter((i) => i.data && Date.now() - new Date(i.data) < 3 * 864e5);
    const perto = recentes.filter((i) => PERTO.test(i.titulo));
    const nivel = perto.length ? "at" : recentes.length ? "ok" : "";
    $("#c-greve .rot").innerHTML = `Greve de caminhoneiros <span class="pill ${nivel === "at" ? "y" : "g"}">${perto.length ? "atenção: RJ/ES ou nacional" : recentes.length ? `${recentes.length} notícia(s) em 3 dias` : "sem notícia recente"}</span>`;
    const mostrar = [...perto, ...itens.filter((i) => !perto.includes(i))].slice(0, N.mostrar);
    $("#c-greve .lista").innerHTML = mostrar.map((i) => `
      <a class="nt ${PERTO.test(i.titulo) ? "perto" : ""}" href="${esc(i.link)}" target="_blank" rel="noopener">
        <span class="mut">${i.data ? ddmm(new Date(i.data)) : ""} · ${esc(i.fonte)}</span>${esc(i.titulo)}</a>`).join("") || '<div class="mut">Nenhuma notícia de imprensa ou entidade do setor nos últimos 14 dias.</div>';
    $("#c-greve .det").textContent = `Google Notícias · só imprensa e entidades do setor (lista em config.js) · ${hhmm(new Date())}`;
    // Cards do cabeçalho: cada greve DECIDIDA dos últimos 3 dias vira o próprio card, com a manchete inteira.
    // Clicar abre a notícia no site de origem. Vermelho se cita RJ, ES ou alcance nacional; amarelo nas demais.
    // (Pedido de Douglas, 30/11/2026: "o mais importante é que nesses cards apareçam a notícia propriamente".)
    const decididas = recentes.filter((i) => DECIDIDA.test(i.titulo))
      .sort((a, b) => PERTO.test(b.titulo) - PERTO.test(a.titulo) || new Date(b.data) - new Date(a.data));
    const MAX = 2;
    for (let k = 0; k < MAX; k++) {
      const i = decididas[k];
      if (!i) { slot("greve" + k, null); continue; }
      const nv = "cr"; // greve decidida sempre vermelha (pedido de Douglas, 30/11/2026), perto do RJ/ES ou não
      slot("greve" + k,
        `<b>✊ ${esc(i.titulo)}</b><span>${i.data ? ddmm(new Date(i.data)) + " · " : ""}${esc(i.fonte)} ↗</span>`,
        nv + " noticia", true, () => window.open(i.link, "_blank", "noopener"));
    }
    const resto = decididas.slice(MAX);
    if (!resto.length) slot("greveMais", null);
    else slot("greveMais", `<b>+${resto.length}</b><span>greve(s)</span>`, "at", false,
      () => abrir("Outras greves decididas — últimos 3 dias", resto.map((i) => `
        <div class="aviso ${PERTO.test(i.titulo) ? "cr" : ""}"><b><a href="${esc(i.link)}" target="_blank" rel="noopener" style="color:inherit">${esc(i.titulo)} ↗</a></b>
          <p class="mut">${i.data ? ddmm(new Date(i.data)) + " · " : ""}${esc(i.fonte)}</p></div>`).join(""), "at"));
    FONTE("noticias", "Notícias de greve (Google Notícias)", N.intervaloMin * 3, !velho, velho);
  } catch (e) {
    console.error("noticias", e);
    FONTE("noticias", "Notícias de greve (Google Notícias)", N.intervaloMin * 3, false, e.message);
    $("#c-greve .det").textContent = "Notícias indisponíveis agora: " + e.message;
  }
}

/* =================== 5. FONTE FORA DO AR ===================
   Card cinza só quando a fonte passa 3 ciclos seguidos sem nenhum sucesso (maxMin de cada fonte:
   PTAX 30 min x 3 = 1 h 30; vento e maré 3 x o intervalo dela). Erro isolado não acende nada:
   o último dado bom continua na tela. Pedido de Douglas (30/11/2026).
   Exceção, acende na hora: problema que não se resolve sozinho (sem login, chave TomTom recusada, limite do dia).
   Sem este card, uma fonte caída parece "sem alerta" (o card de clima, por exemplo, só some). */
const NA_HORA = /sem login|chave TomTom recusada|limite de/;
function problemas() {
  const agora = Date.now();
  return Object.entries(window.SAUDE || {}).map(([id, f]) => {
    const comErro = f.erro && (!f.ok || f.erro > f.ok);
    if (comErro && NA_HORA.test(f.msg)) return { id, ...f, motivo: f.msg };
    const desde = f.ok || f.inicio;
    if (desde && agora - desde > f.maxMin * 60e3)
      return { id, ...f, motivo: (f.ok ? `sem atualizar desde ${hhmm(new Date(f.ok))}` : `sem resposta desde ${hhmm(new Date(f.inicio))}`) + (comErro && f.msg ? ` (último erro: ${f.msg})` : "") };
    return null;
  }).filter(Boolean);
}
function fontes() {
  const pr = problemas();
  if (!pr.length) return slot("fontes", null);
  const desde = (t) => (t ? `${ddmm(new Date(t))} ${hhmm(new Date(t))}` : "nunca nesta tela");
  slot("fontes", `<b>⚠ Fonte fora do ar</b><span>${pr.map((p) => esc(p.nome.replace(/ \(.*\)$/, ""))).join(", ")}</span>`, "cz", false,
    () => abrir("Fontes de dados com problema", pr.map((p) => `
      <div class="aviso cz"><b>${esc(p.nome)}</b>
        <p>${esc(p.motivo)}</p>
        <p class="mut">Último dado bom: ${desde(p.ok)}. Enquanto isso, o que esta fonte alimenta pode estar velho ou ausente${p.id === "inmet" ? " (sem card de clima não quer dizer sem alerta)" : ""}.</p>
        ${["diesel", "noticias"].includes(p.id) ? `<p><b>Se o painel estiver no GitHub:</b> o robô pode ter sido desligado (60 dias sem atividade). Religar: repositório → aba <b>Actions</b> → escolher o robô → <b>Enable workflow</b>.</p>` : ""}
      </div>`).join("") + `<p class="mut">O painel tenta de novo sozinho em cada ciclo. O monitor de hora em hora também recebe esta lista.</p>`, "cz"));
}
addEventListener("saude", fontes);

/* O painel manda a saúde das fontes ao servidor.py a cada 2 min; o monitor de hora em hora lê de lá. */
function enviarSaude() {
  if (window.MODO !== "tv") return; // só a TV com servidor.py manda a saúde para o monitor
  const corpo = { pagina: location.href, saude: window.SAUDE || {}, problemas: problemas().map((p) => ({ id: p.id, nome: p.nome, motivo: p.motivo })),
    transitoConsultasHoje: window.TRANSITO && window.TRANSITO.consultasHoje ? window.TRANSITO.consultasHoje() : null, enviado: new Date().toISOString() };
  fetch("/api/saude", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => {});
}

/* ============== 6. ÍNDICE DE ROUBO DE CARGA NO RJ (pedido de Douglas, 30/11/2026) ==============
   Lê dados/roubo.json (ISP-RJ, divulgado todo mês). Valor do card = variação % do acumulado do ano contra o mesmo período do ano anterior.
   Cor: queda = verde; alta até +8% = amarelo; acima de +8% = vermelho. Para atualizar: editar dados/roubo.json. */
async function roubo() {
  try {
    const r = await fetch("dados/roubo.json?t=" + Date.now());
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    const v = j.acumulado.variacaoPct, m = j.mes;
    const sinal = (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + nf(Math.abs(x), 1) + "%";
    const nivel = v < 0 ? "vd" : v <= 8 ? "at" : "cr";
    slot("roubo", `<b>🚨 Roubo de carga RJ · ${sinal(v)}</b><span>${esc(j.referencia)} vs ${esc(j.acumulado.contra)} · ISP-RJ</span>`, nivel, false,
      () => abrir("Índice de roubo de carga no RJ", `
        <div class="aviso ${nivel === "vd" ? "vd" : nivel}"><b>${sinal(v)} no acumulado (${esc(j.referencia)})</b>
          <p>${nf(j.acumulado.registros, 0)} roubos de carga no estado, contra ${esc(j.acumulado.contra)}.</p></div>
        <div class="aviso cz"><b>${esc(m.rotulo)}: ${sinal(m.variacaoPct)}</b>
          <p>${nf(m.registros, 0)} registros, contra ${esc(m.contra)}.</p></div>
        <p class="mut">Fonte: ${esc(j.fonte)}, divulgado em ${esc(j.divulgado.split("-").reverse().join("/"))}.
          <a href="${esc(j.url)}" target="_blank" rel="noopener">Matéria de origem</a></p>`, nivel));
  } catch (e) { /* sem arquivo, sem card: não derruba o resto do painel */ }
}

/* ---------- ciclo ---------- */
function iniciar() {
  diesel(); clima(); marVento(); noticias(); roubo();
  addEventListener("diesel", diesel); // o painel.js avisa quando chega semana nova da ANP
  setInterval(fontes, 60e3);
  setInterval(roubo, 3600e3);
  setTimeout(enviarSaude, 30e3); setInterval(enviarSaude, 2 * 60e3);
  setInterval(clima, C.clima.intervaloMin * 60e3);
  setInterval(marVento, C.marVento.intervaloMin * 60e3);
  setInterval(noticias, C.noticias.intervaloMin * 60e3);
}
if (document.readyState === "complete") iniciar(); else addEventListener("load", iniciar);
})();
