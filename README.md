# GAV Gestão

Um app simples para organizar o dia a dia da sala: a limpeza das ASGs, a contagem de estoque dos garçons e a rotina do administrativo, tudo num lugar só, no celular ou no computador.

Ele nasceu para substituir planilhas, prints e mensagens soltas no WhatsApp. Cada pessoa abre o app, vê o que é dela e registra o que fez. A gestão acompanha tudo de uma tela só.

---

## Quem usa e o que cada um vê

| Perfil | O que faz no app |
|---|---|
| **Gestão** | Vê tudo. Configura listas, cômodos, itens da contagem, caixas e acessos. Recebe os avisos do que precisa de atenção. |
| **ASG** | Escolhe a lista do dia, conclui as tarefas com foto ou justifica o que não deu para fazer. |
| **Garçom** | Faz a contagem de estoque do turno (dia ou noite). |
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

### Contagem do salão
São duas contagens por dia, uma por turno, e todo item precisa de número, inclusive o zero. A contagem é feita em equipe: se um garçom precisa parar, outro toca em **Continuar daqui**. Correção só no mesmo dia e com aprovação da gestão.

A gestão vê o calendário do mês, a variação de cada item e os itens que zeraram (com botão para copiar e mandar para compras).

Em **Itens da contagem**, renomear um item leva o histórico junto (as contagens antigas passam a valer para o nome novo); incluir um item novo começa do zero. A gestão também pode corrigir a quantidade de um item específico numa contagem enviada, tocando no número em Contagens (fica no histórico).

Em **Salão → Pedido do mês**, a gestão vê, com base nos **últimos 30 dias** de contagem:
- a média de saída por dia de cada item;
- quantos dias o estoque dura;
- o que pode faltar na semana;
- o ranking do que mais sai;
- a tendência em relação aos 30 dias anteriores;
- a **sugestão de compra para os próximos 30 dias** (a partir de hoje), com margem de segurança ajustável: o que sai em 30 dias + a margem − o estoque estimado agora.

**Louças e taças** não são consumidas, voltam da lavagem: queda na contagem é **quebra**. Para elas, a compra repõe o que quebrou até o maior nível dos últimos 30 dias, mais a quebra prevista para os próximos 30 dias.

A quantidade pode ser editada antes de **copiar o pedido** ou **baixar a planilha**. A base é sempre só os últimos 30 dias: enquanto não houver 30 dias de contagem, o app usa o que já tem, e a média vai se firmando a cada contagem. Ficam fora da média os intervalos em que chegou reposição e os dias em que o item estava zerado (não tinha como sair). Item que ficou zerado o período todo aparece destacado para a gestão definir a quantidade.

**Reposição:** se o número de um item **sobe** em relação à contagem anterior, o app pergunta na hora quantas unidades chegaram e mostra a saída do período (anterior + chegou − agora). Também dá para marcar que a contagem anterior estava errada. Sem responder, não envia. Assim a saída do dia não some quando chega mercadoria, e a gestão vê "+300 chegou" e a saída real.

**Turno certo:** se o garçom for fazer a contagem da noite sem a do dia ter sido enviada, o app confirma antes (e, se era a do dia, leva os números digitados para lá).

Para incentivar a contagem de verdade, a tela leva uma marca d'água com o nome do garçom e o app avisa quando os números ficam iguais demais aos da contagem anterior.

### Administrativo
- **Cronograma:** tarefas com data, repetidas ou pontuais (até alguém concluir). As assistentes veem as tarefas do dia umas das outras, podem concluir a da colega e transferir uma tarefa. Quem recebe precisa aceitar. Elas também podem criar tarefa para uma colega, que só entra na lista dela depois do aceite. Os avisos aparecem num popup.
- **Contratos:** a auditoria segue as colunas da planilha da sala. Cada item recebe verde, amarelo ou vermelho, e a gestão tem um painel com os erros do mês.
- **Chamados:** número, data e descrição, com botão para copiar no modelo da sala.
- **Notas fiscais:** uma linha por parceiro em cada mês (nota recebida, baixa nos vouchers com o PDF anexado, lançada no Zeev). Aceita mais de uma nota por parceiro e tem a opção "Sem nota este mês".
- **Pedidos:** registro rápido na chegada. Depois vêm a nota fiscal escaneada e o lançamento no Zeev, já com a data do pagamento programado. O andamento fica nos comentários.
- **Caixas:** cada equipe tem um **valor fixo**. A sobra de um mês passa para o seguinte e a gestão registra a reposição. Cada pagamento tem recibo para imprimir e assinar, anexo da nota ou do recibo e observação opcional. A exportação gera a planilha no modelo "SPIFF - BASE".

### Estoque
Quatro estoques: **Administrativo, Recreação, Bar e Limpeza**. Substitui a planilha de estoque. O **Bar são os itens do salão**: a lista é a mesma que os garçons contam. Contagem e lançamentos funcionam juntos: cada contagem enviada vira o **balanço** do Bar (o saldo passa a ser o contado) e o que "chegou" vira **entrada**. O administrativo também pode dar **baixa e entrada** no Bar; a entrada que ele lança já aparece preenchida como "chegou" na contagem seguinte e não é somada duas vezes. Corrigir ou apagar uma contagem refaz o saldo.
- **Salão → Configurações do Bar (gestão):** **turnos** (dia e noite, só dia ou só noite) e **quem faz o balanço em cada turno** (garçons ou administrativo). Só o responsável do turno vê a tela daquele balanço, e o banco confere. O administrativo faz o dele em **Estoque → Lançar → Balanço → Bar**; a tela dos garçons continua a mesma.
- **Estoque por pessoa:** no cadastro do administrativo, a função **Estoque** liga ou desliga o acesso (vem desligada em cadastros novos; quem já existia continua com ela). Desligada, a pessoa não vê o estoque, não lança e não faz o balanço do Bar, também no banco.
- **Configurar itens (gestão):** no Bar, é a lista da contagem do salão (o que mudar ali muda para os garçons). Nas outras áreas, cadastra cada item com unidade, tipo (escolhido na lista, ou **+ Novo tipo**) e saldo inicial. O cadastro é um só para as quatro áreas: escolher **Bar** abre o item da contagem dos garçons. Para mudar um item de área, é só trocar o estoque no cadastro. Item com histórico não se apaga: é desativado.
- **Lançar (assistentes e analistas):** **baixa** na hora em que pegam algo (item, quantidade, para quem) e **entrada** quando recebem uma compra. O saldo muda na hora, com nome e horário.
- **Meus lançamentos:** o histórico de cada assistente. Por até 3 dias ela pode **corrigir** (quantidade, para quem, observação) ou **desfazer** a própria baixa ou entrada, e o saldo se ajusta. Depois disso, só a gestão.
- **Balanço (só a gestão, em Lançar):** conta o que tem de verdade na prateleira; o saldo passa a ser esse e a diferença fica registrada. Corrige baixa esquecida ou lançada errado, e o que sumiu entra na média de saída. Fica só com a gestão porque é a conferência: quem dá baixa não "acerta" o próprio saldo.
- **Saldo sempre na ordem certa:** o banco refaz a sequência de cada item pela data. Uma baixa lançada depois com data anterior a um balanço (ou corrigida/desfeita) não desconta de novo: o balanço já tinha contado a prateleira, e só a diferença dele se ajusta.
- **Pedido do mês:** no Bar, é o pedido calculado pelas contagens dos garçons. Nas outras áreas: média de saída dos últimos 30 dias (baixas + diferenças de contagem), dias de estoque, tendência e sugestão de compra para os próximos 30 dias, com margem de segurança. Dá para ajustar as quantidades, copiar o pedido ou baixar a planilha.
- **Histórico (gestão):** tudo o que saiu, entrou e foi contado, mês a mês, com planilha e correção. No Bar, cada contagem dos garçons aparece com o que saiu (▼) e o que chegou (▲) desde a anterior. As assistentes veem só os próprios lançamentos ("Meus lançamentos"). A tela **Saldo** mostra o que tem agora em cada estoque, por tipo; o que comprar fica só no Pedido do mês.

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
- **Arquivos privados:** fotos, PDFs, notas e recibos ficam em área privada e abrem por um link que expira em poucos minutos.
- **Senhas:** pelo menos 8 caracteres, com letras e números, inclusive quando a gestão define a senha de alguém. Cadastro feito pelo site só entra depois que a gestão aprova.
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
2. **Edge Functions → Deploy a new function → Via Editor:** dê o nome `gav-push`, apague o exemplo, cole o conteúdo de `supabase/functions/gav-push/index.ts` e clique em **Deploy**. Nos detalhes da função, desligue **Verify JWT** (o agendador do banco chama a função sem login; a função não revela dados e só entrega o que o banco pôs na fila).
3. **SQL Editor:** substitua o endereço de exemplo em `supabase/notificacoes-agenda.sql` pelo endpoint HTTPS da função `gav-push` deste projeto e rode o script (liga o envio a cada minuto e o resumo do dia).
4. Em cada aparelho: **Perfil → Ativar notificações**, depois **Enviar um teste**. No mesmo lugar cada pessoa escolhe o **horário do resumo do dia** (a saudação acompanha: bom dia, boa tarde ou boa noite).

Quando o `notificacoes.sql` ou o `index.ts` mudarem, aplique primeiro o SQL e depois publique o arquivo novo em **Edge Functions → gav-push → Code → Deploy updates**. Mantenha o agendamento atual. A fila confirma o envio depois da resposta do provedor e tenta novamente em falhas transitórias, sem voltar a enviar aos aparelhos já confirmados. O botão **Enviar um teste** solicita o envio para o aparelho que está aberto.

### Avisos (uma vez, depois das notificações)
**SQL Editor:** rode `supabase/avisos.sql`.

As chaves de envio (VAPID) são criadas pela própria função na primeira vez e ficam guardadas no banco; não há segredo para copiar.

## Atualizar

Aplique os scripts de banco indicados na atualização antes de publicar o código. Quando vários mudarem juntos, rode nesta ordem: `notificacoes.sql` → `equipe.sql` → `administrativo.sql` → `estoque.sql` → `avisos.sql`. O agendamento de notificações existente pode continuar em uso. Os scripts podem ser repetidos à vontade e **não apagam dados**. Se der erro, nada é aplicado, e o banco continua como estava.

Antes de publicar uma mudança no código, rode `npm run versao`. Isso atualiza a versão dos arquivos no `index.html`, para o navegador de todo mundo baixar a versão nova em vez de usar a guardada.

## Publicar (GitHub Pages)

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
