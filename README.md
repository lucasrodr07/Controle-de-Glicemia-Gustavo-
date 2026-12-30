# Glicemia · Gustavo — CALIBRE II

PWA de controle glicêmico com direção de arte **CALIBRE II** (instrumento de telemetria biológica inspirado na linhagem Braun ET66 / Leica / tipografia suíça): superfícies anodizadas em obsidiana, câmaras rebaixadas, régua de horizonte tátil 40–300 mg/dL, registro em segundos no celular, modo hipoglicemia com cronômetro persistente, gráficos SVG interativos e relatório médico A4 editorial.

Mobile-first, instalável, offline-first, sem frameworks pesados e sem build step: os arquivos publicados no GitHub Pages são exatamente os arquivos deste repositório.

Os dados continuam no mesmo Firebase/Firestore do app original, nas mesmas coleções e com o mesmo schema. Nada é migrado e nenhum registro é apagado.

## Estrutura

```text
.
├── index.html              # estrutura das 3 abas e folhas (registro, medidas, ajustes, confirmação)
├── manifest.webmanifest    # instalação PWA + atalho "Registrar"
├── sw.js                   # service worker offline-first (app shell + SDK Firebase + fontes)
├── css/
│   └── app.css             # design system CALIBRE II + impressão A4 editorial
├── js/
│   ├── app.js              # ponto de entrada: boot, SW, conexão, atalho
│   ├── ui.js               # cockpit, régua tátil, registro rápido, modo hipo, CRUD, relatório
│   ├── store.js            # estado central, configurações locais, cronômetro hipo, tempo real
│   ├── firebase.js         # configuração e coleções do Firestore (schema intacto)
│   ├── metrics.js          # TIR, média, CV, GMI, streak, dia modal, horários críticos, dose (puro)
│   ├── charts.js           # gráficos SVG puros (escuro interativo + tema papel A4)
│   └── utils.js            # datas pt-BR, agrupamento de dias, números, formatação
└── icons/                  # SVG + PNG 192/512 + maskable
```

Dependências entre módulos (sem ciclos):

```text
app.js ──> store.js ──> firebase.js
  │           │
  └────> ui.js ──> charts.js ──> metrics.js ──> utils.js
             └──> store.js, firebase.js, metrics.js, utils.js
```

`metrics.js`, `charts.js` e `utils.js` são puros (sem DOM, sem Firebase) e podem ser testados isolados com Node.

## Dados (schema intacto)

| Coleção | Campos |
| --- | --- |
| `glycemia_records` | `value`, `carbs`, `insulin_applied`, `date`, `time`, `timestamp` |
| `anthropometrics_records` | `date`, `weight`, `height`, `timestamp` |
| `hba1c_records` | `date`, `value`, `timestamp` |

Leitura em tempo real com `onSnapshot`, ordenação no cliente (documentos legados sem `timestamp` continuam visíveis). Parâmetros de dose (meta, sensibilidade, carboidrato por unidade, passo da caneta) ficam no `localStorage` do aparelho. A dose exibida é uma sugestão calculada e não substitui a orientação da equipe de saúde.

## Rodar localmente

Módulos ES e service worker exigem HTTP (não funciona via `file://`):

```bash
python3 -m http.server 8000
# abrir http://localhost:8000
```

## Publicar no GitHub Pages (grátis)

1. Branch `main`, pasta `/ (root)` em **Settings → Pages**.
2. Todo push na `main` publica direto, com caminhos relativos (`./css/...`, `./js/...`).
3. Ao atualizar ativos estáticos, incremente `CACHE` em `sw.js` (atualmente `glicemia-v4`).
