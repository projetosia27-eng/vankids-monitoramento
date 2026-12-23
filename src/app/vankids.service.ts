import { Injectable, signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  Aviso,
  Bairro,
  Crianca,
  Escola,
  Parada,
  Posicao,
  Presenca,
  Rota,
  RotaBuscaResultado,
  RotaEscola,
  SentidoViagem,
  StatusPresenca,
  StatusVinculo,
  TipoAviso,
  TipoEscola,
  TipoServico,
  Vinculo,
} from './models/vankids.models';
import { formatRpcError, formatSupabaseError, getTodayIsoDate } from './utils/error-messages';
import { lista } from './utils/leaflet-helpers';

@Injectable({
  providedIn: 'root',
})
export class VanKidsService {
  // In-memory invite code captured from ?codigo=XXXX (survives login/signup without localStorage)
  public pendingInviteCode = signal<string>('');

  private escolasCaieirasCache: Escola[] | null = null;
  private escolasCaieirasInFlight: Promise<Escola[]> | null = null;
  private bairrosCaieirasCache: Bairro[] | null = null;
  private bairrosCaieirasInFlight: Promise<Bairro[]> | null = null;
  private avisosPermissionDenied = false;

  // ---------------- CATÁLOGO CAIEIRAS (Escolas & Bairros) ----------------
  async getEscolasCaieiras(forceRefresh = false): Promise<Escola[]> {
    if (!forceRefresh && this.escolasCaieirasCache) {
      return this.escolasCaieirasCache;
    }
    if (!forceRefresh && this.escolasCaieirasInFlight) {
      return this.escolasCaieirasInFlight;
    }

    this.escolasCaieirasInFlight = (async () => {
      const { data, error } = await supabase
        .from('escolas')
        .select('id, nome, tipo, endereco, motorista_id, bairros(nome)')
        .eq('cidade', 'Caieiras')
        .order('nome', { ascending: true });

      if (error) {
        throw new Error(formatSupabaseError(error, 'Erro ao carregar escolas de Caieiras.'));
      }
      const list = (data ?? []) as unknown as Escola[];
      this.escolasCaieirasCache = list;
      return list;
    })();

    try {
      return await this.escolasCaieirasInFlight;
    } finally {
      this.escolasCaieirasInFlight = null;
    }
  }

  async getBairrosCaieiras(forceRefresh = false): Promise<Bairro[]> {
    if (!forceRefresh && this.bairrosCaieirasCache) {
      return this.bairrosCaieirasCache;
    }
    if (!forceRefresh && this.bairrosCaieirasInFlight) {
      return this.bairrosCaieirasInFlight;
    }

    this.bairrosCaieirasInFlight = (async () => {
      const { data, error } = await supabase
        .from('bairros')
        .select('id, nome')
        .eq('cidade', 'Caieiras')
        .order('nome', { ascending: true });

      if (error) {
        throw new Error(formatSupabaseError(error, 'Erro ao carregar bairros de Caieiras.'));
      }
      const list = (data ?? []) as Bairro[];
      this.bairrosCaieirasCache = list;
      return list;
    })();

    try {
      return await this.bairrosCaieirasInFlight;
    } finally {
      this.bairrosCaieirasInFlight = null;
    }
  }

  async createBairroCaieiras(nome: string): Promise<Bairro> {
    const { data, error } = await supabase
      .from('bairros')
      .insert({
        cidade: 'Caieiras',
        nome: nome.trim(),
      })
      .select('id, nome')
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao cadastrar bairro.'));
    const created = data as Bairro;
    if (this.bairrosCaieirasCache) {
      this.bairrosCaieirasCache = [...this.bairrosCaieirasCache, created].sort((a, b) =>
        a.nome.localeCompare(b.nome, 'pt-BR')
      );
    }
    return created;
  }

  async createEscolaCatalogo(payload: {
    motorista_id: string;
    nome: string;
    tipo: TipoEscola;
    bairro_id?: string | null;
    endereco?: string | null;
  }): Promise<Escola> {
    const insertData: Record<string, unknown> = {
      motorista_id: payload.motorista_id,
      nome: payload.nome.trim(),
      tipo: payload.tipo,
      cidade: 'Caieiras',
    };
    if (payload.bairro_id) {
      insertData['bairro_id'] = payload.bairro_id;
    }
    if (payload.endereco?.trim()) {
      insertData['endereco'] = payload.endereco.trim();
    }

    const { data, error } = await supabase
      .from('escolas')
      .insert(insertData)
      .select('id, nome, tipo, endereco, motorista_id, bairros(nome)')
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao cadastrar escola.'));
    const created = data as unknown as Escola;
    if (this.escolasCaieirasCache) {
      this.escolasCaieirasCache = [...this.escolasCaieirasCache, created].sort((a, b) =>
        a.nome.localeCompare(b.nome, 'pt-BR')
      );
    }
    return created;
  }

  // ---------------- ESCOLAS (Motorista) ----------------
  async getEscolas(motoristaId: string): Promise<Escola[]> {
    const { data, error } = await supabase
      .from('escolas')
      .select('*')
      .eq('motorista_id', motoristaId)
      .order('nome', { ascending: true });

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar escolas.'));
    return (data ?? []) as Escola[];
  }

  async createEscola(payload: {
    motorista_id: string;
    nome: string;
    endereco: string;
  }): Promise<Escola> {
    const { data, error } = await supabase
      .from('escolas')
      .insert({
        motorista_id: payload.motorista_id,
        nome: payload.nome.trim(),
        endereco: payload.endereco.trim(),
      })
      .select()
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao cadastrar escola.'));
    return data as Escola;
  }

  async updateEscola(
    id: string,
    motoristaId: string,
    payload: { nome: string; endereco: string }
  ): Promise<Escola> {
    const { data, error } = await supabase
      .from('escolas')
      .update({
        nome: payload.nome.trim(),
        endereco: payload.endereco.trim(),
      })
      .eq('id', id)
      .eq('motorista_id', motoristaId)
      .select()
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao atualizar escola.'));
    return data as Escola;
  }

  async deleteEscola(id: string, motoristaId: string): Promise<void> {
    const { error } = await supabase
      .from('escolas')
      .delete()
      .eq('id', id)
      .eq('motorista_id', motoristaId);

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao excluir escola.'));
  }

  private normalizeRota(rota: Rota): Rota {
    return {
      ...rota,
      rota_escolas: lista(rota?.rota_escolas).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
      paradas: lista(rota?.paradas).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
    };
  }

  // ---------------- ROTAS (Motorista) ----------------
  async getRotas(motoristaId: string): Promise<Rota[]> {
    const { data, error } = await supabase
      .from('rotas')
      .select(
        '*, rota_escolas(ordem, escola_id, lat, lng, escolas(id, nome, tipo, endereco, bairros(nome))), paradas(*, bairros(nome))'
      )
      .eq('motorista_id', motoristaId)
      .order('nome', { ascending: true })
      .order('ordem', { referencedTable: 'rota_escolas', ascending: true });

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar rotas.'));
    return lista(data as unknown as Rota | Rota[] | null).map((r) => this.normalizeRota(r));
  }

  async getRotaEscolas(rotaId: string): Promise<RotaEscola[]> {
    const { data, error } = await supabase
      .from('rota_escolas')
      .select('rota_id, escola_id, ordem, lat, lng, escolas(id, nome, tipo, endereco, bairros(nome))')
      .eq('rota_id', rotaId)
      .order('ordem', { ascending: true });

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar escolas da rota.'));
    return lista(data as unknown as RotaEscola | RotaEscola[] | null);
  }

  async updateRotaEscolaLocation(
    rotaId: string,
    escolaId: string,
    lat: number,
    lng: number
  ): Promise<void> {
    const { error } = await supabase
      .from('rota_escolas')
      .update({ lat, lng })
      .eq('rota_id', rotaId)
      .eq('escola_id', escolaId);

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao salvar local da escola.'));
  }

  async createRota(payload: {
    motorista_id: string;
    escola_ids: string[];
    nome: string;
    turno: string;
  }): Promise<Rota> {
    if (payload.escola_ids.length === 0) {
      throw new Error('Selecione pelo menos 1 escola para criar a rota.');
    }

    const codigo_convite = this.generateInviteCode();
    const { data, error } = await supabase
      .from('rotas')
      .insert({
        motorista_id: payload.motorista_id,
        nome: payload.nome.trim(),
        turno: payload.turno,
        codigo_convite,
        ativa: false,
        sentido_ativo: null,
      })
      .select('id, motorista_id, nome, turno, codigo_convite, ativa, sentido_ativo, visivel_na_busca, modo_teste, raio_validacao_m')
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao criar rota.'));
    const createdRota = data as unknown as Rota;

    const linksPayload = payload.escola_ids.map((escolaId, idx) => ({
      rota_id: createdRota.id,
      escola_id: escolaId,
      ordem: idx + 1,
    }));

    const { error: relError } = await supabase.from('rota_escolas').insert(linksPayload);
    if (relError) {
      // Roll back the empty route if linking schools fails
      await supabase.from('rotas').delete().eq('id', createdRota.id).eq('motorista_id', payload.motorista_id);
      throw new Error(formatSupabaseError(relError, 'Erro ao vincular escolas à rota.'));
    }

    const rotaEscolas = await this.getRotaEscolas(createdRota.id);
    return this.normalizeRota({
      ...createdRota,
      rota_escolas: rotaEscolas,
      paradas: [],
    });
  }

  async updateRota(
    id: string,
    motoristaId: string,
    payload: { escola_ids: string[]; nome: string; turno: string }
  ): Promise<Rota> {
    if (payload.escola_ids.length === 0) {
      throw new Error('Selecione pelo menos 1 escola para a rota.');
    }

    const { data, error } = await supabase
      .from('rotas')
      .update({
        nome: payload.nome.trim(),
        turno: payload.turno,
      })
      .eq('id', id)
      .eq('motorista_id', motoristaId)
      .select('id, motorista_id, nome, turno, codigo_convite, ativa, sentido_ativo, visivel_na_busca, modo_teste, raio_validacao_m')
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao atualizar rota.'));

    const existingCoords = new Map<string, { lat: number | null; lng: number | null }>();
    try {
      const currentRels = await this.getRotaEscolas(id);
      for (const rel of currentRels) {
        if (rel.escola_id) {
          existingCoords.set(rel.escola_id, {
            lat: rel.lat ?? null,
            lng: rel.lng ?? null,
          });
        }
      }
    } catch {
      // Ignore if unable to read existing coords before replacing
    }

    const { error: delError } = await supabase.from('rota_escolas').delete().eq('rota_id', id);
    if (delError) {
      throw new Error(formatSupabaseError(delError, 'Erro ao atualizar escolas da rota.'));
    }

    const linksPayload = payload.escola_ids.map((escolaId, idx) => {
      const coords = existingCoords.get(escolaId);
      return {
        rota_id: id,
        escola_id: escolaId,
        ordem: idx + 1,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
      };
    });

    const { error: insError } = await supabase.from('rota_escolas').insert(linksPayload);
    if (insError) {
      throw new Error(formatSupabaseError(insError, 'Erro ao salvar escolas da rota.'));
    }

    const rotaEscolas = await this.getRotaEscolas(id);
    return this.normalizeRota({
      ...(data as unknown as Rota),
      rota_escolas: rotaEscolas,
    });
  }

  async setRotaAtiva(
    id: string,
    motoristaId: string,
    ativa: boolean,
    sentidoAtivo: SentidoViagem | null = ativa ? 'ida' : null
  ): Promise<Rota> {
    const { data, error } = await supabase
      .from('rotas')
      .update({ ativa, sentido_ativo: ativa ? sentidoAtivo : null })
      .eq('id', id)
      .eq('motorista_id', motoristaId)
      .select('id, motorista_id, nome, turno, codigo_convite, ativa, sentido_ativo, visivel_na_busca, modo_teste, raio_validacao_m')
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao atualizar status da rota.'));
    return data as Rota;
  }

  async setRotaVisivelNaBusca(id: string, motoristaId: string, visivel: boolean): Promise<Rota> {
    const { data, error } = await supabase
      .from('rotas')
      .update({ visivel_na_busca: visivel })
      .eq('id', id)
      .eq('motorista_id', motoristaId)
      .select('id, motorista_id, nome, turno, codigo_convite, ativa, sentido_ativo, visivel_na_busca, modo_teste, raio_validacao_m')
      .single();

    if (error) {
      throw new Error(formatSupabaseError(error, 'Erro ao atualizar visibilidade da rota na busca.'));
    }
    return data as Rota;
  }

  async setRotaModoTeste(id: string, motoristaId: string, modoTeste: boolean): Promise<Rota> {
    const { data, error } = await supabase
      .from('rotas')
      .update({ modo_teste: modoTeste })
      .eq('id', id)
      .eq('motorista_id', motoristaId)
      .select('id, motorista_id, nome, turno, codigo_convite, ativa, sentido_ativo, visivel_na_busca, modo_teste, raio_validacao_m')
      .single();

    if (error) {
      throw new Error(formatSupabaseError(error, 'Erro ao atualizar modo teste da rota.'));
    }
    return data as Rota;
  }

  async deleteRota(id: string, motoristaId: string): Promise<void> {
    const { error } = await supabase
      .from('rotas')
      .delete()
      .eq('id', id)
      .eq('motorista_id', motoristaId);

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao excluir rota.'));
  }

  private generateInviteCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  // ---------------- PARADAS (Motorista) ----------------
  async getParadas(rotaId: string): Promise<Parada[]> {
    const { data, error } = await supabase
      .from('paradas')
      .select('*, bairros(nome)')
      .eq('rota_id', rotaId)
      .order('ordem', { ascending: true });

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar paradas.'));
    return lista(data as unknown as Parada | Parada[] | null);
  }

  async createParada(payload: {
    rota_id: string;
    nome: string;
    endereco?: string | null;
    bairro_id?: string | null;
    ordem: number;
    lat?: number | null;
    lng?: number | null;
  }): Promise<Parada> {
    const insertData: Record<string, unknown> = {
      rota_id: payload.rota_id,
      nome: payload.nome.trim(),
      ordem: payload.ordem,
      bairro_id: payload.bairro_id || null,
    };
    if (payload.endereco?.trim()) insertData['endereco'] = payload.endereco.trim();
    if (payload.lat !== undefined && payload.lat !== null) insertData['lat'] = payload.lat;
    if (payload.lng !== undefined && payload.lng !== null) insertData['lng'] = payload.lng;

    const { data, error } = await supabase
      .from('paradas')
      .insert(insertData)
      .select('*, bairros(nome)')
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao cadastrar parada.'));
    return data as unknown as Parada;
  }

  async updateParada(
    id: string,
    payload: {
      nome: string;
      endereco?: string | null;
      bairro_id?: string | null;
      ordem: number;
      lat?: number | null;
      lng?: number | null;
    }
  ): Promise<Parada> {
    const updateData: Record<string, unknown> = {
      nome: payload.nome.trim(),
      ordem: payload.ordem,
      bairro_id: payload.bairro_id || null,
    };
    if (payload.endereco !== undefined) updateData['endereco'] = payload.endereco?.trim() || null;
    if (payload.lat !== undefined) updateData['lat'] = payload.lat;
    if (payload.lng !== undefined) updateData['lng'] = payload.lng;

    const { data, error } = await supabase
      .from('paradas')
      .update(updateData)
      .eq('id', id)
      .select('*, bairros(nome)')
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao atualizar parada.'));
    return data as unknown as Parada;
  }

  async deleteParada(id: string): Promise<void> {
    const { error } = await supabase
      .from('paradas')
      .delete()
      .eq('id', id);

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao excluir parada.'));
  }

  // ---------------- VÍNCULOS (Motorista) ----------------
  private isMissingSchemaFeature(error: { code?: string; message?: string } | null | undefined): boolean {
    if (!error) return false;
    const code = error.code || '';
    const msg = (error.message || '').toLowerCase();
    return (
      code === 'PGRST204' ||
      code === 'PGRST200' ||
      code === '42703' ||
      msg.includes('could not find the') ||
      msg.includes('does not exist')
    );
  }

  async getVinculosDaRota(rotaId: string): Promise<Vinculo[]> {
    const fullSelect =
      '*, criancas(pai_id, nome, foto_url, escola_id, bairro_id, rua, numero, ponto_referencia, lat, lng, volta_rua, volta_numero, volta_bairro_id, volta_ponto_referencia, volta_lat, volta_lng, escolas(nome, tipo), bairros(nome), volta_bairros:bairros!criancas_volta_bairro_id_fkey(nome)), paradas(id, nome, ordem, lat, lng, bairro_id, bairros(nome))';
    const fallbackSelect =
      '*, criancas(pai_id, nome, foto_url, escola_id, bairro_id, escolas(nome, tipo), bairros(nome)), paradas(id, nome, ordem, lat, lng, bairro_id, bairros(nome))';

    let res = await supabase.from('vinculos').select(fullSelect).eq('rota_id', rotaId);
    if (res.error && this.isMissingSchemaFeature(res.error)) {
      res = await supabase.from('vinculos').select(fallbackSelect).eq('rota_id', rotaId);
    }

    if (res.error) throw new Error(formatSupabaseError(res.error, 'Erro ao carregar vínculos da rota.'));
    return lista(res.data as unknown as Vinculo | Vinculo[] | null);
  }

  async getPerfisTelefones(
    ids: string[]
  ): Promise<Record<string, { nome: string; telefone: string | null }>> {
    const uniqueIds = [...new Set(ids.filter(Boolean))];
    if (uniqueIds.length === 0) return {};

    const { data, error } = await supabase
      .from('perfis')
      .select('id, nome, telefone')
      .in('id', uniqueIds);

    if (error) {
      console.error('Erro ao buscar telefones dos perfis:', error);
      return {};
    }

    const map: Record<string, { nome: string; telefone: string | null }> = {};
    for (const row of lista(data as { id: string; nome: string; telefone?: string | null }[] | null)) {
      map[row.id] = { nome: row.nome, telefone: row.telefone ?? null };
    }
    return map;
  }

  async getVinculosPendentesDoMotorista(motoristaId: string): Promise<Vinculo[]> {
    const { data, error } = await supabase
      .from('vinculos')
      .select(
        '*, criancas(nome, foto_url, escola_id, bairro_id, escolas(nome, tipo), bairros(nome)), paradas(nome, bairros(nome)), rotas!inner(id, nome, turno, motorista_id)'
      )
      .eq('rotas.motorista_id', motoristaId)
      .eq('status', 'pendente');

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar solicitações pendentes.'));
    return lista(data as unknown as Vinculo | Vinculo[] | null);
  }

  async updateVinculoStatus(
    vinculoId: string,
    status: StatusVinculo,
    paradaId?: string | null
  ): Promise<Vinculo> {
    const updatePayload: Record<string, unknown> = { status };
    if (status === 'aprovado' && paradaId !== undefined) {
      updatePayload['parada_id'] = paradaId || null;
    }

    const { data, error } = await supabase
      .from('vinculos')
      .update(updatePayload)
      .eq('id', vinculoId)
      .select()
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao atualizar status do vínculo.'));
    return data as Vinculo;
  }

  async updateVinculoServico(vinculoId: string, servico: TipoServico): Promise<Vinculo> {
    const { data, error } = await supabase
      .from('vinculos')
      .update({ servico })
      .eq('id', vinculoId)
      .select()
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao atualizar tipo de serviço.'));
    return data as Vinculo;
  }

  async definirServico(vinculoId: string, servico: TipoServico): Promise<void> {
    const { error } = await supabase.rpc('definir_servico', {
      p_vinculo: vinculoId,
      p_servico: servico,
    });

    if (error) {
      throw new Error(formatRpcError(error, 'Erro ao definir o tipo de serviço.'));
    }
  }

  async cancelarPedidoVinculo(vinculoId: string): Promise<void> {
    const { error } = await supabase
      .from('vinculos')
      .delete()
      .eq('id', vinculoId)
      .eq('status', 'pendente');

    if (error) throw new Error(formatRpcError(error, 'Erro ao cancelar pedido.'));
  }

  // ---------------- CRIANÇAS (Pai) ----------------
  private readonly criancaFullSelect =
    '*, escolas(nome, tipo), bairros(nome), volta_bairros:bairros!criancas_volta_bairro_id_fkey(nome)';
  private readonly criancaFallbackSelect = '*, escolas(nome, tipo), bairros(nome)';

  async getCriancasDoPai(paiId: string): Promise<Crianca[]> {
    let res = await supabase
      .from('criancas')
      .select(this.criancaFullSelect)
      .eq('pai_id', paiId)
      .order('nome', { ascending: true });

    if (res.error && this.isMissingSchemaFeature(res.error)) {
      res = await supabase
        .from('criancas')
        .select(this.criancaFallbackSelect)
        .eq('pai_id', paiId)
        .order('nome', { ascending: true });
    }

    if (res.error) throw new Error(formatSupabaseError(res.error, 'Erro ao carregar seus filhos.'));
    return lista(res.data as unknown as Crianca | Crianca[] | null);
  }

  async createCrianca(payload: {
    pai_id: string;
    nome: string;
    foto_url?: string | null;
    escola_id?: string | null;
    bairro_id?: string | null;
    escola_nome?: string | null;
    observacoes?: string | null;
    rua?: string | null;
    numero?: string | null;
    ponto_referencia?: string | null;
    lat?: number | null;
    lng?: number | null;
    volta_rua?: string | null;
    volta_numero?: string | null;
    volta_bairro_id?: string | null;
    volta_ponto_referencia?: string | null;
    volta_lat?: number | null;
    volta_lng?: number | null;
  }): Promise<Crianca> {
    const basePayload: Record<string, unknown> = {
      pai_id: payload.pai_id,
      nome: payload.nome.trim(),
      escola_id: payload.escola_id || null,
      bairro_id: payload.bairro_id || null,
    };

    const fullPayload: Record<string, unknown> = { ...basePayload };
    if (payload.foto_url?.trim()) fullPayload['foto_url'] = payload.foto_url.trim();
    if (payload.observacoes?.trim()) fullPayload['observacoes'] = payload.observacoes.trim();
    if (payload.rua !== undefined) fullPayload['rua'] = payload.rua?.trim() || null;
    if (payload.numero !== undefined) fullPayload['numero'] = payload.numero?.trim() || null;
    if (payload.ponto_referencia !== undefined) {
      fullPayload['ponto_referencia'] = payload.ponto_referencia?.trim() || null;
    }
    if (payload.lat !== undefined) fullPayload['lat'] = payload.lat;
    if (payload.lng !== undefined) fullPayload['lng'] = payload.lng;
    if (payload.volta_rua !== undefined) fullPayload['volta_rua'] = payload.volta_rua?.trim() || null;
    if (payload.volta_numero !== undefined) {
      fullPayload['volta_numero'] = payload.volta_numero?.trim() || null;
    }
    if (payload.volta_bairro_id !== undefined) {
      fullPayload['volta_bairro_id'] = payload.volta_bairro_id || null;
    }
    if (payload.volta_ponto_referencia !== undefined) {
      fullPayload['volta_ponto_referencia'] = payload.volta_ponto_referencia?.trim() || null;
    }
    if (payload.volta_lat !== undefined) fullPayload['volta_lat'] = payload.volta_lat;
    if (payload.volta_lng !== undefined) fullPayload['volta_lng'] = payload.volta_lng;

    let res = await supabase
      .from('criancas')
      .insert(fullPayload)
      .select(this.criancaFullSelect)
      .single();

    if (res.error && this.isMissingSchemaFeature(res.error)) {
      res = await supabase
        .from('criancas')
        .insert(basePayload)
        .select(this.criancaFallbackSelect)
        .single();
    }

    if (res.error) throw new Error(formatSupabaseError(res.error, 'Erro ao cadastrar criança.'));
    return res.data as unknown as Crianca;
  }

  async updateCrianca(
    id: string,
    paiId: string,
    payload: {
      nome: string;
      foto_url?: string | null;
      escola_id?: string | null;
      bairro_id?: string | null;
      escola_nome?: string | null;
      rua?: string | null;
      numero?: string | null;
      ponto_referencia?: string | null;
      lat?: number | null;
      lng?: number | null;
      volta_rua?: string | null;
      volta_numero?: string | null;
      volta_bairro_id?: string | null;
      volta_ponto_referencia?: string | null;
      volta_lat?: number | null;
      volta_lng?: number | null;
    }
  ): Promise<Crianca> {
    const basePayload: Record<string, unknown> = {
      nome: payload.nome.trim(),
      escola_id: payload.escola_id || null,
      bairro_id: payload.bairro_id || null,
    };
    const fullPayload: Record<string, unknown> = { ...basePayload };
    if (payload.foto_url !== undefined) fullPayload['foto_url'] = payload.foto_url?.trim() || null;
    if (payload.rua !== undefined) fullPayload['rua'] = payload.rua?.trim() || null;
    if (payload.numero !== undefined) fullPayload['numero'] = payload.numero?.trim() || null;
    if (payload.ponto_referencia !== undefined) {
      fullPayload['ponto_referencia'] = payload.ponto_referencia?.trim() || null;
    }
    if (payload.lat !== undefined) fullPayload['lat'] = payload.lat;
    if (payload.lng !== undefined) fullPayload['lng'] = payload.lng;
    if (payload.volta_rua !== undefined) fullPayload['volta_rua'] = payload.volta_rua?.trim() || null;
    if (payload.volta_numero !== undefined) {
      fullPayload['volta_numero'] = payload.volta_numero?.trim() || null;
    }
    if (payload.volta_bairro_id !== undefined) {
      fullPayload['volta_bairro_id'] = payload.volta_bairro_id || null;
    }
    if (payload.volta_ponto_referencia !== undefined) {
      fullPayload['volta_ponto_referencia'] = payload.volta_ponto_referencia?.trim() || null;
    }
    if (payload.volta_lat !== undefined) fullPayload['volta_lat'] = payload.volta_lat;
    if (payload.volta_lng !== undefined) fullPayload['volta_lng'] = payload.volta_lng;

    let res = await supabase
      .from('criancas')
      .update(fullPayload)
      .eq('id', id)
      .eq('pai_id', paiId)
      .select(this.criancaFullSelect)
      .single();

    if (res.error && this.isMissingSchemaFeature(res.error)) {
      res = await supabase
        .from('criancas')
        .update(basePayload)
        .eq('id', id)
        .eq('pai_id', paiId)
        .select(this.criancaFallbackSelect)
        .single();
    }

    if (res.error) throw new Error(formatSupabaseError(res.error, 'Erro ao atualizar criança.'));
    return res.data as unknown as Crianca;
  }

  async clearCriancaEndereco(
    id: string,
    paiId: string,
    tipo: 'principal' | 'volta'
  ): Promise<Crianca> {
    const clearPayload: Record<string, unknown> =
      tipo === 'principal'
        ? {
            rua: null,
            numero: null,
            ponto_referencia: null,
            lat: null,
            lng: null,
          }
        : {
            volta_rua: null,
            volta_numero: null,
            volta_bairro_id: null,
            volta_ponto_referencia: null,
            volta_lat: null,
            volta_lng: null,
          };

    const res = await supabase
      .from('criancas')
      .update(clearPayload)
      .eq('id', id)
      .eq('pai_id', paiId)
      .select(this.criancaFullSelect)
      .single();

    if (res.error && this.isMissingSchemaFeature(res.error)) {
      throw new Error(
        'As colunas de endereço ainda não foram criadas no banco. Execute o script supabase/add_endereco_residencial.sql no SQL Editor do Supabase.'
      );
    }

    if (res.error) throw new Error(formatSupabaseError(res.error, 'Erro ao apagar endereço.'));
    return res.data as unknown as Crianca;
  }

  async deleteCrianca(id: string, paiId: string): Promise<void> {
    const { error } = await supabase
      .from('criancas')
      .delete()
      .eq('id', id)
      .eq('pai_id', paiId);

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao excluir criança.'));
  }

  // ---------------- ENTRAR POR CONVITE & VÍNCULOS (Pai) ----------------
  async buscarRotaPorCodigo(codigo: string): Promise<Rota | null> {
    const cleanCode = codigo.trim().toUpperCase();
    if (!cleanCode) return null;

    const rpcRes = await supabase.rpc('buscar_rota_por_convite', { p_codigo: cleanCode });

    if (!rpcRes.error) {
      const raw = rpcRes.data as unknown;
      const candidate = Array.isArray(raw) ? raw[0] : raw;
      if (!candidate || typeof candidate !== 'object') {
        return null;
      }
      const rota = candidate as Rota;
      return this.normalizeRota(rota);
    }

    // Fall back to direct SELECT only if RPC has not been installed yet
    if (rpcRes.error.code !== 'PGRST202' && rpcRes.error.code !== '42883') {
      return null;
    }

    const { data, error } = await supabase
      .from('rotas')
      .select(
        'id, nome, turno, codigo_convite, ativa, motorista_id, rota_escolas(ordem, escola_id, lat, lng, escolas(id, nome, tipo, endereco, bairros(nome))), paradas(id, nome, ordem, lat, lng, bairro_id, bairros(nome))'
      )
      .eq('codigo_convite', cleanCode)
      .order('ordem', { referencedTable: 'rota_escolas', ascending: true })
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return this.normalizeRota(data as unknown as Rota);
  }

  async entrarPorConvite(params: {
    codigo: string;
    criancaId: string;
    paradaId: string | null;
  }): Promise<string | null> {
    const { data, error } = await supabase.rpc('entrar_por_convite', {
      p_codigo: params.codigo.trim().toUpperCase(),
      p_crianca_id: params.criancaId,
      p_parada_id: params.paradaId,
    });

    if (error) {
      throw new Error(formatRpcError(error, 'Código de convite inválido.'));
    }
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object' && 'id' in data && typeof (data as { id?: unknown }).id === 'string') {
      return (data as { id: string }).id;
    }
    return null;
  }

  async buscarRotasPorEscola(escolaId: string): Promise<RotaBuscaResultado[]> {
    const { data, error } = await supabase.rpc('buscar_rotas_por_escola', {
      p_escola: escolaId,
    });

    if (error) {
      throw new Error(formatRpcError(error, 'Não foi possível buscar rotas para esta escola.'));
    }

    return lista(data as unknown as RotaBuscaResultado | RotaBuscaResultado[] | null).map((item) => ({
      rota_id: item.rota_id,
      rota_nome: item.rota_nome,
      turno: item.turno,
      motorista_nome: item.motorista_nome,
      escolas: lista(item.escolas),
    }));
  }

  async solicitarVaga(rotaId: string, criancaId: string): Promise<string | null> {
    const { data, error } = await supabase.rpc('solicitar_vaga', {
      p_rota: rotaId,
      p_crianca_id: criancaId,
    });

    if (error) {
      throw new Error(formatRpcError(error, 'Não foi possível solicitar vaga nesta rota.'));
    }
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object' && 'id' in data && typeof (data as { id?: unknown }).id === 'string') {
      return (data as { id: string }).id;
    }
    return null;
  }

  async getVinculosDoPai(criancaIds: string[]): Promise<Vinculo[]> {
    if (criancaIds.length === 0) return [];

    const fullSelect =
      '*, criancas(id, pai_id, nome, foto_url, escola_id, bairro_id, rua, numero, ponto_referencia, lat, lng, volta_rua, volta_numero, volta_bairro_id, volta_ponto_referencia, volta_lat, volta_lng, escolas(nome, tipo), bairros(nome), volta_bairros:bairros!criancas_volta_bairro_id_fkey(nome)), paradas(id, rota_id, nome, endereco, bairro_id, lat, lng, ordem, bairros(nome)), rotas(id, motorista_id, nome, turno, codigo_convite, ativa, sentido_ativo, rota_escolas(ordem, escola_id, lat, lng, escolas(id, nome, tipo, endereco, bairros(nome))), paradas(id, rota_id, nome, endereco, bairro_id, lat, lng, ordem, bairros(nome)))';
    const fallbackSelect =
      '*, criancas(id, pai_id, nome, foto_url, escola_id, bairro_id, escolas(nome, tipo), bairros(nome)), paradas(id, rota_id, nome, endereco, bairro_id, lat, lng, ordem, bairros(nome)), rotas(id, motorista_id, nome, turno, codigo_convite, ativa, sentido_ativo, rota_escolas(ordem, escola_id, lat, lng, escolas(id, nome, tipo, endereco, bairros(nome))), paradas(id, rota_id, nome, endereco, bairro_id, lat, lng, ordem, bairros(nome)))';

    let res = await supabase.from('vinculos').select(fullSelect).in('crianca_id', criancaIds);
    if (res.error && this.isMissingSchemaFeature(res.error)) {
      res = await supabase.from('vinculos').select(fallbackSelect).in('crianca_id', criancaIds);
    }

    if (res.error) throw new Error(formatSupabaseError(res.error, 'Erro ao carregar vínculos dos filhos.'));
    const vinculos = lista(res.data as unknown as Vinculo | Vinculo[] | null);
    return vinculos.map((v) =>
      v.rotas ? { ...v, rotas: this.normalizeRota(v.rotas) } : v
    );
  }

  // ---------------- PRESENÇAS & HISTÓRICO ----------------
  async getPresencasRotaPorData(
    rotaId: string,
    dataIso = getTodayIsoDate(),
    sentido?: SentidoViagem
  ): Promise<Presenca[]> {
    let query = supabase
      .from('presencas')
      .select('*, criancas(nome, foto_url)')
      .eq('rota_id', rotaId)
      .eq('data', dataIso);

    if (sentido) {
      query = query.eq('sentido', sentido);
    }

    const { data, error } = await query;
    if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar presenças.'));
    return lista(data as Presenca | Presenca[] | null);
  }

  async getHistoricoPresencas(rotaId: string, dataIso?: string, criancaId?: string): Promise<Presenca[]> {
    let query = supabase
      .from('presencas')
      .select('*, criancas(nome, foto_url)')
      .eq('rota_id', rotaId)
      .order('data', { ascending: false });

    if (dataIso) query = query.eq('data', dataIso);
    if (criancaId) query = query.eq('crianca_id', criancaId);

    const { data, error } = await query.limit(100);
    if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar histórico de presença.'));
    return lista(data as Presenca | Presenca[] | null);
  }

  async getPresencasDoPaiHoje(
    criancaIds: string[],
    dataIso = getTodayIsoDate(),
    sentido?: SentidoViagem
  ): Promise<Presenca[]> {
    if (criancaIds.length === 0) return [];

    let query = supabase
      .from('presencas')
      .select('*')
      .in('crianca_id', criancaIds)
      .eq('data', dataIso);

    if (sentido) {
      query = query.eq('sentido', sentido);
    }

    const { data, error } = await query;
    if (error) throw new Error(formatSupabaseError(error, 'Erro ao carregar status de presença.'));
    return lista(data as Presenca | Presenca[] | null);
  }

  async upsertPresenca(params: {
    crianca_id: string;
    rota_id: string;
    sentido: SentidoViagem;
    status: StatusPresenca;
    observacao?: string | null;
    data?: string;
    confirmado_manual?: boolean;
  }): Promise<Presenca> {
    const dataIso = params.data ?? getTodayIsoDate();
    const nowIso = new Date().toISOString();
    const conflictKey = 'crianca_id,rota_id,data,sentido';
    const isConfirmationStatus =
      params.status === 'embarcou' ||
      params.status === 'desembarcou' ||
      params.status === 'chegou_escola';

    const basePayload: Record<string, unknown> = {
      crianca_id: params.crianca_id,
      rota_id: params.rota_id,
      data: dataIso,
      sentido: params.sentido,
      status: params.status,
    };
    if (isConfirmationStatus || params.confirmado_manual !== undefined) {
      basePayload['confirmado_manual'] = params.confirmado_manual === true;
    }
    if (params.observacao !== undefined) {
      basePayload['observacao'] = params.observacao?.trim() || null;
    }

    const withSpecificTimestamp: Record<string, unknown> = { ...basePayload };
    if (params.status === 'embarcou') {
      withSpecificTimestamp['embarcou_em'] = nowIso;
    } else if (params.status === 'desembarcou') {
      withSpecificTimestamp['desembarcou_em'] = nowIso;
    } else if (params.status === 'chegou_escola') {
      withSpecificTimestamp['chegou_escola_em'] = nowIso;
    }

    let res = await supabase
      .from('presencas')
      .upsert(withSpecificTimestamp, { onConflict: conflictKey })
      .select()
      .single();

    if (res.error && res.error.code === 'PGRST204') {
      // Fallback if specific timestamp column doesn't exist
      res = await supabase
        .from('presencas')
        .upsert({ ...basePayload, atualizado_em: nowIso }, { onConflict: conflictKey })
        .select()
        .single();

      if (res.error && res.error.code === 'PGRST204') {
        res = await supabase
          .from('presencas')
          .upsert(basePayload, { onConflict: conflictKey })
          .select()
          .single();
      }
    }

    if (res.error) {
      const rawMessage = res.error.message || '';
      const message = rawMessage.includes('LONGE_DO_LOCAL:')
        ? rawMessage.trim()
        : formatSupabaseError(res.error, 'Erro ao registrar presença.');
      const err = Object.assign(new Error(message), { code: res.error.code });
      throw err;
    }
    return res.data as Presenca;
  }

  async registrarChegadaNaEscola(
    rotaId: string,
    criancaIds: string[],
    sentido: SentidoViagem = 'ida',
    confirmadoManual = false
  ): Promise<void> {
    if (criancaIds.length === 0) return;
    await Promise.all(
      criancaIds.map((criancaId) =>
        this.upsertPresenca({
          crianca_id: criancaId,
          rota_id: rotaId,
          sentido,
          status: 'chegou_escola',
          confirmado_manual: confirmadoManual,
        })
      )
    );
  }

  // ---------------- GPS / POSIÇÕES & REALTIME ----------------
  async inserirPosicao(rotaId: string, lat: number, lng: number): Promise<void> {
    const { error } = await supabase.from('posicoes').insert({
      rota_id: rotaId,
      lat,
      lng,
    });

    if (error) {
      console.error('Erro ao inserir posição no Supabase:', error.message, error);
      throw new Error(formatSupabaseError(error, 'Erro ao salvar posição GPS no servidor.'));
    }
  }

  async getUltimaPosicao(rotaId: string): Promise<Posicao | null> {
    const { data, error } = await supabase
      .from('posicoes')
      .select('*')
      .eq('rota_id', rotaId)
      .order('criado_em', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(formatSupabaseError(error, 'Erro ao buscar última posição da van.'));
    return (data as Posicao) ?? null;
  }

  subscribePosicoesRota(
    rotaId: string,
    handler: (novaPosicao: Posicao) => void
  ): RealtimeChannel {
    return supabase
      .channel('rota-' + rotaId)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'posicoes',
          filter: 'rota_id=eq.' + rotaId,
        },
        (payload) => {
          if (payload.new) {
            handler(payload.new as Posicao);
          }
        }
      )
      .subscribe();
  }

  subscribePresencas(
    channelName: string,
    handler: (presenca: Presenca) => void,
    rotaId?: string
  ): RealtimeChannel {
    const config: {
      event: '*';
      schema: 'public';
      table: 'presencas';
      filter?: string;
    } = {
      event: '*',
      schema: 'public',
      table: 'presencas',
    };
    if (rotaId) {
      config.filter = 'rota_id=eq.' + rotaId;
    }

    return supabase
      .channel(channelName)
      .on('postgres_changes', config, (payload) => {
        if (payload.new && Object.keys(payload.new).length > 0) {
          handler(payload.new as Presenca);
        }
      })
      .subscribe();
  }

  subscribePresencasCrianca(
    channelName: string,
    rotaId: string,
    criancaId: string,
    handler: (presenca: Presenca) => void
  ): RealtimeChannel {
    return supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'presencas',
          filter: 'crianca_id=eq.' + criancaId,
        },
        (payload) => {
          if (payload.new && Object.keys(payload.new).length > 0) {
            const p = payload.new as Presenca;
            if (p.rota_id === rotaId) {
              handler(p);
            }
          }
        }
      )
      .subscribe();
  }

  subscribeRotas(
    channelName: string,
    handler: (rota: Rota) => void
  ): RealtimeChannel {
    return supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rotas',
        },
        (payload) => {
          if (payload.new) {
            handler(payload.new as Rota);
          }
        }
      )
      .subscribe();
  }

  subscribeVinculos(
    channelName: string,
    handler: (payload: {
      eventType: string;
      new: Partial<Vinculo>;
      old: Partial<Vinculo>;
    }) => void
  ): RealtimeChannel {
    return supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'vinculos',
        },
        (payload) => {
          handler({
            eventType: payload.eventType,
            new: (payload.new ?? {}) as Partial<Vinculo>,
            old: (payload.old ?? {}) as Partial<Vinculo>,
          });
        }
      )
      .subscribe();
  }

  // ---------------- AVISOS (Realtime & Ocorrências) ----------------
  async getAvisosHoje(rotaIds: string[]): Promise<Aviso[]> {
    const unique = [...new Set(rotaIds.filter(Boolean))];
    if (unique.length === 0 || this.avisosPermissionDenied) return [];

    // Start of today in America/Sao_Paulo (-03:00)
    const todayIso = getTodayIsoDate();
    const startOfToday = `${todayIso}T00:00:00-03:00`;

    const { data, error } = await supabase
      .from('avisos')
      .select('id, rota_id, crianca_id, sentido, tipo, mensagem, criado_em')
      .in('rota_id', unique)
      .gte('criado_em', startOfToday)
      .order('criado_em', { ascending: true });

    if (error) {
      if (error.code === '42501') {
        this.avisosPermissionDenied = true;
        console.warn(
          'Sem permissão para ler a tabela public.avisos (42501). Execute supabase/fix_grants.sql no SQL Editor do Supabase.'
        );
        return [];
      }
      throw new Error(formatSupabaseError(error, 'Erro ao carregar avisos de hoje.'));
    }
    return lista(data as Aviso | Aviso[] | null);
  }

  async criarAviso(
    payload: {
      rota_id: string;
      crianca_id?: string | null;
      sentido?: SentidoViagem | null;
      tipo: Exclude<TipoAviso, 'embarcou' | 'desembarcou' | 'chegou_escola'>;
      mensagem: string;
    },
    silentOnPermissionError = false
  ): Promise<Aviso | null> {
    if (this.avisosPermissionDenied && silentOnPermissionError) {
      return null;
    }

    const insertData: Record<string, unknown> = {
      rota_id: payload.rota_id,
      crianca_id: payload.crianca_id ?? null,
      tipo: payload.tipo,
      mensagem: payload.mensagem.trim().slice(0, 240),
    };
    if (payload.sentido) {
      insertData['sentido'] = payload.sentido;
    }

    const { data, error } = await supabase
      .from('avisos')
      .insert(insertData)
      .select('id, rota_id, crianca_id, sentido, tipo, mensagem, criado_em')
      .single();

    if (error) {
      if (error.code === '42501') {
        this.avisosPermissionDenied = true;
        console.warn(
          'Sem permissão para inserir na tabela public.avisos (42501). Execute supabase/fix_grants.sql no SQL Editor do Supabase.'
        );
        if (silentOnPermissionError) {
          return null;
        }
        throw new Error(
          'Sem permissão para enviar avisos. Execute o script supabase/fix_grants.sql no SQL Editor do Supabase.'
        );
      }
      throw new Error(formatSupabaseError(error, 'Erro ao enviar aviso.'));
    }
    return (data as Aviso) ?? null;
  }

  subscribeAvisos(
    channelName: string,
    rotaId: string,
    handler: (aviso: Aviso) => void
  ): RealtimeChannel {
    return supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'avisos',
          filter: 'rota_id=eq.' + rotaId,
        },
        (payload) => {
          if (payload.new && Object.keys(payload.new).length > 0) {
            handler(payload.new as Aviso);
          }
        }
      )
      .subscribe();
  }

  removeChannel(channel: RealtimeChannel | null): void {
    if (channel) {
      void supabase.removeChannel(channel);
    }
  }
}
