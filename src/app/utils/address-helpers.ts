import { Crianca, SentidoViagem } from '../models/vankids.models';
import { isValidCoord } from './leaflet-helpers';

export interface ResolvedChildAddress {
  cep: string;
  rua: string;
  numero: string;
  bairro: string;
  pontoReferencia: string;
  lat: number | null;
  lng: number | null;
  hasAddress: boolean;
  hasCoords: boolean;
  isVoltaOverride: boolean;
  formattedLine: string;
  shortLine: string;
}

export interface ViaCepResult {
  cep: string;
  logradouro: string;
  bairro: string;
  localidade: string;
  uf: string;
  complemento: string;
}

export function cleanCepDigits(value?: string | null): string {
  return (value ?? '').replace(/\D/g, '').slice(0, 8);
}

export function formatCep(value?: string | null): string {
  const digits = cleanCepDigits(value);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export async function lookupAddressByCep(cep: string): Promise<ViaCepResult | null> {
  const digits = cleanCepDigits(cep);
  if (digits.length !== 8) {
    throw new Error('Informe um CEP válido com 8 dígitos.');
  }

  const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Não foi possível consultar o CEP agora. Tente novamente.');
  }

  const data = (await response.json()) as {
    erro?: boolean | string;
    cep?: string;
    logradouro?: string;
    bairro?: string;
    localidade?: string;
    uf?: string;
    complemento?: string;
  };

  if (data.erro === true || data.erro === 'true') {
    return null;
  }

  return {
    cep: formatCep(data.cep || digits),
    logradouro: (data.logradouro || '').trim(),
    bairro: (data.bairro || '').trim(),
    localidade: (data.localidade || '').trim(),
    uf: (data.uf || '').trim(),
    complemento: (data.complemento || '').trim(),
  };
}

export function hasPrimaryAddress(c?: Crianca | null): boolean {
  if (!c) return false;
  return Boolean(
    c.cep?.trim() ||
      c.rua?.trim() ||
      c.numero?.trim() ||
      c.ponto_referencia?.trim() ||
      (isValidCoord(c.lat) && isValidCoord(c.lng))
  );
}

export function hasVoltaAddress(c?: Crianca | null): boolean {
  if (!c) return false;
  return Boolean(
    c.volta_cep?.trim() ||
      c.volta_rua?.trim() ||
      c.volta_numero?.trim() ||
      c.volta_bairro_id ||
      c.volta_ponto_referencia?.trim() ||
      (isValidCoord(c.volta_lat) && isValidCoord(c.volta_lng))
  );
}

function buildFormattedAddress(parts: {
  rua: string;
  numero: string;
  bairro: string;
  pontoReferencia: string;
}): { formattedLine: string; shortLine: string } {
  const street = [parts.rua, parts.numero].filter(Boolean).join(', ');
  const main = [street, parts.bairro].filter(Boolean).join(' - ');
  const formattedLine = parts.pontoReferencia
    ? main
      ? `${main} (Ref.: ${parts.pontoReferencia})`
      : `Ref.: ${parts.pontoReferencia}`
    : main;
  return {
    formattedLine,
    shortLine: main || parts.pontoReferencia,
  };
}

export function getEffectiveChildAddress(
  c: Crianca | null | undefined,
  sentido: SentidoViagem = 'ida'
): ResolvedChildAddress {
  const useVolta = sentido === 'volta' && hasVoltaAddress(c);

  const cep = formatCep(useVolta ? c?.volta_cep : c?.cep);
  const rua = ((useVolta ? c?.volta_rua : c?.rua) ?? '').trim();
  const numero = ((useVolta ? c?.volta_numero : c?.numero) ?? '').trim();
  const bairro = ((useVolta ? c?.volta_bairros?.nome : c?.bairros?.nome) ?? '').trim();
  const pontoReferencia = ((useVolta ? c?.volta_ponto_referencia : c?.ponto_referencia) ?? '').trim();

  const rawLat = useVolta ? c?.volta_lat : c?.lat;
  const rawLng = useVolta ? c?.volta_lng : c?.lng;
  const hasCoords = isValidCoord(rawLat) && isValidCoord(rawLng);
  const lat = hasCoords ? rawLat : null;
  const lng = hasCoords ? rawLng : null;

  const { formattedLine, shortLine } = buildFormattedAddress({
    rua,
    numero,
    bairro,
    pontoReferencia,
  });

  const hasAddress = Boolean(cep || rua || numero || pontoReferencia || hasCoords);

  return {
    cep,
    rua,
    numero,
    bairro,
    pontoReferencia,
    lat,
    lng,
    hasAddress,
    hasCoords,
    isVoltaOverride: useVolta,
    formattedLine,
    shortLine,
  };
}

export function formatPrimaryChildAddress(c?: Crianca | null): ResolvedChildAddress {
  return getEffectiveChildAddress(c, 'ida');
}

export function formatVoltaChildAddress(c?: Crianca | null): ResolvedChildAddress {
  const cep = formatCep(c?.volta_cep);
  const rua = (c?.volta_rua ?? '').trim();
  const numero = (c?.volta_numero ?? '').trim();
  const bairro = (c?.volta_bairros?.nome ?? '').trim();
  const pontoReferencia = (c?.volta_ponto_referencia ?? '').trim();
  const hasCoords = isValidCoord(c?.volta_lat) && isValidCoord(c?.volta_lng);
  const { formattedLine, shortLine } = buildFormattedAddress({
    rua,
    numero,
    bairro,
    pontoReferencia,
  });
  return {
    cep,
    rua,
    numero,
    bairro,
    pontoReferencia,
    lat: hasCoords ? (c?.volta_lat ?? null) : null,
    lng: hasCoords ? (c?.volta_lng ?? null) : null,
    hasAddress: hasVoltaAddress(c),
    hasCoords,
    isVoltaOverride: true,
    formattedLine,
    shortLine,
  };
}

function buildSearchQuery(addr: ResolvedChildAddress): string {
  const base = [addr.rua, addr.numero, addr.bairro].filter(Boolean).join(', ');
  if (!base) return 'Caieiras, SP, Brasil';
  return `${base}, Caieiras, SP, Brasil`;
}

export function buildGoogleMapsUrl(addr: {
  lat: number | null;
  lng: number | null;
  rua?: string;
  numero?: string;
  bairro?: string;
}): string {
  if (isValidCoord(addr.lat) && isValidCoord(addr.lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${addr.lat},${addr.lng}`;
  }
  const q = [addr.rua, addr.numero, addr.bairro, 'Caieiras, SP, Brasil'].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
}

export function buildWazeUrl(addr: {
  lat: number | null;
  lng: number | null;
  rua?: string;
  numero?: string;
  bairro?: string;
}): string {
  if (isValidCoord(addr.lat) && isValidCoord(addr.lng)) {
    return `https://waze.com/ul?ll=${addr.lat},${addr.lng}&navigate=yes`;
  }
  const q = [addr.rua, addr.numero, addr.bairro, 'Caieiras, SP, Brasil'].filter(Boolean).join(', ');
  return `https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`;
}

export function buildAddressNavQuery(addr: ResolvedChildAddress): string {
  return buildSearchQuery(addr);
}
