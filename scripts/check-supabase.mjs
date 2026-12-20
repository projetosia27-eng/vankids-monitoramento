import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const REQUIRED_TABLES = [
  'perfis',
  'escolas',
  'rotas',
  'paradas',
  'criancas',
  'vinculos',
  'presencas',
  'posicoes',
];

const REQUIRED_RPCS = [
  { name: 'buscar_rota_por_convite', body: { p_codigo: 'TESTE0' } },
  {
    name: 'entrar_por_convite',
    body: {
      p_codigo: 'TESTE0',
      p_crianca_id: '00000000-0000-0000-0000-000000000000',
      p_parada_id: null,
    },
  },
];

function loadDotEnv(filePath) {
  if (!existsSync(filePath)) return {};
  const content = readFileSync(filePath, 'utf8');
  const parsed = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key) {
      parsed[key] = value;
    }
  }

  return parsed;
}

function resolveSupabaseConfig() {
  const fileEnv = loadDotEnv(resolve(process.cwd(), '.env'));
  const env = { ...fileEnv, ...process.env };

  const url = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (
    env.VITE_SUPABASE_ANON_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  return { url, anonKey };
}

function maskUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.origin;
  } catch {
    return '(URL inválida)';
  }
}

function isValidHttpUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function looksLikeServiceRole(key) {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

async function parseErrorCode(response) {
  try {
    const data = await response.json();
    return {
      code: data?.code || '',
      message: data?.message || data?.error_description || '',
    };
  } catch {
    return { code: '', message: '' };
  }
}

async function main() {
  console.log('=== Verificação de Backend Supabase (VanKids) ===\n');

  const { url, anonKey } = resolveSupabaseConfig();

  if (!url || !anonKey) {
    console.error('[PENDENTE] Variáveis não encontradas.');
    console.error('Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nos Secrets ou no arquivo .env.');
    process.exitCode = 1;
    return;
  }

  if (!isValidHttpUrl(url)) {
    console.error('[ERRO] VITE_SUPABASE_URL não é uma URL HTTP/HTTPS válida.');
    process.exitCode = 1;
    return;
  }

  if (looksLikeServiceRole(anonKey)) {
    console.error(
      '[ALERTA DE SEGURANÇA] A chave informada parece ser uma service_role/secret key!'
    );
    console.error('Troque imediatamente pela chave pública anon/publishable do Supabase.');
    process.exitCode = 1;
    return;
  }

  console.log(`[OK] URL configurada: ${maskUrl(url)}`);
  console.log(`[OK] Chave pública detectada (tamanho: ${anonKey.length} caracteres)\n`);

  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    Accept: 'application/json',
  };

  let hasFailure = false;

  // 1. Verificar saúde do serviço Auth
  try {
    const authRes = await fetch(`${url}/auth/v1/health`, { headers });
    if (authRes.ok) {
      console.log('[OK] Serviço Auth online');
    } else {
      hasFailure = true;
      console.error(`[ERRO] Auth respondeu HTTP ${authRes.status}`);
    }
  } catch (err) {
    hasFailure = true;
    console.error(`[ERRO] Falha de rede ao acessar o Supabase Auth: ${err.message}`);
  }

  // 2. Verificar existência das tabelas (HTTP 200 ou 401/403 indicam tabela existente protegida por RLS)
  console.log('\nVerificando tabelas:');
  for (const table of REQUIRED_TABLES) {
    try {
      const res = await fetch(`${url}/rest/v1/${table}?select=*&limit=1`, { headers });
      if (res.ok || res.status === 401 || res.status === 403) {
        console.log(`  [OK] ${table}`);
        continue;
      }
      const errInfo = await parseErrorCode(res);
      if (errInfo.code === 'PGRST205' || errInfo.code === '42P01' || res.status === 404) {
        hasFailure = true;
        console.error(`  [FALTANDO] ${table} — execute supabase/all_in_one.sql no SQL Editor.`);
      } else {
        hasFailure = true;
        console.error(
          `  [ERRO] ${table} — HTTP ${res.status}${errInfo.code ? ` (${errInfo.code})` : ''}`
        );
      }
    } catch (err) {
      hasFailure = true;
      console.error(`  [ERRO] ${table} — ${err.message}`);
    }
  }

  // 3. Verificar RPCs (401/403/42501 confirmam que a função existe e bloqueia acesso anônimo)
  console.log('\nVerificando RPCs:');
  for (const rpc of REQUIRED_RPCS) {
    try {
      const res = await fetch(`${url}/rest/v1/rpc/${rpc.name}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(rpc.body),
      });

      if (res.ok || res.status === 401 || res.status === 403) {
        console.log(`  [OK] ${rpc.name}`);
        continue;
      }

      const errInfo = await parseErrorCode(res);
      if (errInfo.code === 'PGRST202' || errInfo.code === '42883' || res.status === 404) {
        hasFailure = true;
        console.error(
          `  [FALTANDO] ${rpc.name} — execute supabase/02_rls_and_rpcs.sql (ou all_in_one.sql).`
        );
      } else if (errInfo.code === '42501') {
        console.log(`  [OK] ${rpc.name} (protegida para usuários autenticados)`);
      } else {
        console.log(
          `  [OK] ${rpc.name} respondeu (${errInfo.code || `HTTP ${res.status}`})`
        );
      }
    } catch (err) {
      hasFailure = true;
      console.error(`  [ERRO] ${rpc.name} — ${err.message}`);
    }
  }

  console.log('');
  if (hasFailure) {
    console.error('Verificação concluída com pendências. Revise os itens acima.');
    process.exitCode = 1;
  } else {
    console.log('Tudo pronto! O backend Supabase do VanKids está acessível e configurado.');
  }
}

main();
