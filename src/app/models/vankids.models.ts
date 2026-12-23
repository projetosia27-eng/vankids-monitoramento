export type PapelUsuario = 'motorista' | 'pai';

export type TipoEscola = 'municipal' | 'estadual' | 'particular' | 'federal';

export type SentidoViagem = 'ida' | 'volta';

export type TipoServico = 'ida_e_volta' | 'so_ida' | 'so_volta';

export interface Bairro {
  id: string;
  nome: string;
  cidade?: string | null;
}

export interface Perfil {
  id: string;
  nome: string;
  papel: PapelUsuario;
  telefone?: string | null;
  foto_url?: string | null;
  created_at?: string;
}

export interface Escola {
  id: string;
  motorista_id?: string | null;
  nome: string;
  endereco?: string | null;
  cep?: string | null;
  tipo?: TipoEscola | string | null;
  cidade?: string | null;
  bairro_id?: string | null;
  bairros?: { nome: string } | null;
  lat?: number | null;
  lng?: number | null;
  created_at?: string;
}

export interface Parada {
  id: string;
  rota_id: string;
  nome: string;
  endereco?: string | null;
  bairro_id?: string | null;
  bairros?: { nome: string } | null;
  ordem: number;
  lat?: number | null;
  lng?: number | null;
}

export interface RotaEscola {
  rota_id?: string;
  escola_id?: string;
  ordem: number;
  lat?: number | null;
  lng?: number | null;
  escolas?: {
    id: string;
    nome: string;
    tipo?: TipoEscola | string | null;
    endereco?: string | null;
    bairros?: { nome: string } | null;
  } | null;
}

export interface Rota {
  id: string;
  motorista_id: string;
  nome: string;
  turno: 'manha' | 'tarde' | 'noite' | string;
  codigo_convite: string;
  ativa: boolean;
  sentido_ativo?: SentidoViagem | null;
  visivel_na_busca?: boolean;
  modo_teste?: boolean | null;
  raio_validacao_m?: number | null;
  rota_escolas?: RotaEscola[];
  paradas?: Parada[];
}

export interface RotaBuscaResultado {
  rota_id: string;
  rota_nome: string;
  turno: 'manha' | 'tarde' | 'noite' | string;
  motorista_nome: string;
  escolas: { id: string; nome: string }[];
}

export interface Crianca {
  id: string;
  pai_id: string;
  nome: string;
  foto_url?: string | null;
  foto?: string | null;
  escola_id?: string | null;
  bairro_id?: string | null;
  escolas?: { nome: string; tipo?: string | null } | null;
  bairros?: { nome: string } | null;
  escola_nome?: string | null;
  observacoes?: string | null;
  // Endereço residencial principal (usado na IDA e como padrão na VOLTA)
  cep?: string | null;
  rua?: string | null;
  numero?: string | null;
  ponto_referencia?: string | null;
  lat?: number | null;
  lng?: number | null;
  // Segundo endereço opcional (usado somente na VOLTA, ex.: casa da avó)
  volta_cep?: string | null;
  volta_rua?: string | null;
  volta_numero?: string | null;
  volta_bairro_id?: string | null;
  volta_bairros?: { nome: string } | null;
  volta_ponto_referencia?: string | null;
  volta_lat?: number | null;
  volta_lng?: number | null;
}

export type StatusVinculo = 'pendente' | 'aprovado' | 'recusado';
export type OrigemVinculo = 'codigo' | 'busca';

export interface Vinculo {
  id: string;
  rota_id: string;
  crianca_id: string;
  parada_id?: string | null;
  status: StatusVinculo;
  servico?: TipoServico | null;
  origem?: OrigemVinculo | string | null;
  criancas?: Crianca | null;
  rotas?: Rota | null;
  paradas?: Parada | null;
}

export type StatusPresenca =
  | 'vai'
  | 'faltou'
  | 'embarcou'
  | 'desembarcou'
  | 'chegou_escola';

export type ValidacaoPresenca =
  | 'ok'
  | 'manual_longe'
  | 'sem_gps'
  | 'sem_referencia'
  | 'teste';

export interface Presenca {
  id?: string;
  crianca_id: string;
  rota_id: string;
  data: string;
  sentido: SentidoViagem;
  status: StatusPresenca;
  observacao?: string | null;
  confirmado_manual?: boolean | null;
  validacao?: ValidacaoPresenca | null;
  distancia_m?: number | null;
  embarcou_em?: string | null;
  desembarcou_em?: string | null;
  chegou_escola_em?: string | null;
  atualizado_em?: string | null;
  criancas?: Crianca | null;
}

export type TipoAviso =
  | 'embarcou'
  | 'desembarcou'
  | 'chegou_escola'
  | 'van_proxima_casa'
  | 'van_chegando_escola'
  | 'quebrou'
  | 'atraso'
  | 'transito'
  | 'ocorrencia'
  | 'rota_iniciada'
  | 'rota_finalizada';

export interface Aviso {
  id?: string;
  rota_id: string;
  crianca_id?: string | null;
  sentido?: SentidoViagem | null;
  tipo: TipoAviso | string;
  mensagem: string;
  criado_em?: string;
}

export interface Posicao {
  id?: string;
  rota_id: string;
  lat: number;
  lng: number;
  criado_em?: string;
}
