-- =============================================================================
-- VanKids - 03: Realtime e Limpeza de Posições GPS (7 dias)
-- Execute APÓS 02_rls_and_rpcs.sql (idempotente).
-- =============================================================================

-- Replica identity completa para payloads Realtime consistentes em UPDATEs
alter table public.presencas replica identity full;
alter table public.rotas replica identity full;

-- Publicar tabelas no Supabase Realtime sem falhar se já estiverem adicionadas
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'posicoes'
    ) then
      execute 'alter publication supabase_realtime add table public.posicoes';
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'presencas'
    ) then
      execute 'alter publication supabase_realtime add table public.presencas';
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'rotas'
    ) then
      execute 'alter publication supabase_realtime add table public.rotas';
    end if;
  end if;
end;
$$;

-- Opcional: agendar limpeza diária das posições com mais de 7 dias via pg_cron
-- (habilite a extensão pg_cron no painel Database > Extensions do Supabase se quiser rodar automaticamente)
/*
create extension if not exists pg_cron;

select cron.unschedule('vankids-limpar-posicoes')
where exists (select 1 from cron.job where jobname = 'vankids-limpar-posicoes');

select cron.schedule(
  'vankids-limpar-posicoes',
  '0 3 * * *',
  $$select public.limpar_posicoes_antigas();$$
);
*/

-- Para executar uma limpeza manual imediatamente quando precisar:
-- select public.limpar_posicoes_antigas();
