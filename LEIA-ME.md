# Karaokê do Romarinho · versão completa com player

O cliente pede música pelo celular: ele lê o QR Code da mesa, escolhe a música e acompanha a posição na fila. O painel e a TV atualizam sozinhos.

## Já instalou uma versão anterior?

Então são só dois passos:

1. No Supabase, abra o **SQL Editor**, cole o `db/supabase.sql` novo e clique em **Run**. Ele só acrescenta o que falta; pedidos, músicas e ajustes continuam lá.
2. Troque os arquivos do site pelos desta pasta, **menos o `app/config.js`** (mantenha o seu, que já tem a chave).

## Novidade: o vídeo toca na própria TV

Agora a `tv.html` tem o player do YouTube dentro dela. Ninguém precisa mais trocar de aba.

- Quando você chama alguém, o vídeo da música começa sozinho na TV, com o nome de quem canta, os próximos e o QR Code por cima.
- Quando o vídeo acaba, a TV mostra "Prepare-se: [próximo cantor]" com contagem regressiva, e o sistema chama o próximo da fila. Dá para cancelar ou chamar na hora pelo painel.
- No painel, o quadro **TV** mostra o que está tocando e tem os botões −10 s, Reiniciar, Pausar, Tocar e volume.
- O painel procura o vídeo de cada pedido sozinho (precisa da chave do YouTube, abaixo) e já deixa prontos os vídeos dos próximos 3. Se um vídeo não puder tocar fora do YouTube, ele tenta outro automaticamente.
- O botão **🎬** em cada pedido (ou **Trocar vídeo**, para quem está cantando) abre uma janela para escolher entre as opções da busca ou colar um link.
- Quando você escolhe um vídeo para uma música do catálogo, ele fica guardado. Da próxima vez que alguém pedir essa música, ele já vem pronto e não gasta busca.
- Em **Ajustes → Player da TV** você liga ou desliga o avanço automático, define o intervalo entre músicas e escolhe se o nome e a fila aparecem por cima do vídeo.

**Toda noite:** abra a `tv.html` no computador ligado à TV e clique em **Começar a noite**. O navegador só deixa tocar som depois de um clique na página. Depois aperte F11 para a tela cheia. O painel avisa se a TV está conectada.

**Limites do YouTube grátis:** podem aparecer anúncios no meio da música. Alguns vídeos não deixam tocar fora do site do YouTube.

### Chave do YouTube (grátis, opcional)

Sem a chave, tudo funciona, mas você precisa colar o link do vídeo de cada pedido (botão 🎬). Com a chave, o painel acha os vídeos sozinho.

1. Entre em **console.cloud.google.com** com uma conta Google e crie um projeto (ex.: `karaoke`).
2. Vá em **APIs e serviços → Biblioteca**, procure **YouTube Data API v3** e clique em **Ativar**.
3. Vá em **APIs e serviços → Credenciais → Criar credenciais → Chave de API**.
4. Clique na chave criada e restrinja:
   - **Restrições de aplicativo:** "Sites" (referenciadores HTTP), com o endereço do seu site, ex.: `https://karaoke-romarinho.netlify.app/*`.
   - **Restrições de API:** só a "YouTube Data API v3".
5. Cole a chave no `config.js`, no campo `youtubeKey`.

A cota grátis é de 10.000 unidades por dia, e cada busca gasta 100. Isso dá umas **100 buscas por dia**. Como os vídeos escolhidos ficam guardados no catálogo, as músicas repetidas não gastam nada. Se a cota acabar, o painel avisa e você cola os links à mão até o dia seguinte.

## Novidades da Onda 4

- **Votação da plateia:** enquanto alguém canta, quem está com a página de pedido aberta dá uma nota de 1 a 5. Cada celular vota uma vez por apresentação (pode mudar o voto) e a votação fecha 3 minutos depois que a música termina. Quem está cantando não vota em si mesmo pelo próprio celular.
- **Ranking da noite:** aparece no celular, no Histórico do painel e na TV quando o palco está livre. Só entra quem teve o mínimo de votos que você escolher.
- **Promoções na TV:** cadastre em **Ajustes → Promoções na TV**. Elas se revezam no rodapé da TV e ocupam a tela quando o palco está livre. Dá para pausar sem apagar.
- **Fura-fila pago:** ligue em **Ajustes → Votação e fura-fila** e defina preço e posição. O cliente marca a opção no celular e informa a comanda; você aprova ou recusa na fila. No balcão, use o botão ⚡ ao lado do pedido. A lista do que lançar em cada comanda fica em **Histórico**. O sistema não cobra sozinho: o valor é lançado por você no sistema do bar.
- **Relatórios:** agora mostram o total em fura-fila e as melhores apresentações pela nota da plateia.

A pontuação automática pelo microfone ficou de fora, como combinado.

## Novidades da Onda 3

- **Cronômetro:** o painel mostra há quanto tempo a pessoa está cantando e fica amarelo quando passa do tempo máximo. Dá para mostrar também na TV.
- **Horário da fila:** escolha, por exemplo, das 20:00 às 02:00. Fora disso o celular e o balcão não aceitam pedidos, e a TV avisa o horário.
- **Filtro de nomes:** lista de palavras e nomes bloqueados (já vem com os palavrões mais comuns). Edite em **Ajustes → Filtro de nomes**. Também serve para barrar alguém pelo nome.
- **Relatórios:** escolha um período e veja noites, pedidos, músicas por noite, horário de pico, mais pedidas, quem mais cantou e as mesas que mais pedem. O botão **Copiar dados** leva tudo para uma planilha.

## O que tem na pasta

| Arquivo | Para que serve |
|---|---|
| `app/pedido.html` | Página do cliente (abre pelo QR Code) |
| `app/painel.html` | Painel do apresentador (com login) |
| `app/tv.html` | Tela da TV, com o player e o QR Code para pedir |
| `app/index.html` | Leva direto para a página de pedido |
| `app/config.js` | Onde você cola os dados do Supabase e a chave do YouTube |
| `app/common.js`, `app/style.css` | Partes usadas pelas três telas |
| `db/supabase.sql` | Cria ou atualiza o banco de dados |
| `versao-offline/index.html` | Versão da Onda 1, que roda sem internet (reserva) |
| `tests/` | Testes automáticos (`npm test`) |

Custo: R$ 0. O Supabase (banco) e o GitHub Pages ou o Netlify (hospedagem) têm plano gratuito.

---

## Passo 1 · Criar o banco no Supabase

1. Crie uma conta em **supabase.com** e clique em **New project**.
2. Dê um nome (ex.: `karaoke-romarinho`), crie uma senha para o banco e escolha a região **South America (São Paulo)**.
3. Quando o projeto terminar de criar, abra **SQL Editor**, clique em **New query**, cole todo o conteúdo do `db/supabase.sql` e clique em **Run**. Deve aparecer "Success".

## Passo 2 · Criar o login do apresentador

1. Vá em **Authentication → Users → Add user → Create new user**.
2. Coloque seu e-mail e uma senha, e marque **Auto Confirm User**.

## Passo 3 · Fechar o cadastro (importante)

Em **Authentication → Sign In / Providers** (em algumas versões, **Authentication → Settings**), **desligue "Allow new users to sign up"** e salve.

Sem isso, qualquer pessoa poderia criar uma conta e mexer na fila. Com o cadastro fechado, só o usuário do Passo 2 entra no painel.

## Passo 4 · Ligar o site ao banco

1. Vá em **Project Settings → API** (ou **Data API**).
2. Copie a **Project URL** e a chave **anon public** (pode aparecer como **publishable**).
3. Abra o `app/config.js` num editor de texto e cole os dois valores no lugar indicado.

Nunca use a chave **service_role / secret** nesse arquivo.

## Passo 5 · Colocar no ar (escolha um)

**Netlify (mais fácil):** entre em **app.netlify.com/drop** e arraste a pasta **`app`**. Ele te dá um endereço tipo `https://karaoke-romarinho.netlify.app`.

**Netlify ligado ao GitHub (atualiza sozinho):** suba o projeto para um repositório no GitHub e, no Netlify, escolha **Add new site → Import from Git**, com **Publish directory: `app`**. Cada `git push` coloca a nova versão no ar.

Os endereços finais ficam assim:

- Clientes: `.../pedido.html`
- Você: `.../painel.html`
- TV: `.../tv.html`

## Passo 6 · Preparar a casa

1. Abra o **painel**, entre com o e-mail e a senha do Passo 2.
2. Em **Catálogo**, importe sua lista de músicas em CSV (`código; título; artista; link do YouTube`).
3. Em **QR das mesas**, confira se o endereço é o da sua página de pedido (o do site no ar, não um arquivo do computador), escolha quantas mesas tem e clique em **Imprimir**.
4. Em **Ajustes**, escolha as regras da fila, o tempo máximo, o horário dos pedidos e revise o filtro de nomes.

## No dia a dia

- **Notebook:** painel aberto.
- **TV:** `tv.html` em tela cheia, depois de clicar em **Começar a noite**. Os vídeos tocam nela mesma.
- O interruptor **Fila aberta para pedidos** fecha ou abre os pedidos do celular na hora.
- No fim da noite, use **Ajustes → Começar nova noite**.

## Bom saber

- O bar precisa de internet. Se ela cair, a versão da Onda 1 (que roda sem internet) serve de reserva.
- No plano gratuito do Supabase, um projeto sem uso por cerca de uma semana pode ser pausado. Se acontecer, é só entrar no supabase.com e clicar em **Restore**.
- As regras da fila (limite por cantor, rodízio, sem repetir) são aplicadas no próprio banco, então valem igual para o celular e para o balcão.
- O cliente não consegue apagar nem mudar pedidos. Se alguém pedir errado, o apresentador remove pelo painel.
