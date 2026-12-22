import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { RealtimeChannel } from '@supabase/supabase-js';
import { AuthService } from '../../auth.service';
import { VanKidsService } from '../../vankids.service';
import {
  Aviso,
  Crianca,
  Escola,
  Parada,
  Posicao,
  Presenca,
  Rota,
  RotaBuscaResultado,
  StatusPresenca,
  Vinculo,
} from '../../models/vankids.models';
import {
  calculateDistanceMeters,
  formatSupabaseError,
  formatTimeShort,
  getInitials,
  getTodayDisplayDate,
  getTodayIsoDate,
} from '../../utils/error-messages';
import { MINUTOS_SEM_SINAL, APP_VERSION } from '../../constants/vankids.constants';
import {
  playSoundAndVibrate,
  showBackgroundNotification,
  unlockAlertsAndNotifications,
} from '../../utils/sound';
import { lista } from '../../utils/leaflet-helpers';
import { MapComponent } from '../map/map';
import { VanMascotComponent } from '../van-mascot/van-mascot';
import { ConfettiComponent } from '../confetti/confetti';
import { SeletorDeEscolaComponent } from '../seletor-de-escola/seletor-de-escola';
import { SeletorDeBairroComponent } from '../seletor-de-bairro/seletor-de-bairro';

type ParentTab = 'inicio' | 'mapa' | 'criancas' | 'perfil';

@Component({
  selector: 'app-parent-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatIconModule,
    MapComponent,
    VanMascotComponent,
    ConfettiComponent,
    SeletorDeEscolaComponent,
    SeletorDeBairroComponent,
  ],
  template: `
    <app-confetti [active]="showConfetti()" />

    <!-- Floating Confirmation Toast -->
    @if (toastMsg(); as toast) {
      <div class="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md bg-[#1E293B] dark:bg-slate-800 text-white px-4 py-3.5 rounded-2xl shadow-xl flex items-center justify-between gap-3 animate-view-enter">
        <div class="flex items-center gap-2.5 text-sm font-semibold">
          <mat-icon class="text-[20px] text-[#22C55E] shrink-0">check_circle</mat-icon>
          <span>{{ toast }}</span>
        </div>
        <button type="button" (click)="toastMsg.set(null)" class="text-slate-300 hover:text-white p-1">
          <mat-icon class="text-[18px]">close</mat-icon>
        </button>
      </div>
    }

    <div class="max-w-6xl mx-auto px-4 pt-5 pb-24 md:pb-10 space-y-6">
      <!-- Error Banner -->
      @if (errorMsg()) {
        <div class="rounded-[24px] bg-[#FF6B6B]/12 border border-[#FF6B6B]/40 p-4 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <mat-icon class="text-[20px] shrink-0 text-[#FF6B6B]">error_outline</mat-icon>
            <span>{{ errorMsg() }}</span>
          </div>
          <button
            type="button"
            (click)="errorMsg.set(null)"
            class="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl hover:bg-[#FF6B6B]/15"
          >
            <mat-icon class="text-[18px]">close</mat-icon>
          </button>
        </div>
      }

      <!-- Live Notice ("Aviso") Top Banner -->
      @if (activeAvisoBanner(); as banner) {
        <div
          class="rounded-[24px] p-4 flex items-start justify-between gap-3 shadow-md animate-view-enter border"
          [class]="banner.className"
        >
          <div class="flex items-start gap-2.5 min-w-0">
            <mat-icon class="text-[22px] shrink-0 mt-0.5">{{ banner.icon }}</mat-icon>
            <div class="min-w-0">
              <div class="font-display font-extrabold text-sm sm:text-base">{{ banner.text }}</div>
              @if (banner.time) {
                <div class="text-xs opacity-85 tabular-nums mt-0.5">{{ banner.time }}</div>
              }
            </div>
          </div>
          <button type="button" (click)="activeAvisoBanner.set(null)" class="p-1 opacity-80 hover:opacity-100">
            <mat-icon class="text-[18px]">close</mat-icon>
          </button>
        </div>
      }

      <!-- Sound & Browser Notification Unlock Button -->
      @if (!alertsSoundEnabled() && approvedVinculos().length > 0) {
        <div class="rounded-[24px] bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <mat-icon class="text-[18px] text-[#3B82F6] shrink-0">notifications_active</mat-icon>
            <span>Receba som e aviso quando a van embarcar ou se aproximar.</span>
          </div>
          <button
            type="button"
            (click)="ativarAlertasSonoros()"
            class="btn-tactile min-h-[40px] px-4 rounded-xl bg-[#3B82F6] hover:bg-blue-600 text-white font-bold text-xs flex items-center gap-1.5"
          >
            <mat-icon class="text-[16px]">volume_up</mat-icon>
            <span>Ativar alertas sonoros</span>
          </button>
        </div>
      }

      <!-- No-Signal Warning Banner (Active Route > MINUTOS_SEM_SINAL) -->
      @if (noSignalAlert(); as sig) {
        <div class="rounded-[24px] bg-amber-400/30 border border-amber-500/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[#1E293B] dark:text-amber-100">
          <div class="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
            <mat-icon class="text-[22px] text-amber-700 dark:text-[#FFC83D] shrink-0">signal_wifi_off</mat-icon>
            <span>Sem sinal da van desde {{ sig.sinceTime }}. Mostrando a última posição conhecida.</span>
          </div>
          @if (sig.driverPhone) {
            <a
              [href]="'tel:' + sig.driverPhone"
              class="btn-tactile min-h-[42px] px-4 rounded-xl bg-[#1E293B] text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <mat-icon class="text-[16px]">call</mat-icon>
              <span>Ligar para o motorista</span>
            </a>
          }
        </div>
      }

      <!-- Friendly non-blocking warning (e.g. different school on route) -->
      @if (schoolMismatchWarning(); as mismatchMsg) {
        <div class="rounded-[24px] bg-[#FFC83D]/20 border border-[#FFC83D]/60 p-4 text-sm text-[#1E293B] dark:text-amber-100 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <mat-icon class="text-[20px] shrink-0 text-amber-600 dark:text-[#FFC83D]">warning_amber</mat-icon>
            <span class="font-semibold">{{ mismatchMsg }}</span>
          </div>
          <button
            type="button"
            (click)="schoolMismatchWarning.set(null)"
            class="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl hover:bg-[#FFC83D]/25"
          >
            <mat-icon class="text-[18px]">close</mat-icon>
          </button>
        </div>
      }

      <!-- Desktop Tabs -->
      <div class="hidden md:flex items-center justify-between gap-4 border-b border-amber-200/70 dark:border-slate-800 pb-3">
        <div class="flex items-center gap-2 p-1.5 bg-white dark:bg-slate-900 rounded-2xl border border-amber-200/70 dark:border-slate-800 shadow-xs">
          <button
            type="button"
            (click)="switchTab('inicio')"
            class="btn-tactile min-h-[48px] px-4 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap"
            [class.bg-[#FFC83D]]="activeTab() === 'inicio'"
            [class.text-[#1E293B]]="activeTab() === 'inicio'"
            [class.text-slate-600]="activeTab() !== 'inicio'"
            [class.dark:text-slate-300]="activeTab() !== 'inicio'"
          >
            <mat-icon class="text-[19px]">home</mat-icon>
            <span>Início</span>
          </button>
          <button
            type="button"
            (click)="switchTab('mapa')"
            class="btn-tactile min-h-[48px] px-4 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap"
            [class.bg-[#FFC83D]]="activeTab() === 'mapa'"
            [class.text-[#1E293B]]="activeTab() === 'mapa'"
            [class.text-slate-600]="activeTab() !== 'mapa'"
            [class.dark:text-slate-300]="activeTab() !== 'mapa'"
          >
            <mat-icon class="text-[19px]">map</mat-icon>
            <span>Mapa</span>
          </button>
          <button
            type="button"
            (click)="switchTab('criancas')"
            class="btn-tactile min-h-[48px] px-4 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap"
            [class.bg-[#FFC83D]]="activeTab() === 'criancas'"
            [class.text-[#1E293B]]="activeTab() === 'criancas'"
            [class.text-slate-600]="activeTab() !== 'criancas'"
            [class.dark:text-slate-300]="activeTab() !== 'criancas'"
          >
            <mat-icon class="text-[19px]">child_care</mat-icon>
            <span>Crianças ({{ criancas().length }})</span>
          </button>
          <button
            type="button"
            (click)="switchTab('perfil')"
            class="btn-tactile min-h-[48px] px-4 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap"
            [class.bg-[#FFC83D]]="activeTab() === 'perfil'"
            [class.text-[#1E293B]]="activeTab() === 'perfil'"
            [class.text-slate-600]="activeTab() !== 'perfil'"
            [class.dark:text-slate-300]="activeTab() !== 'perfil'"
          >
            <mat-icon class="text-[19px]">person</mat-icon>
            <span>Perfil</span>
          </button>
        </div>

        <span class="text-sm font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
          {{ todayDisplay }}
        </span>
      </div>

      <!-- Loading Skeletons -->
      @if (loadingData()) {
        <div class="space-y-4 py-4">
          <div class="flex flex-col items-center justify-center py-4 space-y-2">
            <app-van-mascot sizeClass="w-24 h-16 mx-auto" />
            <p class="text-sm font-semibold text-slate-500 dark:text-slate-400">Carregando dados da van...</p>
          </div>
          <div class="h-36 rounded-[24px] bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
          <div class="h-48 rounded-[24px] bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
        </div>
      } @else {
        <!-- TAB 1: INÍCIO -->
        @if (activeTab() === 'inicio') {
          <section class="space-y-6 animate-view-enter">
            <!-- Greeting Header with Avatar -->
            <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-5 sm:p-6 flex items-center justify-between gap-4 shadow-sm">
              <div class="flex items-center gap-4 min-w-0">
                <div class="w-14 h-14 rounded-full bg-[#FFC83D] text-[#1E293B] font-display font-extrabold text-lg flex items-center justify-center shrink-0 shadow-sm">
                  {{ getInitials(auth.perfil()?.nome) }}
                </div>
                <div class="min-w-0">
                  <div class="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {{ todayDisplay }}
                  </div>
                  <h1 class="font-display text-2xl sm:text-3xl font-extrabold text-[#1E293B] dark:text-slate-50 truncate">
                    Olá, {{ firstName() }}
                  </h1>
                </div>
              </div>

              <button
                type="button"
                (click)="switchTab('criancas')"
                class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#3B82F6] hover:bg-blue-600 text-white font-bold text-sm flex items-center gap-2 shrink-0 whitespace-nowrap"
              >
                <mat-icon class="text-[19px]">add</mat-icon>
                <span class="hidden sm:inline">Adicionar filho</span>
              </button>
            </div>

            <!-- Proximity Alert (~500m) -->
            @if (proximityAlertText(); as alertMsg) {
              <div class="rounded-[24px] bg-[#FFC83D] text-[#1E293B] p-4 font-bold text-sm flex items-center gap-3 shadow-sm">
                <mat-icon class="text-[22px] shrink-0">notifications_active</mat-icon>
                <span>{{ alertMsg }}</span>
              </div>
            }

            @if (criancas().length === 0) {
              <!-- Mascot Empty State: No children -->
              <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-8 sm:p-10 text-center space-y-4 shadow-sm">
                <app-van-mascot sizeClass="w-32 h-24 mx-auto" />
                <div class="space-y-1 max-w-md mx-auto">
                  <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                    Cadastre seu primeiro filho
                  </h2>
                  <p class="text-sm text-slate-500 dark:text-slate-400">
                    Adicione os dados da criança e informe o código de convite da van para acompanhar tudo ao vivo.
                  </p>
                </div>
                <button
                  type="button"
                  (click)="switchTab('criancas')"
                  class="btn-tactile min-h-[50px] px-6 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 text-[#1E293B] font-extrabold text-sm inline-flex items-center gap-2 shadow-sm"
                >
                  <mat-icon class="text-[20px]">person_add</mat-icon>
                  <span>Cadastrar filho agora</span>
                </button>
              </div>
            } @else if (vinculos().length === 0) {
              <!-- Mascot Empty State: Child exists but not linked -->
              <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-8 sm:p-10 text-center space-y-4 shadow-sm">
                <app-van-mascot sizeClass="w-32 h-24 mx-auto" />
                <div class="space-y-1 max-w-md mx-auto">
                  <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                    Falta só entrar na rota
                  </h2>
                  <p class="text-sm text-slate-500 dark:text-slate-400">
                    Peça o código de convite ao motorista da van para conectar seu filho.
                  </p>
                </div>
                <button
                  type="button"
                  (click)="switchTab('criancas')"
                  class="btn-tactile min-h-[50px] px-6 rounded-2xl bg-[#3B82F6] hover:bg-blue-600 text-white font-extrabold text-sm inline-flex items-center gap-2 shadow-sm"
                >
                  <mat-icon class="text-[20px]">qr_code_scanner</mat-icon>
                  <span>Usar código de convite</span>
                </button>
              </div>
            } @else {
              <!-- Large Child Cards -->
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
                @for (v of vinculos(); track v.id) {
                  @let presenca = getPresenca(v.crianca_id, v.rota_id);
                  @let badge = getStatusBadge(v, presenca);

                  <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-6 space-y-5 shadow-sm">
                    <div class="flex items-center gap-4">
                      @if (v.criancas?.foto_url || v.criancas?.foto) {
                        <img
                          [src]="v.criancas?.foto_url || v.criancas?.foto"
                          [alt]="v.criancas?.nome || 'Criança'"
                          class="w-16 h-16 rounded-full object-cover border-2 border-[#FFC83D] shrink-0"
                          referrerpolicy="no-referrer"
                        />
                      } @else {
                        <div class="w-16 h-16 rounded-full bg-[#FFC83D] text-[#1E293B] font-display font-extrabold text-xl flex items-center justify-center shrink-0">
                          {{ getInitials(v.criancas?.nome) }}
                        </div>
                      }

                      <div class="min-w-0 flex-1 space-y-1">
                        <h3 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50 truncate">
                          {{ v.criancas?.nome || 'Filho' }}
                        </h3>
                        <p class="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {{ v.rotas?.nome || 'Rota' }}
                          @if (v.paradas?.nome) {
                            <span> · {{ v.paradas?.nome }}</span>
                          }
                          @if (v.paradas?.bairros?.nome) {
                            <span> ({{ v.paradas?.bairros?.nome }})</span>
                          }
                        </p>
                        @if (v.criancas?.escolas?.nome) {
                          <p class="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                            Escola: {{ v.criancas?.escolas?.nome }}
                          </p>
                        } @else if (getPrimeiraEscolaDaRota(v.rotas)?.nome; as primeiraEscolaNome) {
                          <p class="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                            Escola: {{ primeiraEscolaNome }}
                          </p>
                        }
                        @let outrasEscolas = getOutrasEscolasDaRota(v);
                        @if (outrasEscolas.length > 0) {
                          <p class="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                            Também atende: {{ outrasEscolas.join(' · ') }}
                          </p>
                        }
                      </div>
                    </div>

                    <!-- Colored Status Banner + Time -->
                    <div
                      class="rounded-2xl p-4 flex items-center justify-between gap-3"
                      [class]="badge.bgClass"
                    >
                      <div class="flex items-center gap-2.5 font-display font-bold text-base">
                        <mat-icon class="text-[22px]">{{ badge.icon }}</mat-icon>
                        <span>{{ badge.label }}</span>
                      </div>
                      @if (badge.time) {
                        <span class="text-sm font-extrabold tabular-nums">
                          {{ badge.time }}
                        </span>
                      }
                    </div>

                    @if (hasSchoolMismatch(v)) {
                      <div class="rounded-2xl bg-[#FFC83D]/20 border border-[#FFC83D]/50 px-3.5 py-2.5 text-xs font-semibold text-[#1E293B] dark:text-amber-200 flex items-start gap-2">
                        <mat-icon class="text-[17px] shrink-0 text-amber-600 dark:text-[#FFC83D]">warning_amber</mat-icon>
                        <span>A escola desta rota é diferente da escola do seu filho. Confirme com o motorista.</span>
                      </div>
                    }

                    @if (v.status === 'aprovado') {
                      @let lockedAfterBoarding = isChildAlreadyBoarded(presenca);
                      <div class="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          (click)="openChildOnMap(v.id)"
                          class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#3B82F6] hover:bg-blue-600 text-white font-bold text-sm flex items-center justify-center gap-2"
                        >
                          <mat-icon class="text-[19px]">map</mat-icon>
                          <span>Ver no mapa</span>
                        </button>

                        @if (lockedAfterBoarding) {
                          <button
                            type="button"
                            disabled
                            class="min-h-[48px] px-4 rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold text-sm flex items-center justify-center gap-1.5 cursor-not-allowed"
                          >
                            <mat-icon class="text-[18px]">lock</mat-icon>
                            <span>{{ getLockedAbsenceLabel(presenca) }}</span>
                          </button>
                        } @else if (presenca?.status === 'faltou') {
                          <button
                            type="button"
                            (click)="marcarFalta(v.crianca_id, v.rota_id, 'vai')"
                            [disabled]="togglingAbsenceId() === v.crianca_id"
                            class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#1E293B] dark:text-slate-100 font-bold text-sm flex items-center justify-center gap-1.5"
                          >
                            <mat-icon class="text-[18px]">undo</mat-icon>
                            <span>Desfazer falta</span>
                          </button>
                        } @else {
                          <button
                            type="button"
                            (click)="openAbsenceModal(v)"
                            [disabled]="togglingAbsenceId() === v.crianca_id"
                            class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#FF6B6B]/15 hover:bg-[#FF6B6B]/25 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center gap-1.5"
                          >
                            <mat-icon class="text-[18px]">event_busy</mat-icon>
                            <span>Meu filho não vai hoje</span>
                          </button>
                        }
                      </div>

                      @if (lockedAfterBoarding) {
                        <div class="rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <span class="font-semibold">Para qualquer imprevisto, ligue para o motorista</span>
                          @if (getDriverPhone(v.rotas?.motorista_id); as phone) {
                            <a
                              [href]="'tel:' + phone"
                              class="btn-tactile inline-flex min-h-[36px] px-3 rounded-xl bg-[#1E293B] text-white font-bold text-xs items-center gap-1.5 shrink-0"
                            >
                              <mat-icon class="text-[15px]">call</mat-icon>
                              <span>Ligar para o motorista</span>
                            </a>
                          }
                        </div>
                      }

                      <!-- Child Today Timeline (Avisos) -->
                      @let timelineAvisos = getAvisosDoFilho(v);
                      <div class="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        <div class="text-xs font-bold text-slate-500 dark:text-slate-400">Linha do tempo de hoje</div>
                        @if (timelineAvisos.length === 0) {
                          <p class="text-xs text-slate-400 dark:text-slate-500">Nenhum aviso registrado hoje.</p>
                        } @else {
                          <div class="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                            @for (av of timelineAvisos; track av.id || (av.criado_em || '') + av.tipo) {
                              <div class="flex items-start justify-between gap-2 text-xs">
                                <div class="flex items-start gap-2 min-w-0">
                                  <mat-icon class="text-[15px] shrink-0 mt-0.5" [class]="getAvisoIconClass(av.tipo)">{{ getAvisoIcon(av.tipo) }}</mat-icon>
                                  <span class="text-[#1E293B] dark:text-slate-200">{{ formatAvisoText(av, v.criancas?.nome) }}</span>
                                </div>
                                <span class="text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">{{ formatTime(av.criado_em) }}</span>
                              </div>
                            }
                          </div>
                        }
                      </div>
                    } @else if (v.status === 'pendente') {
                      <button
                        type="button"
                        [disabled]="cancelingVinculoId() === v.id"
                        (click)="cancelarPedido(v.id)"
                        class="btn-tactile w-full min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-60 text-slate-700 dark:text-slate-200 hover:text-red-700 dark:hover:text-red-300 font-bold text-sm flex items-center justify-center gap-2"
                      >
                        <mat-icon class="text-[18px]">cancel</mat-icon>
                        <span>{{ cancelingVinculoId() === v.id ? 'Cancelando...' : 'Cancelar pedido' }}</span>
                      </button>
                    }
                  </div>
                }
              </div>
            }
          </section>
        }

        <!-- TAB 2: MAPA EM TELA CHEIA + CARTÃO INFERIOR ARRASTÁVEL + BOTÃO FLUTUANTE -->
        @if (activeTab() === 'mapa') {
          <section class="relative animate-view-enter">
            @if (approvedVinculos().length === 0) {
              <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-8 sm:p-12 text-center space-y-4 shadow-sm">
                <app-van-mascot sizeClass="w-32 h-24 mx-auto" />
                <div class="space-y-1 max-w-md mx-auto">
                  <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                    Mapa liberado após aprovação
                  </h2>
                  <p class="text-sm text-slate-500 dark:text-slate-400">
                    Assim que o motorista aprovar o vínculo do seu filho, a van aparece aqui no mapa em tempo real.
                  </p>
                </div>
              </div>
            } @else {
              <!-- Child switcher if multiple approved children -->
              @if (approvedVinculos().length > 1) {
                <div class="mb-3 flex items-center gap-2 overflow-x-auto pb-1">
                  @for (v of approvedVinculos(); track v.id) {
                    <button
                      type="button"
                      (click)="selectTrackedVinculo(v.id)"
                      class="btn-tactile min-h-[48px] px-4 rounded-2xl text-sm font-bold whitespace-nowrap border transition-colors"
                      [class.bg-[#FFC83D]]="trackedVinculo()?.id === v.id"
                      [class.border-[#FFC83D]]="trackedVinculo()?.id === v.id"
                      [class.text-[#1E293B]]="trackedVinculo()?.id === v.id"
                      [class.bg-white]="trackedVinculo()?.id !== v.id"
                      [class.dark:bg-slate-900]="trackedVinculo()?.id !== v.id"
                      [class.border-slate-200]="trackedVinculo()?.id !== v.id"
                      [class.dark:border-slate-800]="trackedVinculo()?.id !== v.id"
                    >
                      {{ v.criancas?.nome }}
                    </button>
                  }
                </div>
              }

              <!-- Full-height Map Container with absolute map and bottom sheet -->
              <div class="relative h-[calc(100vh-12.5rem)] min-h-[480px] rounded-[24px] overflow-hidden shadow-sm">
                <app-map
                  [absoluteFill]="true"
                  [vanPosition]="currentVanPos()"
                  [childParada]="trackedVinculo()?.paradas ?? null"
                  [school]="getPrimeiraEscolaDaRota(trackedVinculo()?.rotas)"
                  [rotaId]="trackedVinculo()?.rota_id ?? null"
                  [rota]="trackedVinculo()?.rotas ?? null"
                />

                <!-- Draggable / Collapsible Bottom Sheet with Trail Timeline ("Trilha de hoje") -->
                @if (trackedVinculo(); as tv) {
                  @let presencaTv = getPresenca(tv.crianca_id, tv.rota_id);
                  @let stepIndex = getTimelineStepIndex(tv, presencaTv);

                  <div
                    class="absolute bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-t-[28px] border-t border-amber-200/80 dark:border-slate-800 shadow-2xl transition-all duration-300"
                    (touchstart)="onSheetTouchStart($event)"
                    (touchmove)="onSheetTouchMove($event)"
                    (touchend)="onSheetTouchEnd()"
                  >
                    <!-- Drag Handle & Collapse Toggle -->
                    <button
                      type="button"
                      (click)="toggleSheet()"
                      class="w-full pt-3 pb-2 flex flex-col items-center gap-1 focus:outline-none"
                      aria-label="Expandir ou recolher linha do tempo"
                    >
                      <span class="w-12 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700"></span>
                    </button>

                    <div class="px-5 pb-5 space-y-3">
                      <div class="flex items-center justify-between gap-3">
                        <div class="min-w-0">
                          <h3 class="font-display text-base sm:text-lg font-extrabold text-[#1E293B] dark:text-slate-50 truncate">
                            {{ tv.criancas?.nome }} · Trilha de hoje
                          </h3>
                          <p class="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {{ tv.rotas?.nome }}
                            @if (tv.criancas?.escolas?.nome || getPrimeiraEscolaDaRota(tv.rotas)?.nome) {
                              <span> · {{ tv.criancas?.escolas?.nome || getPrimeiraEscolaDaRota(tv.rotas)?.nome }}</span>
                            }
                          </p>
                        </div>
                        <button
                          type="button"
                          (click)="toggleSheet()"
                          class="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-2xl bg-amber-50 dark:bg-slate-800 text-[#1E293B] dark:text-slate-200 shrink-0"
                        >
                          <mat-icon class="text-[20px]">{{ sheetExpanded() ? 'expand_more' : 'expand_less' }}</mat-icon>
                        </button>
                      </div>

                      <!-- Mini Progress Bar when collapsed -->
                      @if (!sheetExpanded()) {
                        <div class="space-y-1.5">
                          <div class="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                            <span>Progresso da viagem</span>
                            <span>{{ stepIndex * 25 }}%</span>
                          </div>
                          <div class="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div class="h-full bg-[#22C55E] transition-all duration-300" [style.width.%]="stepIndex * 25"></div>
                          </div>
                        </div>
                      }

                      @if (sheetExpanded()) {
                        @if (presencaTv?.status === 'faltou') {
                          <div class="rounded-2xl bg-[#FF6B6B]/15 p-3 text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-2">
                            <mat-icon class="text-[18px] text-[#FF6B6B]">event_busy</mat-icon>
                            <span>Falta registrada para hoje.</span>
                          </div>
                        } @else {
                          <!-- Trail Timeline Full -->
                          <div class="relative flex items-start justify-between gap-1 pt-1">
                            <div class="absolute top-5 left-6 right-6 h-1 bg-slate-200 dark:bg-slate-800 rounded-full" aria-hidden="true"></div>
                            <div
                              class="absolute top-5 left-6 h-1 bg-[#22C55E] rounded-full transition-all duration-300"
                              [style.width.%]="stepIndex * 22"
                              aria-hidden="true"
                            ></div>

                            @for (step of timelineSteps; track step.key; let idx = $index) {
                              <div class="relative z-10 flex flex-col items-center text-center flex-1 gap-1">
                                <div
                                  class="w-8 h-8 rounded-full flex items-center justify-center border-2 transition-colors"
                                  [class.bg-[#22C55E]]="stepIndex >= idx"
                                  [class.border-[#22C55E]]="stepIndex >= idx"
                                  [class.text-white]="stepIndex >= idx"
                                  [class.bg-white]="stepIndex < idx"
                                  [class.dark:bg-slate-900]="stepIndex < idx"
                                  [class.border-slate-200]="stepIndex < idx"
                                  [class.dark:border-slate-700]="stepIndex < idx"
                                  [class.text-slate-400]="stepIndex < idx"
                                >
                                  <mat-icon class="text-[15px]">{{ step.icon }}</mat-icon>
                                </div>
                                <span
                                  class="text-[10px] font-bold leading-tight"
                                  [class.text-[#1E293B]]="stepIndex >= idx"
                                  [class.dark:text-slate-100]="stepIndex >= idx"
                                  [class.text-slate-400]="stepIndex < idx"
                                >
                                  {{ step.label }}
                                </span>
                              </div>
                            }
                          </div>

                          <div class="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                            <div class="rounded-xl bg-[#FFFBEB] dark:bg-slate-800/70 p-2.5">
                              <div class="text-slate-400">Embarque</div>
                              <div class="font-bold mt-0.5">
                                {{ presencaTv?.embarcou_em ? formatTime(presencaTv?.embarcou_em) : 'Aguardando' }}
                              </div>
                            </div>
                            <div class="rounded-xl bg-[#FFFBEB] dark:bg-slate-800/70 p-2.5">
                              <div class="text-slate-400">Escola</div>
                              <div class="font-bold mt-0.5">
                                {{ presencaTv?.chegou_escola_em ? formatTime(presencaTv?.chegou_escola_em) : 'Aguardando' }}
                              </div>
                            </div>
                            <div class="rounded-xl bg-[#FFFBEB] dark:bg-slate-800/70 p-2.5">
                              <div class="text-slate-400">Desembarque</div>
                              <div class="font-bold mt-0.5">
                                {{ presencaTv?.desembarcou_em ? formatTime(presencaTv?.desembarcou_em) : 'Aguardando' }}
                              </div>
                            </div>
                          </div>
                        }

                        <!-- Absence Button / Locked State inside sheet -->
                        @let lockedAfterBoarding = isChildAlreadyBoarded(presencaTv);
                        @if (lockedAfterBoarding) {
                          <div class="pt-2 space-y-2">
                            <button
                              type="button"
                              disabled
                              class="w-full min-h-[44px] px-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold text-xs flex items-center justify-center gap-1.5 cursor-not-allowed"
                            >
                              <mat-icon class="text-[17px]">lock</mat-icon>
                              <span>{{ getLockedAbsenceLabel(presencaTv) }}</span>
                            </button>
                            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                              <span>Para qualquer imprevisto, ligue para o motorista</span>
                              @if (getDriverPhone(tv.rotas?.motorista_id); as phone) {
                                <a
                                  [href]="'tel:' + phone"
                                  class="btn-tactile inline-flex min-h-[36px] px-3 rounded-xl bg-[#1E293B] text-white font-bold text-xs items-center gap-1.5 shrink-0"
                                >
                                  <mat-icon class="text-[15px]">call</mat-icon>
                                  <span>Ligar</span>
                                </a>
                              }
                            </div>
                          </div>
                        } @else {
                          <button
                            type="button"
                            (click)="presencaTv?.status === 'faltou' ? marcarFalta(tv.crianca_id, tv.rota_id, 'vai') : openAbsenceModal(tv)"
                            [disabled]="togglingAbsenceId() === tv.crianca_id"
                            class="btn-tactile w-full min-h-[44px] rounded-xl font-bold text-xs flex items-center justify-center gap-2"
                            [class.bg-[#FF6B6B]]="presencaTv?.status !== 'faltou'"
                            [class.text-white]="presencaTv?.status !== 'faltou'"
                            [class.bg-slate-100]="presencaTv?.status === 'faltou'"
                            [class.text-[#1E293B]]="presencaTv?.status === 'faltou'"
                          >
                            <mat-icon class="text-[18px]">{{ presencaTv?.status === 'faltou' ? 'undo' : 'event_busy' }}</mat-icon>
                            <span>{{ presencaTv?.status === 'faltou' ? 'Desfazer falta' : 'Meu filho não vai hoje' }}</span>
                          </button>
                        }
                      }
                    </div>
                  </div>
                }
              </div>
            }
          </section>
        }

        <!-- TAB 3: CRIANÇAS (CRUD + RPC ENTRAR POR CONVITE) -->
        @if (activeTab() === 'criancas') {
          <section class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start animate-view-enter">
            <!-- CRUD CRIANÇAS -->
            <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-6 space-y-5 shadow-sm">
              <div class="flex items-center justify-between">
                <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                  {{ editingCriancaId() ? 'Editar filho' : 'Cadastrar filho' }}
                </h2>
                @if (editingCriancaId()) {
                  <button
                    type="button"
                    (click)="cancelEditCrianca()"
                    class="text-xs font-bold text-[#3B82F6] hover:underline"
                  >
                    Cancelar
                  </button>
                }
              </div>

              <form [formGroup]="criancaForm" (ngSubmit)="saveCrianca()" class="space-y-3.5">
                <div>
                  <label for="child-nome" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    Nome completo da criança
                  </label>
                  <input
                    id="child-nome"
                    type="text"
                    formControlName="nome"
                    placeholder="Ex.: Lucas Silva"
                    class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
                  />
                </div>

                <app-seletor-de-escola
                  inputId="child-escola-search"
                  label="Escola"
                  placeholder="Buscar escola em Caieiras..."
                  [value]="criancaForm.controls.escola_id.value"
                  [displayFallback]="editingCriancaEscolaNome()"
                  (valueChange)="onCriancaEscolaChange($event)"
                />

                <app-seletor-de-bairro
                  inputId="child-bairro"
                  label="Bairro onde mora"
                  placeholder="Buscar bairro em Caieiras..."
                  [value]="criancaForm.controls.bairro_id.value"
                  [displayFallback]="editingCriancaBairroNome()"
                  (valueChange)="onCriancaBairroChange($event)"
                />

                <div>
                  <label for="child-foto" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    URL da foto (opcional)
                  </label>
                  <input
                    id="child-foto"
                    type="url"
                    formControlName="foto_url"
                    placeholder="https://..."
                    class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
                  />
                </div>

                <button
                  type="submit"
                  [disabled]="savingCrianca()"
                  class="btn-tactile w-full min-h-[50px] rounded-2xl bg-[#FFC83D] hover:bg-amber-400 disabled:opacity-60 text-[#1E293B] font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <mat-icon class="text-[20px]">{{ editingCriancaId() ? 'save' : 'person_add' }}</mat-icon>
                  <span>{{ editingCriancaId() ? 'Salvar alterações' : 'Cadastrar filho' }}</span>
                </button>
              </form>

              @if (criancas().length === 0) {
                <div class="pt-4 text-center space-y-2">
                  <app-van-mascot sizeClass="w-24 h-16 mx-auto" />
                  <p class="text-sm text-slate-500 dark:text-slate-400">
                    Nenhuma criança cadastrada ainda.
                  </p>
                </div>
              } @else {
                <div class="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
                  @for (c of criancas(); track c.id) {
                    <div class="py-3.5 flex items-center justify-between gap-3">
                      <div class="flex items-center gap-3 min-w-0">
                        @if (c.foto_url || c.foto) {
                          <img
                            [src]="c.foto_url || c.foto"
                            [alt]="c.nome"
                            class="w-11 h-11 rounded-full object-cover shrink-0"
                            referrerpolicy="no-referrer"
                          />
                        } @else {
                          <div class="w-11 h-11 rounded-full bg-[#FFC83D] text-[#1E293B] font-extrabold text-xs flex items-center justify-center shrink-0">
                            {{ getInitials(c.nome) }}
                          </div>
                        }
                        <div class="min-w-0">
                          <div class="font-bold text-sm text-[#1E293B] dark:text-slate-100 truncate">{{ c.nome }}</div>
                          @if (c.escolas?.nome || c.escola_nome) {
                            <div class="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {{ c.escolas?.nome || c.escola_nome }}
                            </div>
                          }
                          @if (c.bairros?.nome) {
                            <div class="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                              Bairro: {{ c.bairros?.nome }}
                            </div>
                          }
                        </div>
                      </div>

                      <div class="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          (click)="startEditCrianca(c)"
                          class="btn-tactile min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl text-slate-500 hover:bg-amber-50 dark:hover:bg-slate-800"
                          title="Editar"
                        >
                          <mat-icon class="text-[19px]">edit</mat-icon>
                        </button>
                        <button
                          type="button"
                          (click)="removeCrianca(c.id)"
                          class="btn-tactile min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl text-[#FF6B6B] hover:bg-red-50 dark:hover:bg-red-950/40"
                          title="Excluir"
                        >
                          <mat-icon class="text-[19px]">delete</mat-icon>
                        </button>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>

            <!-- ENTRAR NA ROTA (POR CONVITE OU BUSCA POR ESCOLA) -->
            <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-6 space-y-5 shadow-sm">
              <div class="space-y-1">
                <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                  {{ joinMode() === 'codigo' ? 'Entrar em uma rota' : 'Buscar motorista pela escola' }}
                </h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">
                  @if (joinMode() === 'codigo') {
                    Digite o código de convite do motorista, escolha a criança e o ponto de embarque.
                  } @else {
                    Escolha seu filho e a escola para encontrar motoristas disponíveis e solicitar vaga.
                  }
                </p>
              </div>

              @if (joinMode() === 'codigo') {
                <form [formGroup]="conviteForm" (ngSubmit)="entrarPorConvite()" class="space-y-3.5">
                  <div>
                    <label for="convite-crianca" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Criança
                    </label>
                    <select
                      id="convite-crianca"
                      formControlName="crianca_id"
                      class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
                    >
                      <option value="">Selecione a criança...</option>
                      @for (c of criancas(); track c.id) {
                        <option [value]="c.id">{{ c.nome }}</option>
                      }
                    </select>
                  </div>

                  <div>
                    <label for="convite-codigo" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Código de convite
                    </label>
                    <div class="flex gap-2">
                      <input
                        id="convite-codigo"
                        type="text"
                        formControlName="codigo"
                        placeholder="Ex.: VAN123"
                        class="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm font-mono uppercase text-[#1E293B] dark:text-slate-100"
                      />
                      <button
                        type="button"
                        (click)="buscarParadasConvite()"
                        [disabled]="searchingRota()"
                        class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-[#1E293B] dark:text-slate-100 whitespace-nowrap"
                      >
                        {{ searchingRota() ? 'Buscando...' : 'Ver paradas' }}
                      </button>
                    </div>
                    <button
                      type="button"
                      (click)="openSchoolSearchMode()"
                      class="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#3B82F6] hover:underline"
                    >
                      <mat-icon class="text-[16px]">search</mat-icon>
                      <span>Não tenho o código</span>
                    </button>
                  </div>

                  @if (previewRotaConvite(); as prevRota) {
                    <div class="rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 p-3.5 text-xs space-y-1">
                      <div class="font-bold text-blue-900 dark:text-blue-100">
                        {{ prevRota.nome }}
                      </div>
                      @let prevEscolas = getEscolasDaRota(prevRota);
                      @if (prevEscolas.length > 0) {
                        <div class="text-blue-700 dark:text-blue-300 space-y-0.5">
                          @for (esc of prevEscolas; track esc.id; let idx = $index) {
                            <div>
                              @if (prevEscolas.length > 1) {
                                <span>Escola {{ idx + 1 }}: </span>
                              } @else {
                                <span>Escola: </span>
                              }
                              <span>{{ esc.nome }}</span>
                              @if (esc.bairros?.nome) {
                                <span> · {{ esc.bairros?.nome }}</span>
                              }
                            </div>
                          }
                        </div>
                      }
                    </div>
                  }

                  @if (paradasConvite().length > 0) {
                    <div>
                      <label for="convite-parada" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Ponto de embarque
                      </label>
                      <select
                        id="convite-parada"
                        formControlName="parada_id"
                        class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
                      >
                        <option value="">Selecione a parada...</option>
                        @for (p of paradasConvite(); track p.id) {
                          <option [value]="p.id">
                            {{ p.ordem }}. {{ p.nome }}@if (p.bairros?.nome) { — {{ p.bairros?.nome }} }
                          </option>
                        }
                      </select>
                    </div>
                  }

                  <button
                    type="submit"
                    [disabled]="joiningRoute() || criancas().length === 0"
                    class="btn-tactile w-full min-h-[50px] rounded-2xl bg-[#3B82F6] hover:bg-blue-600 disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2"
                  >
                    <mat-icon class="text-[19px]">send</mat-icon>
                    <span>{{ joiningRoute() ? 'Enviando...' : 'Solicitar entrada na rota' }}</span>
                  </button>
                </form>
              } @else {
                <div class="space-y-4">
                  <button
                    type="button"
                    (click)="joinMode.set('codigo')"
                    class="inline-flex items-center gap-1 text-xs font-bold text-[#3B82F6] hover:underline"
                  >
                    <mat-icon class="text-[16px]">arrow_back</mat-icon>
                    <span>Voltar para código de convite</span>
                  </button>

                  @if (criancas().length === 0) {
                    <div class="rounded-2xl bg-[#FFFBEB]/70 dark:bg-slate-800/60 border border-amber-200/70 dark:border-slate-700 p-4 text-xs text-slate-600 dark:text-slate-300">
                      Cadastre primeiro seu filho ao lado para poder solicitar vaga em uma rota.
                    </div>
                  } @else {
                    @if (criancas().length > 1) {
                      <div>
                        <label for="busca-crianca" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Para qual filho?
                        </label>
                        <select
                          id="busca-crianca"
                          [value]="searchCriancaId()"
                          (change)="onSearchCriancaChange($event)"
                          class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
                        >
                          <option value="">Selecione a criança...</option>
                          @for (c of criancas(); track c.id) {
                            <option [value]="c.id">{{ c.nome }}</option>
                          }
                        </select>
                      </div>
                    }

                    <app-seletor-de-escola
                      inputId="busca-escola-rota"
                      label="Escola do filho"
                      placeholder="Buscar escola em Caieiras..."
                      [value]="searchEscolaId()"
                      [displayFallback]="searchEscolaNome()"
                      (valueChange)="onSearchEscolaChange($event)"
                    />

                    @if (searchErrorMsg()) {
                      <div class="rounded-2xl bg-[#FF6B6B]/15 border border-[#FF6B6B]/30 p-3.5 text-xs font-semibold text-red-700 dark:text-red-300">
                        {{ searchErrorMsg() }}
                      </div>
                    }

                    <button
                      type="button"
                      [disabled]="searchingBySchool() || !searchEscolaId()"
                      (click)="buscarRotasPorEscola()"
                      class="btn-tactile w-full min-h-[48px] rounded-2xl bg-[#FFC83D] hover:bg-amber-400 disabled:opacity-60 text-[#1E293B] font-extrabold text-sm flex items-center justify-center gap-2"
                    >
                      <mat-icon class="text-[19px]">search</mat-icon>
                      <span>{{ searchingBySchool() ? 'Buscando motoristas...' : 'Buscar motoristas' }}</span>
                    </button>

                    @if (searchingBySchool()) {
                      <div class="space-y-3">
                        <div class="h-28 rounded-2xl bg-amber-100/60 dark:bg-slate-800 animate-pulse"></div>
                        <div class="h-28 rounded-2xl bg-amber-100/60 dark:bg-slate-800 animate-pulse"></div>
                      </div>
                    } @else if (hasSearchedBySchool() && searchResults().length === 0) {
                      <div class="rounded-2xl bg-[#FFFBEB]/70 dark:bg-slate-800/50 border border-amber-200/70 dark:border-slate-700 p-6 text-center space-y-2">
                        <app-van-mascot sizeClass="w-24 h-16 mx-auto" />
                        <p class="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                          Nenhum motorista disponível para esta escola. Peça o código ao motorista.
                        </p>
                      </div>
                    } @else if (searchResults().length > 0) {
                      <div class="space-y-3">
                        @for (res of searchResults(); track res.rota_id) {
                          <div class="rounded-2xl bg-[#FFFBEB]/70 dark:bg-slate-800/60 border border-amber-200/70 dark:border-slate-700 p-4 space-y-3">
                            <div class="flex items-start justify-between gap-3">
                              <div class="min-w-0 space-y-1">
                                <div class="font-display font-bold text-base text-[#1E293B] dark:text-slate-50 truncate">
                                  {{ res.motorista_nome }}
                                </div>
                                <div class="text-xs text-slate-600 dark:text-slate-300 truncate">
                                  {{ res.rota_nome }}
                                </div>
                              </div>
                              <span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#3B82F6]/15 text-[#3B82F6] dark:text-blue-300 shrink-0">
                                {{ formatTurno(res.turno) }}
                              </span>
                            </div>

                            @if (res.escolas.length > 0) {
                              <div class="flex flex-wrap gap-1.5">
                                @for (esc of res.escolas; track esc.id) {
                                  <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                    {{ esc.nome }}
                                  </span>
                                }
                              </div>
                            }

                            <button
                              type="button"
                              [disabled]="requestingVagaRotaId() === res.rota_id || !searchCriancaId()"
                              (click)="solicitarVaga(res.rota_id)"
                              class="btn-tactile w-full min-h-[48px] px-4 rounded-2xl bg-[#3B82F6] hover:bg-blue-600 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                            >
                              <mat-icon class="text-[18px]">person_add</mat-icon>
                              <span>{{ requestingVagaRotaId() === res.rota_id ? 'Enviando pedido...' : 'Solicitar vaga' }}</span>
                            </button>
                          </div>
                        }
                      </div>
                    }
                  }
                </div>
              }
            </div>
          </section>
        }

        <!-- TAB 4: PERFIL -->
        @if (activeTab() === 'perfil') {
          <section class="max-w-xl mx-auto space-y-5 animate-view-enter">
            <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-6 space-y-6 shadow-sm">
              <div class="flex items-center gap-4">
                <div class="w-16 h-16 rounded-full bg-[#3B82F6] text-white font-display font-extrabold text-xl flex items-center justify-center shrink-0">
                  {{ getInitials(auth.perfil()?.nome) }}
                </div>
                <div class="min-w-0">
                  <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50 truncate">
                    {{ auth.perfil()?.nome }}
                  </h2>
                  <p class="text-sm text-slate-500 dark:text-slate-400 truncate">
                    {{ auth.authUser()?.email }}
                  </p>
                  <span class="text-xs font-bold text-[#3B82F6]">Responsável</span>
                </div>
              </div>

              <div class="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                <div class="py-4 flex items-center justify-between gap-4">
                  <div>
                    <div class="font-bold text-sm text-[#1E293B] dark:text-slate-100">Aparência</div>
                    <div class="text-xs text-slate-500 dark:text-slate-400">
                      {{ auth.darkMode() ? 'Modo escuro ativado' : 'Modo claro ativado' }}
                    </div>
                  </div>
                  <button
                    type="button"
                    (click)="auth.toggleDarkMode()"
                    class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-amber-50 dark:bg-slate-800 text-[#1E293B] dark:text-slate-100 font-bold text-sm flex items-center gap-2"
                  >
                    <mat-icon class="text-[19px]">{{ auth.darkMode() ? 'light_mode' : 'dark_mode' }}</mat-icon>
                    <span>{{ auth.darkMode() ? 'Claro' : 'Escuro' }}</span>
                  </button>
                </div>

                <div class="py-4 space-y-1">
                  <div class="font-bold text-sm text-[#1E293B] dark:text-slate-100">Privacidade (LGPD)</div>
                  <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Seus dados e a localização da van são protegidos e compartilhados apenas entre você e o motorista aprovado.
                  </p>
                </div>
              </div>

              <div class="text-[11px] text-slate-400 dark:text-slate-500 text-center pt-1 font-mono">Versão do App: {{ APP_VERSION }}</div>

              <button
                type="button"
                (click)="auth.signOut()"
                class="btn-tactile w-full min-h-[50px] rounded-2xl bg-[#FF6B6B]/15 hover:bg-[#FF6B6B]/25 text-red-700 dark:text-red-300 font-extrabold text-sm flex items-center justify-center gap-2"
              >
                <mat-icon class="text-[20px]">logout</mat-icon>
                <span>Sair da conta</span>
              </button>
            </div>
          </section>
        }
      }

      <!-- Absence Observation Modal -->
      @if (absenceModalVinculo(); as absV) {
        <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 max-w-md w-full p-6 space-y-4 shadow-xl animate-view-enter">
            <div class="flex items-center justify-between">
              <h3 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">
                Avisar falta de {{ absV.criancas?.nome || 'filho' }}
              </h3>
              <button type="button" (click)="closeAbsenceModal()" class="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-slate-500">
                <mat-icon>close</mat-icon>
              </button>
            </div>

            @if (absV.rotas?.ativa) {
              <div class="rounded-2xl bg-amber-400/25 border border-amber-500/40 p-3.5 text-xs font-semibold text-[#1E293B] dark:text-amber-100 space-y-2">
                <p>A rota já começou. Ligue para o motorista para garantir que ele veja o aviso.</p>
                @if (getDriverPhone(absV.rotas?.motorista_id); as phone) {
                  <a
                    [href]="'tel:' + phone"
                    class="btn-tactile inline-flex min-h-[40px] px-4 rounded-xl bg-[#1E293B] text-white font-bold text-xs items-center gap-1.5"
                  >
                    <mat-icon class="text-[16px]">call</mat-icon>
                    <span>Ligar para o motorista</span>
                  </a>
                }
              </div>
            }

            <div>
              <label for="falta-obs" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                Observação (opcional)
              </label>
              <textarea
                id="falta-obs"
                rows="3"
                maxlength="200"
                [formControl]="absenceObsControl"
                placeholder="Ex.: Consulta médica hoje"
                class="w-full p-3 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
              ></textarea>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="closeAbsenceModal()"
                class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#1E293B] dark:text-slate-100 font-bold text-sm"
              >
                Voltar
              </button>
              <button
                type="button"
                [disabled]="togglingAbsenceId() === absV.crianca_id"
                (click)="confirmarFaltaComObservacao()"
                class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#FF6B6B] hover:bg-red-500 disabled:opacity-60 text-white font-extrabold text-sm"
              >
                Confirmar falta
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Mobile 4-Tab Bottom Navigation Bar -->
      <nav class="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-amber-200/70 dark:border-slate-800 grid grid-cols-4">
        <button
          type="button"
          (click)="switchTab('inicio')"
          class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold"
          [class.text-[#1E293B]]="activeTab() === 'inicio'"
          [class.dark:text-[#FFC83D]]="activeTab() === 'inicio'"
          [class.text-slate-400]="activeTab() !== 'inicio'"
        >
          <mat-icon class="text-[22px]" [class.text-[#FFC83D]]="activeTab() === 'inicio'">home</mat-icon>
          <span>Início</span>
        </button>
        <button
          type="button"
          (click)="switchTab('mapa')"
          class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold"
          [class.text-[#1E293B]]="activeTab() === 'mapa'"
          [class.dark:text-[#FFC83D]]="activeTab() === 'mapa'"
          [class.text-slate-400]="activeTab() !== 'mapa'"
        >
          <mat-icon class="text-[22px]" [class.text-[#3B82F6]]="activeTab() === 'mapa'">map</mat-icon>
          <span>Mapa</span>
        </button>
        <button
          type="button"
          (click)="switchTab('criancas')"
          class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold"
          [class.text-[#1E293B]]="activeTab() === 'criancas'"
          [class.dark:text-[#FFC83D]]="activeTab() === 'criancas'"
          [class.text-slate-400]="activeTab() !== 'criancas'"
        >
          <mat-icon class="text-[22px]" [class.text-[#22C55E]]="activeTab() === 'criancas'">child_care</mat-icon>
          <span>Crianças</span>
        </button>
        <button
          type="button"
          (click)="switchTab('perfil')"
          class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold"
          [class.text-[#1E293B]]="activeTab() === 'perfil'"
          [class.dark:text-[#FFC83D]]="activeTab() === 'perfil'"
          [class.text-slate-400]="activeTab() !== 'perfil'"
        >
          <mat-icon class="text-[22px]" [class.text-[#FFC83D]]="activeTab() === 'perfil'">person</mat-icon>
          <span>Perfil</span>
        </button>
      </nav>
    </div>
  `,
})
export class ParentDashboardComponent implements OnInit, OnDestroy {
  public auth = inject(AuthService);
  private vanKids = inject(VanKidsService);
  private platformId = inject(PLATFORM_ID);

  public todayIso = getTodayIsoDate();
  public todayDisplay = getTodayDisplayDate();

  public activeTab = signal<ParentTab>('inicio');
  public loadingData = signal<boolean>(true);
  public errorMsg = signal<string | null>(null);
  public toastMsg = signal<string | null>(null);
  public showConfetti = signal<boolean>(false);
  public sheetExpanded = signal<boolean>(false);

  public criancas = signal<Crianca[]>([]);
  public vinculos = signal<Vinculo[]>([]);
  public presencasHoje = signal<Presenca[]>([]);
  public currentVanPos = signal<Posicao | null>(null);

  public savingCrianca = signal<boolean>(false);
  public editingCriancaId = signal<string | null>(null);
  public joiningRoute = signal<boolean>(false);
  public searchingRota = signal<boolean>(false);
  public togglingAbsenceId = signal<string | null>(null);

  public editingCriancaEscolaNome = signal<string>('');
  public editingCriancaBairroNome = signal<string>('');
  public schoolMismatchWarning = signal<string | null>(null);

  public previewRotaConvite = signal<Rota | null>(null);
  public paradasConvite = signal<Parada[]>([]);

  // Plan B: "Não tenho o código" (school-based route search)
  public joinMode = signal<'codigo' | 'busca'>('codigo');
  public searchCriancaId = signal<string>('');
  public searchEscolaId = signal<string>('');
  public searchEscolaNome = signal<string>('');
  public searchingBySchool = signal<boolean>(false);
  public hasSearchedBySchool = signal<boolean>(false);
  public searchResults = signal<RotaBuscaResultado[]>([]);
  public searchErrorMsg = signal<string | null>(null);
  public requestingVagaRotaId = signal<string | null>(null);
  public cancelingVinculoId = signal<string | null>(null);

  // Realtime avisos, sound alerts, no-signal warning, absence observation modal
  public activeAvisoBanner = signal<{
    text: string;
    icon: string;
    time: string;
    className: string;
  } | null>(null);
  public alertsSoundEnabled = signal<boolean>(false);
  public APP_VERSION = APP_VERSION;
  public noSignalAlert = signal<{ sinceTime: string; driverPhone: string | null } | null>(null);
  public absenceModalVinculo = signal<Vinculo | null>(null);
  public absenceObsControl = new FormControl('', { nonNullable: true });
  public avisosHoje = signal<Aviso[]>([]);
  public driverPhones = signal<Record<string, { nome: string; telefone: string | null }>>({});

  public trackedVinculoId = signal<string>('');

  public firstName = computed(() => {
    const nome = this.auth.perfil()?.nome?.trim() || 'Responsável';
    return nome.split(/\s+/)[0];
  });

  public approvedVinculos = computed(() =>
    this.vinculos().filter((v) => v.status === 'aprovado')
  );

  public trackedVinculo = computed(() => {
    const approved = this.approvedVinculos();
    if (approved.length === 0) return null;
    return approved.find((v) => v.id === this.trackedVinculoId()) ?? approved[0];
  });

  public proximityAlertText = computed(() => {
    const pos = this.currentVanPos();
    const tv = this.trackedVinculo();
    if (!pos || !tv?.rotas?.ativa || !tv.paradas?.lat || !tv.paradas?.lng) {
      return null;
    }
    const dist = calculateDistanceMeters(pos.lat, pos.lng, tv.paradas.lat, tv.paradas.lng);
    if (dist <= 500) {
      return `A van está a cerca de ${Math.round(dist)} m do ponto de embarque (${tv.paradas.nome}).`;
    }
    return null;
  });

  public readonly timelineSteps = [
    { key: 'vai', label: 'Aguardando', icon: 'schedule' },
    { key: 'a_caminho', label: 'A caminho', icon: 'directions_bus' },
    { key: 'embarcou', label: 'Embarcou', icon: 'login' },
    { key: 'chegou_escola', label: 'Na escola', icon: 'school' },
    { key: 'desembarcou', label: 'Desembarcou', icon: 'done_all' },
  ];

  public criancaForm = new FormGroup({
    nome: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    escola_id: new FormControl('', { nonNullable: true }),
    bairro_id: new FormControl('', { nonNullable: true }),
    foto_url: new FormControl('', { nonNullable: true }),
  });

  public conviteForm = new FormGroup({
    crianca_id: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    codigo: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    parada_id: new FormControl('', { nonNullable: true }),
  });

  private gpsChannel: RealtimeChannel | null = null;
  private activeSubscribedRotaId: string | null = null;
  private presencasChannels = new Map<string, RealtimeChannel>();
  private rotasChannel: RealtimeChannel | null = null;
  private vinculosChannel: RealtimeChannel | null = null;
  private avisosChannels = new Map<string, RealtimeChannel>();
  private signalTimer: ReturnType<typeof setInterval> | null = null;
  private toastTimeout: ReturnType<typeof setTimeout> | null = null;
  private confettiTimeout: ReturnType<typeof setTimeout> | null = null;
  private touchStartY = 0;

  async ngOnInit(): Promise<void> {
    const pendingCode = this.vanKids.pendingInviteCode();
    if (pendingCode) {
      this.conviteForm.patchValue({ codigo: pendingCode });
      this.activeTab.set('criancas');
      this.joinMode.set('codigo');
      this.vanKids.pendingInviteCode.set('');
    }
    await this.loadAll();
    this.subscribeRealtimeChanges();
    if (isPlatformBrowser(this.platformId)) {
      this.signalTimer = setInterval(() => {
        this.checkSignalTimeout();
      }, 30000);
    }
  }

  ngOnDestroy(): void {
    this.cleanupGpsChannel();
    this.cleanupAvisosChannels();
    this.cleanupPresencasChannels();
    this.vanKids.removeChannel(this.rotasChannel);
    this.rotasChannel = null;
    this.vanKids.removeChannel(this.vinculosChannel);
    this.vinculosChannel = null;
    if (this.signalTimer) {
      clearInterval(this.signalTimer);
      this.signalTimer = null;
    }
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    if (this.confettiTimeout) clearTimeout(this.confettiTimeout);
  }

  switchTab(tab: ParentTab): void {
    this.activeTab.set(tab);
    this.errorMsg.set(null);
  }

  private showToast(msg: string): void {
    this.toastMsg.set(msg);
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => this.toastMsg.set(null), 4000);
  }

  private triggerConfetti(): void {
    this.showConfetti.set(true);
    if (this.confettiTimeout) clearTimeout(this.confettiTimeout);
    this.confettiTimeout = setTimeout(() => this.showConfetti.set(false), 3200);
  }

  toggleSheet(): void {
    this.sheetExpanded.update((v) => !v);
  }

  onSheetTouchStart(event: TouchEvent): void {
    this.touchStartY = event.touches[0]?.clientY ?? 0;
  }

  onSheetTouchMove(event: TouchEvent): void {
    const currentY = event.touches[0]?.clientY ?? this.touchStartY;
    const delta = currentY - this.touchStartY;
    if (delta < -30) {
      this.sheetExpanded.set(true);
    } else if (delta > 30) {
      this.sheetExpanded.set(false);
    }
  }

  onSheetTouchEnd(): void {
    this.touchStartY = 0;
  }

  getInitials(name?: string | null): string {
    return getInitials(name);
  }

  formatTime(iso?: string | null): string {
    return formatTimeShort(iso);
  }

  getPresenca(criancaId: string, rotaId: string): Presenca | null {
    return (
      this.presencasHoje().find((p) => p.crianca_id === criancaId && p.rota_id === rotaId) ?? null
    );
  }

  getTimelineStepIndex(vinculo: Vinculo, presenca: Presenca | null): number {
    const status: StatusPresenca = presenca?.status ?? 'vai';
    if (status === 'desembarcou') return 4;
    if (status === 'chegou_escola') return 3;
    if (status === 'embarcou') return 2;
    if (vinculo.rotas?.ativa) return 1;
    return 0;
  }

  getStatusBadge(
    vinculo: Vinculo,
    presenca: Presenca | null
  ): { label: string; icon: string; time: string; bgClass: string } {
    if (vinculo.status === 'pendente') {
      return {
        label: 'Aguardando aprovação',
        icon: 'hourglass_top',
        time: '',
        bgClass: 'bg-[#FFC83D]/25 text-[#1E293B] dark:text-amber-200',
      };
    }
    if (vinculo.status === 'recusado') {
      return {
        label: 'Vínculo recusado',
        icon: 'block',
        time: '',
        bgClass: 'bg-[#FF6B6B]/15 text-red-700 dark:text-red-300',
      };
    }

    const status: StatusPresenca = presenca?.status ?? 'vai';
    switch (status) {
      case 'faltou':
        return {
          label: 'Não vai hoje',
          icon: 'event_busy',
          time: this.formatTime(presenca?.atualizado_em),
          bgClass: 'bg-[#FF6B6B]/15 text-red-700 dark:text-red-300',
        };
      case 'desembarcou':
        return {
          label: 'Desembarcou',
          icon: 'done_all',
          time: this.formatTime(presenca?.desembarcou_em),
          bgClass: 'bg-[#22C55E]/15 text-emerald-700 dark:text-emerald-300',
        };
      case 'chegou_escola':
        return {
          label: 'Na escola',
          icon: 'school',
          time: this.formatTime(presenca?.chegou_escola_em),
          bgClass: 'bg-[#22C55E]/15 text-emerald-700 dark:text-emerald-300',
        };
      case 'embarcou':
        return {
          label: 'Embarcou na van',
          icon: 'directions_bus',
          time: this.formatTime(presenca?.embarcou_em),
          bgClass: 'bg-[#FFC83D]/25 text-[#1E293B] dark:text-amber-200',
        };
      default:
        if (vinculo.rotas?.ativa) {
          return {
            label: 'A caminho',
            icon: 'directions_bus',
            time: '',
            bgClass: 'bg-[#3B82F6]/15 text-[#3B82F6] dark:text-blue-300',
          };
        }
        return {
          label: 'A van ainda não saiu',
          icon: 'schedule',
          time: '',
          bgClass: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
        };
    }
  }

  async openChildOnMap(vinculoId: string): Promise<void> {
    this.trackedVinculoId.set(vinculoId);
    this.activeTab.set('mapa');
    await this.syncMapSubscription();
  }

  async selectTrackedVinculo(vinculoId: string): Promise<void> {
    this.trackedVinculoId.set(vinculoId);
    await this.syncMapSubscription();
  }

  async loadAll(): Promise<void> {
    const userId = this.auth.perfil()?.id;
    if (!userId) return;

    this.loadingData.set(true);
    this.errorMsg.set(null);

    try {
      const criancas = await this.vanKids.getCriancasDoPai(userId);
      this.criancas.set(criancas);

      if (criancas.length === 1 && !this.conviteForm.controls.crianca_id.value) {
        this.conviteForm.patchValue({ crianca_id: criancas[0].id });
      }

      const childIds = criancas.map((c) => c.id);
      const [vinculos, presencas] = await Promise.all([
        this.vanKids.getVinculosDoPai(childIds),
        this.vanKids.getPresencasDoPaiHoje(childIds, this.todayIso),
      ]);

      this.vinculos.set(vinculos);
      this.presencasHoje.set(presencas);

      const firstApproved = vinculos.find((v) => v.status === 'aprovado');
      if (firstApproved && !this.trackedVinculoId()) {
        this.trackedVinculoId.set(firstApproved.id);
      }

      const approvedRouteIds = [
        ...new Set(vinculos.filter((v) => v.status === 'aprovado').map((v) => v.rota_id)),
      ];
      const motoristaIds = [
        ...new Set(
          vinculos
            .map((v) => v.rotas?.motorista_id)
            .filter((id): id is string => Boolean(id))
        ),
      ];

      await Promise.all([
        this.loadAvisosHoje(approvedRouteIds),
        this.loadDriverPhones(motoristaIds),
      ]);

      this.syncAvisosSubscriptions();
      this.syncPresencasSubscriptions();
      await this.syncMapSubscription();
      this.checkSignalTimeout();
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err, 'Erro ao carregar dados do responsável.'));
    } finally {
      this.loadingData.set(false);
    }
  }

  getEscolasDaRota(rota?: Rota | null): Escola[] {
    if (!rota) return [];
    return lista(rota.rota_escolas)
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .map((re) => re.escolas)
      .filter((esc): esc is NonNullable<typeof esc> => Boolean(esc?.id && esc?.nome));
  }

  getPrimeiraEscolaDaRota(rota?: Rota | null): Escola | null {
    return this.getEscolasDaRota(rota)[0] ?? null;
  }

  private getRouteSchoolIds(rota?: Rota | null): string[] {
    if (!rota) return [];
    return lista(rota.rota_escolas)
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .map((rel) => rel.escola_id || rel.escolas?.id || '')
      .filter(Boolean);
  }

  getOutrasEscolasDaRota(vinculo: Vinculo): string[] {
    const childSchoolId =
      vinculo.criancas?.escola_id ||
      this.criancas().find((c) => c.id === vinculo.crianca_id)?.escola_id ||
      null;

    return this.getEscolasDaRota(vinculo.rotas)
      .filter((esc) => !childSchoolId || esc.id !== childSchoolId)
      .map((esc) => esc.nome);
  }

  hasSchoolMismatch(vinculo: Vinculo): boolean {
    const childSchoolId =
      vinculo.criancas?.escola_id ||
      this.criancas().find((c) => c.id === vinculo.crianca_id)?.escola_id ||
      null;
    const routeSchoolIds = this.getRouteSchoolIds(vinculo.rotas);
    if (!childSchoolId || routeSchoolIds.length === 0) return false;
    return !routeSchoolIds.includes(childSchoolId);
  }

  onCriancaEscolaChange(escolaId: string): void {
    this.criancaForm.patchValue({ escola_id: escolaId });
  }

  onCriancaBairroChange(bairroId: string): void {
    this.criancaForm.patchValue({ bairro_id: bairroId });
  }

  private async syncMapSubscription(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    const tv = this.trackedVinculo();
    const rotaId = tv?.status === 'aprovado' ? tv.rota_id : null;

    if (!rotaId) {
      this.cleanupGpsChannel();
      this.currentVanPos.set(null);
      this.checkSignalTimeout();
      return;
    }

    if (this.activeSubscribedRotaId !== rotaId) {
      this.cleanupGpsChannel();
      this.activeSubscribedRotaId = rotaId;

      if (tv?.rotas?.ativa) {
        try {
          const latest = await this.vanKids.getUltimaPosicao(rotaId);
          this.currentVanPos.set(latest);
        } catch {
          this.currentVanPos.set(null);
        }
      } else {
        this.currentVanPos.set(null);
      }

      this.gpsChannel = this.vanKids.subscribePosicoesRota(rotaId, (novaPos) => {
        this.currentVanPos.set(novaPos);
        this.checkSignalTimeout();
      });
    }
    this.checkSignalTimeout();
  }

  private cleanupPresencasChannels(): void {
    for (const channel of this.presencasChannels.values()) {
      this.vanKids.removeChannel(channel);
    }
    this.presencasChannels.clear();
  }

  private syncPresencasSubscriptions(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const approvedPairs = new Map<string, { rotaId: string; criancaId: string }>();
    for (const v of this.approvedVinculos()) {
      approvedPairs.set(`${v.rota_id}:${v.crianca_id}`, {
        rotaId: v.rota_id,
        criancaId: v.crianca_id,
      });
    }

    for (const [key, channel] of this.presencasChannels.entries()) {
      if (!approvedPairs.has(key)) {
        this.vanKids.removeChannel(channel);
        this.presencasChannels.delete(key);
      }
    }

    for (const [key, pair] of approvedPairs.entries()) {
      if (!this.presencasChannels.has(key)) {
        const channel = this.vanKids.subscribePresencasCrianca(
          `parent-presenca-${pair.rotaId}-${pair.criancaId}`,
          pair.rotaId,
          pair.criancaId,
          (presenca) => this.handleRealtimePresenca(presenca)
        );
        this.presencasChannels.set(key, channel);
      }
    }
  }

  private handleRealtimePresenca(presenca: Presenca): void {
    if (presenca.data !== this.todayIso) return;

    const prevStatus = this.getPresenca(presenca.crianca_id, presenca.rota_id)?.status;
    if (presenca.status === 'chegou_escola' && prevStatus !== 'chegou_escola') {
      this.triggerConfetti();
      this.showToast('A van chegou na escola!');
    }

    this.presencasHoje.update((list) => {
      const idx = list.findIndex(
        (p) => p.crianca_id === presenca.crianca_id && p.rota_id === presenca.rota_id
      );
      if (idx >= 0) {
        const copy = [...list];
        copy[idx] = { ...copy[idx], ...presenca };
        return copy;
      }
      return [...list, presenca];
    });

    if (this.isStatusLockedAfterBoarding(presenca.status)) {
      const openModal = this.absenceModalVinculo();
      if (
        openModal &&
        openModal.crianca_id === presenca.crianca_id &&
        openModal.rota_id === presenca.rota_id
      ) {
        this.closeAbsenceModal();
      }
    }
  }

  private cleanupGpsChannel(): void {
    if (this.gpsChannel) {
      this.vanKids.removeChannel(this.gpsChannel);
      this.gpsChannel = null;
    }
    this.activeSubscribedRotaId = null;
  }

  private subscribeRealtimeChanges(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const userId = this.auth.perfil()?.id;
    if (!userId) return;

    this.rotasChannel = this.vanKids.subscribeRotas('parent-rotas-' + userId, (updatedRota) => {
      let affected = false;
      this.vinculos.update((list) =>
        list.map((v) => {
          if (v.rota_id === updatedRota.id && v.rotas) {
            affected = true;
            return { ...v, rotas: { ...v.rotas, ativa: updatedRota.ativa } };
          }
          return v;
        })
      );
      if (affected && !updatedRota.ativa) {
        this.currentVanPos.set(null);
        this.noSignalAlert.set(null);
      } else if (affected && updatedRota.ativa) {
        void this.syncMapSubscription();
      }
    });

    this.vinculosChannel = this.vanKids.subscribeVinculos(
      'parent-vinculos-' + userId,
      (payload) => {
        const affectedChildId = payload.new.crianca_id || payload.old.crianca_id;
        const affectedVinculoId = payload.new.id || payload.old.id;
        const isMyChild =
          (affectedChildId && this.criancas().some((c) => c.id === affectedChildId)) ||
          (affectedVinculoId && this.vinculos().some((v) => v.id === affectedVinculoId));

        if (!isMyChild) return;

        if (payload.eventType === 'UPDATE' && payload.new.status) {
          if (payload.new.status === 'aprovado') {
            this.showToast('Seu pedido foi aprovado pelo motorista!');
          } else if (payload.new.status === 'recusado') {
            this.showToast('O motorista recusou a solicitação.');
          }
        }
        void this.refreshVinculos();
      }
    );
  }

  private async refreshVinculos(): Promise<void> {
    const childIds = this.criancas().map((c) => c.id);
    if (childIds.length === 0) return;
    try {
      const updated = await this.vanKids.getVinculosDoPai(childIds);
      this.vinculos.set(updated);
      const firstApproved = updated.find((v) => v.status === 'aprovado');
      if (firstApproved && !this.trackedVinculoId()) {
        this.trackedVinculoId.set(firstApproved.id);
      }

      const approvedRouteIds = [
        ...new Set(updated.filter((v) => v.status === 'aprovado').map((v) => v.rota_id)),
      ];
      const motoristaIds = [
        ...new Set(
          updated
            .map((v) => v.rotas?.motorista_id)
            .filter((id): id is string => Boolean(id))
        ),
      ];

      await Promise.all([
        this.loadAvisosHoje(approvedRouteIds),
        this.loadDriverPhones(motoristaIds),
      ]);

      this.syncAvisosSubscriptions();
      this.syncPresencasSubscriptions();
      await this.syncMapSubscription();
      this.checkSignalTimeout();
    } catch {
      // Ignore silent realtime refresh errors
    }
  }

  // ---------------- AVISOS, SOM, SINAL & OBSERVAÇÃO DE FALTA ----------------
  private async loadAvisosHoje(rotaIds: string[]): Promise<void> {
    if (rotaIds.length === 0) {
      this.avisosHoje.set([]);
      return;
    }
    try {
      const avisos = await this.vanKids.getAvisosHoje(rotaIds);
      this.avisosHoje.set(avisos);
    } catch {
      // Falha silenciosa para não bloquear a tela inicial
    }
  }

  private async loadDriverPhones(motoristaIds: string[]): Promise<void> {
    if (motoristaIds.length === 0) return;
    const phones = await this.vanKids.getPerfisTelefones(motoristaIds);
    this.driverPhones.update((prev) => ({ ...prev, ...phones }));
  }

  getDriverPhone(motoristaId?: string | null): string | null {
    if (!motoristaId) return null;
    const raw = this.driverPhones()[motoristaId]?.telefone?.trim();
    return raw ? raw : null;
  }

  private cleanupAvisosChannels(): void {
    for (const channel of this.avisosChannels.values()) {
      this.vanKids.removeChannel(channel);
    }
    this.avisosChannels.clear();
  }

  private syncAvisosSubscriptions(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const approvedRouteIds = new Set(
      this.approvedVinculos().map((v) => v.rota_id)
    );

    // Remover canais de rotas que não estão mais aprovadas
    for (const [rotaId, channel] of this.avisosChannels.entries()) {
      if (!approvedRouteIds.has(rotaId)) {
        this.vanKids.removeChannel(channel);
        this.avisosChannels.delete(rotaId);
      }
    }

    // Assinar novas rotas aprovadas
    for (const rotaId of approvedRouteIds) {
      if (!this.avisosChannels.has(rotaId)) {
        const channel = this.vanKids.subscribeAvisos(
          'parent-avisos-' + rotaId,
          rotaId,
          (aviso) => this.handleNewAviso(aviso)
        );
        this.avisosChannels.set(rotaId, channel);
      }
    }
  }

  private handleNewAviso(av: Aviso): void {
    if (av.crianca_id) {
      const belongsToMe = this.criancas().some((c) => c.id === av.crianca_id);
      if (!belongsToMe) return;
    }

    let isDuplicate = false;
    this.avisosHoje.update((list) => {
      if (av.id && list.some((item) => item.id === av.id)) {
        isDuplicate = true;
        return list;
      }
      return [...list, av];
    });
    if (isDuplicate) return;

    const childName = av.crianca_id
      ? this.criancas().find((c) => c.id === av.crianca_id)?.nome
      : null;
    const text = this.formatAvisoText(av, childName);
    const time = this.formatTime(av.criado_em);

    this.activeAvisoBanner.set({
      text,
      icon: this.getAvisoIcon(av.tipo),
      time,
      className: this.getAvisoBannerClass(av.tipo),
    });

    if (av.tipo === 'chegou_escola') {
      this.triggerConfetti();
    }

    playSoundAndVibrate();
    showBackgroundNotification('VanKids', text);
  }

  private getAvisoBannerClass(tipo: Aviso['tipo']): string {
    if (tipo === 'chegou_escola') {
      return 'bg-[#22C55E] border-emerald-600 text-white';
    }
    if (
      tipo === 'quebrou' ||
      tipo === 'atraso' ||
      tipo === 'transito' ||
      tipo === 'ocorrencia'
    ) {
      return 'bg-[#FF6B6B] border-red-600 text-white';
    }
    return 'bg-[#3B82F6] border-blue-600 text-white';
  }

  getAvisoIcon(tipo: Aviso['tipo']): string {
    switch (tipo) {
      case 'embarcou':
        return 'directions_bus';
      case 'desembarcou':
        return 'done_all';
      case 'chegou_escola':
        return 'school';
      case 'van_proxima_casa':
      case 'van_chegando_escola':
        return 'near_me';
      case 'quebrou':
        return 'build';
      case 'atraso':
        return 'schedule';
      case 'transito':
        return 'traffic';
      case 'ocorrencia':
        return 'warning';
      case 'rota_iniciada':
        return 'play_arrow';
      case 'rota_finalizada':
        return 'flag';
      default:
        return 'notifications';
    }
  }

  getAvisoIconClass(tipo: Aviso['tipo']): string {
    if (tipo === 'chegou_escola') return 'text-[#22C55E]';
    if (
      tipo === 'quebrou' ||
      tipo === 'atraso' ||
      tipo === 'transito' ||
      tipo === 'ocorrencia'
    ) {
      return 'text-[#FF6B6B]';
    }
    return 'text-[#3B82F6]';
  }

  formatAvisoText(av: Aviso, childName?: string | null): string {
    const name = childName?.trim() || 'Seu filho';
    const hora = this.formatTime(av.criado_em);
    switch (av.tipo) {
      case 'embarcou':
        return hora ? `${name} embarcou na van às ${hora}` : `${name} embarcou na van`;
      case 'desembarcou':
        return hora ? `${name} desembarcou da van às ${hora}` : `${name} desembarcou da van`;
      case 'chegou_escola':
        return hora ? `${name} chegou na escola às ${hora}` : `${name} chegou na escola`;
      case 'van_proxima_casa':
        return av.mensagem?.trim() || 'A van está próxima da sua casa';
      case 'van_chegando_escola':
        return av.mensagem?.trim() || 'A van está chegando na escola';
      case 'rota_iniciada':
        return av.mensagem?.trim() || 'A van iniciou a rota';
      case 'rota_finalizada':
        return av.mensagem?.trim() || 'A rota foi finalizada';
      case 'quebrou':
      case 'atraso':
      case 'transito':
      case 'ocorrencia':
      default:
        return av.mensagem?.trim() || 'Aviso do motorista';
    }
  }

  getAvisosDoFilho(vinculo: Vinculo): Aviso[] {
    return this.avisosHoje()
      .filter(
        (av) =>
          av.rota_id === vinculo.rota_id &&
          (!av.crianca_id || av.crianca_id === vinculo.crianca_id)
      )
      .sort((a, b) => (a.criado_em || '').localeCompare(b.criado_em || ''));
  }

  async ativarAlertasSonoros(): Promise<void> {
    const result = await unlockAlertsAndNotifications();
    this.alertsSoundEnabled.set(result.soundUnlocked);
    if (result.notificationPermission === 'granted') {
      this.showToast('Alertas sonoros e notificações ativados!');
    } else {
      this.showToast('Alertas sonoros ativados!');
    }
  }

  private checkSignalTimeout(): void {
    const tv = this.trackedVinculo();
    const pos = this.currentVanPos();
    if (!tv?.rotas?.ativa || !pos?.criado_em) {
      this.noSignalAlert.set(null);
      return;
    }

    const posTimeMs = new Date(pos.criado_em).getTime();
    if (Number.isNaN(posTimeMs)) {
      this.noSignalAlert.set(null);
      return;
    }

    const diffMs = Date.now() - posTimeMs;
    if (diffMs > MINUTOS_SEM_SINAL * 60 * 1000) {
      this.noSignalAlert.set({
        sinceTime: this.formatTime(pos.criado_em),
        driverPhone: this.getDriverPhone(tv.rotas?.motorista_id),
      });
    } else {
      this.noSignalAlert.set(null);
    }
  }

  private isStatusLockedAfterBoarding(status?: StatusPresenca | null): boolean {
    return (
      status === 'embarcou' ||
      status === 'desembarcou' ||
      status === 'chegou_escola'
    );
  }

  isChildAlreadyBoarded(presenca: Presenca | null): boolean {
    return this.isStatusLockedAfterBoarding(presenca?.status ?? null);
  }

  getLockedAbsenceLabel(presenca: Presenca | null): string {
    if (presenca?.status === 'chegou_escola' || presenca?.status === 'desembarcou') {
      return 'Seu filho já chegou na escola';
    }
    return 'Seu filho já embarcou';
  }

  private isPermission42501Error(err: unknown): boolean {
    const code = (err as { code?: string })?.code ?? '';
    const message = ((err as { message?: string })?.message ?? '').toLowerCase();
    return (
      code === '42501' ||
      message.includes('42501') ||
      message.includes('sem permissão') ||
      message.includes('permission denied') ||
      message.includes('row-level security')
    );
  }

  openAbsenceModal(vinculo: Vinculo): void {
    const current = this.getPresenca(vinculo.crianca_id, vinculo.rota_id);
    if (this.isChildAlreadyBoarded(current)) {
      this.errorMsg.set('Seu filho já embarcou, então não é mais possível avisar falta');
      return;
    }
    this.absenceObsControl.setValue('');
    this.absenceModalVinculo.set(vinculo);
    if (vinculo.rotas?.motorista_id && !this.getDriverPhone(vinculo.rotas.motorista_id)) {
      void this.loadDriverPhones([vinculo.rotas.motorista_id]);
    }
  }

  closeAbsenceModal(): void {
    this.absenceModalVinculo.set(null);
    this.absenceObsControl.setValue('');
  }

  async confirmarFaltaComObservacao(): Promise<void> {
    const vinculo = this.absenceModalVinculo();
    if (!vinculo) return;

    const current = this.getPresenca(vinculo.crianca_id, vinculo.rota_id);
    if (this.isChildAlreadyBoarded(current)) {
      this.closeAbsenceModal();
      this.errorMsg.set('Seu filho já embarcou, então não é mais possível avisar falta');
      return;
    }

    const observacao = this.absenceObsControl.value.trim() || null;
    this.togglingAbsenceId.set(vinculo.crianca_id);
    this.errorMsg.set(null);

    try {
      const saved = await this.vanKids.upsertPresenca({
        crianca_id: vinculo.crianca_id,
        rota_id: vinculo.rota_id,
        data: this.todayIso,
        status: 'faltou',
        observacao,
      });

      this.presencasHoje.update((list) => {
        const idx = list.findIndex(
          (p) => p.crianca_id === vinculo.crianca_id && p.rota_id === vinculo.rota_id
        );
        if (idx >= 0) {
          const copy = [...list];
          copy[idx] = saved;
          return copy;
        }
        return [...list, saved];
      });

      this.closeAbsenceModal();
      this.showToast('Motorista avisado');
    } catch (err) {
      if (this.isPermission42501Error(err)) {
        this.closeAbsenceModal();
        this.errorMsg.set('Seu filho já embarcou, então não é mais possível avisar falta');
      } else {
        this.errorMsg.set(formatSupabaseError(err));
      }
    } finally {
      this.togglingAbsenceId.set(null);
    }
  }

  async marcarFalta(criancaId: string, rotaId: string, status: 'faltou' | 'vai'): Promise<void> {
    const current = this.getPresenca(criancaId, rotaId);
    if (this.isChildAlreadyBoarded(current)) {
      this.errorMsg.set('Seu filho já embarcou, então não é mais possível avisar falta');
      return;
    }

    this.togglingAbsenceId.set(criancaId);
    this.errorMsg.set(null);

    try {
      const saved = await this.vanKids.upsertPresenca({
        crianca_id: criancaId,
        rota_id: rotaId,
        data: this.todayIso,
        status,
      });

      this.presencasHoje.update((list) => {
        const idx = list.findIndex((p) => p.crianca_id === criancaId && p.rota_id === rotaId);
        if (idx >= 0) {
          const copy = [...list];
          copy[idx] = saved;
          return copy;
        }
        return [...list, saved];
      });

      this.showToast(
        status === 'faltou'
          ? 'Falta avisada para o motorista.'
          : 'Aviso de falta desfeito.'
      );
    } catch (err) {
      if (this.isPermission42501Error(err)) {
        this.errorMsg.set('Seu filho já embarcou, então não é mais possível avisar falta');
      } else {
        this.errorMsg.set(formatSupabaseError(err));
      }
    } finally {
      this.togglingAbsenceId.set(null);
    }
  }

  // ---------------- CRUD CRIANÇAS ----------------
  startEditCrianca(c: Crianca): void {
    this.editingCriancaId.set(c.id);
    this.editingCriancaEscolaNome.set(c.escolas?.nome || '');
    this.editingCriancaBairroNome.set(c.bairros?.nome || '');
    this.criancaForm.setValue({
      nome: c.nome,
      escola_id: c.escola_id || '',
      bairro_id: c.bairro_id || '',
      foto_url: c.foto_url || c.foto || '',
    });
  }

  cancelEditCrianca(): void {
    this.editingCriancaId.set(null);
    this.editingCriancaEscolaNome.set('');
    this.editingCriancaBairroNome.set('');
    this.criancaForm.reset({ nome: '', escola_id: '', bairro_id: '', foto_url: '' });
  }

  async saveCrianca(): Promise<void> {
    const userId = this.auth.perfil()?.id;
    if (!userId) return;

    const { nome, escola_id, bairro_id, foto_url } = this.criancaForm.getRawValue();
    if (!nome.trim()) {
      this.errorMsg.set('Informe o nome da criança.');
      return;
    }

    this.savingCrianca.set(true);
    this.errorMsg.set(null);

    try {
      const editId = this.editingCriancaId();
      if (editId) {
        const updated = await this.vanKids.updateCrianca(editId, userId, {
          nome,
          escola_id: escola_id || null,
          bairro_id: bairro_id || null,
          foto_url,
        });
        this.criancas.update((list) => list.map((c) => (c.id === editId ? updated : c)));
        this.showToast('Dados atualizados.');
      } else {
        const created = await this.vanKids.createCrianca({
          pai_id: userId,
          nome,
          escola_id: escola_id || null,
          bairro_id: bairro_id || null,
          foto_url,
        });
        this.criancas.update((list) => [created, ...list]);
        this.conviteForm.patchValue({ crianca_id: created.id });
        this.showToast('Filho cadastrado! Agora informe o código da rota.');
      }
      this.cancelEditCrianca();
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.savingCrianca.set(false);
    }
  }

  async removeCrianca(id: string): Promise<void> {
    const userId = this.auth.perfil()?.id;
    if (!userId) return;
    this.errorMsg.set(null);

    try {
      await this.vanKids.deleteCrianca(id, userId);
      this.criancas.update((list) => list.filter((c) => c.id !== id));
      this.vinculos.update((list) => list.filter((v) => v.crianca_id !== id));
      this.showToast('Cadastro removido.');
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    }
  }

  // ---------------- ENTRAR POR CONVITE (RPC) ----------------
  async buscarParadasConvite(): Promise<void> {
    const codigo = this.conviteForm.controls.codigo.value.trim();
    if (!codigo) {
      this.errorMsg.set('Digite o código de convite antes de buscar.');
      return;
    }

    this.searchingRota.set(true);
    this.errorMsg.set(null);
    this.previewRotaConvite.set(null);
    this.paradasConvite.set([]);

    try {
      const rota = await this.vanKids.buscarRotaPorCodigo(codigo);
      if (rota) {
        this.previewRotaConvite.set(rota);
        const paradas = lista(rota.paradas);
        this.paradasConvite.set(paradas);
        if (paradas.length > 0) {
          this.conviteForm.patchValue({ parada_id: paradas[0].id });
        }
      } else {
        this.showToast('Código pronto para envio.');
      }
    } finally {
      this.searchingRota.set(false);
    }
  }

  async entrarPorConvite(): Promise<void> {
    const { crianca_id, codigo, parada_id } = this.conviteForm.getRawValue();
    if (!crianca_id) {
      this.errorMsg.set('Selecione qual filho deseja vincular.');
      return;
    }
    if (!codigo.trim()) {
      this.errorMsg.set('Informe o código de convite da rota.');
      return;
    }

    const childEscolaId = this.criancas().find((c) => c.id === crianca_id)?.escola_id ?? null;
    const normalizedCode = codigo.trim().toUpperCase();

    this.joiningRoute.set(true);
    this.errorMsg.set(null);
    this.schoolMismatchWarning.set(null);

    try {
      await this.vanKids.entrarPorConvite({
        codigo: normalizedCode,
        criancaId: crianca_id,
        paradaId: parada_id || null,
      });

      this.conviteForm.patchValue({ codigo: '', parada_id: '' });
      this.previewRotaConvite.set(null);
      this.paradasConvite.set([]);
      await this.loadAll();

      // Compare child school with rota_escolas of the joined route (without blocking the request)
      const matchedVinculo = this.vinculos().find(
        (v) =>
          v.crianca_id === crianca_id &&
          v.rotas?.codigo_convite?.toUpperCase() === normalizedCode
      );
      const routeSchoolIds = this.getRouteSchoolIds(matchedVinculo?.rotas);

      if (childEscolaId && routeSchoolIds.length > 0 && !routeSchoolIds.includes(childEscolaId)) {
        this.schoolMismatchWarning.set(
          'A escola desta rota é diferente da escola do seu filho. Confirme com o motorista.'
        );
      }

      this.showToast('Solicitação enviada ao motorista!');
      this.activeTab.set('inicio');
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.joiningRoute.set(false);
    }
  }

  // ---------------- BUSCAR POR ESCOLA ("Não tenho o código") ----------------
  formatTurno(turno?: string | null): string {
    switch ((turno || '').toLowerCase()) {
      case 'manha':
        return 'Manhã';
      case 'tarde':
        return 'Tarde';
      case 'noite':
        return 'Noite';
      default:
        return turno || 'Turno';
    }
  }

  openSchoolSearchMode(): void {
    this.joinMode.set('busca');
    this.searchErrorMsg.set(null);
    this.hasSearchedBySchool.set(false);
    this.searchResults.set([]);

    const currentCriancaId =
      this.conviteForm.controls.crianca_id.value ||
      (this.criancas().length === 1 ? this.criancas()[0].id : this.criancas()[0]?.id || '');

    this.searchCriancaId.set(currentCriancaId);
    const child = this.criancas().find((c) => c.id === currentCriancaId);
    this.searchEscolaId.set(child?.escola_id || '');
    this.searchEscolaNome.set(child?.escolas?.nome || '');

    if (child?.escola_id) {
      void this.buscarRotasPorEscola();
    }
  }

  onSearchCriancaChange(event: Event): void {
    const target = event.target as HTMLSelectElement | null;
    const criancaId = target?.value ?? '';
    this.searchCriancaId.set(criancaId);
    this.searchErrorMsg.set(null);

    const child = this.criancas().find((c) => c.id === criancaId);
    if (child?.escola_id) {
      this.searchEscolaId.set(child.escola_id);
      this.searchEscolaNome.set(child.escolas?.nome || '');
      void this.buscarRotasPorEscola();
    }
  }

  onSearchEscolaChange(escolaId: string): void {
    this.searchEscolaId.set(escolaId);
    this.searchErrorMsg.set(null);
    this.hasSearchedBySchool.set(false);
    this.searchResults.set([]);
    if (escolaId) {
      void this.buscarRotasPorEscola();
    }
  }

  async buscarRotasPorEscola(): Promise<void> {
    const escolaId = this.searchEscolaId();
    if (!escolaId) {
      this.searchErrorMsg.set('Selecione uma escola para buscar motoristas.');
      return;
    }

    this.searchingBySchool.set(true);
    this.searchErrorMsg.set(null);
    this.hasSearchedBySchool.set(false);

    try {
      const results = await this.vanKids.buscarRotasPorEscola(escolaId);
      this.searchResults.set(results);
      this.hasSearchedBySchool.set(true);
    } catch (err) {
      const msg = (err as Error)?.message || 'Não foi possível buscar rotas para esta escola.';
      this.searchErrorMsg.set(msg);
      this.errorMsg.set(msg);
      this.searchResults.set([]);
    } finally {
      this.searchingBySchool.set(false);
    }
  }

  async solicitarVaga(rotaId: string): Promise<void> {
    const criancaId = this.searchCriancaId() || (this.criancas().length === 1 ? this.criancas()[0].id : '');
    if (!criancaId) {
      this.searchErrorMsg.set('Selecione qual filho deseja solicitar vaga.');
      return;
    }

    this.requestingVagaRotaId.set(rotaId);
    this.searchErrorMsg.set(null);
    this.errorMsg.set(null);

    try {
      await this.vanKids.solicitarVaga(rotaId, criancaId);
      this.joinMode.set('codigo');
      this.hasSearchedBySchool.set(false);
      this.searchResults.set([]);
      await this.loadAll();
      this.showToast('Pedido enviado! Aguarde a aprovação do motorista');
      this.activeTab.set('inicio');
    } catch (err) {
      const msg = (err as Error)?.message || 'Não foi possível solicitar vaga nesta rota.';
      this.searchErrorMsg.set(msg);
      this.errorMsg.set(msg);
    } finally {
      this.requestingVagaRotaId.set(null);
    }
  }

  async cancelarPedido(vinculoId: string): Promise<void> {
    this.cancelingVinculoId.set(vinculoId);
    this.errorMsg.set(null);

    try {
      await this.vanKids.cancelarPedidoVinculo(vinculoId);
      this.vinculos.update((list) => list.filter((v) => v.id !== vinculoId));
      this.showToast('Pedido cancelado.');
    } catch (err) {
      this.errorMsg.set((err as Error)?.message || 'Erro ao cancelar pedido.');
    } finally {
      this.cancelingVinculoId.set(null);
    }
  }
}
