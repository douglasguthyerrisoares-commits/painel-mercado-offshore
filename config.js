// =====================================================================
// Painel de Gerenciamento de riscos — configuração
// Tudo o que muda sem mexer no código fica aqui.
// =====================================================================

// ---------------------------------------------------------------------
// Onde o painel está rodando (decide de onde vêm diesel, notícias e trânsito):
//   "site" = publicado por link (GitHub Pages). Diesel e notícias vêm dos arquivos que o robô
//            do GitHub grava em dados/ de hora em hora; cada tela consulta a TomTom.
//   "tv"   = servidor.py no próprio computador (http://127.0.0.1:8765): rotas /api/... do servidor.
//   "rede" = servidor.py de outro computador da rede: só lê, o trânsito vem da TV.
// ---------------------------------------------------------------------
window.MODO = new URLSearchParams(location.search).get("modo") || (/github\.io$/i.test(location.hostname) || location.protocol === "file:" ? "site"
  : ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) ? "tv" : "rede"); // ?modo=site força o modo (teste local)
// Endereço dos dados do robô (diesel e notícias) em cada modo.
window.FONTE_DADOS = (nome) => (window.MODO === "site" ? `dados/${nome}.json?t=${Date.now()}` : `/api/${nome}`);

window.CONFIG = {
  // Mesmo projeto Supabase do Painel PSS / Carga Programada.
  // A chave "publishable" é pública por natureza (já está no HTML do Painel PSS);
  // quem protege os dados é o login + RLS. Este painel SÓ LÊ a tabela `lancamentos`.
  supabaseUrl: "https://rlztljizcnczbkdqrefm.supabase.co",
  supabaseKey: "sb_publishable_PFCK56iHeGP2JdahJ6c1bg_9hiwCJmU", // a mesma do Painel PSS

  // Brent (EIA, grátis): cadastre em https://www.eia.gov/opendata/register.php
  // e cole a chave aqui. Vazio = o card mostra como configurar.
  // Na Fase 2 a chave sai daqui e vai para uma Edge Function do Supabase.
  eiaApiKey: "9FhjKqqgzWkfmnhcgqzTn9L7tDqFWPkMLkPwBkcC",

  // Trânsito (TomTom, plano gratuito, sem cartão: passou da cota, bloqueia — não cobra).
  // Cadastro em https://developer.tomtom.com → "Get your free API key" → colar aqui.
  tomtomApiKey: "o3KzoqvG0sxLDD8RJJxOCwS2OGJNPRxN",
  transito: {
    intervaloMin: 15,     // cada rota ativa é consultada no máximo a cada 15 min
    horaInicio: 5,        // só consulta entre 05h e 23h (horário de Brasília)
    horaFim: 23,
    limiteDia: 600,       // trava de segurança por tela (a cota gratuita é bem maior)
    travelMode: "truck",  // tempo de caminhão, não de carro
    horasAntesColeta: 12, // rota entra na consulta 12 h antes da coleta prevista
    atrasoAvisoMin: 20,   // atraso de trânsito a partir do qual a viagem ganha aviso
    motivoMinAtraso: 5,   // trecho com atraso a partir disto ganha consulta de motivo (acidente, quebra...)
  },

  // Gatilho do diesel (pedido de Douglas, 26/11/2026): o card só aparece a partir de ±4%.
  // Ajuste de 30/11/2026: preço atual = diesel S10 na bomba do ESTADO DO RJ (ANP, semanal, via servidor.py).
  // Alta: +4% pisca amarelo; +8% pisca vermelho (contrato: o transportador pode pedir ajuste do custo).
  // Queda: card VERDE (não é risco: cabe a nós abrir a negociação); −8% pisca = revisar o custo de transporte.
  gatilhoDiesel: {
    amarelo: 4, vermelho: 8,
    // BASE = preço de referência do diesel S10 da última atualização dos pisos da ANTT.
    // Douglas confirmou esta base em 30/11/2026. A Portaria ainda não foi conferida no DOU (fonte: SETCESP).
    // NÃO MUDAR a base sem o ok de Douglas (30/11/2026), nem depois de um ajuste de custo pelos +8%.
    base: 7.33,
    baseFonte: "ANTT — Portaria SUROC nº 22, de 28/09/2026 (preço de referência do S10)",
    // Lei 13.703/2018, art. 5º, §3º: revisão extraordinária do piso com variação > 5%
    // (fonte secundária: Migalhas). Mostrado no detalhe do card, não muda as cores.
    gatilhoLegal: 5,
    // NTC&Logística: diesel ≈ 35% do custo do transporte rodoviário (usado para estimar o efeito no frete).
    pesoNoFrete: 35,
  },

  // Alertas de clima (INMET): só entram os avisos cuja área cruza alguma rota do mapa.
  clima: { intervaloMin: 15, piscarEm: ["Perigo", "Grande Perigo"] },

  // Maré e vento (Open-Meteo, sem chave). Pontos no mar, perto de cada porto.
  marVento: {
    intervaloMin: 30,
    pontos: [
      { nome: "Baía de Guanabara", lat: -22.88, lon: -43.12 },
      { nome: "Porto do Açu",      lat: -21.81, lon: -40.97 },
      { nome: "Macaé",             lat: -22.39, lon: -41.76 },
      { nome: "Vitória (CPVV)",    lat: -20.33, lon: -40.27 },
    ],
  },

  // Notícias de greve (Google Notícias via servidor.py, rota /api/noticias).
  noticias: {
    intervaloMin: 30, mostrar: 4,
    // Só entram notícias destes sites (nome do site como o Google Notícias mostra). Pedido de Douglas (30/11/2026):
    // "não quero notícias de blog; fontes como G1 e informações vindas do sindicato".
    // Para incluir ou tirar um site, edite esta lista.
    fontes: new RegExp([
      // imprensa
      "^G1$", "O Globo", "Folha", "Estad[aã]o", "^UOL", "CNN Brasil", "Ag[eê]ncia Brasil", "Valor", "Exame",
      "InfoMoney", "Poder360", "Metr[oó]poles", "^R7", "Band", "SBT", "Correio Braziliense", "^Veja", "GZH", "Jornal Nacional",
      // entidades do setor e governo
      "Confedera[cç][aã]o Nacional", "CNTTL", "CNTA", "Abrava", "^CNT\\b", "NTC", "Sindicato", "Federa[cç][aã]o", "Fetcesp", "Setcesp",
      "ANTT", "gov\\.br", "Ag[eê]ncia (Senado|C[aâ]mara)",
    ].join("|"), "i"),
    // Fora do Brasil não interessa para a operação.
    ignorar: /Bol[ií]via|Argentina|Chile|Peru|Paraguai|Col[oô]mbia|Uruguai|Europa|Fran[cç]a|Portugal|EUA|Estados Unidos/i,
  },

  // Intervalos de atualização (minutos)
  atualizar: { cambio: 5, ptax: 30, brent: 360 },

  // Quais lançamentos aparecem como "ativos" no painel
  janela: { horasAntes: 12, horasDepois: 72 },

  // Lançamento em "Coleta realizada" com atracação prevista vencida há mais que isto
  // vira aviso de cadastro (provável lançamento não concluído no Painel PSS).
  horasParaAvisoCadastro: 12,
};

// ---------------------------------------------------------------------
// Pontos (coordenadas da ferramenta Lead Time: pontos-geocodificados.csv)
// precisao: como o ponto foi obtido lá.
// ---------------------------------------------------------------------
window.PONTOS = {
  fundao:  { nome: "Fundão",        lat: -22.8533, lon: -43.2332, tipo: "origem",  precisao: "ajustado manualmente (Ilha do Fundão, endereço exato pendente)" },
  niteroi: { nome: "Niterói",       lat: -22.8677, lon: -43.1156, tipo: "origem",  precisao: "ajustado manualmente (Ilha da Conceição)" },
  acu:     { nome: "Porto do Açu",  lat: -21.8079, lon: -40.9782, tipo: "destino", precisao: "ajustado manualmente (Porto do Açu – DOME)" },
  cpvv:    { nome: "CPVV (ES)",     lat: -20.3545, lon: -40.3340, tipo: "destino", precisao: "ajustado manualmente" },
  macae:   { nome: "Macaé (Imbetiba)", lat: -22.3889, lon: -41.7707, tipo: "destino", precisao: "ajustado manualmente (RJ/PMAC)" },
  // longe: true = destino fora do mapa (viagem de dias): aparece numa caixa no canto e fica fora da consulta de trânsito.
  // trajeto: true = quando há viagem programada, o mapa principal se afasta e desenha o trajeto origem → destino (pedido de Douglas, 30/11/2026: Niterói → Belém).
  belem:   { nome: "Belém (PA)",    lat: -1.4506,  lon: -48.4682, tipo: "destino", longe: true, trajeto: true, precisao: "aproximado (cidade)" },
  fortaleza: { nome: "Fortaleza (CE) – Porto do Mucuripe", lat: -3.7190, lon: -38.4750, tipo: "destino", longe: true, trajeto: true, precisao: "aproximado (Porto do Mucuripe)" },
  itajai:  { nome: "Itajaí (SC)",   lat: -26.9047, lon: -48.6553, tipo: "destino", longe: true, precisao: "aproximado (cidade): ponto SC/ITAJAI da Lead Time" },
  caju:    { nome: "Caju (RJ)",     lat: -22.8803, lon: -43.2215, tipo: "destino", precisao: "aproximado (bairro): ponto RJ/CAJU da Lead Time; TRIUNFO não tem endereço lá" },
};

// ---------------------------------------------------------------------
// Regra de origem — Douglas, 24/11/2026:
// barco com "- ROV" no nome sai do Fundão; os demais saem de Niterói.
// ---------------------------------------------------------------------
window.origemDo = (barco) => (/-\s*ROV\s*$/i.test(String(barco || "").trim()) ? "fundao" : "niteroi");

// ---------------------------------------------------------------------
// Local de entrega (texto livre do Painel PSS) -> destino.
// A ordem importa: a primeira regra que casar vence.
// confirmado: true  = Douglas confirmou (ou o próprio texto diz o lugar)
// confirmado: false = leitura minha, aparece com "?" no painel até Douglas confirmar
// destino: null     = sem rota (não entra no mapa)
// ---------------------------------------------------------------------
window.LOCAIS = [
  { re: /\bB[ _-]?PORT\b/,           destino: "acu",     confirmado: true,  nota: "Douglas, 30/11/2026 e 21/12/2026: B_Port fica no Açu" },
  { re: /DOME/,                        destino: "acu",     confirmado: true,  nota: "Douglas, 24/11/2026" },
  { re: /\bACU\b/,                     destino: "acu",     confirmado: true,  nota: "o texto diz Açu" },
  { re: /INTERMOOR/,                   destino: "acu",     confirmado: true,  nota: "Douglas, 30/11/2026" },
  { re: /CPVV/,                        destino: "cpvv",    confirmado: true,  nota: "o texto diz CPVV" },
  { re: /IMBETIBA/,                    destino: "macae",   confirmado: true,  nota: "Douglas, 30/11/2026" },
  { re: /PMAC/,                        destino: "macae",   confirmado: true,  nota: "Douglas, 30/11/2026" },
  { re: /FORTALEZA|MUCURIPE/,        destino: "fortaleza", confirmado: true, nota: "Douglas, 21/12/2026: Porto do Mucuripe (Fortaleza/CE)" },
  { re: /BELEM/,                       destino: "belem",   confirmado: true,  nota: "o texto diz Belém" },
  { re: /TRIUNFO/,                     destino: "caju",    confirmado: true,  nota: "Douglas, 30/11/2026: Caju - RJ (ponto aproximado do bairro)" },
  { re: /BAKER|BACS/,                  destino: "niteroi", confirmado: true,  nota: "Douglas, 24/11/2026" },
  { re: /MAC ?LAREN|ESTALEIRO MAUA|NITSHORE|\bCBO\b/,
                                       destino: "niteroi", confirmado: true,  nota: "Douglas, 30/11/2026" },
  { re: /FUNDEIO|SECRETA/,             destino: "niteroi", confirmado: true,  nota: "Douglas, 30/11/2026" },
  { re: /BASE SUL/,                    destino: "itajai",  confirmado: true,  nota: "Douglas, 30/11/2026: Itajaí (SC); ponto aproximado da cidade" },
];
