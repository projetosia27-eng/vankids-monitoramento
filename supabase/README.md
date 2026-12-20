# Scripts de Backend (Supabase) - VanKids

Use estes scripts para configurar ou atualizar o novo projeto Supabase após trocar as variáveis de ambiente.

## 1. Configurar variáveis de ambiente

Defina **apenas chaves públicas** (nunca use `service_role` no frontend):

- `VITE_SUPABASE_URL` — URL do projeto (ex.: `https://xxxx.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — Chave pública `anon` (ou `publishable`)

No AI Studio, atualize esses valores no painel **Secrets**. Em ambiente local, copie `.env.example` para `.env` e preencha os valores.

> O endpoint `/api/public-config` entrega os valores atualizados sem cache (`no-store`), e o botão **Tentar novamente** na tela de configuração recarrega os valores automaticamente.

## 2. Rodar os scripts SQL no Supabase

1. Abra o **SQL Editor** do seu projeto Supabase.
2. Copie e execute o arquivo **`supabase/all_in_one.sql`** (ele é idempotente e pode ser reexecutado sem problemas).
   - Se preferir rodar por etapas, execute na ordem:
     1. `supabase/01_schema.sql` — tabelas, índices e trigger `handle_new_user`.
     2. `supabase/02_rls_and_rpcs.sql` — funções auxiliares sem recursão, políticas RLS e RPCs (`buscar_rota_por_convite`, `entrar_por_convite`, `limpar_posicoes_antigas`).
     3. `supabase/03_realtime_and_cleanup.sql` — publicação Realtime (`posicoes`, `presencas`, `rotas`) e exemplo de agendamento `pg_cron` (7 dias).

## 3. Validar a conexão pelo backend/terminal

No terminal do projeto, execute:

```bash
npm run supabase:check
```

O script verifica:
- Se as variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` estão preenchidas (sem exibir o valor da chave).
- Se o endpoint Auth do Supabase responde.
- Se as 8 tabelas do VanKids (`perfis`, `escolas`, `rotas`, `paradas`, `criancas`, `vinculos`, `presencas`, `posicoes`) existem no schema público.
- Se as RPCs `entrar_por_convite` e `buscar_rota_por_convite` estão instaladas.
