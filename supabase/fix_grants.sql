-- =============================================================================
-- VanKids - Correção imediata de erro 42501 ("permission denied" em perfis, bairros, escolas, etc.)
-- Cole e execute no SQL Editor do Supabase. Não apaga nem altera seus dados.
-- =============================================================================

grant usage on schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Permissões mínimas para o papel authenticated (o acesso por linha continua protegido pelo RLS)
grant select, update on table public.perfis to authenticated;
grant select, insert, update, delete on table public.escolas to authenticated;
grant select, insert, update, delete on table public.rotas to authenticated;
grant select, insert, update, delete on table public.paradas to authenticated;
grant select, insert, update, delete on table public.criancas to authenticated;
grant select, update, delete on table public.vinculos to authenticated;
grant select, insert, update on table public.presencas to authenticated;
grant select, insert on table public.posicoes to authenticated;

-- Tabela bairros (catálogo + adição de novos bairros em Caieiras)
do $$
begin
  if to_regclass('public.bairros') is not null then
    execute 'grant select, insert on table public.bairros to authenticated';
    execute 'alter table public.bairros enable row level security';

    execute 'drop policy if exists "bairros_select_authenticated" on public.bairros';
    execute 'create policy "bairros_select_authenticated" on public.bairros for select to authenticated using (true)';

    execute 'drop policy if exists "bairros_insert_authenticated" on public.bairros';
    execute 'create policy "bairros_insert_authenticated" on public.bairros for insert to authenticated with check (cidade = ''Caieiras'' and length(trim(nome)) > 0)';
  end if;
end;
$$;

-- Tabela rota_escolas (vínculo N:N ordenado entre rotas e escolas)
do $$
begin
  if to_regclass('public.rota_escolas') is not null then
    execute 'grant select, insert, update, delete on table public.rota_escolas to authenticated';
    execute 'alter table public.rota_escolas enable row level security';

    execute 'drop policy if exists "rota_escolas_select_authenticated" on public.rota_escolas';
    execute 'create policy "rota_escolas_select_authenticated" on public.rota_escolas for select to authenticated using (exists (select 1 from public.rotas r where r.id = rota_escolas.rota_id))';

    execute 'drop policy if exists "rota_escolas_insert_motorista" on public.rota_escolas';
    execute 'create policy "rota_escolas_insert_motorista" on public.rota_escolas for insert to authenticated with check (exists (select 1 from public.rotas r where r.id = rota_escolas.rota_id and r.motorista_id = auth.uid()))';

    execute 'drop policy if exists "rota_escolas_update_motorista" on public.rota_escolas';
    execute 'create policy "rota_escolas_update_motorista" on public.rota_escolas for update to authenticated using (exists (select 1 from public.rotas r where r.id = rota_escolas.rota_id and r.motorista_id = auth.uid())) with check (exists (select 1 from public.rotas r where r.id = rota_escolas.rota_id and r.motorista_id = auth.uid()))';

    execute 'drop policy if exists "rota_escolas_delete_motorista" on public.rota_escolas';
    execute 'create policy "rota_escolas_delete_motorista" on public.rota_escolas for delete to authenticated using (exists (select 1 from public.rotas r where r.id = rota_escolas.rota_id and r.motorista_id = auth.uid()))';
  end if;
end;
$$;

-- Tabela avisos (notificações em tempo real, ocorrências e alertas de proximidade)
do $$
begin
  if to_regclass('public.avisos') is not null then
    execute 'grant select, insert on table public.avisos to authenticated';
    execute 'alter table public.avisos enable row level security';

    execute 'drop policy if exists "avisos_select_authenticated" on public.avisos';
    execute 'create policy "avisos_select_authenticated" on public.avisos for select to authenticated using (exists (select 1 from public.rotas r where r.id = avisos.rota_id and r.motorista_id = auth.uid()) or exists (select 1 from public.vinculos v join public.criancas c on c.id = v.crianca_id where v.rota_id = avisos.rota_id and v.status = ''aprovado'' and c.pai_id = auth.uid() and (avisos.crianca_id is null or avisos.crianca_id = c.id)))';

    execute 'drop policy if exists "avisos_insert_motorista" on public.avisos';
    execute 'create policy "avisos_insert_motorista" on public.avisos for insert to authenticated with check (exists (select 1 from public.rotas r where r.id = avisos.rota_id and r.motorista_id = auth.uid()))';

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'avisos'
    ) then
      execute 'alter publication supabase_realtime add table public.avisos';
    end if;
  end if;
end;
$$;

-- Garante leitura das escolas do catálogo (motorista_id nulo) para pais e motoristas
alter table public.escolas enable row level security;

drop policy if exists "escolas_select_catalogo" on public.escolas;
create policy "escolas_select_catalogo"
  on public.escolas for select
  to authenticated
  using (motorista_id is null or motorista_id = auth.uid());

-- Garante que cada usuário autenticado pode ler o próprio perfil
alter table public.perfis enable row level security;

drop policy if exists "perfis_select_own" on public.perfis;
create policy "perfis_select_own"
  on public.perfis for select
  to authenticated
  using (id = auth.uid());

-- Garante permissão nas RPCs usadas pelo app (se existirem)
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'entrar_por_convite'
  ) then
    execute 'grant execute on function public.entrar_por_convite(text, uuid, uuid) to authenticated';
  end if;

  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'buscar_rota_por_convite'
  ) then
    execute 'grant execute on function public.buscar_rota_por_convite(text) to authenticated';
  end if;
end;
$$;
