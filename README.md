# GAV Gestão

Um app simples para organizar o dia a dia da sala: a limpeza das ASGs, a conferência do freezer e dos armários pelos garçons e a rotina do administrativo, tudo num lugar só, no celular ou no computador.

Ele nasceu para substituir planilhas, prints e mensagens soltas no WhatsApp. Cada pessoa abre o app, vê o que é dela e registra o que fez. A gestão acompanha tudo de uma tela só.

---

## Quem usa e o que cada um vê

| Perfil | O que faz no app |
|---|---|
| **Gestão** | Vê tudo. Configura listas, cômodos, itens da contagem, caixas e acessos. Recebe os avisos do que precisa de atenção. |
| **ASG** | Escolhe a lista do dia, conclui as tarefas com foto ou justifica o que não deu para fazer. |
| **Garçom** | Confere os itens do freezer e dos armários do Bar nos turnos habilitados. |
| **Assistente de contratos** | Cronograma, auditoria de contratos e chamados. |
| **Analista administrativo** | Cronograma, notas fiscais de parceiros, pedidos e caixas. |

A gestão pode liberar outras áreas para uma pessoa específica, se precisar. Todo gestor tem o mesmo acesso, inclusive os cadastrados por outro gestor.

**Resumo do dia:** na primeira vez que a pessoa abre o app no dia, aparece um popup com o que é dela:
- **assistentes:** tarefas de hoje, atrasadas, o que espera o aceite e as pendências das áreas delas;
- **gestão:** tudo o que precisa de atenção (atrasos, pagamentos aguardando, caixas para repor, contratos, pedidos, contagens), como está cada pessoa do administrativo e o andamento do salão e da limpeza;
- **garçons:** as contagens do dia;
- **ASGs:** a lista do dia.

Tocar num item leva direto para a tela certa. No mesmo dia, o resumo não aparece de novo.

**Notificações:** cada pessoa ativa no **Perfil** (ou no convite do resumo do dia). Os avisos chegam no celular ou no computador **mesmo com o app fechado**:
- **todos:** um bom dia às 7h30 com o resumo (dá para desligar no Perfil);
- **assistentes:** tarefa nova, tarefa criada por uma colega para aceitar, transferência para aceitar, a resposta às que enviaram e contrato novo para auditar (para quem audita). O bom dia diz o que tem: "3 tarefas para hoje · 1 pontual em aberto · 2 contratos sem auditoria";
- **gestão:** pagamento novo para transferir, pedido com pendência, cadastro aguardando aprovação e correção de contagem; o bom dia já diz quantos de cada estão esperando;
- **garçons:** a resposta ao pedido de correção da contagem.

Cada aviso chega **uma vez só** e não se repete no popup do app (lá fica só o que pede resposta, como aceitar uma tarefa). No computador, a notificação aparece no canto da tela, como a de qualquer programa; se o computador estava desligado às 7h30, o bom dia aparece quando ele for ligado e o navegador abrir (até o fim da tarde). Tocar na notificação abre a tela certa. Quem fez a ação não recebe o próprio aviso. Ao sair do app, o aparelho para de receber os avisos daquela pessoa. No **iPhone**, as notificações só funcionam com o GAV na Tela de Início (Safari → Compartilhar → Adicionar à Tela de Início, iOS 16.4 ou mais novo).

---

## Como cada parte funciona

### Limpeza
As tarefas ficam em **listas**, e cada lista é liberada para uma ou mais ASGs. Ao entrar, a ASG escolhe a lista do dia e vai marcando as tarefas, com foto tirada na hora quando é obrigatória. O que não foi feito volta como atrasado. Se duas ASGs pegam a mesma lista, o que uma conclui aparece concluído para a outra.

A gestão acompanha o andamento, as justificativas e as fotos. As fotos são apagadas sozinhas depois de 30 dias.

### Salão e Bar

Os garçons contam a geladeira (freezer) e os armários do Bar **na entrada e na saída de cada turno**, no lugar da comanda com baixa item por item. Cada item recebe um número, inclusive zero, e a equipe pode continuar uma contagem iniciada por outra pessoa. A entrada só pode ser feita antes da saída do mesmo turno. Ao abrir a conferência, o garçom escolhe o turno numa tela própria e confirma; se o turno não bate com o horário, o app pergunta de novo. A reposição acontece no começo do turno: o administrativo acompanha até o estoque e dá a baixa, o garçom repõe a geladeira e os armários e só então conta a entrada (o app avisa isso na tela da entrada e na hora de enviar).

Em **Salão → Conferências do Bar**, a gestão vê as quatro contagens do dia (dia entrada, dia saída, noite entrada, noite saída): **usou** = entrada − saída do turno; **repôs** = entrada − saída anterior. O que diminuiu na passagem de turno ou aumentou durante o turno aparece em "Diferenças a conferir". A gestão corrige números pelo calendário.

Em **Salão → Auditoria da reposição**, para 7, 15 ou 30 dias, o que foi reposto pelas contagens é comparado com o que saiu do depósito do Bar (baixas lançadas no Estoque e diferenças negativas dos balanços administrativos). O app **não** dá baixa sozinho no depósito: a diferença indica quais registros precisam de conferência. O item aparece como "Sem comparação" quando falta vínculo com o estoque ou nenhuma passagem pôde ser comparada. Se parte do período tem dados incompletos, aparece como "Comparação parcial".

**Salão → Itens do Bar** é o cadastro usado tanto na conferência quanto no estoque do Bar. Incluir, renomear ou remover um item altera a lista nos dois lugares. Cada fluxo mantém seus próprios números e histórico.

### Administrativo
- **Cronograma:** tarefas com data, repetidas ou pontuais (até alguém concluir). As assistentes veem as tarefas do dia umas das outras, podem concluir a da colega e transferir uma tarefa. Quem recebe precisa aceitar. Elas também podem criar tarefa para uma colega, que só entra na lista dela depois do aceite. Os avisos aparecem num popup.
- **Contratos:** a auditoria segue as colunas da planilha da sala. Cada item recebe verde, amarelo ou vermelho, e a gestão tem um painel com os erros do mês.
- **Chamados:** número, data e descrição, com botão para copiar no modelo da sala.
- **Notas fiscais:** uma linha por parceiro em cada mês (nota recebida, baixa nos vouchers com o PDF anexado, lançada no Zeev). Aceita mais de uma nota por parceiro e tem a opção "Sem nota este mês".
- **Pedidos:** registro rápido na chegada. Depois vêm a nota fiscal escaneada e o lançamento no Zeev, já com a data do pagamento programado. O andamento fica nos comentários.
- **Caixas:** cada equipe tem um **valor fixo**. A sobra de um mês passa para o seguinte e a gestão registra a reposição. Cada pagamento tem recibo para imprimir e assinar, anexo da nota ou do recibo e observação opcional. A exportação gera a planilha no modelo "SPIFF - BASE".

### Estoque

O administrativo autorizado registra **entradas**, **baixas** e **balanços** em **Estoque → Lançar**. As áreas são Administrativo, Recreação, Bar e Limpeza. No Bar, o catálogo vem do Salão, e o saldo do estoque é apurado pelos seus próprios lançamentos. Em **Meus lançamentos**, a equipe consulta e revê os próprios registros recentes.

A gestão configura os itens, acompanha saldos e histórico e gera o **Pedido do mês**. O cálculo usa a média dos últimos 30 dias, considerando baixas e diferenças negativas dos balanços do estoque. A sugestão cobre os próximos 30 dias, com margem de segurança, descontando o saldo disponível. Saldo negativo pede conferência e entra como zero nessa conta. As quantidades podem ser ajustadas antes de copiar ou baixar a planilha.

As contagens antigas já gravadas como movimentações de Estoque permanecem no histórico e entram no cálculo quando estão dentro da janela. As conferências atuais do freezer e dos armários ficam no histórico do Salão.

### Avisos
A gestão manda avisos em **Pessoas → Avisos**: para todos, para um ou mais setores (Limpeza, Salão, Administrativo, Gestão) ou para pessoas escolhidas. O aviso chega como notificação (para quem ativou) e aparece **uma vez** ao abrir o app, até a pessoa tocar em **Li e entendi**. A gestão vê quem já leu e quem ainda não. Cada pessoa também vê os últimos avisos no **Perfil**.

**Nada se repete:** o que cada pessoa já viu (resumo do dia, novidades, avisos) fica guardado no banco. Visto no celular, não aparece de novo no computador. E o que já chegou como notificação em algum aparelho da pessoa não volta como popup ao abrir.

Tudo o que é registrado guarda **quem fez e quando** (botão Histórico). Pagamento não se apaga: é cancelado e continua no histórico.

---

## Privacidade e segurança

Os dados ficam no **Supabase**, e o próprio banco decide quem pode ver o quê. Não é só a tela que esconde.

- **Sem login, nada abre:** nenhuma tabela, nenhuma função, nenhum arquivo.
- **Cada um vê só o que é seu:**
  - e-mails da equipe, só a gestão;
  - registros da limpeza, só gestão e ASGs;
  - histórico de contagens, só a gestão;
  - no administrativo, cada pessoa vê só as áreas liberadas para ela.
- **Notificações:** a mensagem vai cifrada para cada aparelho; a fila e os aparelhos cadastrados não são lidos por ninguém do app, e cada um só cadastra ou remove o próprio aparelho.
- **Arquivos privados:** fotos, PDFs, notas e recibos ficam em área privada e abrem por um link que expira em poucos minutos. As fotos das limpezas aceitam só JPEG de até 3 MB; os anexos, PDF ou imagem de até 10 MB.
- **Senhas:** pelo menos 10 caracteres, com letras e números, inclusive quando a gestão define a senha de alguém. Cadastro feito pelo site só entra depois que a gestão aprova.
- **Texto digitado é só texto:** nunca vira código na tela, e planilhas exportadas não carregam fórmulas escondidas.
- **Repositório público:** não tem e-mail, senha nem chave secreta. A chave que aparece no site é a "publishable", feita para ficar à vista; sozinha, ela não abre nada.
- **Testes automáticos** conferem tudo isso a cada mudança.
- **Security Advisor do Supabase:** nenhum erro. Os avisos que sobram são das ações que o app usa de propósito (todas conferem quem está pedindo) e da proteção contra senhas vazadas, que só existe no plano pago.

---

## Preparar outra operação

Use um projeto Supabase e uma publicação próprios para cada operação. Em `operation.js`, preencha `supabaseUrl`, `supabaseKey` (chave pública `publishable`) e `name`. Use `useGavCatalog: false` para iniciar com listas de limpeza e itens de contagem vazios. Os dados de uma instalação existente são carregados do seu banco. A opção de catálogo inicial só se aplica à configuração de partida.

Se a operação tiver marca própria, informe caminhos locais em `logo` e `fullLogo`. Para personalizar o aplicativo instalado na tela inicial, ajuste também os nomes e os ícones em `manifest.webmanifest` e os arquivos em `icons/`. Depois de criar o primeiro gestor, configure a equipe, os cômodos e as listas em **Limpeza**, e os itens em **Estoque → Configurar itens**.

A estrutura atual usa os módulos de Limpeza, Salão, Administrativo e Estoque. O calendário operacional e as notificações seguem o fuso de São Paulo. Os turnos do Salão são Dia e Noite.

## Instalar do zero

1. **Supabase → SQL Editor:** cole o conteúdo de `supabase/schema.sql` e clique em **Run**. Depois, faça o mesmo com `supabase/photo-retention.sql`.
2. **Authentication → Sign In / Providers → Email:**
   - desligue **Confirm email**, porque o cadastro pelo app depende disso;
   - deixe a senha mínima em **8, com letras e números**.
3. **Authentication → Users → Add user:** crie o login do primeiro gestor, com **Auto Confirm User** marcado. Depois rode no SQL Editor, trocando o nome e o e-mail:
   ```sql
   insert into public.profiles(id, name, email, role)
     select id, 'Nome do Gestor', lower(email), 'gestor' from auth.users where lower(email) = 'gestor@empresa.com.br'
     on conflict (id) do update set role = 'gestor', active = true;
   ```
4. Configure `operation.js` para o projeto, publique o site (veja abaixo) e entre com esse login. Os outros gestores e a equipe são cadastrados pelo próprio app.

### Estoque (uma vez)
**SQL Editor:** rode `supabase/estoque.sql`. Depois, entre como gestão em **Estoque → Configurar itens** e cadastre os itens de cada área (o saldo inicial vai no próprio cadastro).

### Notificações (uma vez)
1. **SQL Editor:** rode `supabase/notificacoes.sql`.
2. **Edge Functions → Deploy a new function → Via Editor:** dê o nome `gav-push`, apague o exemplo, cole o conteúdo de `supabase/functions/gav-push/index.ts` e clique em **Deploy**. Nos detalhes da função, desligue **Verify JWT**. A própria função confere quem chama: só aceita o agendador do banco (com o segredo guardado em `public.push_cron`, que ninguém do app consegue ler) ou alguém da equipe logado e ativo; qualquer outro pedido recebe 401 antes de tocar na fila. O navegador só deixa o endereço do app chamar a função (CORS); se o app tiver outro endereço além de `https://admgavpipa-tech.github.io`, cadastre-o em **Edge Functions → Secrets** como `GAV_ORIGINS` (vários separados por vírgula).
3. **SQL Editor:** substitua o endereço de exemplo em `supabase/notificacoes-agenda.sql` pelo endpoint HTTPS da função `gav-push` deste projeto e rode o script (liga o envio a cada minuto e o resumo do dia).
4. Em cada aparelho: **Perfil → Ativar notificações**, depois **Enviar um teste**. No mesmo lugar cada pessoa escolhe o **horário do resumo do dia** (a saudação acompanha: bom dia, boa tarde ou boa noite).

Quando o `notificacoes.sql` ou o `index.ts` mudarem, aplique primeiro o SQL (e, se o agendamento mudou, o `notificacoes-agenda.sql`) e depois publique o arquivo novo em **Edge Functions → gav-push → Code → Deploy updates**. Mantenha o agendamento atual. A fila confirma o envio depois da resposta do provedor e tenta novamente em falhas transitórias, sem voltar a enviar aos aparelhos já confirmados. O botão **Enviar um teste** solicita o envio para o aparelho que está aberto.

### Avisos (uma vez, depois das notificações)
**SQL Editor:** rode `supabase/avisos.sql`.

As chaves de envio (VAPID) são criadas pela própria função na primeira vez e ficam guardadas no banco; não há segredo para copiar.

## Atualizar

Para separar as quantidades do Bar e compartilhar o catálogo, aplique `supabase/equipe.sql` e `supabase/estoque.sql`. A migração mantém os saldos e históricos existentes.

Para a contagem de entrada e saída por turno, execute de novo `supabase/equipe.sql` e `supabase/administrativo.sql` (nessa ordem). As contagens antigas continuam valendo como saída.

O turno da noite passa da meia-noite: até as 2h, a contagem do Bar ainda vale para o dia anterior (`countDay` no app, `gav_count_day` no banco). Limpeza, estoque e caixas viram à meia-noite.

Aplique os scripts de banco indicados na atualização antes de publicar o código. Quando vários mudarem juntos, rode nesta ordem: `notificacoes.sql` → `equipe.sql` → `administrativo.sql` → `estoque.sql` → `avisos.sql`. O agendamento de notificações existente pode continuar em uso. Os scripts podem ser repetidos à vontade e **não apagam dados**. Se der erro, nada é aplicado, e o banco continua como estava.

Antes de publicar uma mudança no código, rode `npm run versao`. Isso atualiza a versão dos arquivos no `index.html`, para o navegador de todo mundo baixar a versão nova em vez de usar a guardada.

## Publicar (GitHub Pages)

O GitHub Pages não deixa configurar cabeçalhos HTTP, então a proteção vai na própria página: política de segurança (CSP) no `index.html`, que só deixa rodar scripts do site, do CDN das bibliotecas (com verificação de integridade) e os scripts embutidos identificados por hash; `no-referrer`; e bloqueio de exibição dentro de outro site. Sempre que mudar um script embutido do `index.html`, rode `node tools/versao.cjs` (o teste avisa se esquecer).

Em **Settings → Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`. O endereço aparece ali mesmo depois de alguns minutos. O `index.html` é a porta de entrada.

## Testes

Com o Node.js instalado:

```bash
npm install
npm test
```

Os testes usam um banco PostgreSQL local (PGlite), montado com os mesmos arquivos SQL, sem tocar nos dados reais. Eles cobrem as permissões de cada perfil, as regras de segurança, as contagens, a limpeza e o administrativo.

---

## Arquivos

- `index.html`: o app (entrada, limpeza, salão, pessoas).
- `operation.js`: projeto Supabase, marca e catálogo inicial da instalação.
- `admin.js` e `admin.css`: área administrativa e o início da gestão.
- `reliability.js`: sincronização com o banco e fotos privadas.
- `estoque.js` e `supabase/estoque.sql`: estoque (itens, baixas, entradas, contagens e pedido do mês).
- `supabase/`: os scripts do banco.
  - `schema.sql`: tudo, para instalar do zero;
  - `administrativo.sql`, `equipe.sql`, `reliability.sql`, `photo-retention.sql`: atualizações por parte.
- `avisos.js` e `supabase/avisos.sql`: avisos da gestão e o que cada um já viu (para nada se repetir).
- `supabase/notificacoes.sql` e `supabase/notificacoes-agenda.sql`: fila e agenda das notificações; `supabase/functions/gav-push/`: a função que envia.
- `sw.js`, `manifest.webmanifest` e `icons/`: o que o navegador precisa para receber notificações e instalar o app na tela inicial.
- `tools/versao.cjs`: atualiza a versão dos arquivos no `index.html`.
- `tests/`: testes automáticos.
- `tutorial-garcons.mp4`: vídeo curto de como fazer a contagem.
- `garcons-geladeira-e-armarios.mp4`: tutorial curto anterior da conferência do Bar.
- `garcons-entrada-e-saida.mp4`: vídeo narrado para os garçons (sem comanda; contagem de entrada e de saída da geladeira e dos armários do Bar; primeiro conta, depois reabastece com o administrativo).
- `administrativo-baixas.mp4`: vídeo narrado para o administrativo (acompanhar o Bar até o estoque, lançar a baixa na hora de tudo que sai: Bar, Kids, ASGs e o próprio escritório; e por que isso fecha a auditoria).
- Narração gerada com a voz livre (CC0) pt_BR "faber", "cadu" e "jeff" do Piper.
