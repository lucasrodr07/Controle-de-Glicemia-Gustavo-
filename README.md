# Glicemia · Gustavo

PWA de controle glicêmico (direção de arte CALIBRE: instrumento de
telemetria biológica, régua de horizonte 40–300 mg/dL, grade exposta,
hairlines, sem WebGL): registro rápido, tempo no alvo, análises e
relatório para consulta. Mobile-first, instalável, offline-first e sem
build step: os arquivos publicados são exatamente os arquivos deste projeto.

Os dados continuam no mesmo Firebase/Firestore do app original, nas mesmas
coleções e com o mesmo schema. Nada é migrado e nenhum registro é apagado.

## Estrutura

```text
.
├── index.html              # estrutura das 3 abas e das folhas (sheets)
├── manifest.webmanifest    # instalação como app + atalho "Registrar"
├── sw.js                   # service worker (offline-first)
├── css/
│   └── app.css             # design system completo + CSS de impressão A4
├── js/
│   ├── app.js              # ponto de entrada: boot, SW, conexão, atalho
│   ├── ui.js               # renderização, registro, modo hipo, CRUD, compartilhar
│   ├── store.js            # estado central, configurações, tempo real
│   ├── firebase.js         # configuração e coleções do Firestore
│   ├── metrics.js          # TIR, média, CV, GMI, streak, dose sugerida (puro)
│   ├── charts.js           # gráficos SVG próprios, sem biblioteca
│   └── utils.js            # datas pt-BR, números, formatação
└── icons/                  # SVG + PNG 192/512 + maskable
```

Dependências entre módulos (sem ciclos):

```text
app.js ──> store.js ──> firebase.js
  │           │
  └────> ui.js ──> charts.js ──> metrics.js ──> utils.js
             └──> store.js, firebase.js, metrics.js, utils.js
```

`metrics.js` e `charts.js` são puros (sem DOM, sem Firebase) e podem ser
testados isolados com Node.

## Dados (schema intacto)

| Coleção | Campos |
| --- | --- |
| `glycemia_records` | `value`, `carbs`, `insulin_applied`, `date`, `time`, `timestamp` |
| `anthropometrics_records` | `date`, `weight`, `height`, `timestamp` |
| `hba1c_records` | `date`, `value`, `timestamp` |

Leitura em tempo real com `onSnapshot`, ordenação no cliente (documentos
legados sem `timestamp` continuam visíveis). Parâmetros de dose (meta,
sensibilidade, carboidrato por unidade, passo da caneta) ficam no
`localStorage` do aparelho, como no app original. A dose exibida é uma
sugestão calculada e não substitui a orientação da equipe de saúde.

## Rodar localmente

Módulos ES e service worker exigem HTTP (não funciona via `file://`):

```bash
python3 -m http.server 8000
# abrir http://localhost:8000
```

## Publicar no GitHub Pages (grátis)

1. Suba esta pasta para a raiz do repositório (ou para a pasta publicada).
2. No GitHub: **Settings → Pages → Build and deployment**.
3. Source: **Deploy from a branch**, branch `main`, pasta `/ (root)`.
4. Salve. Em alguns minutos o app fica em
   `https://<usuario>.github.io/<repositorio>/`.

Como não há build, todo push na branch publica direto. Caminhos são
relativos (`./css/...`, `./js/...`), então funciona também em subpasta de
projeto do Pages.

## Instalar no celular

Abra o link publicado no navegador do celular e use **Adicionar à tela
inicial** (Android/Chrome) ou **Compartilhar → Adicionar à Tela de Início**
(iPhone/Safari). O app abre em tela cheia, com ícone próprio e atalho de
registro rápido (segurar o ícone → Registrar glicemia).

## Offline

O service worker guarda o app shell (HTML, CSS, JS, ícones) e o SDK do
Firebase em cache: o app abre sem internet com os dados já carregados e
sincroniza quando a conexão voltar. Ao publicar uma versão nova, suba o
número da constante `CACHE` em `sw.js` (ex.: `glicemia-v2`).

## Visual premiado (esfera viva)
- `js/orb.js`: WebGL puro (sem Three.js/CDN) — esfera orgânica com ruído
  fluido, anel orbital, partículas e halo como herói da aba Hoje.
  Cor/ritmo pelo estado: verde no alvo, âmbar alto, laranja muito alto,
  vermelho hipo (respira mais rápido), cinza sem leitura. Transição de
  cor suave, pulso ao salvar/tocar, luz segue toque e giroscópio (onde
  não exige permissão). Pausa fora da aba Hoje e com aba oculta, DPR
  limitado a 1.75, `prefers-reduced-motion` = quadro estático, sem
  WebGL = fallback em gradiente CSS.
- Números principais com contagem animada, anel TIR animado com glow,
  cards com profundidade (gradiente, borda luminosa, sombra, parallax
  3D leve no toque), ruído sutil de fundo, entrada escalonada das seções.
- Ícones regenerados na mesma linguagem da esfera (192/512/maskable/SVG);
  splash preto OLED via manifest.
