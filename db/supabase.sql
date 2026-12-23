-- =====================================================================
-- Karaokê do Romarinho · Onda 4 + Player · banco de dados (Supabase)
-- Cole tudo no SQL Editor do Supabase e clique em "Run".
-- Pode rodar de novo por cima das ondas anteriores: nada do que já existe é apagado.
-- =====================================================================

-- ---------- Tabelas ----------

-- Configurações (sempre uma linha só)
create table if not exists config (
  id              int primary key default 1 check (id = 1),
  bar             text    not null default 'Karaokê do Romarinho',
  tv              text    not null default 'Peça sua música pelo QR Code',
  mode            text    not null default 'rodizio' check (mode in ('rodizio','mesa','chegada')),
  max_por_cantor  int     not null default 2 check (max_por_cantor between 1 and 20),
  volta           int     not null default 2 check (volta between 1 and 20),
  sem_repetir     boolean not null default true,
  fila_aberta     boolean not null default true,
  noite           date    not null default (now() at time zone 'America/Sao_Paulo')::date
);
insert into config (id) values (1) on conflict (id) do nothing;

-- Catálogo de músicas
create table if not exists musicas (
  code    text primary key,
  title   text not null,
  artist  text not null default '',
  yt      text not null default ''
);

-- Pedidos (cada música pedida por alguém)
create table if not exists pedidos (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  noite       date not null,
  singer      text not null check (char_length(singer) between 1 and 40),
  mesa        text not null default '' check (char_length(mesa) <= 10),
  title       text not null check (char_length(title) between 1 and 120),
  artist      text not null default '' check (char_length(artist) <= 120),
  code        text not null default '',
  yt          text not null default '',
  status      text not null default 'fila'
              check (status in ('fila','cantando','cantou','pulou','ausente','removido')),
  pos         double precision not null,
  absent      int not null default 0,
  done_at     timestamptz
);
create index if not exists pedidos_noite_status_pos on pedidos (noite, status, pos);

-- ---------- Onda 3: colunas novas ----------
alter table config  add column if not exists tempo_max_min    int not null default 6 check (tempo_max_min between 0 and 60);
alter table config  add column if not exists mostrar_tempo_tv boolean not null default false;
alter table config  add column if not exists abre_as          time;
alter table config  add column if not exists fecha_as         time;
alter table pedidos add column if not exists started_at       timestamptz;

-- Palavras e nomes bloqueados (só o apresentador vê e muda)
create table if not exists filtro (
  id       int primary key default 1 check (id = 1),
  palavras text[] not null default array[
    'porra','caralho','buceta','puta','merda','cu','pau','rola','piroca','foder','fdp','vsf','pqp',
    'arrombado','cacete','bosta','xoxota','corno']
);
insert into filtro (id) values (1) on conflict (id) do nothing;

-- ---------- Onda 4: colunas e tabelas novas ----------
alter table config  add column if not exists votacao_ativa    boolean not null default true;
alter table config  add column if not exists ranking_min      int not null default 3 check (ranking_min between 1 and 100);
alter table config  add column if not exists fura_ativo       boolean not null default false;
alter table config  add column if not exists fura_preco       numeric(8,2) not null default 5 check (fura_preco >= 0);
alter table config  add column if not exists fura_posicao     int not null default 1 check (fura_posicao between 1 and 20);
alter table pedidos add column if not exists votos_n          int not null default 0;
alter table pedidos add column if not exists votos_soma       int not null default 0;
alter table pedidos add column if not exists comanda          text not null default '' check (char_length(comanda) <= 20);
alter table pedidos add column if not exists fura_status      text not null default '' check (fura_status in ('','pendente','aprovado','recusado'));
alter table pedidos add column if not exists fura_valor       numeric(8,2) not null default 0;

-- Um voto por celular em cada apresentação (o celular pode mudar o voto)
create table if not exists votos (
  pedido_id  bigint not null references pedidos(id) on delete cascade,
  device     text   not null check (char_length(device) between 8 and 64),
  nota       int    not null check (nota between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (pedido_id, device)
);

-- Promoções que aparecem na TV
create table if not exists promos (
  id      bigint generated always as identity primary key,
  titulo  text not null check (char_length(titulo) between 1 and 60),
  detalhe text not null default '' check (char_length(detalhe) <= 140),
  ativo   boolean not null default true,
  ordem   int not null default 0
);

-- ---------- Player: vídeo tocando na TV ----------
alter table config add column if not exists auto_avancar     boolean not null default true;
alter table config add column if not exists intervalo_seg    int not null default 15 check (intervalo_seg between 0 and 120);
alter table config add column if not exists fila_sobre_video boolean not null default true;

-- Último comando do painel para a TV (tocar, pausar, volume...)
create table if not exists player (
  id   int primary key default 1 check (id = 1),
  seq  bigint not null default 0,
  cmd  text not null default '',
  arg  numeric,
  at   timestamptz not null default now()
);
insert into player (id) values (1) on conflict (id) do nothing;

-- Marca a hora em que a pessoa começou a cantar (para o cronômetro)
create or replace function marca_inicio() returns trigger language plpgsql as $$
begin
  if new.status = 'cantando' and old.status is distinct from 'cantando' then
    new.started_at := now();
  end if;
  return new;
end $$;
drop trigger if exists pedidos_marca_inicio on pedidos;
create trigger pedidos_marca_inicio before update on pedidos for each row execute function marca_inicio();

-- Confere se um texto tem palavra bloqueada (ignora acentos e maiúsculas).
-- Palavras curtas só contam como palavra inteira ("cu" não bloqueia "Cunha").
create or replace function tem_palavra_bloqueada(txt text, lista text[]) returns boolean
language sql immutable as $$
  with n as (
    select lower(translate(coalesce(txt, ''),
      'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
      'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')) as t),
  w as (
    select regexp_replace(lower(translate(x,
      'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
      'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '[^a-z0-9]', '', 'g') as b
    from unnest(coalesce(lista, '{}')) x)
  select exists (
    select 1 from n, w
     where w.b <> ''
       and (w.b = any (regexp_split_to_array(n.t, '[^a-z0-9]+'))
            or (length(w.b) >= 5 and regexp_replace(n.t, '[^a-z0-9]', '', 'g') like '%' || w.b || '%')))
$$;

-- ---------- Segurança ----------
-- Qualquer pessoa (cliente no celular, TV) pode LER.
-- Só o apresentador, logado, pode MUDAR. Clientes só pedem pela função abaixo.

alter table config  enable row level security;
alter table musicas enable row level security;
alter table pedidos enable row level security;
alter table filtro  enable row level security;
alter table votos   enable row level security;
alter table promos  enable row level security;
alter table player  enable row level security;

drop policy if exists "todos leem config" on config;
drop policy if exists "apresentador muda config" on config;
drop policy if exists "todos leem musicas" on musicas;
drop policy if exists "apresentador gerencia musicas" on musicas;
drop policy if exists "todos leem pedidos" on pedidos;
drop policy if exists "apresentador gerencia pedidos" on pedidos;
drop policy if exists "apresentador gerencia filtro" on filtro;
drop policy if exists "apresentador ve votos" on votos;
drop policy if exists "todos leem promos" on promos;
drop policy if exists "apresentador gerencia promos" on promos;
drop policy if exists "todos leem player" on player;
drop policy if exists "apresentador comanda player" on player;

create policy "todos leem config"              on config  for select using (true);
create policy "apresentador muda config"       on config  for update to authenticated using (true) with check (true);
create policy "todos leem musicas"             on musicas for select using (true);
create policy "apresentador gerencia musicas"  on musicas for all    to authenticated using (true) with check (true);
create policy "todos leem pedidos"             on pedidos for select using (true);
create policy "apresentador gerencia pedidos"  on pedidos for all    to authenticated using (true) with check (true);
create policy "apresentador gerencia filtro"   on filtro  for all    to authenticated using (true) with check (true);
create policy "apresentador ve votos"          on votos   for select to authenticated using (true);
create policy "todos leem promos"              on promos  for select using (ativo);
create policy "apresentador gerencia promos"   on promos  for all    to authenticated using (true) with check (true);
create policy "todos leem player"              on player  for select using (true);
create policy "apresentador comanda player"    on player  for update to authenticated using (true) with check (true);

-- ---------- Pedido do cliente (aplica as regras da fila) ----------

drop function if exists fazer_pedido(text, text, text, text, text, text);
create or replace function fazer_pedido(
  p_singer text, p_mesa text, p_title text,
  p_artist text default '', p_code text default '', p_yt text default '',
  p_fura boolean default false, p_comanda text default ''
) returns table (pedido_id bigint, posicao int)
language plpgsql security definer set search_path = public as $$
declare
  c         config;
  k         text;
  r         int;
  n         int;
  after_pos double precision;
  next_pos  double precision;
  new_pos   double precision;
  new_id    bigint;
  agora     time;
  bloq      text[];
begin
  select * into c from config where config.id = 1;
  if not c.fila_aberta then
    raise exception 'A fila está fechada no momento.';
  end if;

  p_singer := btrim(coalesce(p_singer, ''));
  p_mesa   := left(btrim(coalesce(p_mesa, '')), 10);
  p_title  := btrim(coalesce(p_title, ''));
  p_artist := btrim(coalesce(p_artist, ''));
  p_code   := btrim(coalesce(p_code, ''));
  p_yt     := btrim(coalesce(p_yt, ''));
  p_comanda := left(btrim(coalesce(p_comanda, '')), 20);
  if p_singer = '' or p_title = '' then
    raise exception 'Preencha o nome e a música.';
  end if;
  if p_yt !~* '^https?://' then p_yt := ''; end if;

  -- Horário da fila (pode passar da meia-noite, ex.: 20:00 às 02:00)
  if c.abre_as is not null and c.fecha_as is not null and c.abre_as <> c.fecha_as then
    agora := (now() at time zone 'America/Sao_Paulo')::time;
    if (c.abre_as < c.fecha_as and not (agora >= c.abre_as and agora < c.fecha_as))
       or (c.abre_as > c.fecha_as and not (agora >= c.abre_as or agora < c.fecha_as)) then
      raise exception 'Os pedidos funcionam das % às %.', to_char(c.abre_as, 'HH24:MI'), to_char(c.fecha_as, 'HH24:MI');
    end if;
  end if;

  -- Filtro de nomes (e de títulos digitados fora do catálogo)
  select palavras into bloq from filtro where filtro.id = 1;
  if tem_palavra_bloqueada(p_singer, bloq) then
    raise exception 'Esse nome não pode ser usado. Escolha outro.';
  end if;
  if p_code = '' and tem_palavra_bloqueada(p_title, bloq) then
    raise exception 'Não deu para aceitar esse título. Peça ao apresentador.';
  end if;

  -- Um pedido de cada vez, para a fila não embaralhar
  perform pg_advisory_xact_lock(4242);

  select count(*) into n from pedidos
   where noite = c.noite and status in ('fila','cantando') and lower(singer) = lower(p_singer);
  if n >= c.max_por_cantor then
    raise exception '% já tem % música(s) na fila. O limite é %.', p_singer, n, c.max_por_cantor;
  end if;

  if c.sem_repetir and exists (
    select 1 from pedidos
     where noite = c.noite and status in ('fila','cantando','cantou')
       and lower(title) = lower(p_title) and lower(artist) = lower(p_artist)) then
    raise exception '"%" já foi pedida esta noite.', p_title;
  end if;

  if c.mode = 'chegada' then
    select coalesce(max(pos), 0) + 1 into new_pos
      from pedidos where noite = c.noite and status = 'fila';
  else
    -- Rodízio: cada cantor (ou mesa) entra depois da última pessoa da mesma "rodada"
    k := case when c.mode = 'mesa' and p_mesa <> '' then 'mesa:' || lower(p_mesa) else lower(p_singer) end;

    select count(*) into r from pedidos
     where noite = c.noite and status = 'fila'
       and (case when c.mode = 'mesa' and mesa <> '' then 'mesa:' || lower(mesa) else lower(singer) end) = k;

    select max(q.pos) into after_pos from (
      select pos, row_number() over (
               partition by (case when c.mode = 'mesa' and mesa <> '' then 'mesa:' || lower(mesa) else lower(singer) end)
               order by pos) - 1 as rnd
        from pedidos where noite = c.noite and status = 'fila') q
     where q.rnd <= r;

    if after_pos is null then
      select coalesce(min(pos), 1) - 1 into new_pos from pedidos where noite = c.noite and status = 'fila';
    else
      select min(pos) into next_pos from pedidos where noite = c.noite and status = 'fila' and pos > after_pos;
      new_pos := case when next_pos is null then after_pos + 1 else (after_pos + next_pos) / 2 end;
    end if;
  end if;

  -- Fura-fila: o pedido entra normal e fica esperando o apresentador aprovar
  if coalesce(p_fura, false) and c.fura_ativo and p_comanda = '' then
    raise exception 'Para furar a fila, informe o número da sua comanda.';
  end if;

  insert into pedidos (noite, singer, mesa, title, artist, code, yt, pos, comanda, fura_status)
  values (c.noite, p_singer, p_mesa, p_title, p_artist, p_code, p_yt, new_pos, p_comanda,
          case when coalesce(p_fura, false) and c.fura_ativo then 'pendente' else '' end)
  returning pedidos.id into new_id;

  return query
    select new_id, (select count(*)::int from pedidos where noite = c.noite and status = 'fila' and pos <= new_pos);
end;
$$;

revoke all on function fazer_pedido(text, text, text, text, text, text, boolean, text) from public;
grant execute on function fazer_pedido(text, text, text, text, text, text, boolean, text) to anon, authenticated;

-- ---------- Voto da plateia ----------
-- Vale enquanto a pessoa canta e até 3 minutos depois. Cada celular vota uma vez e pode mudar.
create or replace function votar(p_pedido bigint, p_device text, p_nota int)
returns table (media numeric, votos int)
language plpgsql security definer set search_path = public as $$
declare
  p     pedidos;
  velha int;
begin
  if (select not votacao_ativa from config where id = 1) then
    raise exception 'A votação está desligada.';
  end if;
  if p_nota is null or p_nota < 1 or p_nota > 5 then raise exception 'Nota inválida.'; end if;
  if p_device is null or char_length(p_device) not between 8 and 64 then raise exception 'Aparelho inválido.'; end if;

  select * into p from pedidos where pedidos.id = p_pedido for update;
  if not found or not (p.status = 'cantando'
                       or (p.status = 'cantou' and p.done_at > now() - interval '3 minutes')) then
    raise exception 'A votação para essa apresentação já fechou.';
  end if;

  select nota into velha from votos where pedido_id = p_pedido and device = p_device;
  if found then
    update votos set nota = p_nota where pedido_id = p_pedido and device = p_device;
    update pedidos set votos_soma = votos_soma - velha + p_nota where pedidos.id = p_pedido;
  else
    insert into votos (pedido_id, device, nota) values (p_pedido, p_device, p_nota);
    update pedidos set votos_n = votos_n + 1, votos_soma = votos_soma + p_nota where pedidos.id = p_pedido;
  end if;

  return query select round(votos_soma::numeric / nullif(votos_n, 0), 1), votos_n from pedidos where pedidos.id = p_pedido;
end;
$$;
revoke all on function votar(bigint, text, int) from public;
grant execute on function votar(bigint, text, int) to anon, authenticated;

-- ---------- Permissões de acesso pela API ----------
-- Projetos novos do Supabase (desde maio/2026) não liberam as tabelas sozinhos.
-- O grant diz quais tabelas cada papel alcança; as políticas (RLS) acima dizem quais linhas.
grant usage on schema public to anon, authenticated;
grant select on config, musicas, pedidos, promos, player to anon;
grant select, update on config, player, filtro to authenticated;
grant select, insert, update, delete on musicas, pedidos, promos to authenticated;
grant select on votos to authenticated;

-- ---------- Tempo real ----------
-- Faz o celular, o painel e a TV atualizarem sozinhos.
do $$
begin
  begin alter publication supabase_realtime add table pedidos; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table config;  exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table promos;  exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table player;  exception when duplicate_object then null; end;
end $$;
