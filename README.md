# Painel de Gerenciamento de riscos — Logística OceanPact

Painel para TV com os números de mercado que importam para a logística offshore, o
mapa das rotas do PSS e as viagens programadas lidas do **Painel PSS / Carga
Programada** (mesmo projeto Supabase). **Custo: zero.** Todas as fontes são gratuitas.

## Endereço oficial (desde 30/11/2026)

**https://douglasguthyerrisoares-commits.github.io/painel-mercado-offshore/** — mesmo login do Painel PSS.

- Publicado pelo GitHub Pages (repositório público `painel-mercado-offshore`; plano gratuito exige público).
- O robô `.github/workflows/robo.yml` roda de hora em hora: grava `dados/noticias.json` (toda hora) e `dados/diesel.json` (a cada 6 h) e renova o próprio agendamento.
- Para mudar o painel: editar aqui, `git pull` (o robô grava no repositório toda hora), `git commit` e `git push`. O site atualiza em 1–2 min.
- Monitor de hora em hora: `python monitor/monitor.py --site` (tarefa agendada no app Claude do PC de Douglas).
- O modo notebook com `servidor.py` continua funcionando como reserva (ver abaixo).

## Como abrir (teste local)

```powershell
cd "$HOME\Desktop\Douglas Transportes\painel-mercado-offshore"; python servidor.py
```

Desde 26/11/2026 o painel abre pelo `servidor.py`, e não mais pelo `python -m http.server`.
O `servidor.py` entrega a página, busca as notícias de greve e o diesel do RJ na ANP (o navegador sozinho não consegue ler o Google Notícias nem a planilha da ANP) e recebe a saúde das fontes para o monitor.
Precisa do Python com `openpyxl` (`pip install openpyxl`). **O navegador que mostra o painel tem que abrir a página pelo servidor.py da mesma máquina** (`http://127.0.0.1:8765/`).

**Notebook da TV + chefia pela rede (decisão de Douglas, 30/11/2026):** ver `PASSO-A-PASSO-NOTEBOOK.md`. Lá o servidor sobe com `python servidor.py --rede` (ou `iniciar-painel.bat`); só a TV consulta a TomTom e as telas da chefia leem o trânsito dela.

Depois abra `http://127.0.0.1:8765/` e entre com o **mesmo login do Painel PSS**.
Na TV: navegador em tela cheia (F11). A sessão fica salva no navegador.

## Cards de alerta (26/11/2026) — `alertas.js`

Os cards de alerta aparecem no cabeçalho, ao lado do logo, **só quando disparam**. Clicar num deles abre o detalhe.

| Card | Quando aparece | Fonte |
|---|---|---|
| **Gatilho do diesel** | alta de +4% (pisca amarelo) ou +8% (pisca vermelho: contrato permite ao transportador pedir ajuste); queda de −4% (verde: abrir negociação) ou −8% (verde piscando: revisar o custo de transporte) | ANP, diesel S10 na bomba do **estado do RJ** (semanal) × base ANTT R$ 7,33 (confirmada por Douglas em 30/11/2026; Portaria SUROC nº 22 ainda não conferida no DOU) |
| **Fonte fora do ar** | alguma fonte com erro na última tentativa ou sem atualizar há mais de 3 ciclos (cinza tracejado) | todas |
| **Clima nas rotas** | um aviso do INMET cuja área cruza o traçado de alguma rota, de hoje ou das próximas 24 h. Pisca em "Perigo" e "Grande Perigo"; só esses dois têm a área desenhada no mapa | INMET `apiprevmet3.inmet.gov.br/avisos/ativos` |

Na coluna da esquerda ficam dois cards fixos:

| Card | O que mostra | Fonte |
|---|---|---|
| **Vento e maré** | vento, rajada e direção; maré enchendo ou vazando e a próxima preamar ou baixa-mar, em 4 pontos | Open-Meteo (sem chave; **uso gratuito é só não comercial**; previsão de modelo, não serve para navegação) |
| **Greve de caminhoneiros** | manchetes de greve ou paralisação dos últimos 14 dias. As de RJ, ES ou de alcance nacional aparecem em amarelo | Google Notícias via `servidor.py` (`/api/noticias`, cache de 30 min) |

O modo de simulação foi retirado em 30/11/2026, depois que Douglas validou o gatilho.
Disparos testados: amarelo a partir de R$ 7,63; vermelho a partir de R$ 7,92; verde a partir de R$ 7,03; verde piscando a partir de R$ 6,74.

## Monitor de hora em hora (30/11/2026)

- `monitor/monitor.py` confere o servidor, a saúde mandada pela tela, o site do Painel PSS, o Supabase e cada fonte externa. Grava `monitor/relatorio-ultimo.md` e `monitor/historico.log`.
- A tarefa agendada "monitor-paineis-pss-offshore" (app Claude, aba Agendadas) roda o script de hora em hora e só notifica quando algo quebra. **Só roda com o app Claude aberto neste computador.**

**O que não foi possível:**
- **Alertas de celular da Defesa Civil:** a plataforma do governo que dispara esses alertas não tem canal público que o painel consiga ler.
- **GDELT para notícias:** bloqueia por limite de consultas.

**Gatilho legal:** a Lei 13.703/2018 (art. 5º, §3º) manda revisar o piso da ANTT com variação **acima de 5%** no diesel. A fonte é secundária (Migalhas). Os 4% e 8% do card são a régua de Douglas.

## O que tem na Fase 1

| Bloco | Fonte | Atualiza | Observação |
|---|---|---|---|
| Dólar e euro comercial | AwesomeAPI | 5 min | sem chave |
| Dólar PTAX | Banco Central (Olinda) | 30 min | o valor oficial para contrato |
| Brent | EIA (API v2, série RBRTE) | 6 h | **precisa de chave gratuita**, ver `config.js` |
| Diesel S10 na bomba | ANP, planilha semanal por estado (RJ) | automático; a ANP publica 1×/semana | `servidor.py` → `/api/diesel`, guarda a leitura por 6 h em `monitor/diesel-cache.json` |
| Rotas | OSRM / OpenStreetMap | fixo | `dados/rotas.js`. Tempo de **carro, sem trânsito**: é referência, não previsão |
| Viagens | Supabase `lancamentos` | tempo real | **só leitura** |

## Regras de negócio aplicadas (de onde vieram)

- **Origem:** barco com `- ROV` no nome sai do **Fundão**; os demais saem de **Niterói**. Regra de Douglas, 24/11/2026.
- **Destino:** o campo `local` é texto livre. A tabela `LOCAIS` em `config.js` traduz o texto em rota.
  Os locais com `confirmado: false` aparecem com **?** no painel até serem confirmados.
  Confirmados por Douglas (24/11/2026): DOME = Açu · BAKER = Niterói · BACS = Niterói.
- **Viagem ativa:** etapa "Coleta realizada" (na estrada) **ou** coleta entre −12 h e +72 h.
- **Avisos:**
  - coleta depois da atracação;
  - janela coleta→atracação menor que o tempo da rota;
  - "Coleta realizada" com atracação vencida há mais de 12 h (lançamento provavelmente não concluído);
  - local sem rota.

## Pendências

- [x] Chave gratuita da EIA para o Brent: colada em `config.js` em 24/11/2026. **Não publicar `config.js` em repositório público com a chave**; na Fase 2 ela vai para os secrets do Supabase.
- [x] Confirmados por Douglas (30/11/2026): CBO, MAC LAREN, ESTALEIRO MAUÁ, NITSHORE = Niterói · INTERMOOR, BPORT = Açu · IMBETIBA = Macaé · TRIUNFO = Caju (RJ; ponto aproximado do bairro, rotas OSRM novas).
- [x] Confirmados por Douglas (30/11/2026): FUNDEIO, SECRETA = Niterói · PMAC = Macaé · BASE SUL = Itajaí (SC; fora do mapa, como Belém).
- [ ] Sem rota: RECIFE X RJ.
- [ ] Endereço exato de Fundão e Niterói (hoje: Ilha do Fundão e Ilha da Conceição, ajustados na Lead Time).

## Fase 2 — trânsito (feita em 24/11/2026, no navegador)

- `transito.js` consulta a TomTom Routing API (`traffic=true`, `sectionType=traffic`, caminhão).
  É **uma consulta por rota ativa**, no máximo a cada 15 min, entre 05h e 23h. O resultado fica em cache no `localStorage`.
- **Rota ativa:** caminhão na estrada, ou coleta nas próximas 12 h. Belém fica fora.
- **No card:** tempo de caminhão agora e atraso de trânsito.
- **Avisos:**
  - atraso ≥ 20 min;
  - via interditada;
  - "com o trânsito de agora chega depois da atracação".
- **Mapa:** trechos congestionados pintados por cima da rota.
- **Motivo do trânsito** (TomTom Traffic Incident Details, `language=pt-PT`; não aceita pt-BR).
  - Quando consulta: só para trechos com atraso ≥ 5 min, no máximo 3 por rota.
  - Onde procura: numa caixa de ~1 km em volta do trecho.
  - Quais motivos: acidente, veículo quebrado, via ou faixa fechada, obras, alagamento, neblina...
  - Sem ocorrência por perto, mostra "volume de tráfego, sem acidente registrado".
  - Acidente, quebra, via fechada ou alagamento viram aviso mesmo com atraso pequeno, e ganham marcador no mapa.
- **Chave TomTom:** "My First API key" em my.tomtom.com/keys, tipo de cobrança **Evaluation**
  (2.500 consultas/dia grátis segundo a TomTom). **Prazo de validade do Evaluation não confirmado.**
- **Primeira consulta (24/11, 17:08):**
  - Fundão→Açu: 5h59 (+20 min, congestionamento na Ponte Rio–Niterói);
  - Niterói→Açu: 5h10 (+6 min).

## Aviso de quebra por e-mail e celular (pedido de Douglas, 30/11/2026)

- O arquivo `.github/workflows/monitor.yml` roda `monitor/monitor.py --site` no GitHub **de hora em hora** (aos 37 min).
- Se algo quebrar, a rodada termina com **falha** e o GitHub avisa por **e-mail** e no app **GitHub Mobile**.
  O aviso se repete a cada hora até o problema ser consertado (escolha de Douglas).
- Para ver o que quebrou: abrir o aviso → a rodada → **Summary**. Lá está o relatório com a ação para cada item.
- Para conferir na hora: aba **Actions** → "Monitor dos painéis" → **Run workflow**.
- Se os avisos não chegarem: em github.com/settings/notifications, seção **Actions**, deixar e-mail e
  celular ligados.
- Limite: ele confere o site publicado e as fontes, **não a tela da TV**. Notebook desligado ou sem login aparece só no card cinza da TV.

## Procedimento: robô do GitHub desligado (registrado a pedido de Douglas, 30/11/2026)

Vale para a versão publicada por link (GitHub Pages + GitHub Actions), em que um robô do GitHub busca
o diesel do RJ e as notícias de greve de hora em hora.

- **Regra do GitHub:** em repositório público, o robô agendado é desligado automaticamente depois de
  **60 dias sem atividade** no repositório. Não está confirmado se as gravações do próprio robô contam como atividade.
- **Sintoma:** o painel continua no ar, mas o diesel do RJ e as notícias param no último dado gravado.
  O card cinza **"Fonte fora do ar"** aparece (diesel sem semana nova há mais de 9 dias) e o monitor de hora em hora avisa.
- **Ação (um clique):** abrir o repositório no GitHub → aba **Actions** → escolher o robô → **Enable workflow**.
  Depois, conferir na mesma aba se a rodada seguinte terminou com sucesso (ícone verde).
- **Proteção prevista:** o próprio robô chama o comando do GitHub que reativa o agendamento a cada rodada.

## Próximas fases

1. **Levar as chamadas para o Supabase** (Edge Function + pg_cron): uma consulta serve a TV e a extensão,
   as chaves (EIA, TomTom) saem do `config.js`, e o diesel da ANP passa a ser lido sozinho.
2. **Fase 3 — alertas:** cruzamento trânsito × programação, com aviso de "risco de perder a atracação".
3. **Fase 4 — extensão do Chrome** lendo as mesmas tabelas, com o número de alertas no ícone.
