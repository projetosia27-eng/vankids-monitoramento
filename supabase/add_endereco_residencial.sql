-- =============================================================================
-- VanKids - Cadastro de endereço residencial do aluno (ida + volta opcional)
-- Execute no SQL Editor do Supabase. Script idempotente (pode rodar mais de 1x).
-- =============================================================================

-- 1. Colunas do endereço principal (usado na IDA e como padrão na VOLTA)
-- Observação: a coluna bairro_id já existe em public.criancas.
alter table public.criancas
  add column if not exists cep text,
  add column if not exists rua text,
  add column if not exists numero text,
  add column if not exists ponto_referencia text,
  add column if not exists lat double precision,
  add column if not exists lng double precision;

-- 2. Colunas do segundo endereço opcional (usado SOMENTE na VOLTA, ex.: avó)
alter table public.criancas
  add column if not exists volta_cep text,
  add column if not exists volta_rua text,
  add column if not exists volta_numero text,
  add column if not exists volta_bairro_id uuid references public.bairros(id) on delete set null,
  add column if not exists volta_ponto_referencia text,
  add column if not exists volta_lat double precision,
  add column if not exists volta_lng double precision;

-- 3. Validação básica de faixa geográfica (evita coordenadas inválidas)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'criancas_lat_range'
  ) then
    alter table public.criancas
      add constraint criancas_lat_range check (lat is null or (lat >= -90 and lat <= 90));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'criancas_lng_range'
  ) then
    alter table public.criancas
      add constraint criancas_lng_range check (lng is null or (lng >= -180 and lng <= 180));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'criancas_volta_lat_range'
  ) then
    alter table public.criancas
      add constraint criancas_volta_lat_range check (volta_lat is null or (volta_lat >= -90 and volta_lat <= 90));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'criancas_volta_lng_range'
  ) then
    alter table public.criancas
      add constraint criancas_volta_lng_range check (volta_lng is null or (volta_lng >= -180 and volta_lng <= 180));
  end if;
end $$;

-- 4. Índice para consultas por bairro de volta
create index if not exists idx_criancas_volta_bairro_id
  on public.criancas(volta_bairro_id);

-- 5. Privacidade / RLS estrita em public.criancas
-- Apenas o pai responsável e o motorista com vínculo ATIVO ('pendente' para aprovação
-- ou 'aprovado') na rota conseguem ler o registro da criança. Vínculos 'recusado' ficam bloqueados.
-- Na interface do motorista, o endereço completo é exibido SOMENTE para alunos com status 'aprovado'.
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
      and v.status in ('pendente', 'aprovado')
  );
$$;

revoke all on function public.motorista_tem_vinculo_com_crianca(uuid) from public;
grant execute on function public.motorista_tem_vinculo_com_crianca(uuid) to authenticated;

alter table public.criancas enable row level security;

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

grant select, insert, update, delete on table public.criancas to authenticated;

-- 6. Atualiza cache do schema PostgREST
notify pgrst, 'reload schema';
