-- =============================================================================
-- VanKids - 02: Funções auxiliares (sem recursão RLS), Políticas RLS e RPCs
-- Execute APÓS 01_schema.sql (idempotente).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Funções auxiliares SECURITY DEFINER (evitam recursão infinita 42P17 no RLS)
-- -----------------------------------------------------------------------------

create or replace function public.get_meu_papel()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select papel from public.perfis where id = auth.uid();
$$;

create or replace function public.is_motorista_da_rota(p_rota_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.rotas r
    where r.id = p_rota_id
      and r.motorista_id = auth.uid()
  );
$$;

create or replace function public.rota_esta_ativa(p_rota_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.rotas r
    where r.id = p_rota_id
      and r.ativa = true
  );
$$;

create or replace function public.is_pai_da_crianca(p_crianca_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.criancas c
    where c.id = p_crianca_id
      and c.pai_id = auth.uid()
  );
$$;

create or replace function public.pai_tem_vinculo_na_rota(p_rota_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.vinculos v
    join public.criancas c on c.id = v.crianca_id
    where v.rota_id = p_rota_id
      and c.pai_id = auth.uid()
  );
$$;

create or replace function public.pai_tem_vinculo_aprovado_na_rota(p_rota_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.vinculos v
    join public.criancas c on c.id = v.crianca_id
    where v.rota_id = p_rota_id
      and c.pai_id = auth.uid()
      and v.status = 'aprovado'
  );
$$;

create or replace function public.pai_tem_vinculo_na_escola(p_escola_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.rotas r
    join public.vinculos v on v.rota_id = r.id
    join public.criancas c on c.id = v.crianca_id
    where r.escola_id = p_escola_id
      and c.pai_id = auth.uid()
  );
$$;

create or replace function public.motorista_tem_vinculo_com_crianca(p_crianca_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.vinculos v
    join public.rotas r on r.id = v.rota_id
    where v.crianca_id = p_crianca_id
      and r.motorista_id = auth.uid()
  );
$$;

create or replace function public.crianca_aprovada_na_rota(p_crianca_id uuid, p_rota_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.vinculos v
    where v.crianca_id = p_crianca_id
      and v.rota_id = p_rota_id
      and v.status = 'aprovado'
  );
$$;

revoke all on function public.get_meu_papel() from public;
revoke all on function public.is_motorista_da_rota(uuid) from public;
revoke all on function public.rota_esta_ativa(uuid) from public;
revoke all on function public.is_pai_da_crianca(uuid) from public;
revoke all on function public.pai_tem_vinculo_na_rota(uuid) from public;
revoke all on function public.pai_tem_vinculo_aprovado_na_rota(uuid) from public;
revoke all on function public.pai_tem_vinculo_na_escola(uuid) from public;
revoke all on function public.motorista_tem_vinculo_com_crianca(uuid) from public;
revoke all on function public.crianca_aprovada_na_rota(uuid, uuid) from public;

grant execute on function public.get_meu_papel() to authenticated;
grant execute on function public.is_motorista_da_rota(uuid) to authenticated;
grant execute on function public.rota_esta_ativa(uuid) to authenticated;
grant execute on function public.is_pai_da_crianca(uuid) to authenticated;
grant execute on function public.pai_tem_vinculo_na_rota(uuid) to authenticated;
grant execute on function public.pai_tem_vinculo_aprovado_na_rota(uuid) to authenticated;
grant execute on function public.pai_tem_vinculo_na_escola(uuid) to authenticated;
grant execute on function public.motorista_tem_vinculo_com_crianca(uuid) to authenticated;
grant execute on function public.crianca_aprovada_na_rota(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 1b. Permissões de tabela (GRANTs mínimos para o papel authenticated)
-- Sem esses GRANTs o Postgres retorna 42501 "permission denied for table perfis"
-- mesmo com as políticas RLS criadas.
-- -----------------------------------------------------------------------------
grant usage on schema public to authenticated;

grant select, update on table public.perfis to authenticated;
grant select, insert, update, delete on table public.escolas to authenticated;
grant select, insert, update, delete on table public.rotas to authenticated;
grant select, insert, update, delete on table public.paradas to authenticated;
grant select, insert, update, delete on table public.criancas to authenticated;
grant select, update, delete on table public.vinculos to authenticated;
grant select, insert, update on table public.presencas to authenticated;
grant select, insert on table public.posicoes to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Ativar RLS em todas as tabelas
-- -----------------------------------------------------------------------------
alter table public.perfis enable row level security;
alter table public.escolas enable row level security;
alter table public.rotas enable row level security;
alter table public.paradas enable row level security;
alter table public.criancas enable row level security;
alter table public.vinculos enable row level security;
alter table public.presencas enable row level security;
alter table public.posicoes enable row level security;

-- -----------------------------------------------------------------------------
-- 3. Políticas: perfis
-- -----------------------------------------------------------------------------
drop policy if exists "perfis_select_own" on public.perfis;
drop policy if exists "perfis_update_own" on public.perfis;

create policy "perfis_select_own"
  on public.perfis for select
  to authenticated
  using (id = auth.uid());

create policy "perfis_update_own"
  on public.perfis for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and papel = public.get_meu_papel());

-- -----------------------------------------------------------------------------
-- 4. Políticas: escolas
-- -----------------------------------------------------------------------------
drop policy if exists "escolas_motorista_all" on public.escolas;
drop policy if exists "escolas_pai_select_vinculadas" on public.escolas;

create policy "escolas_motorista_all"
  on public.escolas for all
  to authenticated
  using (motorista_id = auth.uid())
  with check (motorista_id = auth.uid() and public.get_meu_papel() = 'motorista');

create policy "escolas_pai_select_vinculadas"
  on public.escolas for select
  to authenticated
  using (public.pai_tem_vinculo_na_escola(id));

-- -----------------------------------------------------------------------------
-- 5. Políticas: rotas
-- -----------------------------------------------------------------------------
drop policy if exists "rotas_motorista_all" on public.rotas;
drop policy if exists "rotas_pai_select_vinculadas" on public.rotas;

create policy "rotas_motorista_all"
  on public.rotas for all
  to authenticated
  using (motorista_id = auth.uid())
  with check (motorista_id = auth.uid() and public.get_meu_papel() = 'motorista');

create policy "rotas_pai_select_vinculadas"
  on public.rotas for select
  to authenticated
  using (public.pai_tem_vinculo_na_rota(id));

-- -----------------------------------------------------------------------------
-- 6. Políticas: paradas
-- -----------------------------------------------------------------------------
drop policy if exists "paradas_motorista_all" on public.paradas;
drop policy if exists "paradas_pai_select_vinculadas" on public.paradas;

create policy "paradas_motorista_all"
  on public.paradas for all
  to authenticated
  using (motorista_id = auth.uid() and public.is_motorista_da_rota(rota_id))
  with check (motorista_id = auth.uid() and public.is_motorista_da_rota(rota_id));

create policy "paradas_pai_select_vinculadas"
  on public.paradas for select
  to authenticated
  using (public.pai_tem_vinculo_na_rota(rota_id));

-- -----------------------------------------------------------------------------
-- 7. Políticas: criancas
-- -----------------------------------------------------------------------------
drop policy if exists "criancas_pai_all" on public.criancas;
drop policy if exists "criancas_motorista_select_vinculadas" on public.criancas;

create policy "criancas_pai_all"
  on public.criancas for all
  to authenticated
  using (pai_id = auth.uid())
  with check (pai_id = auth.uid() and public.get_meu_papel() = 'pai');

create policy "criancas_motorista_select_vinculadas"
  on public.criancas for select
  to authenticated
  using (public.motorista_tem_vinculo_com_crianca(id));

-- -----------------------------------------------------------------------------
-- 8. Políticas: vinculos (sem INSERT direto - use RPC entrar_por_convite)
-- -----------------------------------------------------------------------------
drop policy if exists "vinculos_pai_select" on public.vinculos;
drop policy if exists "vinculos_motorista_select" on public.vinculos;
drop policy if exists "vinculos_motorista_update" on public.vinculos;
drop policy if exists "vinculos_delete_owner" on public.vinculos;

create policy "vinculos_pai_select"
  on public.vinculos for select
  to authenticated
  using (public.is_pai_da_crianca(crianca_id));

create policy "vinculos_motorista_select"
  on public.vinculos for select
  to authenticated
  using (public.is_motorista_da_rota(rota_id));

create policy "vinculos_motorista_update"
  on public.vinculos for update
  to authenticated
  using (public.is_motorista_da_rota(rota_id))
  with check (public.is_motorista_da_rota(rota_id));

create policy "vinculos_delete_owner"
  on public.vinculos for delete
  to authenticated
  using (public.is_pai_da_crianca(crianca_id) or public.is_motorista_da_rota(rota_id));

-- -----------------------------------------------------------------------------
-- 9. Políticas: presencas
-- -----------------------------------------------------------------------------
drop policy if exists "presencas_motorista_all" on public.presencas;
drop policy if exists "presencas_pai_select" on public.presencas;
drop policy if exists "presencas_pai_insert_faltou" on public.presencas;
drop policy if exists "presencas_pai_update_faltou" on public.presencas;

create policy "presencas_motorista_all"
  on public.presencas for all
  to authenticated
  using (public.is_motorista_da_rota(rota_id))
  with check (public.is_motorista_da_rota(rota_id));

create policy "presencas_pai_select"
  on public.presencas for select
  to authenticated
  using (public.is_pai_da_crianca(crianca_id));

create policy "presencas_pai_insert_faltou"
  on public.presencas for insert
  to authenticated
  with check (
    public.is_pai_da_crianca(crianca_id)
    and public.crianca_aprovada_na_rota(crianca_id, rota_id)
    and status = 'faltou'
  );

create policy "presencas_pai_update_faltou"
  on public.presencas for update
  to authenticated
  using (
    public.is_pai_da_crianca(crianca_id)
    and public.crianca_aprovada_na_rota(crianca_id, rota_id)
  )
  with check (
    public.is_pai_da_crianca(crianca_id)
    and public.crianca_aprovada_na_rota(crianca_id, rota_id)
    and status = 'faltou'
  );

-- -----------------------------------------------------------------------------
-- 10. Políticas: posicoes (somente rota ativa para pais aprovados)
-- -----------------------------------------------------------------------------
drop policy if exists "posicoes_motorista_select" on public.posicoes;
drop policy if exists "posicoes_motorista_insert" on public.posicoes;
drop policy if exists "posicoes_pai_select_rota_ativa" on public.posicoes;

create policy "posicoes_motorista_select"
  on public.posicoes for select
  to authenticated
  using (public.is_motorista_da_rota(rota_id));

create policy "posicoes_motorista_insert"
  on public.posicoes for insert
  to authenticated
  with check (
    public.is_motorista_da_rota(rota_id)
    and public.rota_esta_ativa(rota_id)
  );

create policy "posicoes_pai_select_rota_ativa"
  on public.posicoes for select
  to authenticated
  using (
    public.pai_tem_vinculo_aprovado_na_rota(rota_id)
    and public.rota_esta_ativa(rota_id)
  );

-- -----------------------------------------------------------------------------
-- 11. RPCs seguras
-- -----------------------------------------------------------------------------

-- Pré-visualizar rota e paradas pelo código de convite (sem expor todas as rotas)
create or replace function public.buscar_rota_por_convite(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_code text;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado.' using errcode = '42501';
  end if;

  v_code := upper(trim(coalesce(p_codigo, '')));
  if v_code = '' then
    return null;
  end if;

  select jsonb_build_object(
    'id', r.id,
    'nome', r.nome,
    'turno', r.turno,
    'codigo_convite', r.codigo_convite,
    'ativa', r.ativa,
    'escola_id', r.escola_id,
    'escolas', (
      select jsonb_build_object(
        'id', e.id,
        'nome', e.nome,
        'endereco', e.endereco
      )
      from public.escolas e
      where e.id = r.escola_id
    ),
    'paradas', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'rota_id', p.rota_id,
          'nome', p.nome,
          'ordem', p.ordem,
          'lat', p.lat,
          'lng', p.lng
        ) order by p.ordem asc
      )
      from public.paradas p
      where p.rota_id = r.id
    ), '[]'::jsonb)
  )
  into v_result
  from public.rotas r
  where upper(r.codigo_convite) = v_code
  limit 1;

  return v_result;
end;
$$;

-- Entrar em uma rota pelo código de convite (cria ou reabre solicitação como 'pendente')
create or replace function public.entrar_por_convite(
  p_codigo text,
  p_crianca_id uuid,
  p_parada_id uuid default null
)
returns public.vinculos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_rota_id uuid;
  v_parada_valida boolean;
  v_vinculo public.vinculos;
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado.' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.criancas c
    where c.id = p_crianca_id
      and c.pai_id = auth.uid()
  ) then
    raise exception 'Você só pode vincular crianças cadastradas na sua conta.' using errcode = '42501';
  end if;

  v_code := upper(trim(coalesce(p_codigo, '')));
  if v_code = '' then
    raise exception 'Informe um código de convite válido.' using errcode = '22023';
  end if;

  select r.id
  into v_rota_id
  from public.rotas r
  where upper(r.codigo_convite) = v_code
  limit 1;

  if v_rota_id is null then
    raise exception 'Código de convite não encontrado.' using errcode = 'P0002';
  end if;

  if p_parada_id is not null then
    select exists (
      select 1
      from public.paradas p
      where p.id = p_parada_id
        and p.rota_id = v_rota_id
    ) into v_parada_valida;

    if not v_parada_valida then
      raise exception 'O ponto de embarque selecionado não pertence a esta rota.' using errcode = '22023';
    end if;
  end if;

  select *
  into v_vinculo
  from public.vinculos v
  where v.crianca_id = p_crianca_id
    and v.rota_id = v_rota_id
  limit 1;

  if found then
    if v_vinculo.status = 'aprovado' then
      raise exception 'Esta criança já está aprovada nesta rota.' using errcode = '23505';
    end if;

    update public.vinculos
    set status = 'pendente',
        parada_id = p_parada_id
    where id = v_vinculo.id
    returning * into v_vinculo;

    return v_vinculo;
  end if;

  insert into public.vinculos (rota_id, crianca_id, parada_id, status)
  values (v_rota_id, p_crianca_id, p_parada_id, 'pendente')
  returning * into v_vinculo;

  return v_vinculo;
end;
$$;

-- Limpeza de posições GPS com mais de 7 dias (uso administrativo / pg_cron)
create or replace function public.limpar_posicoes_antigas()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.posicoes
  where created_at < now() - interval '7 days';

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.buscar_rota_por_convite(text) from public;
revoke all on function public.entrar_por_convite(text, uuid, uuid) from public;
revoke all on function public.limpar_posicoes_antigas() from public, anon, authenticated;

grant execute on function public.buscar_rota_por_convite(text) to authenticated;
grant execute on function public.entrar_por_convite(text, uuid, uuid) to authenticated;
