# Maré · Controle de Glicemia do Gustavo

PWA mobile-first de acompanhamento glicêmico com direção visual **MARÉ**: oceano vivo em Canvas 2D físico (profundidade pelágica, raios de luz na água, maré subindo e descendo suavemente com a glicemia, espuma sutil), ondas suaves em curvas Bézier, registro em segundos no celular, modo hipoglicemia imediato (0ms), personalização completa no aparelho e relatório médico editorial A4.

Estruturado com **Vite + vite-plugin-pwa** (offline-first, instalável, build otimizado com code-splitting do Firebase) e publicação automática no **GitHub Pages** via GitHub Actions.

Os dados continuam no mesmo **Firebase Firestore** do app original, nas mesmas 3 coleções e com o mesmo schema — nenhuma migração e nenhum dado apagado.

## Estrutura do projeto

```text
.
├── .github/workflows/deploy.yml   # Build Vite + deploy automático no GitHub Pages
├── index.html                     # Entrada Vite
├── package.json                   # Scripts dev, build, preview e test
├── vite.config.js                 # Vite + VitePWA (offline + cache de fontes)
├── public/icons/                  # Ícones PWA Maré (SVG + PNG 192/512/maskable)
├── tests/run.mjs                  # Testes unitários dos módulos puros
└── src/
    ├── main.js                    # Boot, navegação, SW offline, modo discreto
    ├── services/firebase.js       # Configuração e coleções Firestore intactas
    ├── state/
    │   ├── preferences.js         # Tema, paletas oceânicas, fontes, faixa-alvo, tags locais
    │   └── store.js               # Estado central, tempo real onSnapshot e cronômetro hipo
    ├── domain/
    │   ├── utils.js               # Datas pt-BR, conversão mg/dL ↔ mmol/L, formatação
    │   └── metrics.js             # TIR, média, CV, GMI, previsão 30m, dia modal, dose (puro)
    ├── components/
    │   ├── oceanCanvas.js         # Simulação física de oceano em Canvas 2D (60fps leve)
    │   ├── charts.js              # Curvas suaves Bézier SVG + tema A4 (puro)
    │   ├── hypoBanner.js          # Modo Hipo 0ms + cronômetro persistente Regra dos 15
    │   ├── homeView.js            # Aba Hoje (oceano vivo, faixa-alvo, ondas 3h/dia, resumo, diário)
    │   ├── analysesView.js        # Aba Análises, Crescimento, HbA1c e Histórico com tags
    │   ├── reportView.js          # Aba Relatório A4 editorial + impressão PDF + compartilhar
    │   ├── registerSheet.js       # Registro em segundos (zero-scroll) + tags + sugestão de dose
    │   ├── settingsSheet.js       # Tela de personalização completa + Restaurar padrões
    │   ├── modalSheets.js         # Folhas de Crescimento e HbA1c
    │   └── uiHelpers.js           # Toast, sinal sonoro, confirmação tátil, scrub de gráficos
    └── styles/
        ├── tokens.css             # Temas Claro/Escuro, 4 paletas de oceano, 3 fontes, 3 tamanhos
        ├── base.css               # Base responsiva, cabeçalho, dock flutuante
        ├── components.css         # Oceano, modo hipo, ondas, diário, registro, ajustes
        └── report.css             # Relatório médico A4 + @media print
```

## Personalização (salva no aparelho)

Toque no botão de ajustes (canto superior direito) para personalizar tudo sem alterar nenhum dado do Firebase:
- **Perfil e privacidade**: nome exibido, nome no relatório e **Modo Discreto** (também acessível em 1 toque no ícone de olho no topo — oculta valores e nome em público, com toque para revelar temporariamente).
- **Aparência**: tema (`Claro`, `Escuro`, `Sistema`), 4 paletas de oceano (`Atlântico`, `Lagoa`, `Areia & Coral`, `Abismo`), família de fonte (`Orgânica`, `Editorial`, `Limpa`) e tamanho (`Pequena`, `Normal`, `Grande`).
- **Faixa-alvo e alertas**: limites baixo/alto/pico personalizáveis, meta de Tempo no Alvo (%), duração do cronômetro do Modo Hipo, unidade (`mg/dL` ou `mmol/L`) e lembrete suave de medição.
- **Tags personalizáveis**: criar, editar nome/cor e excluir tags próprias para marcar leituras e filtrar o histórico (associadas localmente ao ID do registro, preservando o schema do Firestore).
- **Parâmetros de dose** e botão **Restaurar padrões**.

## Dados (schema intacto)

| Coleção | Campos |
| --- | --- |
| `glycemia_records` | `value`, `carbs`, `insulin_applied`, `date`, `time`, `timestamp` |
| `anthropometrics_records` | `date`, `weight`, `height`, `timestamp` |
| `hba1c_records` | `date`, `value`, `timestamp` |

## Desenvolvimento e build

```bash
npm install
npm test        # testes unitários
npm run dev     # servidor local Vite
npm run build   # build de produção em dist/
npm run preview # prévia do build de produção
```
