export function formatSupabaseError(error: unknown, fallback = 'Ocorreu um erro inesperado. Tente novamente.'): string {
  if (!error) return fallback;

  const message =
    typeof error === 'string'
      ? error
      : (error as { message?: string; error_description?: string; details?: string }).message ||
        (error as { error_description?: string }).error_description ||
        '';

  const code = (error as { code?: string }).code || '';
  const lower = message.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos. Verifique seus dados e tente novamente.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Este e-mail já possui uma conta cadastrada. Tente fazer login.';
  }
  if (lower.includes('password should be at least')) {
    return 'A senha precisa ter pelo menos 6 caracteres.';
  }
  if (lower.includes('unable to validate email address') || lower.includes('invalid email')) {
    return 'Informe um endereço de e-mail válido.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.';
  }
  if (code === '42501' || lower.includes('row-level security')) {
    if (lower.includes('avisos')) {
      console.warn(
        'Sem permissão na tabela public.avisos (42501). Execute no SQL Editor do Supabase: GRANT SELECT, INSERT ON public.avisos TO authenticated;'
      );
      return 'Sem permissão na tabela avisos no Supabase. Execute no SQL Editor: GRANT SELECT, INSERT ON public.avisos TO authenticated;';
    }
    console.error('Erro de permissão no Supabase (42501):', error);
    return 'Sem permissão para esta ação';
  }
  if (code === '23505' || lower.includes('duplicate key')) {
    return 'Este registro já existe ou já está vinculado a esta rota.';
  }
  if (code === '23503' || lower.includes('foreign key')) {
    return 'Não foi possível concluir porque existem registros relacionados.';
  }
  if (code === 'P0002' || lower.includes('convite') || lower.includes('código') || lower.includes('codigo')) {
    return message.trim() || 'Código de convite inválido.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
  }

  return message || fallback;
}

export function formatRpcError(error: unknown, fallback = 'Não foi possível concluir a ação.'): string {
  if (!error) return fallback;

  const message =
    typeof error === 'string'
      ? error.trim()
      : (
          (error as { message?: string; details?: string }).message ||
          (error as { error_description?: string }).error_description ||
          ''
        ).trim();

  const code = (error as { code?: string }).code || '';
  const lower = message.toLowerCase();

  if (code === '42501') {
    if (lower.includes('avisos')) {
      console.warn(
        'Sem permissão na tabela public.avisos (42501). Execute no SQL Editor do Supabase: GRANT SELECT, INSERT ON public.avisos TO authenticated;'
      );
      return 'Sem permissão na tabela avisos no Supabase. Execute no SQL Editor: GRANT SELECT, INSERT ON public.avisos TO authenticated;';
    }
    console.error('Erro de permissão no Supabase (42501):', error);
    return 'Sem permissão para esta ação';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
  }
  // Preserve database messages verbatim in Portuguese
  if (message) {
    return message;
  }
  return fallback;
}

export const APP_TIMEZONE = 'America/Sao_Paulo';

export function getTodayIsoDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function getTodayDisplayDate(): string {
  return new Date().toLocaleDateString('pt-BR', {
    timeZone: APP_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatTimeShort(isoString?: string | null): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('pt-BR', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeWithSeconds(date = new Date()): string {
  return date.toLocaleTimeString('pt-BR', {
    timeZone: APP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function normalizeSearchText(value?: string | null): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function getInitials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function calculateDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371e3;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function parseLongeDoLocalMeters(error: unknown): number | null {
  if (!error) return null;
  const raw =
    typeof error === 'string'
      ? error
      : (error as { message?: string; details?: string }).message ||
        (error as { details?: string }).details ||
        '';
  const trimmed = raw.trim();
  const idx = trimmed.indexOf('LONGE_DO_LOCAL:');
  if (idx === -1) return null;
  const after = trimmed.slice(idx + 'LONGE_DO_LOCAL:'.length).trim();
  const match = after.match(/^(\d+(?:[.,]\d+)?)/);
  if (!match) return 0;
  const parsed = Number(match[1].replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatDistancePtBr(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0 m';
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}
