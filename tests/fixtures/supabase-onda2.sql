-- =====================================================================
-- Karaokê do Romarinho · Onda 2 · banco de dados (Supabase)
-- Cole tudo no SQL Editor do Supabase e clique em "Run". Rode uma vez só.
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

-- ---------- Segurança ----------
-- Qualquer pessoa (cliente no celular, TV) pode LER.
-- Só o apresentador, logado, pode MUDAR. Clientes só pedem pela função abaixo.

alter table config  enable row level security;
alter table musicas enable row level security;
alter table pedidos enable row level security;

drop policy if exists "todos leem config" on config;
drop policy if exists "apresentador muda config" on config;
drop policy if exists "todos leem musicas" on musicas;
drop policy if exists "apresentador gerencia musicas" on musicas;
drop policy if exists "todos leem pedidos" on pedidos;
drop policy if exists "apresentador gerencia pedidos" on pedidos;

create policy "todos leem config"              on config  for select using (true);
create policy "apresentador muda config"       on config  for update to authenticated using (true) with check (true);
create policy "todos leem musicas"             on musicas for select using (true);
create policy "apresentador gerencia musicas"  on musicas for all    to authenticated using (true) with check (true);
create policy "todos leem pedidos"             on pedidos for select using (true);
create policy "apresentador gerencia pedidos"  on pedidos for all    to authenticated using (true) with check (true);

-- ---------- Pedido do cliente (aplica as regras da fila) ----------

create or replace function fazer_pedido(
  p_singer text, p_mesa text, p_title text,
  p_artist text default '', p_code text default '', p_yt text default ''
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
  if p_singer = '' or p_title = '' then
    raise exception 'Preencha o nome e a música.';
  end if;
  if p_yt !~* '^https?://' then p_yt := ''; end if;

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

  insert into pedidos (noite, singer, mesa, title, artist, code, yt, pos)
  values (c.noite, p_singer, p_mesa, p_title, p_artist, p_code, p_yt, new_pos)
  returning pedidos.id into new_id;

  return query
    select new_id, (select count(*)::int from pedidos where noite = c.noite and status = 'fila' and pos <= new_pos);
end;
$$;

revoke all on function fazer_pedido(text, text, text, text, text, text) from public;
grant execute on function fazer_pedido(text, text, text, text, text, text) to anon, authenticated;

-- ---------- Tempo real ----------
-- Faz o celular, o painel e a TV atualizarem sozinhos.
do $$
begin
  begin alter publication supabase_realtime add table pedidos; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table config;  exception when duplicate_object then null; end;
end $$;
