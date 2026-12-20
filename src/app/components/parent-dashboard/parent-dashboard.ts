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
                      <div class="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          (click)="openChildOnMap(v.id)"
                          class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#3B82F6] hover:bg-blue-600 text-white font-bold text-sm flex items-center justify-center gap-2"
                        >
                          <mat-icon class="text-[19px]">map</mat-icon>
                          <span>Ver no mapa</span>
                        </button>

                        @if (presenca?.status === 'faltou') {
                          <button
                            type="button"
                            (click)="marcarFalta(v.crianca_id, v.rota_id, 'vai')"
                            [disabled]="togglingAbsenceId() === v.crianca_id"
                            class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#1E293B] dark:text-slate-100 font-bold text-sm flex items-center justify-center gap-1.5"
                          >
                            <mat-icon class="text-[18px]">undo</mat-icon>
                            <span>Cancelar falta</span>
                          </button>
                        } @else {
                          <button
                            type="button"
                            (click)="marcarFalta(v.crianca_id, v.rota_id, 'faltou')"
                            [disabled]="togglingAbsenceId() === v.crianca_id"
                            class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#FF6B6B]/15 hover:bg-[#FF6B6B]/25 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center gap-1.5"
                          >
                            <mat-icon class="text-[18px]">event_busy</mat-icon>
                            <span>Não vai hoje</span>
                          </button>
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

              <!-- Full-height Map Container -->
              <div class="relative">
                @if (trackedVinculo()?.rotas?.ativa) {
                  <app-map
                    [fullScreen]="true"
                    [vanPosition]="currentVanPos()"
                    [childParada]="trackedVinculo()?.paradas ?? null"
                    [school]="getPrimeiraEscolaDaRota(trackedVinculo()?.rotas)"
                  />
                } @else {
                  <div class="h-[calc(100vh-14.5rem)] min-h-[380px] rounded-[24px] border border-amber-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col items-center justify-center p-8 text-center space-y-4">
                    <app-van-mascot sizeClass="w-32 h-24 mx-auto" />
                    <div class="space-y-1 max-w-sm">
                      <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                        A van ainda não saiu
                      </h2>
                      <p class="text-sm text-slate-500 dark:text-slate-400">
                        O trajeto no mapa começa assim que o motorista tocar em Iniciar rota.
                      </p>
                    </div>
                  </div>
                }

                <!-- Floating "Meu filho não vai hoje" button -->
                @if (trackedVinculo(); as tv) {
                  @let presencaTv = getPresenca(tv.crianca_id, tv.rota_id);
                  <button
                    type="button"
                    (click)="marcarFalta(tv.crianca_id, tv.rota_id, presencaTv?.status === 'faltou' ? 'vai' : 'faltou')"
                    [disabled]="togglingAbsenceId() === tv.crianca_id"
                    class="btn-tactile absolute top-3 right-3 z-20 min-h-[48px] px-4 rounded-2xl shadow-lg font-bold text-xs sm:text-sm flex items-center gap-2"
                    [class.bg-[#FF6B6B]]="presencaTv?.status !== 'faltou'"
                    [class.text-white]="presencaTv?.status !== 'faltou'"
                    [class.bg-white]="presencaTv?.status === 'faltou'"
                    [class.text-[#1E293B]]="presencaTv?.status === 'faltou'"
                  >
                    <mat-icon class="text-[19px]">{{ presencaTv?.status === 'faltou' ? 'undo' : 'event_busy' }}</mat-icon>
                    <span>{{ presencaTv?.status === 'faltou' ? 'Cancelar falta' : 'Meu filho não vai hoje' }}</span>
                  </button>
                }

                <!-- Draggable Bottom Sheet with Trail Timeline -->
                @if (trackedVinculo(); as tv) {
                  @let presencaTv = getPresenca(tv.crianca_id, tv.rota_id);
                  @let stepIndex = getTimelineStepIndex(tv, presencaTv);

                  <div
                    class="relative z-30 -mt-12 bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/80 dark:border-slate-800 shadow-xl transition-all duration-200"
                    (touchstart)="onSheetTouchStart($event)"
                    (touchmove)="onSheetTouchMove($event)"
                    (touchend)="onSheetTouchEnd()"
                  >
                    <!-- Drag Handle -->
                    <button
                      type="button"
                      (click)="toggleSheet()"
                      class="w-full pt-3 pb-2 flex flex-col items-center gap-1 focus:outline-none"
                      aria-label="Expandir ou recolher linha do tempo"
                    >
                      <span class="w-12 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700"></span>
                    </button>

                    <div class="px-5 pb-5 space-y-4">
                      <div class="flex items-center justify-between gap-3">
                        <div class="min-w-0">
                          <h3 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50 truncate">
                            {{ tv.criancas?.nome }} · Trilha de hoje
                          </h3>
                          <p class="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {{ tv.rotas?.nome }}
                            @if (tv.criancas?.escolas?.nome || getPrimeiraEscolaDaRota(tv.rotas)?.nome) {
                              <span> · {{ tv.criancas?.escolas?.nome || getPrimeiraEscolaDaRota(tv.rotas)?.nome }}</span>
                            }
                          </p>
                          @if (tv.paradas?.nome) {
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              Parada: {{ tv.paradas?.nome }}
                              @if (tv.paradas?.bairros?.nome) {
                                <span> · Bairro {{ tv.paradas?.bairros?.nome }}</span>
                              }
                            </p>
                          }
                        </div>
                        <button
                          type="button"
                          (click)="toggleSheet()"
                          class="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl bg-amber-50 dark:bg-slate-800 text-[#1E293B] dark:text-slate-200"
                        >
                          <mat-icon>{{ sheetExpanded() ? 'expand_more' : 'expand_less' }}</mat-icon>
                        </button>
                      </div>

                      @if (presencaTv?.status === 'faltou') {
                        <div class="rounded-2xl bg-[#FF6B6B]/15 p-3.5 text-sm font-bold text-red-700 dark:text-red-300 flex items-center gap-2">
                          <mat-icon class="text-[20px] text-[#FF6B6B]">event_busy</mat-icon>
                          <span>Falta registrada para hoje.</span>
                        </div>
                      } @else {
                        <!-- Trail Timeline -->
                        <div class="relative flex items-start justify-between gap-1 pt-2">
                          <div class="absolute top-6 left-6 right-6 h-1 bg-slate-200 dark:bg-slate-800 rounded-full" aria-hidden="true"></div>
                          <div
                            class="absolute top-6 left-6 h-1 bg-[#22C55E] rounded-full transition-all duration-300"
                            [style.width.%]="stepIndex * 22"
                            aria-hidden="true"
                          ></div>

                          @for (step of timelineSteps; track step.key; let idx = $index) {
                            <div class="relative z-10 flex flex-col items-center text-center flex-1 gap-1.5">
                              <div
                                class="w-9 h-9 rounded-full flex items-center justify-center border-2 transition-colors"
                                [class.bg-[#22C55E]]="stepIndex >= idx"
                                [class.border-[#22C55E]]="stepIndex >= idx"
                                [class.text-white]="stepIndex >= idx"
                                [class.bg-white]="stepIndex < idx"
                                [class.dark:bg-slate-900]="stepIndex < idx"
                                [class.border-slate-200]="stepIndex < idx"
                                [class.dark:border-slate-700]="stepIndex < idx"
                                [class.text-slate-400]="stepIndex < idx"
                              >
                                <mat-icon class="text-[17px]">{{ step.icon }}</mat-icon>
                              </div>
                              <span
                                class="text-[11px] font-bold leading-tight"
                                [class.text-[#1E293B]]="stepIndex >= idx"
                                [class.dark:text-slate-100]="stepIndex >= idx"
                                [class.text-slate-400]="stepIndex < idx"
                              >
                                {{ step.label }}
                              </span>
                            </div>
                          }
                        </div>

                        @if (sheetExpanded()) {
                          <div class="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                            <div class="rounded-xl bg-[#FFFBEB] dark:bg-slate-800/70 p-3">
                              <div class="text-slate-400">Embarque</div>
                              <div class="font-bold mt-0.5">
                                {{ presencaTv?.embarcou_em ? formatTime(presencaTv?.embarcou_em) : 'Aguardando' }}
                              </div>
                            </div>
                            <div class="rounded-xl bg-[#FFFBEB] dark:bg-slate-800/70 p-3">
                              <div class="text-slate-400">Chegada na escola</div>
                              <div class="font-bold mt-0.5">
                                {{ presencaTv?.chegou_escola_em ? formatTime(presencaTv?.chegou_escola_em) : 'Aguardando' }}
                              </div>
                            </div>
                            <div class="rounded-xl bg-[#FFFBEB] dark:bg-slate-800/70 p-3">
                              <div class="text-slate-400">Desembarque</div>
                              <div class="font-bold mt-0.5">
                                {{ presencaTv?.desembarcou_em ? formatTime(presencaTv?.desembarcou_em) : 'Aguardando' }}
                              </div>
                            </div>
                          </div>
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
  private presencasChannel: RealtimeChannel | null = null;
  private rotasChannel: RealtimeChannel | null = null;
  private vinculosChannel: RealtimeChannel | null = null;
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
  }

  ngOnDestroy(): void {
    this.cleanupGpsChannel();
    this.vanKids.removeChannel(this.presencasChannel);
    this.presencasChannel = null;
    this.vanKids.removeChannel(this.rotasChannel);
    this.rotasChannel = null;
    this.vanKids.removeChannel(this.vinculosChannel);
    this.vinculosChannel = null;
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

      await this.syncMapSubscription();
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err, 'Erro ao carregar dados do responsável.'));
    } finally {
      this.loadingData.set(false);
    }
  }

  getEscolasDaRota(rota?: Rota | null): Escola[] {
    if (!rota) return [];
    return [...(rota.rota_escolas ?? [])]
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .map((re) => re.escolas)
      .filter((esc): esc is NonNullable<typeof esc> => Boolean(esc?.id && esc?.nome));
  }

  getPrimeiraEscolaDaRota(rota?: Rota | null): Escola | null {
    return this.getEscolasDaRota(rota)[0] ?? null;
  }

  private getRouteSchoolIds(rota?: Rota | null): string[] {
    if (!rota) return [];
    return [...(rota.rota_escolas ?? [])]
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
      });

      this.subscribePresencasRota(rotaId);
    }
  }

  private subscribePresencasRota(rotaId: string): void {
    if (this.presencasChannel) {
      this.vanKids.removeChannel(this.presencasChannel);
      this.presencasChannel = null;
    }

    this.presencasChannel = this.vanKids.subscribePresencas(
      'parent-presencas-' + rotaId,
      (presenca) => {
        const isMyChild = this.criancas().some((c) => c.id === presenca.crianca_id);
        if (isMyChild && presenca.data === this.todayIso) {
          if (presenca.status === 'chegou_escola') {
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
        }
      },
      rotaId
    );
  }

  private cleanupGpsChannel(): void {
    if (this.gpsChannel) {
      this.vanKids.removeChannel(this.gpsChannel);
      this.gpsChannel = null;
    }
    if (this.presencasChannel) {
      this.vanKids.removeChannel(this.presencasChannel);
      this.presencasChannel = null;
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
      await this.syncMapSubscription();
    } catch {
      // Ignore silent realtime refresh errors
    }
  }

  async marcarFalta(criancaId: string, rotaId: string, status: 'faltou' | 'vai'): Promise<void> {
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
          : 'Aviso de falta cancelado.'
      );
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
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
        this.paradasConvite.set(rota.paradas ?? []);
        if (rota.paradas && rota.paradas.length > 0) {
          this.conviteForm.patchValue({ parada_id: rota.paradas[0].id });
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
