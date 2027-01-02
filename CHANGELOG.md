# Changelog

Formato baseado em Keep a Changelog. Versões do app seguem o `app.json`.

## [1.15.3] — 2027-01-01

### Contraste e consistência de texto
- **Modo escuro:** chips de período e abas de Medidas e Pressão deixaram de usar cores fixas do modo claro; passam a seguir o tema.
- **Diário:** o título “Como você está” ganhou tom claro no modo escuro.
- **Termo “aplicação”:** textos visíveis trocam “injeção” por “aplicação” em detalhe, Injeções, Início, Efeitos, Alimentação, Diário, Pressão, Locais e Ajustes. A aba e o título “Injeções” continuam iguais; notificações não mudaram.
- Versão 1.15.3 (versionCode 49).

## [1.15.2] — 2027-01-01

### Revisão de coerência e acessibilidade
- **Nomenclatura:** o modal e o botão de registro usam “Registrar aplicação” (antes “Registrar injeção” no modal e na Home).
- **Estoque:** botões de ação do cabeçalho passaram de 34 px para 44 px, área mínima de toque recomendada.
- Versão 1.15.2 (versionCode 48).

## [1.15.1] — 2026-12-30

### Auditoria de botões, layout e coerência (correções)
- **Medidas:** a linha de abas + botão “Registrar” não quebrava linha e o botão ficava cortado fora da tela em larguras de 360–390 px; agora abas e botão quebram linha com alinhamento seguro.
- **Diário:** os campos Água, Calorias e Proteína dividiam uma linha sem quebra e vazavam o card/viewport em telas estreitas; agora quebram linha com base responsiva. O `Input` também ganhou `minWidth: 0` no texto (no web o input nativo vazava do wrapper em containers flex estreitos; sem efeito no Android).
- **Registrar aplicação:** o modal da aba Injeções agora prefila a **dose programada daquela aplicação** (ex.: 0,5 mg da titulação) em vez da dose-base do tratamento (0,25 mg), evitando salvar a dose errada por distração — igual ao detalhe.
- **Efeitos:** sugestão “Azazia” corrigida para “Azia”.
- Versão 1.15.1 (versionCode 47).

## [1.15.0] — 2026-12-29

### Aplicações — escolher e editar data/horário
- **Registrar aplicação em outro dia:** os modais “Registrar Injeção” (aba Injeções) e “Registrar Aplicação” (detalhe) agora têm **Data da aplicação** e **Horário** (padrão: agora). Se a dose foi adiada e registrada depois, dá para informar a data/horário em que ela realmente aconteceu, inclusive dias anteriores; datas/horas futuras são bloqueadas.
- **Alterar data de dose pendente:** o lápis de edição na aba Injeções agora altera **dose, data e horário programados**; no detalhe, a seção “Dose e data programadas” faz o mesmo. A lixeira do calendário voltou a excluir o agendamento de verdade (antes abria o detalhe).
- **Editar aplicação já registrada:** o detalhe de uma injeção realizada ganhou “Editar aplicação” para corrigir data/horário reais (inclusive anteriores), dose, local e observações, sem duplicar o desconto de estoque. As linhas do Histórico ficaram clicáveis e abrem esse detalhe. Botão “Apliqueição” corrigido para “Apliquei”.
- Utilitários de data/hora em `src/utils/dateTime.ts` com testes unitários (157 testes no total).
- Versão 1.15.0 (versionCode 46).

## [1.14.0] — 2026-12-20

### Planejador — dose personalizada por N aplicações
- Além de “Manter a dose atual”, o Planejador agora permite informar uma **dose personalizada** (ex.: 0,5 mg) e **por quantas aplicações** usá-la antes de retomar a titulação. A prévia mostra o bloco nessa dose e, depois, a titulação segue na próxima etapa maior do plano (ex.: 0,5 mg por 4 aplicações → depois 1 mg), respeitando a duração original de cada etapa; sem etapa maior, permanece na última dose do plano.
- O plano fica salvo no tratamento (colunas `custom_dose` e `custom_dose_count`, migration 014 aditiva e idempotente) e aparece no resumo em Ajustes e Início (“4 aplicações em 0,5 mg”). Backups preservam os novos campos.
- “Criar” no Planejador usa as etapas efetivas mostradas na prévia e atualiza as doses pendentes já agendadas nos mesmos horários para refletirem a dose personalizada, informando quantas foram atualizadas; a aba Injeções também respeita o plano salvo.
- Versão 1.14.0 (versionCode 45).

## [1.13.2] — 2026-12-20

### Correções
- **Widgets Android (toque não abria o app):** o toque nos widgets “Próxima dose” e “Nível estimado” parava de funcionar depois das atualizações automáticas. Patch do `react-native-android-widget@0.14.2` (`patches/react-native-android-widget+0.14.2.patch`, aplicado no `postinstall` e no workflow do APK), alinhado ao upstream 0.24.0: os `PendingIntent` de toque usavam `System.currentTimeMillis()` como request code com `FLAG_CANCEL_CURRENT`, então cada re-render invalidava o toque que o launcher segurava. Agora usam data estável (`rnwidget://…`) com `FLAG_UPDATE_CURRENT`, inclusive no `ListWidget`. O `OPEN_URI` também abre o deep link do próprio app com pacote explícito (`setPackage`), evitando intents implícitos no Android 14+ e outro app assumindo o esquema `shotsy`.
- **Pressão e glicemia (textos encavalados na tendência):** o cabeçalho dos gráficos usava `alignItems: 'baseline'` em linha com quebra e o título sem `flexShrink`, sobrepondo “Pressão arterial (mmHg)” e “Média: …”. Título e média agora ficam empilhados, com a média alinhada abaixo; a linha de período ganhou `flexWrap`.
- Versão 1.13.2 (versionCode 44).

## [1.13.1] — 2026-12-19

### Correções
- **Notificações Android (Adiar e Já apliquei):** os botões agora funcionam mesmo com o app fechado. Um patch nativo do `expo-notifications@0.27.8` (`patches/expo-notifications+0.27.8.patch`, aplicado no `postinstall` e no workflow do APK) trata **Adiar** direto no `NotificationsService`, sem depender do JS: agenda no mesmo canal, mantém o conteúdo, respeita o tempo do botão (30 min / 1 h / 2 h), limita a 2 adiamentos e evita duplicatas. **Já apliquei** e o toque comum abrem o app direto na tela certa via deep link (`/injection/…`, `/vitals`, `/daily-log`, `/progress`, `/measurements`, `/inventory`), com o app fechado ou em segundo plano.
- IDs de categoria sem hífen (recomendação do expo-notifications) e alinhados ao patch nativo.
- Canal Android movido para o gatilho de cada notificação (o `channelId` dentro de `content` era ignorado pelo expo-notifications 0.27 e caía no canal fallback).
- **Manter a dose:** ao ativar “Manter a dose” (em Ajustes ou no Planejador), as doses pendentes já agendadas — inclusive as geradas antes pela titulação, como a 13ª dose — passam a usar a dose atual. Regenerar a agenda com “Manter a dose” também atualiza essas doses pendentes e informa quantas foram atualizadas.
- **Lembretes semanais:** Ajustes → Lembretes agora permite escolher o horário do lembrete semanal de **pesagem** (padrão 09:00) e de **medidas** (padrão 09:30), além de ligar/desligar cada um; a mudança reagenda o lembrete de domingo.
- **Pressão e glicemia:** corrigido o botão “Adicionar” sobrepondo o título “Remédios e horários” em telas estreitas.
- Versão 1.13.1 (versionCode 43).

## [1.13.0] — 2026-12-18

### Lembretes — adiar direto da notificação
- Ações nas notificações locais: **Adiar 30 min / 1 h / 2 h** (conforme Ajustes → Lembretes → Adiar lembrete) e **Já apliquei**. Injeção e remédio diário têm as duas ações; água, pressão e glicemia têm somente “Adiar”.
- O adiamento reagenda uma nova notificação com o mesmo conteúdo e canal, sem abrir o app; limite de **2 adiamentos por lembrete** (depois o botão “Adiar” some).
- Novo roteamento de respostas (`mapNotificationResponse`) e listener registrado no app: “Já apliquei” abre o registro da dose (`/injection/…`); toques abrem a tela correspondente (Injeções, Pressão e glicemia, Diário, Progresso, Medidas ou Estoque).
- O lembrete adiado é cancelado quando a dose é registrada por qualquer caminho. Nova configuração `snoozeMinutes` (padrão 60).
- Limitação conhecida do Expo SDK 50 (expo-notifications 0.27): com o processo totalmente encerrado pelo Android, a resposta da ação é entregue pelo Expo ao abrir o app; com o app em segundo plano/aberto funciona na hora.

### Sequência de adesão e conquistas
- **Sequência de adesão:** semanas locais (segunda a domingo) seguidas com aplicação registrada dentro da tolerância configurada (`adherenceToleranceDays`); dose pendente dentro da tolerância não quebra a sequência. Exibida em **Início** (card de adesão) e no topo de **Progresso**.
- **Conquistas:** nova tela `app/achievements.tsx` acessível por Progresso → “Ver conquistas”, com desbloqueadas (data) e pendentes. Marcos calculados dos registros: 1, 4, 12 e 24 aplicações; 4 e 12 semanas seguidas; primeiro registro de peso; 7 dias seguidos com água ou proteína; variação absoluta de 2, 5 e 10 kg em relação ao primeiro peso, com texto neutro (só o fato, sem julgamento).
- Nova tabela **`achievements`** (migração 013 aditiva: `id`, `key`, `unlocked_at`), guardando apenas a data de desbloqueio; o estado é recalculado ao registrar dose, peso, medida ou diário e ao abrir a tela. Backups/restauração/reset incluem as conquistas.
- Aviso discreto ao desbloquear (sem som nem vibração), com opção em **Ajustes → Rotina e aparência → Aviso de conquistas** (ligado por padrão; `achievementsNotificationsEnabled`).

### Widgets Android (novo APK/build necessário)
- Dois widgets da tela inicial registrados via `react-native-android-widget@0.14.2` (compatível com Expo SDK 50 / RN 0.73.6), 4×2 células e redimensionáveis, atualização periódica a cada 30 min:
  - **Próxima dose:** medicamento, dia/hora e dose; sem agenda mostra “Sem próxima aplicação”. Toque abre a dose pendente (ou o planejador).
  - **Nível estimado:** valor atual da curva pela meia-vida com a legenda fixa “estimado, não é medição”; sem aplicação registrada mostra estado vazio. Toque abre Progresso.
- Dados lidos do mesmo SQLite local, sem duplicar a curva (`resolveHalfLifeHours`/`levelAt`) e sem rede. Tema claro/escuro seguindo o app. Atualizam ao abrir/voltar ao app, ao registrar/editar/excluir doses ou alterar tratamento, tema, privacidade e meia-vida, no horário da próxima dose com o app aberto e pelo menos a cada 30 min pelo Android.
- Privacidade: **Ajustes → Rotina e aparência → Widget na tela inicial → “Ocultar nome do medicamento no widget”** (ligado por padrão; mostra “Próxima aplicação”; `widgetHideMedicationName: true`) e instruções de como adicionar.
- Entry customizado `index.js` registra o handler headless só no Android; plugin configurado no `app.json`. **Não funciona no Expo Go** — requer build de desenvolvimento/prebuild.
- Correção do texto `infoPlist` do iOS de “inje??es” para “injeções”.
- Testes unitários novos de adiamento/roteamento, sequência semanal, conquistas e dados dos widgets (147 testes no total).

## [1.12.2] — 2026-12-18

### Injeções
- **Botão Planejar:** o botão “Planejar” do cabeçalho agora abre a tela **Planejador de doses** (`/dose-planner`) diretamente. Antes ele apenas trocava para a aba interna “Planejar” abaixo da dobra, dando a impressão de que nada acontecia. A aba “Planejar” continua disponível no seletor Calendário · Lista · Planejar com o resumo do plano atual.
- **Apagar doses em massa:** novo modal acessível por “Apagar em massa” (ao lado da contagem de pendentes) e pelo atalho “Apagar doses em massa” em Atalhos. Permite filtrar **Pendentes**, **Com registro** ou **Todas**, marcar doses individualmente ou selecionar/desmarcar todas, e confirma antes de apagar.
  - Exclusão em lote pelo hook `useDeleteInjections`, que remove as doses selecionadas e devolve 1 unidade ao estoque para cada dose já aplicada (mesma regra da exclusão individual), atualizando as consultas de injeções e estoque.
  - Aviso final com a quantidade removida e, quando houver, quantas unidades voltaram ao estoque.

## [1.12.1] — 2026-12-18

### Correções — Ajustes e campos numéricos (Android)
- **Tema do app:** o seletor Claro/Escuro/Sistema agora fica em uma linha própria, com os três botões visíveis e sem sobreposição no celular; a troca aplica e persiste o tema corretamente.
- **Campos numéricos em Ajustes** (faixas de pressão e glicemia, metas diárias, tolerância de adesão, meia-vida, validade e cobertura do estoque): agora usam rascunho local e gravam o valor ao sair do campo. Antes o valor era controlado direto pelo banco e voltava ao número antigo a cada tecla, impedindo apagar/digitar (ex.: trocar 140 por 135) no Android.
- `Input` ganhou `onFocus`/`onBlur` (compatível com os usos existentes).
- Cache de configurações atualizado de forma otimista em `useUpdateSetting`, evitando piscar o valor antigo após salvar.
- Regra de conversão dos campos numéricos extraída para `src/utils/settingsInput.ts` com testes de regressão (campo vazio/inválido, vírgula decimal, zero opcional e limite máximo). Total: 114 testes.
- Inclui a correção do `Dockerfile` que copia `.npmrc` e `pnpm-workspace.yaml` antes do `pnpm install` (layout hoisted exigido pelo Metro no Linux).

## [1.12.0] — 2026-12-18

### Marca e identidade VITRACK
- App renomeado para **VITRACK** no nome exibido, splash, notificações, PDFs/CSV, rodapé e Sobre — mantendo o pacote `com.shotsy.app`, a assinatura e os dados locais de quem atualiza.
- Novo ícone, ícone adaptativo Android, splash e favicon com o símbolo VITRACK; splash em azul-marinho com o slogan.
- Nova paleta azul/neutra, tokens de tema claro/escuro, cartões neutros com ícones coloridos por categoria e componentes base (Card, MetricCard, ToneIcon, FAB, WaterTracker) alinhados ao novo estilo.
- Sidebar e barra inferior com ícones Flaticon coloridos; logo VITRACK em vetor (`BrandMark`) na sidebar, no carregamento e no bloqueio por PIN.
- Créditos dos ícones Flaticon (Flat Icons, Magnific, Flat-icons-com, bqlqn e Royyan Wijaya) no Sobre e em `assets/flaticon/CREDITS.md`.
- Cores de sucesso/erro/aviso ajustadas para contraste AA; testes unitários de contraste atualizados.

### Telas redesenhadas (conforme protótipos aprovados)
- **Início:** cabeçalho com data, cartão de próxima aplicação em destaque (seringa colorida), anel de adesão, cards neutros de Peso, Glicemia, Proteína e Pressão com ícones Flaticon, “Onde aplicar” + “Água” interativos, resumo do dia, atalhos rápidos, atividade recente, alertas dispensáveis de estoque/pressão/glicemia preservados e seção **Insights** mantida (correlações com base de cálculo, não diagnóstico).
- **Injeções:** semana com hoje em azul e status, cartão “Dose de hoje” com registrar/desfazer, abas Calendário/Lista/Planejar, histórico, próximo local de rotação, atalhos e informações de estoque/fase.
- **Efeitos:** humores, sintomas e intensidade, observações, resumo (ativos/resolvidos/duração média), filtros por período e efeitos comuns preservados, com a nota de registro pessoal e “não é diagnóstico”.
- **Progresso:** seletor de período, gráfico de Peso, peso de referência, meta com barra, estatísticas (peso atual, perda total, média semanal, IMC), outras visões (Medidas, Pressão, Glicemia, Alimentação, Doses), fases/linha do tempo, exportar PDF/CSV e relatório de consulta preservados.
- **Ajustes:** perfil local opcional (nome local em `settings.localName`), resumo de privacidade, ajuda/FAQ, grupos com ícones Flaticon — medicamentos e tratamento, metas e faixas pessoais, rotina e tema, privacidade/bloqueio, backup e restauração, sobre/créditos e “Apagar dados deste dispositivo” — com todos os modais e fluxos preservados.

## [1.11.6] — 2026-12-17

### Desempenho ? Alimenta??o
- Adicionar, excluir, editar e desfazer refei??es agora atualizam **diretamente o cache** de refei??es e do Di?rio, sem invalidar e refazer todas as consultas ativas (`foodEntries`, `dailyLogs` de at? 5000 registros usados pelo backup autom?tico e `settings`).
- Removida a invalida??o desnecess?ria de `settings` a cada refei??o; isso tamb?m evita reexecutar efeitos de lembretes/notifica??es enquanto o app est? aberto.
- Resultado: salvar/excluir alimento responde na hora, sem a espera de ~4 segundos causada pelas reconsultas pesadas no Android.

## [1.11.5] ? 2026-12-17

### Corre??o ? erro ao adicionar alimentos no Android
- Corrige **?Text strings must be rendered within a <Text> component?** ao escolher/adicionar um alimento (bot?es ?Adicionar em {refei??o}? e ?Adicionar {g} g em {refei??o}?).
- Causa raiz: o componente base `Button` s? envolvia em `<Text>` quando o filho era uma ?nica string; com texto + valor din?mico (ex.: ?Adicionar em Almo?o?) os peda?os viravam texto solto dentro do `Pressable`.
- `Button` agora agrupa qualquer sequ?ncia de strings/n?meros em um ?nico `<Text>` (ou envolve cada segmento quando h? ?cones/outros elementos), corrigindo todos os bot?es do app de uma vez ? inclusive ?Mostrar mais (N)? dos hist?ricos e ?Ver todos (N)?.

## [1.11.4] ? 2026-12-17

### In?cio
- Rebalanceamento das duas colunas do painel para eliminar o espa?o vazio embaixo dos cards: **Press?o** e **Glicemia** passaram para a coluna da esquerda (junto de Peso, Onde aplicar e Humor); a coluna da direita fica com Ades?o, ?gua, Prote?na, Calorias e Investimento em estoque.
- Layout verificado no desktop e no celular; cards continuam empilhando em largura total quando o espa?o n?o comporta duas colunas.

## [1.11.3] ? 2026-12-17

### Backup e restaura??o
- **Ajustes ? Backup & Dados ? Restaurar Backup**: agora ? poss?vel escolher o **arquivo de backup** exportado pelo Shotsy (`.json` ou `.shotsy.json`, inclusive criptografado) usando o seletor de arquivos do celular/navegador (`expo-document-picker`), sem precisar copiar e colar o conte?do.
- O campo de colar JSON continua dispon?vel como alternativa; backups protegidos pedem a senha no pr?prio modal antes de restaurar.
- Depend?ncia nativa adicionada: `expo-document-picker` (requer este novo APK).

## [1.11.2] ? 2026-12-16

### Corre??es mobile
- Corrige erro **?Text strings must be rendered within a <Text> component?** ao abrir o modal de agendamento em Inje??es (t?tulos estavam como `View` em vez de `Text`).
- In?cio: ?Ades?o? n?o quebra mais letra por letra no celular ? o selo de pr?xima dose foi movido para uma linha pr?pria abaixo do t?tulo.
- In?cio: o t?tulo ??gua? n?o ? mais truncado (??g...?); o card usa padding menor e o texto completo aparece.
- Progresso: o valor de IMC n?o fica mais escondido atr?s dos bot?es de editar/excluir no hist?rico de peso ? agora quebra de linha corretamente em telas estreitas.

## [1.11.1] ? 2026-12-16

### Interface
- Cards e se??es com cores por categoria; ?cones coloridos e distintos no menu lateral e nas abas.
- ?cones coloridos nas p?ginas (Alimenta??o, Medidas, Estoque, Di?rio, Vitais, Progresso, Inje??es, Efeitos, Planejador, Rota??o).
- Fonte local **Plus Jakarta Sans** (OFL) no web; anima??es de entrada com stagger na Home/cabe?alhos e resposta em mola nos cards.
- Copo de ?gua ilustrado (SVG), silhueta ?Onde aplicar? vis?vel em card colorido e corre??o de textos cortados em Ajustes.

### Press?o e glicemia
- **Rem?dios di?rios** com tipo, dose, 1+ hor?rios (at? 3) e lembretes locais di?rios no celular (migra??o 012, backup exporta/importa).
- **Hist?rico profissional**: filtros Tudo/Press?o/Glicemia e per?odo, agrupamento por m?s e pagina??o progressiva (?Mostrar mais?/?Recolher?); mesma pagina??o em peso, medidas, composi??o, fotos, inje??es, efeitos resolvidos e lotes arquivados.
- **Faixas de refer?ncia** separadas para press?o e glicemia, j? ativas por padr?o com valores informativos do Minist?rio da Sa?de e cita??o na tela (edit?veis; n?o ? diagn?stico).
- **Alertas no In?cio** quando press?o/glicemia passam da faixa configurada; agora podem ser **dispensados** e voltam com nova medi??o.

### Lembretes (Ajustes)
- Novos lembretes locais: ?gua, medir press?o e medir glicemia com **1 a 3 hor?rios por dia**, al?m de estoque acabando/validade e lembretes semanais de pesagem/medidas.
- **Estoque acabando**: limite configur?vel de **1 a 30 doses restantes** (padr?o 2), com pr?via do pr?ximo aviso, al?m do alerta de validade.
- Hor?rios e switches sempre vis?veis/edit?veis (no navegador ficam salvos, mas o alerta do sistema s? dispara no app do celular).
- Permiss?o `SCHEDULE_EXACT_ALARM` no Android e corre??o das tabelas limpas no reset do app (web e nativo).

## [1.11.0] — 2026-12-15

### Android — correções
- Adicionado `scheme: "shotsy"` no `app.json`: corrige o erro **“Cannot make a deep link into a standalone app with no custom scheme defined”** que aparecia ao abrir o APK standalone.
- Corrigidos os rótulos das abas inferiores (**Início**, **Injeções**, **Efeitos**, **Progresso**, **Ajustes**) que apareciam com caracteres quebrados.

### Alimentação
- Nova tela **Alimentação** (`/food`): refeições, busca rápida com favoritos/recentes, porções em gramas ou caseiras,
  alimentos personalizados, refeições salvas (combos) e atalho “só proteína”.
- Base offline **TACO 4ª edição (NEPA/UNICAMP, 2011)** com 597 alimentos, gerada por `scripts/import-taco`.
- Proteína das refeições sincroniza com o Diário (`protein_override` explícito); gráfico semanal com meta e média.

### Medidas, composição e fotos
- Tela **Medidas** (`/measurements`, antiga `/body-measurements` redireciona): medidas configuráveis (inclui abdômen e pescoço),
  cm/polegadas, relações cintura/quadril e cintura/altura neutras.
- Composição corporal na mesma data/hora do peso, aparelho/fonte, gráfico peso × massa magra × massa gorda e
  comparativo “Do que mudou” somente no mesmo aparelho (valores calculados sinalizados).
- **Fotos de progresso** locais (JPEG recompresso sem EXIF/GPS), comparação lado a lado, exclusão individual ou só das fotos;
  backup pergunta se inclui fotos (padrão: não). Requer `expo-image-picker` e `expo-image-manipulator`.

### Fases do tratamento
- Fases definidas pelo usuário: **Titulação, Manutenção, Redução e Encerrado/pós-tratamento**, com histórico.
- Manutenção/Redução: plano livre no Planejador, sem titulação automática; aviso fixo de orientação médica.
- Pós-tratamento: pausa agendamento mantendo acompanhamento; Home mostra última dose e dias desde ela; Progresso mostra
  linha do tempo do tratamento e variação de peso em 7/30/90 dias.
- Estoque: encerrar pergunta sobre doses futuras e arquivamento de lotes; lotes arquivados saem de saldo/alertas mas ficam no gasto total.
- Adesão ignora doses fora da fase atual e após o encerramento. Fases entram em PDF/CSV, relatório de consulta e backup.

### Estoque, Planejador, Vitais e Rota??o
- Estoque: baixa no lote com validade mais próxima, dosagem por lote, alerta de cobertura das próximas N doses,
  “dura até ~DD/MM”, gasto no mês e custo por dose aplicada (também na Home).
- Planejador: dose pt-BR, intervalo mínimo do catálogo com confirmação, horizonte de agenda, detecção de duplicatas
  com Desfazer, dose retroativa, etapa derivada das doses aplicadas e linha do tempo de marcos.
- Vitais: edição de registros, contexto (jejum etc.), pulso/braço, gráficos 7/30/90 dias com média, unidade preferida,
  faixas de referência opcionais (desligadas por padrão) e inclusão nos relatórios.
- Rota??o: ciclo editável (ativar/desativar e ordenar), mapa maior com histórico e reações por local, recomendação
  pré-selecionada ao registrar injeção.
- Diário: metas de água/proteína com atalhos, gráficos semanais e por dia após injeção, rascunho autossalvo e aviso
  de alterações não salvas; correção do card Humor.
- Ajustes: tolerância de adesão, meia-vida do tratamento, faixas de vitais opcionais, alertas de estoque, metas diárias,
  reset com backup automático e confirmação digitada, backup automático periódico e armazenamento persistente.
- Migrações 004–011 aditivas; compatibilidade com backup v1.10.1 coberta por teste.

## [1.10.1] — 2026-12-15

### Estoque
- Registrar uma aplicação desconta **1 dose** do item mais antigo com saldo.
- **Excluir** uma aplicação já registrada devolve a dose ao estoque.
- **Editar o status** para/a partir de "aplicada" também movimenta o estoque.
- Reabrir uma aplicação já registrada não desconta de novo (idempotente).

## [1.10.0] — 2026-12-15

### Design system
- **Tema azul**: marca em azul (`#0369a1` texto/ações, `#0284c7` ícones, `#38bdf8` destaque),
  substituindo o verde em toda a interface; ícones e splash regenerados em azul.
- Tokens completos: paleta neutra (fundo branco, cards `#f5f5f5`), cor de marca única,
  cores semânticas por categoria (dose, peso, efeito, humor, pressão, glicemia, meta),
  tipografia, espaçamento, raio de card 22, movimento e breakpoints.
- Tema claro remapeia automaticamente os valores legados; dark mode preservado.

### Componentes
- `Card` flat (sem borda/sombra), `Button` pílula com foco visível e alvo de 44px,
  `Badge` pílula, `Input` preenchido com foco na marca.
- Novos: `MetricCard`, `ProgressBar`, `ProgressRing`, `LineChart`, `BarChart`,
  `Stepper`, `WeekStrip`, `FAB`, `EmptyState`, `Skeleton`, `WaterTracker`.
- Abas: ícone ativo preenchido/escuro, inativos cinza, barra plana.

### Início
- Novo dashboard com faixa semanal (concluído/pendente/hoje) e sequência de dias.
- Grid masonry de duas colunas: peso com linha e meta, locais de aplicação,
  adesão em anel, pressão, glicemia, investimento e humor em barras.
- **Água**: copo com preenchimento e botões −/+ de 250 ml, salvo no diário do dia.
- FAB para registrar a próxima dose.

### Planejador e histórico
- Prévia do planejador mostra 4 doses (antes 8) e resume o restante em uma linha.
- Histórico de injeções virou lista compacta (uma linha por dose) com "Mostrar mais",
  em vez de cartões grandes.

### Pressão e glicemia
- Modal com `KeyboardAvoidingView` e rolagem com `keyboardShouldPersistTaps`,
  garantindo que o botão Salvar fique acessível com o teclado aberto no Android.

### Progresso
- Meta de peso com anel de progresso e resumo (inicial, atual, previsão).
- **Jornada de peso + doses** no estilo "Results": linha muda de cor por faixa de dose,
  etiquetas de dose, meta tracejada e filtro de período (30/90/180/tudo).

## [1.9.7] — 2026-12-14

### Aba Injeções — Calendário + edição inline
- Substituição da lista de cards grandes por **calendário mensal** (mesmo padrão do Planejador).
- Dias com agendamento marcados com ponto verde; dia atual com borda; dia selecionado em destaque.
- Ao tocar no dia, abre a **lista compacta** das doses daquele dia com **edição de dose direta** (salva no banco sem abrir detalhe).
- Ações por dose: **Registrar aplicação** (check), **Editar dose** (lápis), **Excluir** (lixeira).
- Botão “Planejar” no cabeçalho da seção leva ao Planejador completo.

### Segurança
- Ícone da tela de bloqueio trocado de cadeado (`lock-closed`) para **escudo** (`shield-checkmark`).

### Infra/Correções
- `random.ts` novo: `randomBytes` com fallback seguro (evita crash em Hermes antigos sem `crypto.getRandomValues`).
- `pin.ts` e `encryptedBackup.ts` migrados para usar `randomBytes` local.
- `resetDatabase()` agora limpa também `vital_signs`, `daily_logs`, `inventory_items`.
- Lint/TypeScript/Unit tests limpos.

## [1.9.6] — 2026-12-13

### Planejador de doses
- Tela reorganizada em **duas colunas** no desktop: configuração e prévia lado a lado.
- **Titulação** virou uma faixa compacta (etapa atual destacada), sem cartões gigantes.
- **Prévia** em lista curta (8 doses, carimbo do primeiro dia e faixa de doses).
- **Agendadas** agora é um **calendário**: dias com injeção marcados; ao tocar no dia,
  aparecem as doses daquele dia e dá para **editar a dose ali mesmo** ou excluir.
- Ações “Criar” e “Adicionar única” ficaram menores e juntas da prévia.

## [1.9.5] — 2026-12-13

### Telas mais compactas e profissionais
- **Diário**: escalas em linhas curtas (2 colunas no desktop), calendário com células de
  altura fixa e resumo de dias registrados; cabeçalho de data corrigido (“13 de dezembro”).
- **Injeções**: cartões de próximas mais baixos, ações em ícones de 36 px e resumo enxuto.
- **Início**: prévia da próxima injeção mais compacta.
- **Efeitos colaterais**: resumo com ativos/resolvidos/duração média, cartões com faixa de
  severidade, histórico em lista e chips de efeitos comuns.
- **Estoque**: cartões de resumo com ícones, barra de doses restantes, validade/vencimento,
  custo por dose e ações em ícones.
- **Progresso**: ícones dos relatórios e dos estados vazios coloridos.
- Telas com barra flutuante ganharam espaço inferior para o último item não ficar escondido.

> Nenhuma alteração de dados, medicamentos ou doses.

## [1.9.4] — 2026-12-13

### Pressão e glicemia (opcional)
- Nova tela **Pressão e glicemia** (Ferramentas / cards no Início) para registrar medidas
  **só quando o usuário quiser**: pressão (sistólica/diastólica) e glicemia.
- Glicemia aceita **mg/dL ou mmol/L**, com conversão automática ao trocar a unidade.
- Histórico com data/hora, observações e exclusão; última medida em destaque.
- O app **não interpreta** os valores nem dá diagnóstico — é registro pessoal para levar
  às consultas.
- Tabela `vital_signs` criada por migração aditiva (nada existente é alterado).

### Rotação de locais
- Cards de “Estatísticas por Local” em **duas colunas**, sem texto cortado nem card vazando
  para fora da tela.
- Número do passo da rotação com contraste correto (branco no círculo verde).

## [1.9.3] — 2026-12-13

### Mapa corporal
- O desenho improvisado deu lugar a uma **silhueta humana frontal real** (corpo inteiro),
  em **domínio público (CC0)** — sem contorno, na cor da superfície, legível nos dois temas.
- Pontos recalibrados sobre a anatomia: abdômen **ao lado do umbigo**, coxas na metade da
  coxa e braços no braço, com halo que recorta o ponto do corpo.
- Mesmo componente no Início e na Rotação; no Início o desenho ficou maior.

## [1.9.2] — 2026-12-13

### Design system e ícones
- **Nenhum emoji como ícone**: toda a interface passou a usar ícones vetoriais (biblioteca já
  usada no app) com tamanho e cor do tema. Emojis antigos de medicamentos continuam gravados
  no banco, mas são traduzidos para ícones na exibição — sem migração e sem alterar tratamentos.
- Componente único `AppIcon`, com mapa semântico (dose, peso, sintomas, diário, estoque,
  rotação, dinheiro, calendário, relatório…) e escala de tamanho em `tokens.ts`.
- Cards passam a usar a cor de borda do tema (corrige a borda clara no modo escuro).
- Modais com o mesmo raio dos cartões e corpo rolável: o rodapé (Cancelar/Confirmar) não
  fica mais cortado em telas baixas.

### Acabamento visual
- Fundo mais claro e neutro, bordas suaves e **cartões com raio maior e sombra difusa**.
- **Barra de navegação flutuante** (cantos arredondados, sem linha superior).
- **Progresso**: novo gráfico **Peso + doses (90 dias)** com dois eixos, grade, legenda e
  leitura da última dose.
- Início: “Iniciado hoje” em vez de “0 meses e 0 dias”; variação de peso mostra a data real
  quando a última medição é antiga.
- Nenhuma alteração em medicamentos, doses ou dados existentes.

## [1.9.1] — 2026-12-13

### Mapa de aplicação
- O boneco deixou de ser feito de retângulos soltos e passou a ser um **desenho vetorial de
  corpo inteiro** (cabeça, tronco, braços e pernas em linha única), próximo da referência.
- Pontos de abdômen reposicionados para **ao lado do umbigo** (não no peito); coxas e braços
  nos lugares corretos.
- Continua simples: um toque no ponto abre a rotação; o local sugerido fica preenchido.

## [1.9.0] — 2026-12-13

### Início profissional (nova direção visual)
- Cards grandes de **Peso inicial, Peso atual, Perda total e Próxima dose** (com “Hoje/Amanhã”
  e tempo de tratamento), substituindo os cards pequenos.
- **Investimento total** com valor pago e doses aplicadas, quando há estoque cadastrado.
- **Registro rápido** em blocos de duas colunas (dose, peso, sintomas, diário, estoque, rotação).
- **Medidas**: humor (últimos registros do diário) e peso em 7 dias.
- **“Onde aplicar”** no Início: desenho simples do corpo com o local sugerido, área e rotação.
- Componente único `BodySiteMap` reutilizado no Início e na Rotação; nomes simples
  (Abdômen/Coxa/Braço, esquerdo/direito).

> Pressão e glicose do layout de referência **não** foram adicionadas: o app não coleta esses
> dados e não vai exibir números fictícios.

## [1.8.0] — 2026-12-13

### Editar dose
- **Dose por aplicação**: na injeção pendente, “Dose programada” agora é editável e salva só
  aquela aplicação (ex.: manter 2,5 mg em vez de 5 mg).
- Atalho de **editar dose** (lápis) direto na lista de próximas injeções.
- A lista mostra a dose de cada aplicação.

### Manter a dose no planejador
- Interruptor **“Manter a dose atual”** na tela do Planejador: grava no tratamento e regenera
  a prévia sem titulação.
- Aviso quando a titulação aumentaria a dose (“a titulação aumentaria para X em dd/mm”),
  com a opção de manter a dose base.
- Prévia e geração usam a mesma decisão (nada de divergência).

## [1.7.0] — 2026-12-13

### Segurança local (PIN e biometria)
- Bloqueio opcional por **PIN de 4 a 8 dígitos**, guardado como **PBKDF2-SHA256 com salt**
  (o PIN nunca é armazenado em claro).
- Bloqueia ao abrir o app e ao voltar do segundo plano; a navegação é preservada após
  desbloquear (o app não reinicia no Início).
- **Biometria** opcional no Android (`expo-local-authentication`), com fallback para PIN e
  aviso na web.
- 6 testes unitários de PIN/criptografia/base64.

### Backup criptografado
- Exportação JSON pode ser protegida por **senha do usuário** (AES-256-GCM + PBKDF2,
  envelope versionado, integridade garantida pelo GCM).
- Importação reconhece o envelope, pede a senha, **valida versão/estrutura** e só então
  aplica os dados; senha errada ou arquivo alterado falham sem tocar no banco.
- Teste real: exportou (58 KB), reimportou e reconheceu 88 registros existentes sem duplicar.

## [1.6.0] — 2026-12-13

### Estoque e custo
- Tabela `inventory_items` (doses compradas/restantes, validade, preço, compra) com índice.
- **Desconto automático** de 1 dose ao registrar aplicação (item mais antigo com saldo).
- Avisos com **2 doses ou menos** e **validade em até 30 dias** na tela de Estoque e em Injeções.
- Resumo de doses, gasto total e custo médio por dose; 6 testes unitários.

### Meta de peso
- Peso-alvo e data em `settings`, com validação (30–300 kg, data no futuro).
- Card na tela de Progresso com percentual do caminho e **previsão pela tendência** recente;
  sem dados suficientes, informa isso.
- **Linha da meta** no gráfico de peso.
- 4 testes unitários (validação, progresso, tendência, previsão).

### Relatório para consulta
- Builder puro `consultationReport` (resumo, peso, aplicações, efeitos por gravidade e
  observações do diário em 90 dias) reutilizando `exportReportPdf`.
- Card “Relatório de consulta” na tela de Progresso (web e Android).
- 4 testes unitários.

### Qualidade (#9, parte)
- Comentário desatualizado do CDN corrigido.
- Telas do admin que só mostravam “indisponível” (usuários, analytics, exports) ocultas
  no dashboard quando não há dados no servidor.
- Aviso fixo “não substitui orientação médica” no Planejador, em Injeções e no cadastro
  de tratamento.

## [1.5.0] — 2026-12-13

### Insights automáticos
- `src/utils/insights.ts`: cruza aplicações, efeitos, peso e diário com regras descritivas.
- Só aparecem com um mínimo de registros (constante `MIN_DAILY_LOGS` etc.).
- Linguagem de **correlação** (“tende a”), com a **base de cálculo** em cada card e aviso de
  que não indica causa nem substitui orientação médica.
- Regras: apetite ao longo do ciclo, efeito mais registrado, tendência de peso,
  água × energia e aderência.
- 8 testes com dados sintéticos (incluindo ausência de dados e mínimo de registros).
- Seção “Insights” no Início.

## [1.4.0] — 2026-12-13

### Diário diário
- Nova tabela `daily_logs` (uma entrada por data, índice único) com apetite, ruído alimentar,
  energia e humor (1–5), água (ml), proteína (g) e observações. Migração aditiva.
- Hook `useDailyLogs` (`useDailyLog`, `useSaveDailyLog` com upsert por data, `useDeleteDailyLog`).
- Tela `/daily-log`: registro rápido do dia, navegação por dia, salvar/excluir e
  **histórico em calendário** com marcação dos dias registrados.
- Atalho “Diário do dia” no Início e item “Diário” na sidebar.
- 6 testes unitários de datas/calendário/escalas.

## [1.3.0] — 2026-12-13

### Curva estimada de nível do medicamento
- Nova coluna opcional `medications.half_life_hours` (migração aditiva, sem tocar em dados).
- Lógica pura em `src/utils/medicationLevel.ts`: decaimento exponencial (0,5^(t/meia-vida)),
  soma de doses, ignora doses puladas/perdidas e doses futuras.
- Componente `MedicationLevelChart` na tela de Progresso, com período **30/90 dias**.
- **Sem meia-vida cadastrada a curva não aparece** e a tela explica como habilitar
  (Ajustes → Catálogo → medicamento personalizado → “Meia-vida (horas)”).
- Texto fixo deixando claro que é **estimativa matemática**, não medição nem orientação médica.
- 7 testes unitários: dose única, várias doses, dose pulada, histórico vazio, meia-vida
  inválida, amostragem/pico e dose futura.

## [1.2.3] — 2026-12-13

### Qualidade (lint de verdade)
- **ESLint configurado** (ESLint 8 + `eslint-config-expo` + resolver de alias `@/`).
  `pnpm lint` agora existe e passa com **0 problemas**.
- CI executa **lint** antes dos testes e do APK.
- Corrigidos: hooks com dependências (`useCallback`), imports não usados, aspas em JSX,
  ambiente Node para a API e o botão “Ver mais” dos efeitos (antes era `onPress={() => {}}`).

### Visual
- **Injeções**: faixa de resumo (Próximas · Realizadas · Aderência) e cartão de dose
  atrasada destacado em vermelho.
- **Efeitos**: filtros **Todos / Ativos / Resolvidos** com contagem; “Mostrar mais”
  pagina os resolvidos de verdade.

## [1.2.2] — 2026-12-13

### Catálogo e busca
- **Catálogo recolhido** por padrão nos Ajustes: mostra só os medicamentos personalizados e um
  botão “Ver catálogo (N)”. A página ficou bem mais curta.
- Ao expandir, há **busca** por nome ou princípio ativo (ex.: “mounjaro” filtra na hora).
- **Busca no seletor de medicamento** do formulário de tratamento — não é mais preciso rolar
  a lista inteira para achar um remédio.

### Lembretes honestos
- Removida a **“Antecedência (dias)”**: ela não agendava nada.
- Também saíram “Mudança de dose” e “Reabastecimento”, que só guardavam uma preferência sem
  enviar notificação. Ficou apenas o lembrete de injeção (real) e o horário.
- Uma nota na tela explica por que os outros não existem.
- Configurações padrão limpas (sem chaves órfãs de recursos que não existem).

## [1.2.1] — 2026-12-13

### Intervalo da toma
- **Agendar injeções**: seletor “A cada quantos dias é a toma?” com **Padrão, 5d, 7d, 10d,
  14d, 15d e 30d**. O valor do tratamento já vem selecionado; 5 e 15 ficam na mesma linha.
- Quando o intervalo é personalizado, o “Dia da semana” some (não influencia a agenda) e o
  texto explica a regra.
- **Cadastro do tratamento**: a pergunta do intervalo subiu para antes da frequência e o
  seletor de dia virou “Dia da toma”, exibido só quando faz diferença.
- Corpo dos modais de injeção agora rola: em telas baixas o botão de confirmar não sai mais
  da tela.

## [1.2.0] — 2026-12-13

### Interface
- **Sidebar no desktop** (≥960 px): navegação lateral com Início, Injeções, Efeitos, Progresso,
  Ajustes e Ferramentas (Planejador, Rotação); a barra inferior desaparece nesse tamanho.
  No mobile/tablet tudo continua em abas inferiores.
- **Dashboard com período**: 7, 30 ou 90 dias. Injeções realizadas, aderência, variação de peso
  e gráfico usam **apenas dados reais** do período selecionado.
- **Atividades recentes**: injeções, efeitos e pesos do período, ordenados por data.
- Atualização por “puxar para atualizar” agora invalida as consultas de verdade (antes era um
  `setTimeout` de 1 s).
- Estado vazio do gráfico com ação para registrar peso.

## [1.1.0] — 2026-12-13

### Segurança (API)
- Token de sessão do admin agora é guardado como **SHA-256**; sessões antigas são invalidadas.
- **CSRF**: escritas autenticadas por cookie exigem `x-requested-with: shotsy-admin`.
- **CORS**: sem `ALLOWED_ORIGINS`, somente a própria origem (antes aceitava qualquer uma).
- Cookie `Secure` apenas em HTTPS (corrige login que não colava em produção HTTP).
- Rate limit dedicado ao login (10/15 min) além do global.
- Auditoria de login, falha, logout, revogação e mudanças de configuração (IP/UA, 180 dias).
- Sessões: expiração configurável (1–168 h), listagem, “encerrar outras”, limpeza de expiradas.
- Login por link (`?token=`) implementado com token de uso único e validade.
- Erros genéricos, 400/413/404 em JSON, `X-Request-Id`; métricas agora exigem admin.
- Token não é mais devolvido no corpo para o navegador (`x-client: native` recebe).

### Painel administrativo
- Tela **Segurança** real: servidor, TTL de sessão, sessões ativas, revogação e auditoria.
- **Logout** no painel (não existia).
- Analytics e Exportações deixaram de usar dados fictícios; explicam a indisponibilidade
  no modo local-first.
- Ações de usuário fictícias removidas.

### Infra
- Healthcheck do Docker passa a usar `/api/health` (testa a API de verdade).
- Entrypoint supervisiona a API; container reinicia se ela cair.
- `src/api/package-lock.json` + `npm ci` (build reprodutível).
- PostgreSQL/Redis sem uso removidos do compose (com senha padrão).
- Nginx: CSP, Permissions-Policy, `server_tokens off`, limite de corpo.
- `JWT_SECRET` (não usado) removido das variáveis e do compose.

### Web
- `sql.js` deixou de ser carregado de CDN: os arquivos ficam em `public/sqljs` e são
  servidos pelo app. A CSP ganhou `wasm-unsafe-eval` e o MIME `application/wasm`.
  Sem internet (ou com CSP), o banco continua abrindo; nenhuma requisição vai a terceiros.

### Testes e documentação
- 14 testes de contrato/segurança da API e 10 testes de regras de dose/datas.
- `pnpm test` / `pnpm test:api` / `pnpm test:unit`.
- README, DEPLOY, .env.example reescritos; `AUDIT_REPORT.md`, `IMPLEMENTATION_PLAN.md`,
  `CHANGELOG.md` adicionados.

### Notas de upgrade
- Todas as sessões do admin são invalidadas (faça login novamente).
- `JWT_SECRET` deixou de ser obrigatório; pode ser removido do `.env` da VPS.
- Sessões passam a expirar em 12 h por padrão (ajustável no painel ou por env).

---

## [1.0.10] — 2026-12-13
- Barra de rolagem removida no desktop (rolagem por roda/trackpad/teclado mantida).
- Barra fina preservada em dispositivos de toque.

## [1.0.9] — 2026-12-13
- Modais centralizados no desktop (faltava `alignItems`).
- Seletor de horário com lista de opções válidas (web e Android).
- Android: JSON de titulação inválido não derruba mais a tela; `ErrorBoundary`, abertura
  de banco sob demanda e lembretes protegidos.

## [1.0.8] — 2026-12-13
- Intervalo “Padrão” (não transforma tratamento diário em semanal).
- Geração de agenda substitui pendentes (sem duplicar) e atualiza a lista.
- Dose aplicada editada é salva; injeções atrasadas aparecem com selo.
- Backup real na web (Blob), com pesos/injeções/efeitos; importação idempotente.
- Datas com máscara/validação e data de início editável.
- Efeitos ativos filtrados corretamente; badge no tema escuro; mapa corporal corrigido.
- Removidas opções fictícias (biometria, backup automático, idioma/unidades).

## [1.0.7] e anteriores
- Correções de tema escuro (`#fff`), declaração de `@react-navigation/native`, remoção de
  “2× ao dia”, catálogo com fontes de bula, deploy Docker e APK via CI.
