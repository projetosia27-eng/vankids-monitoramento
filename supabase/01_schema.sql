-- =============================================================================
-- VanKids - 01: Schema, Índices e Trigger de Perfis
-- Execute no SQL Editor do Supabase (idempotente: pode rodar mais de uma vez).
-- =============================================================================

create extension if not exists pgcrypto;

-- 1. Perfis (espelha auth.users)
create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  papel text not null default 'pai' check (papel in ('motorista', 'pai')),
  telefone text,
  foto_url text,
  created_at timestamptz not null default now()
);

-- 2. Escolas (cadastradas pelo motorista)
create table if not exists public.escolas (
  id uuid primary key default gen_random_uuid(),
  motorista_id uuid not null references public.perfis(id) on delete cascade,
  nome text not null,
  endereco text not null,
  lat double precision,
  lng double precision,
  created_at timestamptz not null default now()
);

-- 3. Rotas (pertencem a um motorista e uma escola)
create table if not exists public.rotas (
  id uuid primary key default gen_random_uuid(),
  motorista_id uuid not null references public.perfis(id) on delete cascade,
  escola_id uuid not null references public.escolas(id) on delete cascade,
  nome text not null,
  turno text not null default 'manha' check (turno in ('manha', 'tarde', 'noite')),
  codigo_convite text not null unique,
  ativa boolean not null default false,
  created_at timestamptz not null default now()
);

-- 4. Paradas (pontos de embarque em ordem)
create table if not exists public.paradas (
  id uuid primary key default gen_random_uuid(),
  rota_id uuid not null references public.rotas(id) on delete cascade,
  motorista_id uuid not null references public.perfis(id) on delete cascade,
  nome text not null,
  ordem integer not null default 1,
  lat double precision,
  lng double precision,
  created_at timestamptz not null default now()
);

-- 5. Crianças (cadastradas pelos pais/responsáveis)
create table if not exists public.criancas (
  id uuid primary key default gen_random_uuid(),
  pai_id uuid not null references public.perfis(id) on delete cascade,
  nome text not null,
  foto_url text,
  escola_nome text,
  observacoes text,
  created_at timestamptz not null default now()
);

-- 6. Vínculos (criança <-> rota com aprovação do motorista)
create table if not exists public.vinculos (
  id uuid primary key default gen_random_uuid(),
  rota_id uuid not null references public.rotas(id) on delete cascade,
  crianca_id uuid not null references public.criancas(id) on delete cascade,
  parada_id uuid references public.paradas(id) on delete set null,
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado')),
  created_at timestamptz not null default now(),
  unique (crianca_id, rota_id)
);

-- 7. Presenças (um registro por criança/rota/data)
create table if not exists public.presencas (
  id uuid primary key default gen_random_uuid(),
  crianca_id uuid not null references public.criancas(id) on delete cascade,
  rota_id uuid not null references public.rotas(id) on delete cascade,
  data date not null default current_date,
  status text not null default 'aguardando' check (status in ('aguardando', 'embarcou', 'chegou_escola', 'desembarcou', 'faltou')),
  embarcou_em timestamptz,
  desembarcou_em timestamptz,
  chegou_escola_em timestamptz,
  atualizado_em timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (crianca_id, rota_id, data)
);

-- 8. Posições GPS da van (somente rota ativa; limpeza automática após 7 dias)
create table if not exists public.posicoes (
  id uuid primary key default gen_random_uuid(),
  rota_id uuid not null references public.rotas(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now()
);

-- Índices de performance
create index if not exists idx_escolas_motorista_id on public.escolas(motorista_id);
create index if not exists idx_rotas_motorista_id on public.rotas(motorista_id);
create index if not exists idx_rotas_escola_id on public.rotas(escola_id);
create index if not exists idx_rotas_codigo_convite on public.rotas(upper(codigo_convite));
create index if not exists idx_paradas_rota_ordem on public.paradas(rota_id, ordem);
create index if not exists idx_criancas_pai_id on public.criancas(pai_id);
create index if not exists idx_vinculos_rota_id on public.vinculos(rota_id);
create index if not exists idx_vinculos_crianca_id on public.vinculos(crianca_id);
create index if not exists idx_vinculos_status on public.vinculos(status);
create index if not exists idx_presencas_rota_data on public.presencas(rota_id, data);
create index if not exists idx_presencas_crianca_data on public.presencas(crianca_id, data);
create index if not exists idx_posicoes_rota_created on public.posicoes(rota_id, created_at desc);

-- Trigger para atualizar presencas.atualizado_em automaticamente
create or replace function public.touch_presencas_atualizado_em()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists trg_presencas_atualizado_em on public.presencas;
create trigger trg_presencas_atualizado_em
  before update on public.presencas
  for each row
  execute function public.touch_presencas_atualizado_em();

-- Trigger para normalizar codigo_convite em maiúsculo sem espaços
create or replace function public.normalize_rota_codigo_convite()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.codigo_convite := upper(trim(new.codigo_convite));
  return new;
end;
$$;

drop trigger if exists trg_rotas_codigo_convite on public.rotas;
create trigger trg_rotas_codigo_convite
  before insert or update of codigo_convite on public.rotas
  for each row
  execute function public.normalize_rota_codigo_convite();

-- Trigger para criar perfil automaticamente quando um usuário se cadastra no Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_papel text;
  v_nome text;
begin
  v_papel := lower(coalesce(new.raw_user_meta_data ->> 'papel', 'pai'));
  if v_papel not in ('motorista', 'pai') then
    v_papel := 'pai';
  end if;

  v_nome := nullif(trim(coalesce(new.raw_user_meta_data ->> 'nome', '')), '');
  if v_nome is null then
    v_nome := split_part(coalesce(new.email, 'usuario'), '@', 1);
  end if;

  insert into public.perfis (id, nome, papel)
  values (new.id, v_nome, v_papel)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Backfill opcional para usuários criados antes do trigger
insert into public.perfis (id, nome, papel)
select
  u.id,
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'nome'), ''), split_part(coalesce(u.email, 'usuario'), '@', 1)),
  case
    when lower(coalesce(u.raw_user_meta_data ->> 'papel', 'pai')) = 'motorista' then 'motorista'
    else 'pai'
  end
from auth.users u
on conflict (id) do nothing;
