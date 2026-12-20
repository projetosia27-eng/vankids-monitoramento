import { createClient, SupabaseClient } from '@supabase/supabase-js';

interface PublicEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

declare global {
  var __VANKIDS_ENV__: PublicEnv | undefined;
}

function readEnv(): { url: string; anonKey: string } {
  const importMetaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const globalEnv = typeof globalThis !== 'undefined' ? globalThis.__VANKIDS_ENV__ : undefined;
  const nodeEnv = typeof process !== 'undefined' ? process.env : undefined;

  const url =
    globalEnv?.VITE_SUPABASE_URL ||
    importMetaEnv?.['VITE_SUPABASE_URL'] ||
    nodeEnv?.['VITE_SUPABASE_URL'] ||
    nodeEnv?.['SUPABASE_URL'] ||
    '';

  const anonKey =
    globalEnv?.VITE_SUPABASE_ANON_KEY ||
    importMetaEnv?.['VITE_SUPABASE_ANON_KEY'] ||
    importMetaEnv?.['VITE_SUPABASE_PUBLISHABLE_KEY'] ||
    nodeEnv?.['VITE_SUPABASE_ANON_KEY'] ||
    nodeEnv?.['SUPABASE_ANON_KEY'] ||
    nodeEnv?.['VITE_SUPABASE_PUBLISHABLE_KEY'] ||
    nodeEnv?.['SUPABASE_PUBLISHABLE_KEY'] ||
    '';

  return { url: url.trim(), anonKey: anonKey.trim() };
}

function readStaticEnv(): { url: string; anonKey: string } {
  const importMetaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const nodeEnv = typeof process !== 'undefined' ? process.env : undefined;

  const url =
    importMetaEnv?.['VITE_SUPABASE_URL'] ||
    nodeEnv?.['VITE_SUPABASE_URL'] ||
    nodeEnv?.['SUPABASE_URL'] ||
    '';

  const anonKey =
    importMetaEnv?.['VITE_SUPABASE_ANON_KEY'] ||
    importMetaEnv?.['VITE_SUPABASE_PUBLISHABLE_KEY'] ||
    nodeEnv?.['VITE_SUPABASE_ANON_KEY'] ||
    nodeEnv?.['SUPABASE_ANON_KEY'] ||
    nodeEnv?.['VITE_SUPABASE_PUBLISHABLE_KEY'] ||
    nodeEnv?.['SUPABASE_PUBLISHABLE_KEY'] ||
    '';

  return { url: url.trim(), anonKey: anonKey.trim() };
}

let supabaseInstance: SupabaseClient | null = null;
let configured = false;
let activeUrl = '';
let activeAnonKey = '';
let runtimeFetched = false;

function buildClient(url: string, anonKey: string): SupabaseClient | null {
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();

  if (!cleanUrl || !cleanKey) {
    configured = false;
    activeUrl = '';
    activeAnonKey = '';
    return null;
  }

  if (supabaseInstance && activeUrl === cleanUrl && activeAnonKey === cleanKey) {
    configured = true;
    return supabaseInstance;
  }

  configured = true;
  activeUrl = cleanUrl;
  activeAnonKey = cleanKey;

  return createClient(cleanUrl, cleanKey, {
    auth: {
      persistSession: typeof window !== 'undefined',
      autoRefreshToken: typeof window !== 'undefined',
      detectSessionInUrl: typeof window !== 'undefined',
    },
  });
}

const initial = readEnv();
supabaseInstance = buildClient(initial.url, initial.anonKey);

export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    if (!supabaseInstance) {
      const current = readEnv();
      supabaseInstance = buildClient(current.url, current.anonKey);
    }
    if (!supabaseInstance) {
      throw new Error(
        'Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nas variáveis do projeto.'
      );
    }
    const value = Reflect.get(supabaseInstance, prop, supabaseInstance);
    return typeof value === 'function' ? value.bind(supabaseInstance) : value;
  },
});

export function isSupabaseConfigured(): boolean {
  if (configured && supabaseInstance) return true;
  const current = readEnv();
  if (current.url && current.anonKey) {
    supabaseInstance = buildClient(current.url, current.anonKey);
    return Boolean(supabaseInstance);
  }
  return false;
}

export function resetSupabaseConfig(): void {
  globalThis.__VANKIDS_ENV__ = undefined;
  supabaseInstance = null;
  configured = false;
  activeUrl = '';
  activeAnonKey = '';
  runtimeFetched = false;
}

export async function initializeSupabase(forceRefresh = false): Promise<boolean> {
  if (typeof window === 'undefined') {
    const serverEnv = readStaticEnv();
    supabaseInstance = buildClient(serverEnv.url, serverEnv.anonKey);
    return Boolean(supabaseInstance);
  }

  if (!forceRefresh && runtimeFetched && isSupabaseConfigured()) {
    return true;
  }

  try {
    const res = await fetch('/api/public-config', {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (res.ok) {
      const data = (await res.json()) as { url?: string; anonKey?: string };
      const nextUrl = (data.url ?? '').trim();
      const nextAnonKey = (data.anonKey ?? '').trim();
      runtimeFetched = true;

      if (nextUrl && nextAnonKey) {
        globalThis.__VANKIDS_ENV__ = {
          VITE_SUPABASE_URL: nextUrl,
          VITE_SUPABASE_ANON_KEY: nextAnonKey,
        };
        supabaseInstance = buildClient(nextUrl, nextAnonKey);
        return Boolean(supabaseInstance);
      }

      // Server returned empty config: clear stale runtime override and try build-time env
      globalThis.__VANKIDS_ENV__ = undefined;
      const fallback = readStaticEnv();
      supabaseInstance = buildClient(fallback.url, fallback.anonKey);
      return Boolean(supabaseInstance);
    }
  } catch {
    // Ignore network error during bootstrap check and fallback to static env
  }

  const fallback = readEnv();
  supabaseInstance = buildClient(fallback.url, fallback.anonKey);
  return Boolean(supabaseInstance);
}
