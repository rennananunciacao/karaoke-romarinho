# Karaokê do Romarinho

Sistema de karaokê para bar. O foco é a **fila**: o cliente pede pelo celular (QR Code na mesa), o apresentador controla tudo pelo painel e a TV mostra quem canta, os próximos e toca o vídeo do YouTube. Responda e escreva textos de interface em **português do Brasil**.

O dono do projeto estuda Análise e Desenvolvimento de Sistemas: explique as decisões técnicas de forma direta, sem esconder detalhes.

## Princípios (decididos com o dono)

- **Custo zero.** Supabase no plano gratuito (banco + tempo real + login), Netlify ou GitHub para hospedar, YouTube como fonte das músicas. Não adicionar serviço pago sem perguntar.
- **Sem etapa de build.** HTML, CSS e JavaScript puros, bibliotecas por CDN com versão fixa (supabase-js 2.45.4, qrcode-generator 1.4.4). Não introduzir React, bundler ou TypeScript sem o dono pedir.
- **As regras da fila vivem no banco**, na função `fazer_pedido` (security definer). O cliente não consegue burlar pelo navegador. Qualquer regra nova de pedido vai para o SQL, não só para a tela.
- **O `db/supabase.sql` precisa rodar de novo por cima de versões antigas sem apagar nada**: use `create table if not exists`, `alter table ... add column if not exists`, `drop policy if exists` antes de `create policy`, e `drop function if exists` quando a assinatura de uma função mudar. O teste `npm run test:db` confere isso.
- **Diferencial do produto:** fila justa (rodízio por cantor ou mesa), fura-fila pago ligado à comanda, horário da fila, filtro de nomes, relatórios de negócio. O KaraFun já tem fila por QR Code; a vantagem aqui é ser pensado para o bar.

## Estrutura

```
app/                  site (é esta pasta que vai para o ar)
  pedido.html         cliente: pede música, acompanha a posição, vota, fura-fila
  painel.html         apresentador (login Supabase): fila, catálogo, histórico, relatórios, QR das mesas, ajustes, controles da TV
  tv.html             TV: player do YouTube (IFrame API), sobreposição com nome/próximos/QR, contagem entre músicas, slides de ranking e promoções
  index.html          redireciona para pedido.html
  common.js           funções compartilhadas (window.K): loadState, live (tempo real), janela (horário), ranking, ytId, searchYouTube...
  config.js           URL e chave anon do Supabase + chave opcional da YouTube Data API (valores de exemplo no repositório)
  style.css           visual compartilhado (palco: fundo vinho #4a0d1c, amarelo #ffd23f, rosa #ff7aa8, fontes Bungee + Inter)
db/supabase.sql       banco completo: tabelas, RLS, funções fazer_pedido e votar, gatilho do cronômetro, publicação do tempo real
versao-offline/       Onda 1: um HTML único que roda sem internet (localStorage), usado como reserva
tests/                testes automáticos (ver abaixo)
LEIA-ME.md            guia de instalação para o dono (Supabase, chave do YouTube, Netlify, uso no dia a dia)
```

## Banco de dados (resumo)

- `config` (1 linha): regras da fila, horário, votação, fura-fila, player (`auto_avancar`, `intervalo_seg`, `fila_sobre_video`), `noite` atual.
- `pedidos`: cada música pedida. `status`: fila / cantando / cantou / pulou / ausente / removido. A ordem é a coluna `pos` (double, permite inserir entre dois). Também guarda `yt`, `started_at`, votos (`votos_n`, `votos_soma`), `comanda`, `fura_status`, `fura_valor`.
- `musicas`: catálogo (`code` é a chave). O link `yt` escolhido fica guardado aqui para não gastar busca de novo.
- `votos`: 1 por aparelho por apresentação. `promos`: promoções da TV. `filtro`: palavras bloqueadas (só o apresentador lê). `player`: último comando do painel para a TV.
- RLS: todos leem config, pedidos, músicas, promos ativas e player. Só `authenticated` (o apresentador) altera. O cliente só escreve pelas funções `fazer_pedido` e `votar`.
- **O cadastro de novos usuários no Supabase deve ficar desligado**: qualquer usuário logado é tratado como apresentador.

## Como a TV e o painel conversam

- **Painel → TV:** o painel grava um comando na tabela `player` (play, pause, restart, back, vol, countdown, stopcd). A TV escuta pelo tempo real e ignora comandos com mais de 20 s.
- **TV → painel:** a TV manda um broadcast `status` a cada 2 s no canal `karaoke-tv` (pedido tocando, estado do player, tempo, erro). O painel usa isso para mostrar "TV conectada", trocar vídeos bloqueados (erro 101/150) e, quando o vídeo acaba, rodar a contagem e chamar o próximo.
- Proteções: o painel só aceita "acabou" se já passou o tempo do vídeo desde `started_at`; `finishIf` só conclui se o pedido ainda estiver `cantando` (evita dois painéis chamarem dois de uma vez).
- O navegador só libera som depois de um clique: a TV tem a tela "Começar a noite".

## Testes

```
npm install
npx playwright install chromium     # só na primeira vez
npm test                            # roda os dois
npm run test:db                     # banco num Postgres de verdade (PGlite), sem internet
npm run test:e2e                    # painel + celular + TV num navegador, com Supabase e YouTube simulados
npm run serve                       # abre app/ em http://localhost:5173 (precisa de um config.js real para funcionar)
```

- `tests/mocks/supabase-mock.js` imita o cliente do Supabase guardando tudo no localStorage (compartilhado entre as abas do teste). Se usar um método novo do supabase-js no app (ex.: `.ilike`, `.not`), **implemente também no mock**.
- `tests/mocks/youtube-mock.js` imita a IFrame API: vídeos duram 3 s; IDs que começam com `BLOCKED` disparam o erro 150.
- `tests/fixtures/` guarda versões antigas do SQL para testar a atualização.
- Rode `npm test` depois de cada mudança e antes de dizer que algo está pronto.

## O que ainda não foi testado de verdade

- Nunca rodou num projeto Supabase real nem com o player real do YouTube (só simulados). O primeiro teste real deve ser uma noite com amigos.
- Comportamento com muitos celulares ao mesmo tempo (dezenas de conexões no tempo real do plano gratuito).
- Anúncios do YouTube no meio da música.

## Próximos passos possíveis

- Integração com o KaraFun Pro como fonte de música (o sistema cuida da fila e das regras).
- Pedido pelo celular escolhendo o vídeo (hoje o cliente pode colar um link opcional).
- Melhorias que aparecerem no teste real no bar.

## Histórico

1. **Onda 1:** painel único offline (versao-offline/).
2. **Onda 2:** Supabase, pedido pelo celular com QR, painel com login, TV.
3. **Onda 3:** cronômetro, horário da fila, filtro de nomes, relatórios.
4. **Onda 4:** votação da plateia, ranking, promoções na TV, fura-fila ligado à comanda.
5. **Player:** YouTube embutido na TV, busca automática de vídeo, controles no painel, avanço automático com contagem.
