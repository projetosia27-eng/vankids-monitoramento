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
import QRCode from 'qrcode';
import { AuthService } from './../../auth.service';
import { VanKidsService } from '../../vankids.service';
import {
  Escola,
  Parada,
  Posicao,
  Presenca,
  Rota,
  SentidoViagem,
  StatusPresenca,
  TipoServico,
  Vinculo,
} from '../../models/vankids.models';
import {
  calculateDistanceMeters,
  formatDistancePtBr,
  formatSupabaseError,
  formatTimeShort,
  formatTimeWithSeconds,
  getInitials,
  getTodayDisplayDate,
  getTodayIsoDate,
  parseLongeDoLocalMeters,
} from '../../utils/error-messages';
import {
  BATERIA_BAIXA,
  RAIO_AVISO_METROS,
  RAIO_EMBARQUE_ENDERECO_METROS,
  RAIO_CONFIRMAR_ESCOLA_METROS,
  APP_VERSION,
} from '../../constants/vankids.constants';
import {
  buildGoogleMapsUrl,
  buildWazeUrl,
  getEffectiveChildAddress,
  ResolvedChildAddress,
} from '../../utils/address-helpers';
import {
  playSoundAndVibrate,
  stopAlarmAndSpeech,
  triggerProximityAlarm,
  unlockAlarmAndSpeech,
} from '../../utils/sound';
import { lista } from '../../utils/leaflet-helpers';
import { DriverRouteMapComponent } from '../driver-route-map/driver-route-map';
import { VanMascotComponent } from '../van-mascot/van-mascot';
import { ConfettiComponent } from '../confetti/confetti';
import { SeletorDeBairroComponent } from '../seletor-de-bairro/seletor-de-bairro';
import { SeletorDeEscolasMultiploComponent } from '../seletor-de-escolas-multiplo/seletor-de-escolas-multiplo';
import { LocationPickerModalComponent } from '../location-picker-modal/location-picker-modal';

type DriverTab = 'inicio' | 'rota' | 'criancas' | 'perfil';

interface ActiveAlarmCard {
  key: string;
  kind: 'escola' | 'parada';
  title: string;
  subtitle: string;
  names: string[];
  escolaId?: string;
  escolaNome?: string;
  paradaId?: string;
  childIds: string[];
  actionLabel: string;
}

interface NextStopStep {
  done: boolean;
  kind: 'parada' | 'escola' | 'done';
  title: string;
  subtitle: string;
  distanceText: string | null;
  names: string[];
  childIds: string[];
  targetStatus: StatusPresenca;
  escolaId?: string;
  escolaNome?: string;
  actionLabel: string;
}

@Component({
  selector: 'app-driver-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatIconModule,
    DriverRouteMapComponent,
    VanMascotComponent,
    ConfettiComponent,
    SeletorDeBairroComponent,
    SeletorDeEscolasMultiploComponent,
    LocationPickerModalComponent,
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

      <!-- Sticky Test Mode Banner -->
      @if (selectedRoute()?.ativa && selectedRoute()?.modo_teste) {
        <div class="sticky top-14 z-30 rounded-[24px] bg-orange-500 text-white px-4 py-3 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-md">
          <mat-icon class="text-[20px] shrink-0">science</mat-icon>
          <span>MODO TESTE: a localização não está sendo verificada</span>
        </div>
      }

      <!-- Unmarked Locations Warning Banner -->
      @if (selectedRoute()?.ativa && unmarkedLocationsWarning() > 0) {
        <div class="rounded-[24px] bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-start gap-2.5 text-sm font-bold text-amber-900 dark:text-amber-200">
            <mat-icon class="text-[20px] shrink-0 mt-0.5 text-amber-600 dark:text-amber-400">location_off</mat-icon>
            <span>
              {{ unmarkedLocationsWarning() }} {{ unmarkedLocationsWarning() === 1 ? 'local sem marcação' : 'locais sem marcação' }}: a verificação de local não funciona para eles
            </span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              (click)="irParaMarcarLocais()"
              class="btn-tactile min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs whitespace-nowrap"
            >
              Marcar agora
            </button>
            <button
              type="button"
              (click)="unmarkedLocationsWarning.set(0)"
              class="p-1.5 text-amber-700 dark:text-amber-300 hover:opacity-80"
              aria-label="Fechar aviso"
            >
              <mat-icon class="text-[18px]">close</mat-icon>
            </button>
          </div>
        </div>
      }

      <!-- Low Battery Banner -->
      @if (lowBatteryAlert()) {
        <div class="rounded-[24px] bg-orange-500 text-white p-4 text-sm font-bold flex items-center gap-2.5 shadow-sm">
          <mat-icon class="text-[22px] shrink-0">battery_alert</mat-icon>
          <span>Bateria baixa: conecte o carregador</span>
        </div>
      }

      <!-- Realtime Absence Alert Banner -->
      @if (absenceAlert(); as abs) {
        <div class="rounded-[24px] bg-[#FF6B6B] text-white p-4 space-y-2.5 shadow-lg animate-view-enter">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-start gap-2.5 min-w-0">
              <mat-icon class="text-[22px] shrink-0 mt-0.5">warning</mat-icon>
              <div class="min-w-0">
                <div class="font-display font-extrabold text-base">{{ abs.nome }} não vai na {{ formatSentidoShort(activeSentido()).toLowerCase() }}</div>
                @if (abs.observacao) {
                  <p class="text-xs text-white/95 mt-0.5">Obs.: {{ abs.observacao }}</p>
                }
              </div>
            </div>
            <button type="button" (click)="absenceAlert.set(null)" class="p-1 text-white/90 hover:text-white">
              <mat-icon class="text-[18px]">close</mat-icon>
            </button>
          </div>
          @if (abs.telefone) {
            <a
              [href]="'tel:' + abs.telefone"
              class="btn-tactile w-full sm:w-auto inline-flex min-h-[44px] px-4 rounded-xl bg-white text-red-700 font-extrabold text-xs items-center justify-center gap-1.5"
            >
              <mat-icon class="text-[17px]">call</mat-icon>
              <span>Ligar para o responsável</span>
            </a>
          }
        </div>
      }

      <!-- Sticky School Arrival Confirmation Banner -->
      @if (nearbyConfirmSchool(); as nearSchool) {
        <div class="sticky top-16 z-30 rounded-[24px] bg-[#22C55E] text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
          <div class="flex items-center gap-2.5 font-display font-extrabold text-sm sm:text-base">
            <mat-icon class="text-[22px] shrink-0">school</mat-icon>
            <span>Chegou na escola {{ nearSchool.nome }}?</span>
          </div>
          <button
            type="button"
            [disabled]="confirmingSchoolId() === nearSchool.escola_id"
            (click)="confirmarChegadaEscolaEspecifica(nearSchool.escola_id, nearSchool.nome)"
            class="btn-tactile min-h-[44px] px-5 rounded-xl bg-white text-emerald-700 font-extrabold text-xs sm:text-sm shrink-0"
          >
            {{ confirmingSchoolId() === nearSchool.escola_id ? 'Confirmando...' : 'Confirmar' }}
          </button>
        </div>
      }

      <!-- Desktop 4-Tab Bar -->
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
            (click)="switchTab('rota')"
            class="btn-tactile min-h-[48px] px-4 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap"
            [class.bg-[#FFC83D]]="activeTab() === 'rota'"
            [class.text-[#1E293B]]="activeTab() === 'rota'"
            [class.text-slate-600]="activeTab() !== 'rota'"
            [class.dark:text-slate-300]="activeTab() !== 'rota'"
          >
            <mat-icon class="text-[19px]">route</mat-icon>
            <span>Rota e Cadastros</span>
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
            <mat-icon class="text-[19px]">groups</mat-icon>
            <span>Crianças ({{ pendingVinculos().length }})</span>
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
            <p class="text-sm font-semibold text-slate-500 dark:text-slate-400">Carregando rotas e chamada...</p>
          </div>
          <div class="h-40 rounded-[24px] bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
          <div class="grid grid-cols-3 gap-3">
            <div class="h-24 rounded-[24px] bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
            <div class="h-24 rounded-[24px] bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
            <div class="h-24 rounded-[24px] bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
          </div>
        </div>
      } @else {
        <!-- TAB 1: INÍCIO (BOTÃO INICIAR ROTA NO TOPO + CONTADORES + PROGRESSO + EMBARQUE) -->
        @if (activeTab() === 'inicio') {
          <section class="space-y-6 animate-view-enter">
            <!-- Top Route Hero + Big Start Route CTA -->
            <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-sm">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div class="flex items-center gap-3.5 min-w-0">
                  <div class="w-12 h-12 rounded-full bg-[#FFC83D] text-[#1E293B] font-display font-extrabold text-base flex items-center justify-center shrink-0">
                    {{ getInitials(auth.perfil()?.nome) }}
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Olá, {{ firstName() }} · {{ todayDisplay }}
                    </div>
                    <h1 class="font-display text-2xl font-extrabold text-[#1E293B] dark:text-slate-50 truncate">
                      Painel da rota
                    </h1>
                  </div>
                </div>

                <div class="w-full sm:w-72">
                  <label for="active-route-select" class="sr-only">Rota do dia</label>
                  <select
                    id="active-route-select"
                    [formControl]="selectedRouteControl"
                    (change)="onSelectRoute()"
                    class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/70 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-[#1E293B] dark:text-slate-100 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#FFC83D]"
                  >
                    <option value="">Selecione uma rota...</option>
                    @for (r of rotas(); track r.id) {
                      <option [value]="r.id">{{ r.nome }} ({{ formatTurno(r.turno) }})</option>
                    }
                  </select>
                </div>
              </div>

              @if (selectedRoute(); as rota) {
                <div class="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
                  <!-- Big Primary Action at Top -->
                  @if (!rota.ativa) {
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        (click)="iniciarViagem('ida')"
                        [disabled]="togglingRota()"
                        class="btn-tactile w-full min-h-[64px] px-4 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 disabled:opacity-60 text-[#1E293B] font-display font-extrabold text-base sm:text-lg flex items-center justify-center gap-2.5 shadow-md shadow-amber-500/20"
                      >
                        <mat-icon class="text-[26px]">wb_sunny</mat-icon>
                        <span>Iniciar IDA (casa → escola)</span>
                      </button>

                      <button
                        type="button"
                        (click)="iniciarViagem('volta')"
                        [disabled]="togglingRota()"
                        class="btn-tactile w-full min-h-[64px] px-4 rounded-2xl bg-[#3B82F6] hover:bg-blue-600 disabled:opacity-60 text-white font-display font-extrabold text-base sm:text-lg flex items-center justify-center gap-2.5 shadow-md shadow-blue-500/20"
                      >
                        <mat-icon class="text-[26px]">home</mat-icon>
                        <span>Iniciar VOLTA (escola → casa)</span>
                      </button>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div class="flex items-center gap-1.5 bg-amber-50 dark:bg-slate-800 p-1 rounded-xl border border-amber-200/70 dark:border-slate-700">
                        <button
                          type="button"
                          (click)="setPreviewSentido('ida')"
                          class="min-h-[36px] px-3 rounded-lg text-xs font-extrabold transition-colors"
                          [class.bg-[#FFC83D]]="previewSentido() === 'ida'"
                          [class.text-[#1E293B]]="previewSentido() === 'ida'"
                          [class.text-slate-600]="previewSentido() !== 'ida'"
                          [class.dark:text-slate-300]="previewSentido() !== 'ida'"
                        >
                          Ver lista de IDA
                        </button>
                        <button
                          type="button"
                          (click)="setPreviewSentido('volta')"
                          class="min-h-[36px] px-3 rounded-lg text-xs font-extrabold transition-colors"
                          [class.bg-[#3B82F6]]="previewSentido() === 'volta'"
                          [class.text-white]="previewSentido() === 'volta'"
                          [class.text-slate-600]="previewSentido() !== 'volta'"
                          [class.dark:text-slate-300]="previewSentido() !== 'volta'"
                        >
                          Ver lista de VOLTA
                        </button>
                      </div>
                      <span class="text-xs text-slate-500 dark:text-slate-400">
                        {{ formatRotaEscolasLabel(rota) }} · Código <strong class="font-mono text-[#1E293B] dark:text-slate-100">{{ rota.codigo_convite }}</strong>
                      </span>
                    </div>
                  } @else {
                    <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {{ formatRotaEscolasLabel(rota) }} · Código <strong class="font-mono text-[#1E293B] dark:text-slate-100">{{ rota.codigo_convite }}</strong>
                      </span>
                      <span class="font-bold" [class.text-[#22C55E]]="!gpsError() && !gpsInsertError() && !gpsPermissionDenied()" [class.text-[#FF6B6B]]="gpsError() || gpsInsertError() || gpsPermissionDenied()">
                        @if (gpsPermissionDenied()) {
                          Localização negada
                        } @else if (gpsError() || gpsInsertError()) {
                          Falha no GPS
                        } @else if (lastGpsText()) {
                          GPS ativo · {{ lastGpsText() }}
                        } @else {
                          Aguardando sinal do GPS...
                        }
                        @if (pendingGpsCount() > 0) {
                          <span class="text-amber-600 dark:text-amber-300"> ({{ pendingGpsCount() }} em fila offline)</span>
                        }
                      </span>
                    </div>
                  }
                </div>
              }
            </div>

            @if (selectedRoute(); as activeRota) {
              @if (activeRota.ativa) {
                <!-- MODO DIREÇÃO (ESCURO, ALTO CONTRASTE, BOTÕES GRANDES) -->
                <div class="bg-slate-950 text-white rounded-[24px] border border-slate-800 p-5 sm:p-6 space-y-5 shadow-lg">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                    <div class="space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <span
                          class="px-3 py-1 rounded-xl text-xs font-extrabold tracking-wide uppercase"
                          [class.bg-[#FFC83D]]="activeSentido() === 'ida'"
                          [class.text-slate-950]="activeSentido() === 'ida'"
                          [class.bg-[#3B82F6]]="activeSentido() === 'volta'"
                          [class.text-white]="activeSentido() === 'volta'"
                        >
                          {{ formatSentidoLabel(activeSentido()) }}
                        </span>
                        <span class="text-xs font-bold text-slate-400">Modo direção</span>
                      </div>
                      <p class="text-xs sm:text-sm font-semibold text-amber-300 flex items-center gap-1.5">
                        <mat-icon class="text-[18px] shrink-0">screen_lock_portrait</mat-icon>
                        <span>Mantenha este app aberto e a tela ligada para enviar a localização.</span>
                      </p>
                    </div>

                    <div class="flex flex-wrap items-center gap-2 shrink-0">
                      @if (!alarmsEnabled()) {
                        <button
                          type="button"
                          (click)="ativarAlarmes()"
                          class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center gap-1.5"
                        >
                          <mat-icon class="text-[20px]">volume_up</mat-icon>
                          <span>Ativar alarmes</span>
                        </button>
                      }
                      <button
                        type="button"
                        (click)="toggleMuteAlarms()"
                        class="btn-tactile min-h-[48px] px-4 rounded-2xl font-bold text-xs sm:text-sm flex items-center gap-1.5 border"
                        [class.bg-slate-800]="!alarmsMuted()"
                        [class.border-slate-700]="!alarmsMuted()"
                        [class.text-slate-200]="!alarmsMuted()"
                        [class.bg-red-900]="alarmsMuted()"
                        [class.border-red-700]="alarmsMuted()"
                        [class.text-white]="alarmsMuted()"
                      >
                        <mat-icon class="text-[20px]">{{ alarmsMuted() ? 'volume_off' : 'notifications_active' }}</mat-icon>
                        <span>{{ alarmsMuted() ? 'Alarmes silenciados' : 'Silenciar' }}</span>
                      </button>
                    </div>
                  </div>

                  @if (gpsPausedBanner(); as pausedMsg) {
                    <div class="rounded-2xl bg-orange-600 text-white p-4 text-sm font-bold flex items-start justify-between gap-3">
                      <div class="flex items-start gap-2.5">
                        <mat-icon class="text-[22px] shrink-0">gps_off</mat-icon>
                        <span>{{ pausedMsg }}</span>
                      </div>
                      <button type="button" (click)="gpsPausedBanner.set(null)" class="text-white/90 hover:text-white p-1">
                        <mat-icon class="text-[18px]">close</mat-icon>
                      </button>
                    </div>
                  }

                  <!-- Cartão de Alarme de Aproximação Ativo -->
                  @if (activeAlarmCard(); as alarm) {
                    <div class="rounded-2xl bg-amber-400 text-slate-950 p-5 space-y-4 border-2 border-white/80 shadow-xl">
                      <div class="flex items-start justify-between gap-3">
                        <div class="flex items-start gap-3">
                          <mat-icon class="text-[32px] shrink-0">notification_important</mat-icon>
                          <div class="space-y-1">
                            <div class="text-xs font-extrabold uppercase tracking-wider opacity-80">Alarme de aproximação</div>
                            <h2 class="font-display text-2xl font-extrabold leading-tight">{{ alarm.title }}</h2>
                            <p class="text-sm font-bold opacity-90">{{ alarm.subtitle }}</p>
                          </div>
                        </div>
                      </div>

                      @if (alarm.names.length > 0) {
                        <div class="flex flex-wrap gap-2">
                          @for (nm of alarm.names; track nm) {
                            <span class="px-3 py-1 rounded-xl bg-slate-950 text-white text-sm font-extrabold">{{ nm }}</span>
                          }
                        </div>
                      }

                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          [disabled]="bulkUpdating()"
                          (click)="confirmarAcaoAlarme()"
                          class="btn-tactile min-h-[64px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-display font-extrabold text-lg flex items-center justify-center gap-2 shadow-md"
                        >
                          <mat-icon class="text-[26px]">check_circle</mat-icon>
                          <span>{{ alarm.actionLabel }}</span>
                        </button>
                        <button
                          type="button"
                          (click)="silenciarAlarme()"
                          class="btn-tactile min-h-[64px] px-5 rounded-2xl bg-slate-950 hover:bg-slate-800 text-white font-display font-extrabold text-lg flex items-center justify-center gap-2"
                        >
                          <mat-icon class="text-[26px]">volume_off</mat-icon>
                          <span>Silenciar</span>
                        </button>
                      </div>
                    </div>
                  }

                  <!-- Cartão Próximo Passo -->
                  @let step = nextStopStep();
                  <div class="rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4">
                    <div class="flex items-start justify-between gap-3">
                      <div class="space-y-1 min-w-0">
                        <div class="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                          {{ step.done ? 'Situação da viagem' : 'Próximo passo' }}
                        </div>
                        <h2 class="font-display text-xl sm:text-2xl font-extrabold text-white leading-snug">
                          {{ step.title }}
                        </h2>
                        <p class="text-sm font-semibold text-slate-300">
                          {{ step.subtitle }}
                        </p>
                      </div>
                      @if (step.distanceText) {
                        <div class="px-3.5 py-2 rounded-2xl bg-slate-800 border border-slate-700 text-right shrink-0">
                          <div class="text-[10px] font-bold uppercase text-slate-400">Distância</div>
                          <div class="font-display text-lg font-extrabold text-[#FFC83D] tabular-nums">{{ step.distanceText }}</div>
                        </div>
                      }
                    </div>

                    @if (step.names.length > 0) {
                      <div class="flex flex-wrap gap-2">
                        @for (nm of step.names; track nm) {
                          <span class="px-3 py-1 rounded-xl bg-slate-800 text-slate-100 text-sm font-bold border border-slate-700">{{ nm }}</span>
                        }
                      </div>
                    }

                    @if (!step.done) {
                      <button
                        type="button"
                        [disabled]="bulkUpdating() || updatingChildId() !== null"
                        (click)="executarProximoPasso()"
                        class="btn-tactile w-full min-h-[64px] px-5 rounded-2xl font-display font-extrabold text-lg sm:text-xl flex items-center justify-center gap-2.5 shadow-md disabled:opacity-60"
                        [class.bg-[#22C55E]]="step.targetStatus === 'chegou_escola' || step.targetStatus === 'desembarcou'"
                        [class.text-slate-950]="step.targetStatus === 'chegou_escola' || step.targetStatus === 'desembarcou'"
                        [class.bg-[#FFC83D]]="step.targetStatus === 'embarcou'"
                        [class.text-slate-950]="step.targetStatus === 'embarcou'"
                      >
                        <mat-icon class="text-[28px]">{{ step.kind === 'escola' ? 'school' : (step.targetStatus === 'desembarcou' ? 'home' : 'how_to_reg') }}</mat-icon>
                        <span>{{ step.actionLabel }}</span>
                      </button>
                    }
                  </div>

                  <!-- Mapa da rota dentro do Modo direção -->
                  <app-driver-route-map
                    [rota]="activeRota"
                    [vanPosition]="driverCurrentPos()"
                    [vinculos]="approvedVinculosOrdered()"
                    [presencasHoje]="presencasHoje()"
                    [lastGpsText]="lastGpsText()"
                    [gpsError]="gpsError()"
                    [gpsInsertError]="gpsInsertError()"
                    [gpsPermissionState]="gpsPermissionState()"
                    [lastErrorCode]="lastErrorCode()"
                    [lastErrorMessage]="lastErrorMessage()"
                    [lastLat]="lastLat()"
                    [lastLng]="lastLng()"
                    [accuracyMeters]="accuracyMeters()"
                    [lastReadTime]="lastReadTime()"
                    [sentPositionsCount]="sentPositionsCount()"
                    [pendingGpsCount]="pendingGpsCount()"
                    [visibleKey]="activeTab()"
                    (requestActivateGps)="requestGpsActivation()"
                  />

                  <!-- Ações de emergência / finalizar viagem -->
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      (click)="openOcorrenciaModal()"
                      class="btn-tactile min-h-[64px] px-5 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-display font-extrabold text-base sm:text-lg flex items-center justify-center gap-2 shadow-md"
                    >
                      <mat-icon class="text-[24px]">report_problem</mat-icon>
                      <span>Ocorrência</span>
                    </button>

                    <button
                      type="button"
                      (click)="requestFinalizarRota()"
                      [disabled]="togglingRota()"
                      class="btn-tactile min-h-[64px] px-5 rounded-2xl bg-[#FF6B6B] hover:bg-red-500 disabled:opacity-60 text-white font-display font-extrabold text-base sm:text-lg flex items-center justify-center gap-2 shadow-md"
                    >
                      <mat-icon class="text-[24px]">stop</mat-icon>
                      <span>Finalizar viagem</span>
                    </button>
                  </div>
                </div>
              } @else {
                <app-driver-route-map
                  [rota]="activeRota"
                  [vanPosition]="driverCurrentPos()"
                  [vinculos]="approvedVinculosOrdered()"
                  [presencasHoje]="presencasHoje()"
                  [lastGpsText]="lastGpsText()"
                  [gpsError]="gpsError()"
                  [gpsInsertError]="gpsInsertError()"
                  [gpsPermissionState]="gpsPermissionState()"
                  [lastErrorCode]="lastErrorCode()"
                  [lastErrorMessage]="lastErrorMessage()"
                  [lastLat]="lastLat()"
                  [lastLng]="lastLng()"
                  [accuracyMeters]="accuracyMeters()"
                  [lastReadTime]="lastReadTime()"
                  [sentPositionsCount]="sentPositionsCount()"
                  [pendingGpsCount]="pendingGpsCount()"
                  [visibleKey]="activeTab()"
                  (requestActivateGps)="requestGpsActivation()"
                />
              }
            }

            @if (!selectedRoute()) {
              <!-- Mascot Empty State -->
              <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-8 sm:p-10 text-center space-y-4 shadow-sm">
                <app-van-mascot sizeClass="w-32 h-24 mx-auto" />
                <div class="space-y-1 max-w-md mx-auto">
                  <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                    {{ rotas().length === 0 ? 'Cadastre sua primeira rota' : 'Selecione uma rota acima' }}
                  </h2>
                  <p class="text-sm text-slate-500 dark:text-slate-400">
                    {{ rotas().length === 0
                      ? 'Cadastre uma rota com as escolas atendidas e as paradas para começar a chamada.'
                      : 'Escolha a rota do turno para iniciar o embarque das crianças.' }}
                  </p>
                </div>
                @if (rotas().length === 0) {
                  <button
                    type="button"
                    (click)="switchTab('rota')"
                    class="btn-tactile min-h-[50px] px-6 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 text-[#1E293B] font-extrabold text-sm inline-flex items-center gap-2 shadow-sm"
                  >
                    <mat-icon class="text-[20px]">add_road</mat-icon>
                    <span>Cadastrar primeira rota</span>
                  </button>
                }
              </div>
            } @else {
              <!-- Painel recolhível no Modo Direção para o restante da lista -->
              @if (selectedRoute()?.ativa) {
                <button
                  type="button"
                  (click)="drivingListExpanded.set(!drivingListExpanded())"
                  class="btn-tactile w-full min-h-[56px] px-5 rounded-[24px] bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-slate-800 flex items-center justify-between gap-3 text-left shadow-xs"
                >
                  <div class="flex items-center gap-2.5">
                    <mat-icon class="text-[22px] text-[#3B82F6]">groups</mat-icon>
                    <div>
                      <div class="font-display font-extrabold text-sm sm:text-base text-[#1E293B] dark:text-slate-50">
                        Lista completa de alunos ({{ formatSentidoShort(activeSentido()) }})
                      </div>
                      <div class="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {{ embarcadosCount() }}/{{ activeBoardingList().length }} confirmados · {{ faltasCount() }} faltas
                      </div>
                    </div>
                  </div>
                  <mat-icon class="text-[24px] text-slate-500">{{ drivingListExpanded() ? 'expand_less' : 'expand_more' }}</mat-icon>
                </button>
              }

              @if (!selectedRoute()?.ativa || drivingListExpanded()) {
                <!-- Colorful Stat Cards + Progress Bar -->
                <div class="space-y-3">
                  <div class="grid grid-cols-3 gap-3">
                    <div class="rounded-[24px] bg-[#3B82F6]/12 dark:bg-blue-500/15 border border-[#3B82F6]/25 p-4 text-center">
                      <div class="text-xs font-bold text-[#3B82F6] dark:text-blue-300">Previstos</div>
                      <div class="font-display text-2xl sm:text-3xl font-extrabold text-[#1E293B] dark:text-slate-50 tabular-nums mt-1">
                        {{ previstosCount() }}
                      </div>
                    </div>
                    <div class="rounded-[24px] bg-[#22C55E]/14 dark:bg-emerald-500/15 border border-[#22C55E]/30 p-4 text-center">
                      <div class="text-xs font-bold text-[#22C55E] dark:text-emerald-300">Embarcados</div>
                      <div class="font-display text-2xl sm:text-3xl font-extrabold text-[#1E293B] dark:text-slate-50 tabular-nums mt-1">
                        {{ embarcadosCount() }}
                      </div>
                    </div>
                    <div class="rounded-[24px] bg-[#FF6B6B]/14 dark:bg-red-500/15 border border-[#FF6B6B]/30 p-4 text-center">
                      <div class="text-xs font-bold text-[#FF6B6B] dark:text-red-300">Faltas</div>
                      <div class="font-display text-2xl sm:text-3xl font-extrabold text-[#1E293B] dark:text-slate-50 tabular-nums mt-1">
                        {{ faltasCount() }}
                      </div>
                    </div>
                  </div>

                  <!-- Route Progress Bar -->
                  <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-4 space-y-2 shadow-xs">
                    <div class="flex items-center justify-between text-xs font-bold">
                      <span class="text-slate-600 dark:text-slate-300">Progresso da viagem ({{ formatSentidoShort(activeSentido()) }})</span>
                      <span class="text-[#22C55E] tabular-nums">{{ routeProgressPercent() }}%</span>
                    </div>
                    <div class="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        class="h-full rounded-full bg-[#22C55E] transition-all duration-300"
                        [style.width.%]="routeProgressPercent()"
                      ></div>
                    </div>
                  </div>

                  @if (selectedRoute()?.ativa) {
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        [disabled]="bulkUpdating()"
                        (click)="marcarTodosEmbarcaram()"
                        class="btn-tactile min-h-[50px] px-4 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 disabled:opacity-60 text-[#1E293B] font-extrabold text-sm flex items-center justify-center gap-2"
                      >
                        <mat-icon class="text-[20px]">group_add</mat-icon>
                        <span>Todos embarcaram</span>
                      </button>

                      @if (activeSentido() === 'ida') {
                        <button
                          type="button"
                          [disabled]="bulkUpdating()"
                          (click)="marcarTodosEntreguesNaEscola()"
                          class="btn-tactile min-h-[50px] px-4 rounded-2xl bg-[#22C55E] hover:bg-green-600 disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2"
                        >
                          <mat-icon class="text-[20px]">school</mat-icon>
                          <span>Todos chegaram na escola</span>
                        </button>
                      } @else {
                        <button
                          type="button"
                          [disabled]="bulkUpdating()"
                          (click)="marcarTodosEntreguesEmCasa()"
                          class="btn-tactile min-h-[50px] px-4 rounded-2xl bg-[#22C55E] hover:bg-green-600 disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2"
                        >
                          <mat-icon class="text-[20px]">home</mat-icon>
                          <span>Todos entregues em casa</span>
                        </button>
                      }
                    </div>
                  }
                </div>

                <!-- Boarding List -->
                <div class="space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                      Crianças na rota · {{ formatSentidoShort(activeSentido()) }}
                    </h2>
                    @if (activeSentido() === 'volta') {
                      <span class="text-xs font-bold text-[#3B82F6]">Ordem inversa das paradas</span>
                    }
                  </div>

                  @if (approvedVinculosOrdered().length === 0) {
                    <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-8 text-center space-y-3 shadow-sm">
                      <app-van-mascot sizeClass="w-28 h-20 mx-auto" />
                      <h3 class="font-display font-bold text-lg text-[#1E293B] dark:text-slate-100">
                        Nenhuma criança prevista para {{ formatSentidoShort(activeSentido()).toLowerCase() }}
                      </h3>
                      <p class="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                        Compartilhe o código <strong class="font-mono text-[#1E293B] dark:text-slate-100">{{ selectedRoute()?.codigo_convite }}</strong> com os pais ou ajuste o tipo de serviço na aba Crianças.
                      </p>
                    </div>
                  } @else {
                    <div class="space-y-5">
                      @for (group of groupedBoardingSections(); track group.key) {
                        <div class="space-y-2.5">
                          <div class="flex items-center justify-between gap-2 px-1">
                            <div class="flex items-center gap-2 min-w-0">
                              <mat-icon class="text-[18px] text-[#3B82F6] shrink-0">school</mat-icon>
                              <h3 class="font-display text-base font-extrabold text-[#1E293B] dark:text-slate-100 truncate">
                                {{ group.nome }}
                              </h3>
                            </div>
                            <span class="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              {{ group.ativos.length + group.faltas.length }} {{ (group.ativos.length + group.faltas.length) === 1 ? 'aluno' : 'alunos' }}
                            </span>
                          </div>

                          <div class="space-y-2.5">
                            @for (v of group.ativos; track v.id) {
                              @let status = getStatusForChild(v.crianca_id);
                              @let childAddr = getChildAddress(v);
                              @let boardingCheck = getBoardingProximityCheck(v);
                              @let canNav = canNavigateToChild(v, childAddr);

                              <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-4 flex flex-col gap-3 shadow-xs">
                                <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                  <div class="flex items-start gap-3.5 min-w-0">
                                    @if (v.criancas?.foto_url || v.criancas?.foto) {
                                      <img
                                        [src]="v.criancas?.foto_url || v.criancas?.foto"
                                        [alt]="v.criancas?.nome || 'Criança'"
                                        class="w-13 h-13 rounded-full object-cover border-2 border-[#FFC83D] shrink-0"
                                        referrerpolicy="no-referrer"
                                      />
                                    } @else {
                                      <div class="w-13 h-13 rounded-full bg-[#FFC83D] text-[#1E293B] font-display font-extrabold text-base flex items-center justify-center shrink-0">
                                        {{ getInitials(v.criancas?.nome) }}
                                      </div>
                                    }

                                    <div class="min-w-0 space-y-0.5">
                                      <div class="flex flex-wrap items-center gap-1.5">
                                        <span class="font-display font-bold text-base text-[#1E293B] dark:text-slate-50 truncate">
                                          {{ v.criancas?.nome || 'Criança' }}
                                        </span>
                                        @if (v.servico === 'so_ida' || v.servico === 'so_volta') {
                                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                            {{ formatServicoLabel(v.servico) }}
                                          </span>
                                        }
                                        @if (activeSentido() === 'volta' && childAddr.isVoltaOverride) {
                                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                                            Endereço de volta
                                          </span>
                                        }
                                        @let valBadge = getValidationBadgeLabel(v.crianca_id);
                                        @if (valBadge === 'fora do local') {
                                          <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                                            fora do local
                                          </span>
                                        } @else if (valBadge === 'sem verificação') {
                                          <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                            sem verificação
                                          </span>
                                        }
                                      </div>
                                      <div class="text-xs text-slate-500 dark:text-slate-400 truncate">
                                        {{ v.paradas ? v.paradas.ordem + '. ' + v.paradas.nome : 'Parada não definida' }}
                                        @if (v.paradas?.bairros?.nome) {
                                          <span> · {{ v.paradas?.bairros?.nome }}</span>
                                        }
                                      </div>
                                      @if (childAddr.hasAddress) {
                                        <div class="text-xs text-[#1E293B] dark:text-slate-200 flex items-start gap-1 pt-0.5">
                                          <mat-icon class="text-[15px] text-[#3B82F6] shrink-0 mt-0.5">
                                            {{ childAddr.isVoltaOverride ? 'keyboard_return' : 'home' }}
                                          </mat-icon>
                                          <span class="break-words leading-snug">
                                            {{ childAddr.formattedLine || 'Ponto residencial marcado no mapa' }}
                                          </span>
                                        </div>
                                      } @else if (v.criancas?.bairros?.nome) {
                                        <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                          Bairro de casa: {{ v.criancas?.bairros?.nome }}
                                        </div>
                                      }
                                    </div>
                                  </div>

                                  @if (canNav) {
                                    <button
                                      type="button"
                                      (click)="openNavigateModal(v, childAddr)"
                                      class="btn-tactile self-start min-h-[42px] px-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-[#3B82F6]/30 text-[#3B82F6] dark:text-blue-300 font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                                    >
                                      <mat-icon class="text-[17px]">navigation</mat-icon>
                                      <span>Navegar</span>
                                    </button>
                                  }
                                </div>

                                @if (!boardingCheck.allowed && status !== 'embarcou' && status !== 'chegou_escola' && status !== 'desembarcou') {
                                  <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200">
                                    <div class="flex items-center gap-1.5 min-w-0">
                                      <mat-icon class="text-[16px] shrink-0">location_off</mat-icon>
                                      <span class="font-semibold">
                                        Você está longe do endereço do aluno
                                        @if (boardingCheck.distanceText) {
                                          <span class="font-bold"> ({{ boardingCheck.distanceText }})</span>
                                        }
                                      </span>
                                    </div>
                                    @if (boardingCheck.reason === 'sem_gps') {
                                      <button
                                        type="button"
                                        (click)="refreshDriverGps()"
                                        [disabled]="refreshingGps()"
                                        class="text-[11px] font-extrabold text-[#3B82F6] hover:underline shrink-0 disabled:opacity-50"
                                      >
                                        {{ refreshingGps() ? 'Buscando GPS...' : 'Atualizar GPS' }}
                                      </button>
                                    }
                                  </div>
                                }

                                <!-- Big Boarding / Arrival or Dropoff Buttons -->
                                <div class="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    (click)="registrarPresenca(v.crianca_id, 'embarcou')"
                                    [disabled]="updatingChildId() === v.crianca_id || (!boardingCheck.allowed && status !== 'embarcou')"
                                    class="btn-tactile min-h-[48px] px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                                    [class.bg-[#22C55E]]="status === 'embarcou'"
                                    [class.text-white]="status === 'embarcou'"
                                    [class.bg-[#FFC83D]]="status === 'vai' && boardingCheck.allowed"
                                    [class.text-[#1E293B]]="status === 'vai' && boardingCheck.allowed"
                                    [class.bg-slate-200]="status === 'vai' && !boardingCheck.allowed"
                                    [class.dark:bg-slate-800]="(status !== 'embarcou' && status !== 'vai') || !boardingCheck.allowed"
                                    [class.text-slate-500]="status === 'vai' && !boardingCheck.allowed"
                                    [class.bg-slate-100]="status !== 'embarcou' && status !== 'vai'"
                                    [class.text-slate-600]="status !== 'embarcou' && status !== 'vai'"
                                  >
                                    <mat-icon class="text-[18px]">login</mat-icon>
                                    <span>{{ status === 'embarcou' ? 'Embarcado' : 'Embarcou' }}</span>
                                  </button>

                                  @if (activeSentido() === 'ida') {
                                    <button
                                      type="button"
                                      (click)="registrarPresenca(v.crianca_id, 'chegou_escola')"
                                      [disabled]="updatingChildId() === v.crianca_id"
                                      class="btn-tactile min-h-[48px] px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap"
                                      [class.bg-[#3B82F6]]="status === 'chegou_escola' || status === 'desembarcou'"
                                      [class.text-white]="status === 'chegou_escola' || status === 'desembarcou'"
                                      [class.bg-slate-100]="status !== 'chegou_escola' && status !== 'desembarcou'"
                                      [class.dark:bg-slate-800]="status !== 'chegou_escola' && status !== 'desembarcou'"
                                      [class.text-slate-700]="status !== 'chegou_escola' && status !== 'desembarcou'"
                                      [class.dark:text-slate-200]="status !== 'chegou_escola' && status !== 'desembarcou'"
                                    >
                                      <mat-icon class="text-[18px]">school</mat-icon>
                                      <span>{{ status === 'chegou_escola' || status === 'desembarcou' ? 'Na escola' : 'Chegou na escola' }}</span>
                                    </button>
                                  } @else {
                                    <button
                                      type="button"
                                      (click)="registrarPresenca(v.crianca_id, 'desembarcou')"
                                      [disabled]="updatingChildId() === v.crianca_id"
                                      class="btn-tactile min-h-[48px] px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap"
                                      [class.bg-[#3B82F6]]="status === 'desembarcou'"
                                      [class.text-white]="status === 'desembarcou'"
                                      [class.bg-slate-100]="status !== 'desembarcou'"
                                      [class.dark:bg-slate-800]="status !== 'desembarcou'"
                                      [class.text-slate-700]="status !== 'desembarcou'"
                                      [class.dark:text-slate-200]="status !== 'desembarcou'"
                                    >
                                      <mat-icon class="text-[18px]">home</mat-icon>
                                      <span>{{ status === 'desembarcou' ? 'Em casa' : 'Entregue em casa' }}</span>
                                    </button>
                                  }
                                </div>
                              </div>
                            }

                            @for (v of group.faltas; track v.id) {
                              <div class="bg-white/70 dark:bg-slate-900/50 rounded-[24px] border border-[#FF6B6B]/30 p-4 flex items-center justify-between gap-3 opacity-80">
                                <div class="flex items-center gap-3 min-w-0">
                                  <div class="w-11 h-11 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-500 font-bold text-xs flex items-center justify-center shrink-0">
                                    {{ getInitials(v.criancas?.nome) }}
                                  </div>
                                  <div class="min-w-0">
                                    <div class="font-bold text-sm text-slate-600 dark:text-slate-300 line-through truncate">
                                      {{ v.criancas?.nome || 'Criança' }}
                                    </div>
                                    <div class="text-xs text-slate-500 dark:text-slate-400 truncate">
                                      {{ v.paradas?.nome || 'Sem parada' }}
                                      @if (v.paradas?.bairros?.nome) {
                                        <span> · {{ v.paradas?.bairros?.nome }}</span>
                                      }
                                    </div>
                                    @if (v.criancas?.bairros?.nome) {
                                      <div class="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                        Bairro de casa: {{ v.criancas?.bairros?.nome }}
                                      </div>
                                    }
                                  </div>
                                </div>

                                <span class="px-3 py-1.5 rounded-xl bg-[#FF6B6B] text-white text-xs font-extrabold whitespace-nowrap">
                                  Faltou ({{ formatSentidoShort(activeSentido()) }})
                                </span>
                              </div>
                            }
                          </div>
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            }
          </section>
        }

        <!-- TAB 2: ROTA (MAPA DO MOTORISTA + ESCOLAS, ROTAS, PARADAS CRUD & QR CODE) -->
        @if (activeTab() === 'rota') {
          <section class="space-y-6 animate-view-enter">
            @if (selectedRoute(); as rota) {
              <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-5 space-y-4 shadow-sm">
                <div class="flex items-center justify-between gap-3">
                  <div>
                    <h2 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">
                      Mapa da rota ativa
                    </h2>
                    <p class="text-xs text-slate-500 dark:text-slate-400">{{ rota.nome }}</p>
                  </div>
                  <button
                    type="button"
                    (click)="openQrModal(rota)"
                    class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#FFC83D] text-[#1E293B] font-bold text-xs flex items-center gap-1.5"
                  >
                    <mat-icon class="text-[18px]">qr_code_2</mat-icon>
                    <span>QR Code</span>
                  </button>
                </div>

                <app-driver-route-map
                  [rota]="rota"
                  [vanPosition]="driverCurrentPos()"
                  [vinculos]="vinculosRota()"
                  [presencasHoje]="presencasHoje()"
                  [lastGpsText]="lastGpsText()"
                  [gpsError]="gpsError()"
                  [gpsInsertError]="gpsInsertError()"
                  [gpsPermissionState]="gpsPermissionState()"
                  [lastErrorCode]="lastErrorCode()"
                  [lastErrorMessage]="lastErrorMessage()"
                  [lastLat]="lastLat()"
                  [lastLng]="lastLng()"
                  [accuracyMeters]="accuracyMeters()"
                  [lastReadTime]="lastReadTime()"
                  [sentPositionsCount]="sentPositionsCount()"
                  [pendingGpsCount]="pendingGpsCount()"
                  [visibleKey]="activeTab()"
                  (requestActivateGps)="requestGpsActivation()"
                />
              </div>
            }

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <!-- ROTAS CRUD (with multi-school ordered selection) -->
              <div class="lg:col-span-2 bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-6 space-y-5 shadow-sm">
                <div class="flex items-center justify-between">
                  <h2 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">
                    Rotas e códigos
                  </h2>
                  @if (editingRotaId()) {
                    <button type="button" (click)="cancelEditRota()" class="text-xs font-bold text-[#3B82F6] hover:underline">
                      Cancelar
                    </button>
                  }
                </div>

                <form [formGroup]="rotaForm" (ngSubmit)="saveRota()" class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label for="rota-nome" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Nome da rota</label>
                      <input id="rota-nome" type="text" formControlName="nome" placeholder="Ex.: Rota Centro" class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100" />
                    </div>
                    <div>
                      <label for="rota-turno" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Turno</label>
                      <select id="rota-turno" formControlName="turno" class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100">
                        <option value="manha">Manhã</option>
                        <option value="tarde">Tarde</option>
                        <option value="noite">Noite</option>
                      </select>
                    </div>
                  </div>

                  @if (loadingEditRotaEscolas()) {
                    <div class="h-36 rounded-2xl bg-amber-100/60 dark:bg-slate-800 animate-pulse"></div>
                  } @else {
                    <app-seletor-de-escolas-multiplo
                      inputId="rota-escolas-search"
                      label="Escolas atendidas (selecione pelo menos 1)"
                      [selectedIds]="selectedRotaEscolaIds()"
                      (selectedIdsChange)="selectedRotaEscolaIds.set($event)"
                    />
                  }

                  <button type="submit" [disabled]="savingRota()" class="btn-tactile w-full min-h-[48px] rounded-2xl bg-[#3B82F6] hover:bg-blue-600 disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2">
                    <mat-icon class="text-[19px]">{{ editingRotaId() ? 'save' : 'add_road' }}</mat-icon>
                    <span>{{ editingRotaId() ? 'Salvar rota' : 'Criar rota e gerar código' }}</span>
                  </button>
                </form>

                @if (rotas().length === 0) {
                  <p class="text-sm text-slate-500 dark:text-slate-400 text-center py-4">Nenhuma rota cadastrada.</p>
                } @else {
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    @for (r of rotas(); track r.id) {
                      @let escolasDaRota = getRotaEscolasOrdered(r);
                      <div class="rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800/50 border border-amber-200/60 dark:border-slate-800 p-4 space-y-2.5">
                        <div class="flex items-start justify-between gap-2">
                          <div class="min-w-0 space-y-1.5">
                            <div class="font-bold text-sm text-[#1E293B] dark:text-slate-100 truncate">{{ r.nome }} · {{ formatTurno(r.turno) }}</div>
                            @if (escolasDaRota.length === 0) {
                              <div class="text-xs text-slate-500 dark:text-slate-400">Nenhuma escola vinculada</div>
                            } @else {
                              <div class="space-y-1.5">
                                @for (esc of escolasDaRota; track esc.id; let idx = $index) {
                                  <div class="flex flex-wrap items-center gap-1.5">
                                    <span
                                      class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold"
                                      [class]="getTipoBadgeClass(esc.tipo)"
                                    >
                                      <span class="tabular-nums opacity-75">{{ idx + 1 }}.</span>
                                      <span>{{ esc.nome }}</span>
                                    </span>
                                    <span
                                      class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                                      [class.bg-emerald-100]="esc.hasLocation"
                                      [class.text-emerald-800]="esc.hasLocation"
                                      [class.dark:bg-emerald-950/60]="esc.hasLocation"
                                      [class.dark:text-emerald-300]="esc.hasLocation"
                                      [class.bg-amber-100]="!esc.hasLocation"
                                      [class.text-amber-800]="!esc.hasLocation"
                                      [class.dark:bg-amber-950/60]="!esc.hasLocation"
                                      [class.dark:text-amber-300]="!esc.hasLocation"
                                    >
                                      {{ esc.hasLocation ? 'Local marcado' : 'Marcar local' }}
                                    </span>
                                    <button
                                      type="button"
                                      (click)="usarPosicaoAtualEscola(r.id, esc.id)"
                                      class="text-[10px] font-bold text-[#3B82F6] hover:underline inline-flex items-center gap-0.5"
                                    >
                                      <mat-icon class="text-[12px]">my_location</mat-icon>
                                      <span>Posição atual</span>
                                    </button>
                                    <button
                                      type="button"
                                      (click)="openMapPickerForEscola(r.id, esc)"
                                      class="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5"
                                    >
                                      <mat-icon class="text-[12px]">map</mat-icon>
                                      <span>Marcar no mapa</span>
                                    </button>
                                  </div>
                                }
                              </div>
                            }
                          </div>
                          <div class="flex items-center gap-1 shrink-0">
                            <button type="button" (click)="openQrModal(r)" class="btn-tactile min-h-[48px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1">
                              <mat-icon class="text-[16px]">qr_code_2</mat-icon>
                              <span>QR</span>
                            </button>
                            <button type="button" (click)="startEditRota(r)" class="btn-tactile min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-slate-500">
                              <mat-icon class="text-[18px]">edit</mat-icon>
                            </button>
                            <button type="button" (click)="removeRota(r.id)" class="btn-tactile min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[#FF6B6B]">
                              <mat-icon class="text-[18px]">delete</mat-icon>
                            </button>
                          </div>
                        </div>

                        <div class="pt-3 border-t border-amber-200/50 dark:border-slate-700 space-y-2.5">
                          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span>Código: <strong class="font-mono text-sm">{{ r.codigo_convite }}</strong></span>
                            <div class="flex items-center gap-2">
                              <button
                                type="button"
                                (click)="copyCode(r.codigo_convite)"
                                class="btn-tactile min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 font-bold text-[#3B82F6] hover:bg-blue-50 dark:hover:bg-slate-700 flex items-center gap-1"
                              >
                                <mat-icon class="text-[15px]">content_copy</mat-icon>
                                <span>Copiar código</span>
                              </button>
                              <button
                                type="button"
                                (click)="shareInvite(r)"
                                class="btn-tactile min-h-[38px] px-3 rounded-xl bg-[#22C55E]/15 hover:bg-[#22C55E]/25 font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1"
                              >
                                <mat-icon class="text-[15px]">share</mat-icon>
                                <span>Compartilhar convite</span>
                              </button>
                            </div>
                          </div>

                          <div class="rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-amber-200/50 dark:border-slate-700/70 p-3 flex items-start justify-between gap-3">
                            <div class="space-y-0.5 min-w-0">
                              <div class="text-xs font-bold text-[#1E293B] dark:text-slate-100">
                                Aparecer na busca dos pais
                              </div>
                              <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                Quando ligado, pais que perderam o código podem encontrar sua rota pela escola e pedir vaga. Você aprova cada pedido.
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              [attr.aria-checked]="Boolean(r.visivel_na_busca)"
                              [attr.aria-label]="'Aparecer na busca dos pais para ' + r.nome"
                              [disabled]="togglingVisibilityRotaId() === r.id"
                              (click)="toggleVisivelNaBusca(r)"
                              class="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/40 disabled:opacity-60 mt-0.5"
                              [class.bg-[#22C55E]]="r.visivel_na_busca"
                              [class.bg-slate-300]="!r.visivel_na_busca"
                              [class.dark:bg-slate-600]="!r.visivel_na_busca"
                            >
                              <span
                                class="inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform"
                                [class.translate-x-6]="r.visivel_na_busca"
                                [class.translate-x-1]="!r.visivel_na_busca"
                              ></span>
                            </button>
                          </div>

                          <div class="rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-amber-200/50 dark:border-slate-700/70 p-3 flex items-start justify-between gap-3">
                            <div class="space-y-0.5 min-w-0">
                              <div class="text-xs font-bold text-[#1E293B] dark:text-slate-100">
                                Modo teste (sem verificação de local)
                              </div>
                              <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                Use só para testes. Desligue antes de usar com alunos reais.
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              [attr.aria-checked]="Boolean(r.modo_teste)"
                              [attr.aria-label]="'Modo teste para ' + r.nome"
                              [disabled]="togglingModoTesteRotaId() === r.id"
                              (click)="toggleModoTeste(r)"
                              class="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-orange-400/50 disabled:opacity-60 mt-0.5"
                              [class.bg-orange-500]="r.modo_teste"
                              [class.bg-slate-300]="!r.modo_teste"
                              [class.dark:bg-slate-600]="!r.modo_teste"
                            >
                              <span
                                class="inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform"
                                [class.translate-x-6]="r.modo_teste"
                                [class.translate-x-1]="!r.modo_teste"
                              ></span>
                            </button>
                          </div>
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>

              <!-- PARADAS CRUD -->
              <div class="lg:col-span-2 bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-6 space-y-5 shadow-sm">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">Pontos de parada</h2>
                    <p class="text-xs text-slate-500 dark:text-slate-400">Defina a ordem e as coordenadas opcionais para aviso de 500 m.</p>
                  </div>
                  <div class="w-full sm:w-64">
                    <label for="paradas-rota-select" class="sr-only">Rota das paradas</label>
                    <select id="paradas-rota-select" [formControl]="paradaRotaFilterControl" (change)="onSelectParadaRota()" class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm font-bold text-[#1E293B] dark:text-slate-100">
                      <option value="">Escolha a rota...</option>
                      @for (r of rotas(); track r.id) {
                        <option [value]="r.id">{{ r.nome }}</option>
                      }
                    </select>
                  </div>
                </div>

                @if (paradaRotaFilterControl.value) {
                  <form [formGroup]="paradaForm" (ngSubmit)="saveParada()" class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                    <div class="sm:col-span-5">
                      <label for="parada-nome" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Nome da parada</label>
                      <input id="parada-nome" type="text" formControlName="nome" placeholder="Ex.: Praça da Matriz" class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100" />
                    </div>
                    <div class="sm:col-span-5">
                      <app-seletor-de-bairro
                        inputId="parada-bairro"
                        label="Bairro (opcional)"
                        placeholder="Buscar bairro em Caieiras..."
                        [value]="paradaForm.controls.bairro_id.value"
                        [displayFallback]="editingParadaBairroNome()"
                        (valueChange)="onParadaBairroChange($event)"
                      />
                    </div>
                    <div class="sm:col-span-2">
                      <label for="parada-ordem" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Ordem</label>
                      <input id="parada-ordem" type="number" min="1" formControlName="ordem" class="w-full min-h-[48px] px-3 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm tabular-nums text-[#1E293B] dark:text-slate-100" />
                    </div>
                    <div class="sm:col-span-5">
                      <label for="parada-lat" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Latitude (opcional)</label>
                      <input id="parada-lat" type="number" step="any" formControlName="lat" placeholder="-23.36" class="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm tabular-nums text-[#1E293B] dark:text-slate-100" />
                    </div>
                    <div class="sm:col-span-5">
                      <label for="parada-lng" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">Longitude (opcional)</label>
                      <input id="parada-lng" type="number" step="any" formControlName="lng" placeholder="-46.74" class="w-full min-h-[48px] px-3.5 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm tabular-nums text-[#1E293B] dark:text-slate-100" />
                    </div>
                    <div class="sm:col-span-2 sm:pt-5">
                      <button type="button" (click)="captureCurrentLocationForStop()" class="btn-tactile min-h-[48px] w-full flex items-center justify-center gap-1 rounded-2xl bg-blue-50 dark:bg-slate-800 text-[#3B82F6] text-xs font-bold" title="Usar GPS atual">
                        <mat-icon class="text-[20px]">my_location</mat-icon>
                        <span class="hidden sm:inline">GPS</span>
                      </button>
                    </div>

                    <div class="sm:col-span-12 flex items-center justify-end gap-2">
                      @if (editingParadaId()) {
                        <button type="button" (click)="cancelEditParada()" class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-bold">Cancelar</button>
                      }
                      <button type="submit" [disabled]="savingParada()" class="btn-tactile min-h-[48px] px-5 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 text-[#1E293B] font-extrabold text-sm flex items-center gap-2">
                        <mat-icon class="text-[19px]">{{ editingParadaId() ? 'save' : 'add_location_alt' }}</mat-icon>
                        <span>{{ editingParadaId() ? 'Salvar parada' : 'Adicionar parada' }}</span>
                      </button>
                    </div>
                  </form>

                  @if (paradasDaRotaSelecionada().length === 0) {
                    <p class="text-sm text-slate-500 dark:text-slate-400 text-center py-4">Nenhuma parada cadastrada para esta rota.</p>
                  } @else {
                    <div class="divide-y divide-slate-100 dark:divide-slate-800">
                      @for (p of paradasDaRotaSelecionada(); track p.id) {
                        <div class="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div class="flex items-center gap-3 min-w-0">
                            <span class="w-8 h-8 rounded-full bg-[#FFC83D] text-[#1E293B] font-extrabold text-xs flex items-center justify-center tabular-nums shrink-0">{{ p.ordem }}</span>
                            <div class="min-w-0 space-y-0.5">
                              <div class="flex flex-wrap items-center gap-1.5">
                                <span class="font-bold text-sm text-[#1E293B] dark:text-slate-100 truncate">{{ p.nome }}</span>
                                <span
                                  class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                                  [class.bg-emerald-100]="p.lat !== null && p.lat !== undefined && p.lng !== null && p.lng !== undefined"
                                  [class.text-emerald-800]="p.lat !== null && p.lat !== undefined && p.lng !== null && p.lng !== undefined"
                                  [class.bg-amber-100]="p.lat === null || p.lat === undefined || p.lng === null || p.lng === undefined"
                                  [class.text-amber-800]="p.lat === null || p.lat === undefined || p.lng === null || p.lng === undefined"
                                >
                                  {{ p.lat !== null && p.lat !== undefined && p.lng !== null && p.lng !== undefined ? 'Local marcado' : 'Marcar local' }}
                                </span>
                              </div>
                              @if (p.bairros?.nome) {
                                <div class="text-xs text-slate-500 dark:text-slate-400 truncate">Bairro: {{ p.bairros?.nome }}</div>
                              }
                              <div class="flex flex-wrap items-center gap-3 text-[11px] pt-0.5">
                                <button type="button" (click)="usarPosicaoAtualParadaExistente(p)" class="font-bold text-[#3B82F6] hover:underline inline-flex items-center gap-0.5">
                                  <mat-icon class="text-[13px]">my_location</mat-icon>
                                  <span>Usar minha posição atual</span>
                                </button>
                                <button type="button" (click)="openMapPickerForParada(p)" class="font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5">
                                  <mat-icon class="text-[13px]">map</mat-icon>
                                  <span>Marcar no mapa</span>
                                </button>
                              </div>
                            </div>
                          </div>
                          <div class="flex items-center gap-1 shrink-0 self-end sm:self-center">
                            <button type="button" (click)="startEditParada(p)" class="btn-tactile min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl text-slate-500">
                              <mat-icon class="text-[18px]">edit</mat-icon>
                            </button>
                            <button type="button" (click)="removeParada(p.id)" class="btn-tactile min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl text-[#FF6B6B]">
                              <mat-icon class="text-[18px]">delete</mat-icon>
                            </button>
                          </div>
                        </div>
                      }
                    </div>
                  }
                }
              </div>
            </div>
          </section>
        }

        <!-- TAB 3: CRIANÇAS (VÍNCULOS PENDENTES + HISTÓRICO) -->
        @if (activeTab() === 'criancas') {
          <section class="space-y-6 animate-view-enter">
            <div class="space-y-4">
              <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                Solicitações de vínculo
              </h2>

              @if (pendingVinculos().length === 0) {
                <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-8 text-center space-y-3 shadow-sm">
                  <app-van-mascot sizeClass="w-28 h-20 mx-auto" />
                  <p class="font-display font-bold text-base text-[#1E293B] dark:text-slate-100">
                    Nenhuma solicitação pendente
                  </p>
                  <p class="text-sm text-slate-500 dark:text-slate-400">
                    Novos pedidos de pais usando o código da rota aparecem aqui.
                  </p>
                </div>
              } @else {
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                  @for (v of pendingVinculos(); track v.id) {
                    @let routeStops = getParadasForRoute(v.rota_id);
                    <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-5 space-y-4 shadow-sm">
                      <div class="flex items-start gap-3.5">
                        <div class="w-12 h-12 rounded-full bg-[#FFC83D] text-[#1E293B] font-extrabold text-sm flex items-center justify-center shrink-0">
                          {{ getInitials(v.criancas?.nome) }}
                        </div>
                        <div class="min-w-0 flex-1 space-y-1">
                          <div class="flex flex-wrap items-center gap-2">
                            <h3 class="font-display font-bold text-base text-[#1E293B] dark:text-slate-50 truncate">{{ v.criancas?.nome }}</h3>
                            @if (v.origem === 'busca') {
                              <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#3B82F6]/15 text-[#3B82F6] dark:text-blue-300">
                                Pedido pela busca
                              </span>
                            } @else {
                              <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FFC83D]/30 text-[#1E293B] dark:text-amber-200">
                                Pelo código
                              </span>
                            }
                          </div>
                          <p class="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {{ v.rotas?.nome }} · {{ v.paradas?.nome || 'Parada a definir' }}
                            @if (v.paradas?.bairros?.nome) {
                              <span> ({{ v.paradas?.bairros?.nome }})</span>
                            }
                          </p>
                          @if (v.criancas?.escolas?.nome || v.criancas?.bairros?.nome) {
                            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              @if (v.criancas?.escolas?.nome) {
                                <span>{{ v.criancas?.escolas?.nome }}</span>
                              }
                              @if (v.criancas?.escolas?.nome && v.criancas?.bairros?.nome) {
                                <span> · </span>
                              }
                              @if (v.criancas?.bairros?.nome) {
                                <span>Bairro: {{ v.criancas?.bairros?.nome }}</span>
                              }
                            </p>
                          }
                        </div>
                      </div>

                      <div>
                        <label [for]="'pending-parada-' + v.id" class="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                          Parada do aluno ao aprovar
                        </label>
                        <select
                          [id]="'pending-parada-' + v.id"
                          [value]="getSelectedPendingParada(v)"
                          (change)="onPendingParadaChange(v.id, $event)"
                          class="w-full min-h-[48px] px-3 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
                        >
                          <option value="">Sem parada definida</option>
                          @for (p of routeStops; track p.id) {
                            <option [value]="p.id">
                              {{ p.ordem }}. {{ p.nome }}@if (p.bairros?.nome) { — {{ p.bairros?.nome }} }
                            </option>
                          }
                        </select>
                      </div>

                      <div class="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          [disabled]="respondingVinculoId() === v.id"
                          (click)="responderVinculo(v, 'aprovado')"
                          class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#22C55E] hover:bg-green-600 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-1.5"
                        >
                          <mat-icon class="text-[18px]">check</mat-icon>
                          <span>Aprovar</span>
                        </button>
                        <button
                          type="button"
                          [disabled]="respondingVinculoId() === v.id"
                          (click)="responderVinculo(v, 'recusado')"
                          class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#FF6B6B]/15 hover:bg-[#FF6B6B]/25 disabled:opacity-60 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center gap-1.5"
                        >
                          <mat-icon class="text-[18px]">close</mat-icon>
                          <span>Recusar</span>
                        </button>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>

            <!-- Alunos aprovados (editar tipo de serviço: ida_e_volta / so_ida / so_volta) -->
            @if (approvedVinculosAll().length > 0) {
              <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-6 space-y-4 shadow-sm">
                <div>
                  <h3 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">
                    Alunos aprovados · Serviço
                  </h3>
                  <p class="text-xs text-slate-500 dark:text-slate-400">
                    Defina se cada aluno usa Ida e volta, Só ida ou Só volta.
                  </p>
                </div>

                <div class="divide-y divide-slate-100 dark:divide-slate-800">
                  @for (v of approvedVinculosAll(); track v.id) {
                    <div class="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div class="min-w-0">
                        <div class="font-bold text-sm text-[#1E293B] dark:text-slate-100 truncate">
                          {{ v.criancas?.nome || 'Criança' }}
                        </div>
                        <div class="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {{ v.criancas?.escolas?.nome || 'Sem escola' }} · {{ v.paradas?.nome || 'Sem parada' }}
                        </div>
                      </div>

                      <div class="shrink-0">
                        <label [for]="'servico-vinculo-' + v.id" class="sr-only">Tipo de serviço</label>
                        <select
                          [id]="'servico-vinculo-' + v.id"
                          [value]="v.servico || 'ida_e_volta'"
                          [disabled]="updatingServicoId() === v.id"
                          (change)="onVinculoServicoChange(v, $event)"
                          class="min-h-[44px] px-3 rounded-xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-xs font-bold text-[#1E293B] dark:text-slate-100"
                        >
                          <option value="ida_e_volta">Ida e volta</option>
                          <option value="so_ida">Só ida</option>
                          <option value="so_volta">Só volta</option>
                        </select>
                      </div>
                    </div>
                  }
                </div>
              </div>
            }

            <!-- Attendance History -->
            <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-6 space-y-5 shadow-sm">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">Histórico de presença</h3>
                  <p class="text-xs text-slate-500 dark:text-slate-400">Consulte por rota, data ou nome da criança.</p>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  <label for="hist-rota" class="sr-only">Rota</label>
                  <select id="hist-rota" [formControl]="historyRotaControl" (change)="loadHistorico()" class="min-h-[48px] px-3 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm">
                    <option value="">Rota</option>
                    @for (r of rotas(); track r.id) {
                      <option [value]="r.id">{{ r.nome }}</option>
                    }
                  </select>
                  <label for="hist-data" class="sr-only">Data</label>
                  <input id="hist-data" type="date" [formControl]="historyDateControl" (change)="loadHistorico()" class="min-h-[48px] px-3 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm tabular-nums" />
                  <label for="hist-crianca" class="sr-only">Buscar criança</label>
                  <input id="hist-crianca" type="text" [formControl]="historySearchControl" placeholder="Buscar nome..." class="min-h-[48px] px-3 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm" />
                </div>
              </div>

              @if (loadingHistory()) {
                <div class="space-y-2.5">
                  <div class="h-14 rounded-2xl bg-amber-100/60 dark:bg-slate-800 animate-pulse"></div>
                  <div class="h-14 rounded-2xl bg-amber-100/60 dark:bg-slate-800 animate-pulse"></div>
                </div>
              } @else if (filteredHistorico().length === 0) {
                <p class="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">Nenhum registro encontrado.</p>
              } @else {
                <div class="divide-y divide-slate-100 dark:divide-slate-800">
                  @for (h of filteredHistorico(); track h.id || (h.crianca_id + h.data + (h.sentido || 'ida'))) {
                    <div class="py-3.5 flex items-center justify-between gap-4 text-sm">
                      <div class="min-w-0">
                        <div class="flex items-center gap-2">
                          <span class="font-bold text-[#1E293B] dark:text-slate-100 truncate">{{ h.criancas?.nome || 'Criança' }}</span>
                          <span
                            class="px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0"
                            [class.bg-amber-100]="(h.sentido || 'ida') === 'ida'"
                            [class.text-amber-800]="(h.sentido || 'ida') === 'ida'"
                            [class.dark:bg-amber-950/60]="(h.sentido || 'ida') === 'ida'"
                            [class.dark:text-amber-300]="(h.sentido || 'ida') === 'ida'"
                            [class.bg-blue-100]="h.sentido === 'volta'"
                            [class.text-blue-800]="h.sentido === 'volta'"
                            [class.dark:bg-blue-950/60]="h.sentido === 'volta'"
                            [class.dark:text-blue-300]="h.sentido === 'volta'"
                          >
                            {{ formatSentidoShort(h.sentido || 'ida') }}
                          </span>
                        </div>
                        <div class="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {{ formatIsoDate(h.data) }}
                          @if (h.embarcou_em) { · Embarque {{ formatTime(h.embarcou_em) }} }
                          @if (h.chegou_escola_em) { · Escola {{ formatTime(h.chegou_escola_em) }} }
                          @if (h.desembarcou_em) { · {{ h.sentido === 'volta' ? 'Em casa' : 'Desembarque' }} {{ formatTime(h.desembarcou_em) }} }
                        </div>
                      </div>
                      <span
                        class="text-xs font-extrabold whitespace-nowrap"
                        [class.text-[#22C55E]]="h.status === 'embarcou' || h.status === 'chegou_escola'"
                        [class.text-[#3B82F6]]="h.status === 'desembarcou'"
                        [class.text-[#FF6B6B]]="h.status === 'faltou'"
                        [class.text-slate-500]="h.status === 'vai'"
                      >
                        {{ formatStatusLabel(h.status, h.sentido || 'ida') }}
                      </span>
                    </div>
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
                <div class="w-16 h-16 rounded-full bg-[#FFC83D] text-[#1E293B] font-display font-extrabold text-xl flex items-center justify-center shrink-0">
                  {{ getInitials(auth.perfil()?.nome) }}
                </div>
                <div class="min-w-0">
                  <h2 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50 truncate">
                    {{ auth.perfil()?.nome }}
                  </h2>
                  <p class="text-sm text-slate-500 dark:text-slate-400 truncate">{{ auth.authUser()?.email }}</p>
                  <span class="text-xs font-bold text-[#3B82F6]">Motorista escolar</span>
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
                  <div class="font-bold text-sm text-[#1E293B] dark:text-slate-100">Transmissão GPS</div>
                  <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Ao iniciar uma rota, sua localização é enviada automaticamente a cada 5 segundos e a tela permanece ativa para facilitar a condução.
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

      <!-- QR Code Modal -->
      @if (qrModalRota(); as qrRota) {
        <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 max-w-sm w-full p-6 space-y-5 text-center shadow-xl animate-view-enter">
            <div class="flex items-center justify-between">
              <h3 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">Convite da rota</h3>
              <button type="button" (click)="qrModalRota.set(null)" class="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl text-slate-500">
                <mat-icon>close</mat-icon>
              </button>
            </div>

            <div>
              <div class="font-bold text-[#1E293B] dark:text-slate-100">{{ qrRota.nome }}</div>
              <div class="text-xs text-slate-500 dark:text-slate-400">{{ formatRotaEscolasLabel(qrRota) }}</div>
            </div>

            @if (qrCodeDataUrl()) {
              <div class="inline-block p-3 bg-white rounded-2xl border border-slate-200">
                <img [src]="qrCodeDataUrl()" [alt]="'QR Code ' + qrRota.codigo_convite" class="w-48 h-48 mx-auto" referrerpolicy="no-referrer" />
              </div>
            }

            <div class="space-y-2.5">
              <div class="bg-[#FFFBEB] dark:bg-slate-800 rounded-2xl p-3 flex items-center justify-between">
                <span class="font-mono font-extrabold text-xl tracking-widest text-[#1E293B] dark:text-slate-50 pl-2">
                  {{ qrRota.codigo_convite }}
                </span>
                <button type="button" (click)="copyCode(qrRota.codigo_convite)" class="btn-tactile min-h-[48px] px-4 rounded-xl bg-[#FFC83D] text-[#1E293B] font-extrabold text-xs flex items-center gap-1.5">
                  <mat-icon class="text-[16px]">content_copy</mat-icon>
                  <span>Copiar código</span>
                </button>
              </div>
              <button type="button" (click)="shareInvite(qrRota)" class="btn-tactile w-full min-h-[48px] px-4 rounded-2xl bg-[#22C55E] hover:bg-green-600 text-white font-extrabold text-sm flex items-center justify-center gap-2">
                <mat-icon class="text-[18px]">share</mat-icon>
                <span>Compartilhar convite</span>
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Incident ("Ocorrência") Modal -->
      @if (showOcorrenciaModal()) {
        <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-red-200 dark:border-red-900/60 max-w-md w-full p-6 space-y-4 shadow-xl animate-view-enter">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2 text-red-600 dark:text-red-400">
                <mat-icon class="text-[22px]">report_problem</mat-icon>
                <h3 class="font-display text-lg font-extrabold">Enviar ocorrência aos pais</h3>
              </div>
              <button type="button" (click)="closeOcorrenciaModal()" class="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-slate-500">
                <mat-icon>close</mat-icon>
              </button>
            </div>

            <div class="grid grid-cols-1 gap-2.5">
              <button type="button" [disabled]="sendingOcorrencia()" (click)="enviarOcorrenciaRapida('quebrou', 'A van quebrou no trajeto. Estamos providenciando solução.')" class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2">
                <mat-icon class="text-[18px]">build</mat-icon>
                <span>Van quebrou</span>
              </button>
              <button type="button" [disabled]="sendingOcorrencia()" (click)="enviarOcorrenciaRapida('atraso', 'A van está com um pequeno atraso. Pedimos desculpas.')" class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2">
                <mat-icon class="text-[18px]">schedule</mat-icon>
                <span>Atraso</span>
              </button>
              <button type="button" [disabled]="sendingOcorrencia()" (click)="enviarOcorrenciaRapida('transito', 'Trânsito intenso no trajeto. A chegada pode demorar um pouco mais.')" class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2">
                <mat-icon class="text-[18px]">traffic</mat-icon>
                <span>Trânsito</span>
              </button>
            </div>

            <div class="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <label for="ocorrencia-outro" class="block text-xs font-bold text-slate-600 dark:text-slate-400">
                Outro (até 200 caracteres)
              </label>
              <textarea
                id="ocorrencia-outro"
                rows="3"
                maxlength="200"
                [formControl]="ocorrenciaOutroControl"
                placeholder="Descreva o ocorrido..."
                class="w-full p-3 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
              ></textarea>
              <div class="flex items-center justify-between text-[11px] text-slate-500">
                <span>{{ ocorrenciaOutroControl.value.length }}/200</span>
                <button
                  type="button"
                  [disabled]="sendingOcorrencia() || !ocorrenciaOutroControl.value.trim()"
                  (click)="enviarOcorrenciaOutro()"
                  class="btn-tactile min-h-[44px] px-4 rounded-xl bg-[#1E293B] dark:bg-slate-700 hover:opacity-90 disabled:opacity-50 text-white font-bold text-xs"
                >
                  {{ sendingOcorrencia() ? 'Enviando...' : 'Enviar aviso' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Finish Route Safety Modal -->
      @if (showFinishGuardModal()) {
        <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 max-w-md w-full p-6 space-y-4 shadow-xl animate-view-enter">
            <div class="flex items-center gap-2.5 text-amber-600 dark:text-[#FFC83D]">
              <mat-icon class="text-[24px]">warning_amber</mat-icon>
              <h3 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">
                Estes alunos ainda não foram confirmados
              </h3>
            </div>

            <div class="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800/50 px-3">
              @for (v of unconfirmedStudents(); track v.id) {
                <div class="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <span class="font-bold text-[#1E293B] dark:text-slate-100 truncate">{{ v.criancas?.nome || 'Criança' }}</span>
                  <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {{ formatStatusLabel(getStatusForChild(v.crianca_id)) }}
                  </span>
                </div>
              }
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="showFinishGuardModal.set(false)"
                class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#1E293B] dark:text-slate-100 font-bold text-sm"
              >
                Voltar
              </button>
              <button
                type="button"
                [disabled]="togglingRota()"
                (click)="marcarTodosEntreguesEFinalizar()"
                class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#22C55E] hover:bg-green-600 disabled:opacity-60 text-white font-extrabold text-sm"
              >
                {{ activeSentido() === 'volta' ? 'Marcar todos como entregues em casa' : 'Marcar todos como na escola' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Batch Confirmation Modal ("Confirmar todos?") -->
      @if (confirmBatchModal(); as batch) {
        <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 max-w-sm w-full p-6 space-y-4 shadow-xl animate-view-enter">
            <div class="flex items-center gap-2.5 text-[#1E293B] dark:text-slate-50">
              <mat-icon class="text-[24px] text-[#FFC83D]">checklist</mat-icon>
              <h3 class="font-display text-lg font-extrabold">{{ batch.title }}</h3>
            </div>
            <p class="text-sm text-slate-600 dark:text-slate-300">
              {{ batch.subtitle }}
            </p>
            <div class="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                (click)="confirmBatchModal.set(null)"
                class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#1E293B] dark:text-slate-100 font-bold text-sm"
              >
                Cancelar
              </button>
              <button
                type="button"
                [disabled]="bulkUpdating()"
                (click)="executarConfirmacaoEmLote()"
                class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#22C55E] hover:bg-green-600 disabled:opacity-60 text-white font-extrabold text-sm"
              >
                {{ bulkUpdating() ? 'Confirmando...' : 'Confirmar todos' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Far From Location Manual Override Modal -->
      @if (farFromLocationModal(); as far) {
        <div class="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 max-w-md w-full p-6 space-y-4 shadow-xl animate-view-enter">
            <div class="flex items-start gap-3">
              <mat-icon class="text-[26px] text-orange-500 shrink-0 mt-0.5">wrong_location</mat-icon>
              <div class="space-y-1">
                <h3 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">
                  Distância do local
                </h3>
                <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  A van está a <strong class="text-[#1E293B] dark:text-white">{{ far.distanceText }}</strong> do local de <strong class="text-[#1E293B] dark:text-white">{{ far.targetName }}</strong>. Confirmar mesmo assim?
                </p>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                [disabled]="confirmingManualFar()"
                (click)="cancelarLongeDoLocal()"
                class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#1E293B] dark:text-slate-100 font-bold text-sm"
              >
                Cancelar
              </button>
              <button
                type="button"
                [disabled]="confirmingManualFar()"
                (click)="confirmarLongeDoLocal()"
                class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-extrabold text-sm"
              >
                {{ confirmingManualFar() ? 'Confirmando...' : 'Confirmar mesmo assim' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Leaflet Map Location Picker Modal -->
      @if (mapPickerTarget(); as target) {
        <app-location-picker-modal
          [title]="target.title"
          [initialLat]="target.lat"
          [initialLng]="target.lng"
          (locationPicked)="onLocationPicked($event)"
          (cancelled)="mapPickerTarget.set(null)"
        />
      }

      <!-- Navigation Chooser Modal (Google Maps / Waze — external links, no paid API) -->
      @if (navigateTarget(); as nav) {
        <div class="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 max-w-sm w-full p-5 space-y-4 shadow-xl animate-view-enter">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <h3 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50 truncate">
                  Navegar até {{ nav.studentName }}
                </h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 break-words mt-0.5">
                  {{ nav.addressLabel }}
                </p>
              </div>
              <button
                type="button"
                (click)="navigateTarget.set(null)"
                class="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label="Fechar"
              >
                <mat-icon>close</mat-icon>
              </button>
            </div>

            <div class="grid grid-cols-1 gap-2.5">
              <a
                [href]="nav.googleMapsUrl"
                target="_blank"
                rel="noopener noreferrer"
                (click)="navigateTarget.set(null)"
                class="btn-tactile min-h-[50px] px-4 rounded-2xl bg-[#3B82F6] hover:bg-blue-600 text-white font-extrabold text-sm flex items-center justify-center gap-2"
              >
                <mat-icon class="text-[20px]">map</mat-icon>
                <span>Abrir no Google Maps</span>
              </a>
              <a
                [href]="nav.wazeUrl"
                target="_blank"
                rel="noopener noreferrer"
                (click)="navigateTarget.set(null)"
                class="btn-tactile min-h-[50px] px-4 rounded-2xl bg-[#06B6D4] hover:bg-cyan-600 text-white font-extrabold text-sm flex items-center justify-center gap-2"
              >
                <mat-icon class="text-[20px]">navigation</mat-icon>
                <span>Abrir no Waze</span>
              </a>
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
          (click)="switchTab('rota')"
          class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold"
          [class.text-[#1E293B]]="activeTab() === 'rota'"
          [class.dark:text-[#FFC83D]]="activeTab() === 'rota'"
          [class.text-slate-400]="activeTab() !== 'rota'"
        >
          <mat-icon class="text-[22px]" [class.text-[#3B82F6]]="activeTab() === 'rota'">route</mat-icon>
          <span>Rota</span>
        </button>
        <button
          type="button"
          (click)="switchTab('criancas')"
          class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold"
          [class.text-[#1E293B]]="activeTab() === 'criancas'"
          [class.dark:text-[#FFC83D]]="activeTab() === 'criancas'"
          [class.text-slate-400]="activeTab() !== 'criancas'"
        >
          <mat-icon class="text-[22px]" [class.text-[#22C55E]]="activeTab() === 'criancas'">groups</mat-icon>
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
export class DriverDashboardComponent implements OnInit, OnDestroy {
  public auth = inject(AuthService);
  private vanKids = inject(VanKidsService);
  private platformId = inject(PLATFORM_ID);

  public todayIso = getTodayIsoDate();
  public todayDisplay = getTodayDisplayDate();

  public activeTab = signal<DriverTab>('inicio');
  public loadingData = signal<boolean>(true);
  public APP_VERSION = APP_VERSION;
  public errorMsg = signal<string | null>(null);
  public toastMsg = signal<string | null>(null);
  public showConfetti = signal<boolean>(false);
  public gpsError = signal<string | null>(null);
  public gpsInsertError = signal<string | null>(null);
  public gpsPermissionState = signal<string>('prompt');
  public gpsPermissionDenied = computed(() => this.gpsPermissionState() === 'denied');
  public lastErrorCode = signal<number | null>(null);
  public lastErrorMessage = signal<string | null>(null);
  public lastLat = signal<number | null>(null);
  public lastLng = signal<number | null>(null);
  public accuracyMeters = signal<number | null>(null);
  public lastReadTime = signal<string | null>(null);
  public sentPositionsCount = signal<number>(0);
  public lastGpsText = signal<string | null>(null);
  public driverCurrentPos = signal<Posicao | null>(null);

  public selectedRotaEscolaIds = signal<string[]>([]);
  public loadingEditRotaEscolas = signal<boolean>(false);
  public editingParadaBairroNome = signal<string>('');

  public rotas = signal<Rota[]>([]);
  public vinculosRota = signal<Vinculo[]>([]);
  public pendingVinculos = signal<Vinculo[]>([]);
  public presencasHoje = signal<Presenca[]>([]);
  public historicoPresencas = signal<Presenca[]>([]);
  public paradasDaRotaSelecionada = signal<Parada[]>([]);

  public selectedRouteId = signal<string>('');
  public selectedRoute = computed(() =>
    this.rotas().find((r) => r.id === this.selectedRouteId()) ?? null
  );
  public previewSentido = signal<SentidoViagem>('ida');
  public activeSentido = computed<SentidoViagem>(
    () => this.selectedRoute()?.sentido_ativo ?? this.previewSentido()
  );

  public alarmsEnabled = signal<boolean>(false);
  public alarmsMuted = signal<boolean>(false);
  public drivingListExpanded = signal<boolean>(false);
  public gpsPausedBanner = signal<string | null>(null);
  public updatingServicoId = signal<string | null>(null);
  public activeAlarmCard = signal<ActiveAlarmCard | null>(null);

  public firstName = computed(() => {
    const nome = this.auth.perfil()?.nome?.trim() || 'Motorista';
    return nome.split(/\s+/)[0];
  });

  public togglingRota = signal<boolean>(false);
  public togglingVisibilityRotaId = signal<string | null>(null);
  public togglingModoTesteRotaId = signal<string | null>(null);
  public unmarkedLocationsWarning = signal<number>(0);
  public confirmBatchModal = signal<{
    action: 'todos_embarcaram' | 'todos_escola' | 'todos_casa';
    count: number;
    title: string;
    subtitle: string;
  } | null>(null);
  public farFromLocationModal = signal<{
    distanceText: string;
    targetName: string;
    rotaId: string;
    sentido: SentidoViagem;
    status: StatusPresenca;
    childIds: string[];
    explicitSchoolName?: string;
    finalizeAfter: boolean;
    clearAlarm: boolean;
    clearNearbySchool: boolean;
    confettiOnSuccess: boolean;
    successToast?: string;
  } | null>(null);
  public confirmingManualFar = signal<boolean>(false);
  public markingArrival = signal<boolean>(false);
  public bulkUpdating = signal<boolean>(false);
  public confirmingSchoolId = signal<string | null>(null);
  public updatingChildId = signal<string | null>(null);
  public respondingVinculoId = signal<string | null>(null);
  public loadingHistory = signal<boolean>(false);
  public refreshingGps = signal<boolean>(false);
  public navigateTarget = signal<{
    studentName: string;
    addressLabel: string;
    googleMapsUrl: string;
    wazeUrl: string;
  } | null>(null);

  public lowBatteryAlert = signal<boolean>(false);
  public pendingGpsCount = signal<number>(0);
  public nearbyConfirmSchool = signal<{ escola_id: string; nome: string } | null>(null);
  public absenceAlert = signal<{ nome: string; observacao?: string | null; telefone?: string | null } | null>(null);
  public parentPhones = signal<Record<string, { nome: string; telefone: string | null }>>({});

  public showOcorrenciaModal = signal<boolean>(false);
  public sendingOcorrencia = signal<boolean>(false);
  public ocorrenciaOutroControl = new FormControl('', { nonNullable: true });

  public showFinishGuardModal = signal<boolean>(false);
  public unconfirmedStudents = computed(() => {
    const sentido = this.activeSentido();
    return this.activeBoardingList().filter((v) => {
      const st = this.getStatusForChild(v.crianca_id);
      return sentido === 'volta'
        ? st !== 'desembarcou'
        : st !== 'desembarcou' && st !== 'chegou_escola';
    });
  });

  public mapPickerTarget = signal<{
    kind: 'escola' | 'parada';
    rotaId: string;
    id: string;
    title: string;
    lat: number | null;
    lng: number | null;
    parada?: Parada;
  } | null>(null);

  public selectedPendingParadas = signal<Record<string, string>>({});

  private sentAvisoKeys = new Set<string>();
  private triggeredAlarmKeys = new Set<string>();
  private gpsPausedAt: string | null = null;
  private pendingGpsQueue: { rotaId: string; lat: number; lng: number }[] = [];
  private onlineHandler: (() => void) | null = null;
  private batteryManager: {
    level: number;
    charging: boolean;
    addEventListener?: (name: string, fn: () => void) => void;
    removeEventListener?: (name: string, fn: () => void) => void;
  } | null = null;
  private batteryHandler: (() => void) | null = null;

  public savingRota = signal<boolean>(false);
  public editingRotaId = signal<string | null>(null);
  public savingParada = signal<boolean>(false);
  public editingParadaId = signal<string | null>(null);

  public qrModalRota = signal<Rota | null>(null);
  public qrCodeDataUrl = signal<string>('');

  protected readonly Boolean = Boolean;

  public selectedRouteControl = new FormControl('', { nonNullable: true });
  public paradaRotaFilterControl = new FormControl('', { nonNullable: true });
  public historyRotaControl = new FormControl('', { nonNullable: true });
  public historyDateControl = new FormControl('', { nonNullable: true });
  public historySearchControl = new FormControl('', { nonNullable: true });

  public rotaForm = new FormGroup({
    nome: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    turno: new FormControl('manha', { nonNullable: true, validators: [Validators.required] }),
  });

  public paradaForm = new FormGroup({
    nome: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    bairro_id: new FormControl('', { nonNullable: true }),
    ordem: new FormControl(1, { nonNullable: true, validators: [Validators.required, Validators.min(1)] }),
    lat: new FormControl<number | null>(null),
    lng: new FormControl<number | null>(null),
  });

  private watchId: number | null = null;
  private gpsTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private lastGpsSentAt = 0;
  private wakeLock: WakeLockSentinel | null = null;
  private visibilityHandler: (() => void) | null = null;
  private presencasChannel: RealtimeChannel | null = null;
  private toastTimeout: ReturnType<typeof setTimeout> | null = null;
  private confettiTimeout: ReturnType<typeof setTimeout> | null = null;

  public approvedVinculosAll = computed(() =>
    [...this.vinculosRota()]
      .filter((v) => v.status === 'aprovado')
      .sort((a, b) => (a.criancas?.nome || '').localeCompare(b.criancas?.nome || '', 'pt-BR'))
  );

  public approvedVinculosOrdered = computed(() => {
    const sentido = this.activeSentido();
    return [...this.vinculosRota()]
      .filter((v) => v.status === 'aprovado' && this.usaSentido(v.servico, sentido))
      .sort((a, b) => {
        if (sentido === 'volta') {
          return (b.paradas?.ordem ?? -1) - (a.paradas?.ordem ?? -1);
        }
        return (a.paradas?.ordem ?? 999) - (b.paradas?.ordem ?? 999);
      });
  });

  public absentList = computed(() =>
    this.approvedVinculosOrdered().filter((v) => this.getStatusForChild(v.crianca_id) === 'faltou')
  );

  public activeBoardingList = computed(() =>
    this.approvedVinculosOrdered().filter((v) => this.getStatusForChild(v.crianca_id) !== 'faltou')
  );

  public nextStopStep = computed<NextStopStep>(() => {
    const rota = this.selectedRoute();
    const sentido = this.activeSentido();
    const ativos = this.activeBoardingList();
    const pos = this.driverCurrentPos();
    const schools = rota ? this.getRotaEscolasOrdered(rota) : [];

    const formatDist = (tLat?: number | null, tLng?: number | null): string | null => {
      if (
        !pos ||
        tLat === null ||
        tLat === undefined ||
        tLng === null ||
        tLng === undefined
      ) {
        return null;
      }
      const d = calculateDistanceMeters(pos.lat, pos.lng, tLat, tLng);
      return formatDistancePtBr(d);
    };

    if (sentido === 'ida') {
      const waiting = ativos.filter((v) => this.getStatusForChild(v.crianca_id) === 'vai');
      if (waiting.length > 0) {
        const first = waiting[0];
        const group = first.parada_id
          ? waiting.filter((v) => v.parada_id === first.parada_id)
          : [first];
        const names = group.map((v) => v.criancas?.nome || 'Aluno');
        const bairro = first.paradas?.bairros?.nome || first.criancas?.bairros?.nome || '';
        const titleTarget =
          group.length === 1 ? names[0] : first.paradas?.nome || `${group.length} alunos`;
        return {
          done: false,
          kind: 'parada',
          title: `Próxima parada: ${titleTarget}${bairro ? ' · ' + bairro : ''}`,
          subtitle: first.paradas?.nome
            ? `Parada ${first.paradas.ordem}: ${first.paradas.nome}`
            : 'Embarque na casa do aluno',
          distanceText: formatDist(first.paradas?.lat, first.paradas?.lng),
          names,
          childIds: group.map((v) => v.crianca_id),
          targetStatus: 'embarcou',
          actionLabel:
            group.length === 1 ? 'Embarcou' : `Embarcar grupo (${group.length})`,
        };
      }

      const boarded = ativos.filter((v) => this.getStatusForChild(v.crianca_id) === 'embarcou');
      if (boarded.length > 0) {
        const nextSchool = schools.find((esc) =>
          boarded.some((v) => v.criancas?.escola_id === esc.id)
        );
        const group = nextSchool
          ? boarded.filter((v) => v.criancas?.escola_id === nextSchool.id)
          : boarded;
        const escNome = nextSchool?.nome || 'Escola';
        const escBairro = nextSchool?.bairros?.nome || '';
        return {
          done: false,
          kind: 'escola',
          title: `Próxima parada: ${escNome}${escBairro ? ' · ' + escBairro : ''}`,
          subtitle: `Confirmar chegada na escola para ${group.length} ${group.length === 1 ? 'aluno' : 'alunos'}`,
          distanceText: formatDist(nextSchool?.lat, nextSchool?.lng),
          names: group.map((v) => v.criancas?.nome || 'Aluno'),
          childIds: group.map((v) => v.crianca_id),
          targetStatus: 'chegou_escola',
          escolaId: nextSchool?.id,
          escolaNome: escNome,
          actionLabel:
            group.length === 1
              ? 'Chegou na escola'
              : `Chegou na escola (${group.length})`,
        };
      }
    } else {
      // VOLTA: primeiro pegar na escola, depois entregar em casa em ordem inversa
      const waitingAtSchool = ativos.filter(
        (v) => this.getStatusForChild(v.crianca_id) === 'vai'
      );
      if (waitingAtSchool.length > 0) {
        const nextSchool = schools.find((esc) =>
          waitingAtSchool.some((v) => v.criancas?.escola_id === esc.id)
        );
        const group = nextSchool
          ? waitingAtSchool.filter((v) => v.criancas?.escola_id === nextSchool.id)
          : waitingAtSchool;
        const escNome = nextSchool?.nome || 'Escola';
        const escBairro = nextSchool?.bairros?.nome || '';
        return {
          done: false,
          kind: 'escola',
          title: `Próxima parada: ${escNome}${escBairro ? ' · ' + escBairro : ''}`,
          subtitle: `Embarque na saída da escola (${group.length} ${group.length === 1 ? 'aluno' : 'alunos'})`,
          distanceText: formatDist(nextSchool?.lat, nextSchool?.lng),
          names: group.map((v) => v.criancas?.nome || 'Aluno'),
          childIds: group.map((v) => v.crianca_id),
          targetStatus: 'embarcou',
          escolaId: nextSchool?.id,
          escolaNome: escNome,
          actionLabel:
            group.length === 1 ? 'Embarcou' : `Todos embarcaram (${group.length})`,
        };
      }

      const boardedToHome = ativos.filter(
        (v) => this.getStatusForChild(v.crianca_id) === 'embarcou'
      );
      if (boardedToHome.length > 0) {
        const first = boardedToHome[0];
        const group = first.parada_id
          ? boardedToHome.filter((v) => v.parada_id === first.parada_id)
          : [first];
        const names = group.map((v) => v.criancas?.nome || 'Aluno');
        const bairro = first.paradas?.bairros?.nome || first.criancas?.bairros?.nome || '';
        const titleTarget =
          group.length === 1 ? names[0] : first.paradas?.nome || `${group.length} alunos`;
        return {
          done: false,
          kind: 'parada',
          title: `Próxima parada: ${titleTarget}${bairro ? ' · ' + bairro : ''}`,
          subtitle: first.paradas?.nome
            ? `Parada ${first.paradas.ordem}: ${first.paradas.nome} (volta)`
            : 'Entrega na casa do aluno',
          distanceText: formatDist(first.paradas?.lat, first.paradas?.lng),
          names,
          childIds: group.map((v) => v.crianca_id),
          targetStatus: 'desembarcou',
          actionLabel:
            group.length === 1
              ? 'Entregue em casa'
              : `Entregar grupo (${group.length})`,
        };
      }
    }

    return {
      done: true,
      kind: 'done',
      title: 'Todos os alunos confirmados!',
      subtitle: 'Você já pode finalizar a viagem.',
      distanceText: null,
      names: [],
      childIds: [],
      targetStatus: 'desembarcou',
      actionLabel: '',
    };
  });

  public groupedBoardingSections = computed(() => {
    const rota = this.selectedRoute();
    const orderMap = new Map<string, { nome: string; ordem: number }>();

    const rotaEscolas = lista(rota?.rota_escolas).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
    for (const rel of rotaEscolas) {
      const id = rel.escolas?.id || rel.escola_id;
      const nome = rel.escolas?.nome;
      if (id && nome) {
        orderMap.set(id, { nome, ordem: rel.ordem ?? 999 });
      }
    }

    const groups = new Map<string, { key: string; nome: string; ordem: number; ativos: Vinculo[]; faltas: Vinculo[] }>();

    for (const v of this.approvedVinculosOrdered()) {
      const schoolId = v.criancas?.escola_id || '';
      const schoolName = v.criancas?.escolas?.nome || orderMap.get(schoolId)?.nome || '';
      const isAbsent = this.getStatusForChild(v.crianca_id) === 'faltou';

      let key = '__sem_escola__';
      let nome = 'Sem escola informada';
      let ordem = 10000;

      if (schoolId) {
        key = schoolId;
        const meta = orderMap.get(schoolId);
        if (meta) {
          nome = meta.nome;
          ordem = meta.ordem;
        } else {
          nome = schoolName || 'Outra escola';
          ordem = 5000;
        }
      }

      let group = groups.get(key);
      if (!group) {
        group = { key, nome, ordem, ativos: [], faltas: [] };
        groups.set(key, group);
      }
      if (isAbsent) {
        group.faltas.push(v);
      } else {
        group.ativos.push(v);
      }
    }

    return [...groups.values()].sort((a, b) => {
      if (a.ordem !== b.ordem) return a.ordem - b.ordem;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  });

  public previstosCount = computed(() => this.approvedVinculosOrdered().length);
  public faltasCount = computed(() => this.absentList().length);
  public embarcadosCount = computed(
    () =>
      this.approvedVinculosOrdered().filter((v) => {
        const st = this.getStatusForChild(v.crianca_id);
        return st === 'embarcou' || st === 'chegou_escola' || st === 'desembarcou';
      }).length
  );

  public routeProgressPercent = computed(() => {
    const expected = this.activeBoardingList().length;
    if (expected === 0) return 0;
    const completed = this.activeBoardingList().filter((v) => {
      const st = this.getStatusForChild(v.crianca_id);
      return st === 'embarcou' || st === 'chegou_escola' || st === 'desembarcou';
    }).length;
    return Math.round((completed / expected) * 100);
  });

  public filteredHistorico = computed(() => {
    const search = this.historySearchControl.value.trim().toLowerCase();
    const list = this.historicoPresencas();
    if (!search) return list;
    return list.filter((item) => (item.criancas?.nome || '').toLowerCase().includes(search));
  });

  async ngOnInit(): Promise<void> {
    this.setupBatteryMonitor();
    this.setupOnlineQueueFlush();
    await this.loadInitialData();
    this.subscribePresencas(this.selectedRouteId());
  }

  ngOnDestroy(): void {
    this.stopGpsWatch();
    stopAlarmAndSpeech();
    this.teardownBatteryMonitor();
    if (this.onlineHandler && isPlatformBrowser(this.platformId)) {
      window.removeEventListener('online', this.onlineHandler);
      this.onlineHandler = null;
    }
    this.vanKids.removeChannel(this.presencasChannel);
    this.presencasChannel = null;
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    if (this.confettiTimeout) clearTimeout(this.confettiTimeout);
  }

  private setupBatteryMonitor(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener?: (name: string, fn: () => void) => void;
        removeEventListener?: (name: string, fn: () => void) => void;
      }>;
    };
    if (typeof nav.getBattery !== 'function') return;

    nav
      .getBattery()
      .then((bat) => {
        this.batteryManager = bat;
        const update = () => {
          const levelPct = bat.level * 100;
          this.lowBatteryAlert.set(levelPct < BATERIA_BAIXA && !bat.charging);
        };
        this.batteryHandler = update;
        update();
        bat.addEventListener?.('levelchange', update);
        bat.addEventListener?.('chargingchange', update);
      })
      .catch(() => undefined);
  }

  private teardownBatteryMonitor(): void {
    if (this.batteryManager && this.batteryHandler) {
      this.batteryManager.removeEventListener?.('levelchange', this.batteryHandler);
      this.batteryManager.removeEventListener?.('chargingchange', this.batteryHandler);
    }
    this.batteryManager = null;
    this.batteryHandler = null;
  }

  private setupOnlineQueueFlush(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.onlineHandler = () => {
      void this.flushGpsQueue();
    };
    window.addEventListener('online', this.onlineHandler);
  }

  private async flushGpsQueue(): Promise<void> {
    if (this.pendingGpsQueue.length === 0) return;
    const queue = [...this.pendingGpsQueue];
    this.pendingGpsQueue = [];
    this.pendingGpsCount.set(0);

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      try {
        await this.vanKids.inserirPosicao(item.rotaId, item.lat, item.lng);
        this.lastGpsText.set(formatTimeWithSeconds());
        this.gpsInsertError.set(null);
        this.sentPositionsCount.update((c) => c + 1);
      } catch (err) {
        const fullMsg = (err as Error)?.message || String(err);
        console.error('Erro ao inserir posição no Supabase (fila offline):', fullMsg, err);
        this.gpsInsertError.set('Erro ao salvar posição no servidor: ' + fullMsg);
        this.pendingGpsQueue = queue.slice(i);
        this.pendingGpsCount.set(this.pendingGpsQueue.length);
        break;
      }
    }
  }

  switchTab(tab: DriverTab): void {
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

  getInitials(name?: string | null): string {
    return getInitials(name);
  }

  formatTime(iso?: string | null): string {
    return formatTimeShort(iso);
  }

  formatIsoDate(isoDate: string): string {
    const [y, m, d] = isoDate.split('-');
    if (!y || !m || !d) return isoDate;
    return `${d}/${m}/${y}`;
  }

  formatTurno(turno?: string): string {
    if (turno === 'manha') return 'Manhã';
    if (turno === 'tarde') return 'Tarde';
    if (turno === 'noite') return 'Noite';
    return turno || '';
  }

  usaSentido(servico?: TipoServico | null, sentido: SentidoViagem = 'ida'): boolean {
    const s = servico ?? 'ida_e_volta';
    if (s === 'so_ida') return sentido === 'ida';
    if (s === 'so_volta') return sentido === 'volta';
    return true;
  }

  formatSentidoLabel(sentido?: SentidoViagem | null): string {
    if (sentido === 'volta') return 'VOLTA (escola → casa)';
    if (sentido === 'ida') return 'IDA (casa → escola)';
    return 'Não iniciada';
  }

  formatSentidoShort(sentido?: SentidoViagem | null): string {
    return sentido === 'volta' ? 'Volta' : 'Ida';
  }

  formatServicoLabel(servico?: TipoServico | null): string {
    if (servico === 'so_ida') return 'Só ida';
    if (servico === 'so_volta') return 'Só volta';
    return 'Ida e volta';
  }

  async setPreviewSentido(sentido: SentidoViagem): Promise<void> {
    this.previewSentido.set(sentido);
    const rotaId = this.selectedRouteId();
    if (!rotaId) return;
    try {
      const presencas = await this.vanKids.getPresencasRotaPorData(
        rotaId,
        this.todayIso,
        sentido
      );
      this.presencasHoje.set(presencas);
      await this.preloadSentAvisos(rotaId, sentido);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    }
  }

  async ativarAlarmes(): Promise<void> {
    const ok = await unlockAlarmAndSpeech();
    this.alarmsEnabled.set(ok);
    this.alarmsMuted.set(false);
    this.showToast('Alarmes de aproximação ativados!');
  }

  toggleMuteAlarms(): void {
    const next = !this.alarmsMuted();
    this.alarmsMuted.set(next);
    if (next) {
      stopAlarmAndSpeech();
      this.showToast('Alarmes silenciados.');
    } else {
      this.showToast('Alarmes reativados.');
    }
  }

  silenciarAlarme(): void {
    stopAlarmAndSpeech();
    this.activeAlarmCard.set(null);
  }

  async confirmarAcaoAlarme(): Promise<void> {
    const alarm = this.activeAlarmCard();
    if (!alarm) return;
    const sentido = this.activeSentido();
    let targetStatus: StatusPresenca;
    if (alarm.kind === 'escola') {
      targetStatus = sentido === 'ida' ? 'chegou_escola' : 'embarcou';
    } else {
      targetStatus = sentido === 'ida' ? 'embarcou' : 'desembarcou';
    }
    stopAlarmAndSpeech();
    await this.aplicarStatusEmGrupo(alarm.childIds, targetStatus, {
      confirmadoManual: false,
      explicitSchoolName: alarm.escolaNome,
      clearAlarm: true,
      confettiOnSuccess:
        targetStatus === 'chegou_escola' || (targetStatus === 'desembarcou' && sentido === 'volta'),
    });
  }

  async executarProximoPasso(): Promise<void> {
    const step = this.nextStopStep();
    if (step.done || step.childIds.length === 0) return;
    await this.aplicarStatusEmGrupo(step.childIds, step.targetStatus, {
      confirmadoManual: false,
      explicitSchoolName: step.escolaNome,
      confettiOnSuccess:
        step.targetStatus === 'chegou_escola' ||
        (step.targetStatus === 'desembarcou' && this.activeSentido() === 'volta'),
    });
  }

  private isSchoolLeg(status: StatusPresenca, sentido: SentidoViagem): boolean {
    return (
      (sentido === 'ida' && (status === 'chegou_escola' || status === 'desembarcou')) ||
      (sentido === 'volta' && status === 'embarcou')
    );
  }

  private getTargetNameForConfirmation(
    childIds: string[],
    status: StatusPresenca,
    sentido: SentidoViagem,
    explicitSchoolName?: string
  ): string {
    if (this.isSchoolLeg(status, sentido)) {
      if (explicitSchoolName?.trim()) return explicitSchoolName.trim();
      const firstId = childIds[0];
      if (firstId) {
        const v = this.vinculosRota().find((item) => item.crianca_id === firstId);
        const escName = v?.criancas?.escolas?.nome?.trim();
        if (escName) return escName;
      }
      return 'escola';
    }

    if (childIds.length === 1) {
      const v = this.vinculosRota().find((item) => item.crianca_id === childIds[0]);
      return v?.criancas?.nome?.trim() || 'aluno';
    }

    const first = this.vinculosRota().find((item) => item.crianca_id === childIds[0]);
    if (first?.paradas?.nome) {
      const sameStop = childIds.every((id) => {
        const item = this.vinculosRota().find((v) => v.crianca_id === id);
        return item?.parada_id === first.parada_id;
      });
      if (sameStop) return first.paradas.nome;
    }

    return `${childIds.length} alunos`;
  }

  private async executarConfirmacaoPresencas(options: {
    rotaId: string;
    sentido: SentidoViagem;
    status: StatusPresenca;
    childIds: string[];
    confirmadoManual: boolean;
    explicitSchoolName?: string;
    finalizeAfter?: boolean;
    clearAlarm?: boolean;
    clearNearbySchool?: boolean;
    confettiOnSuccess?: boolean;
    successToast?: string;
  }): Promise<boolean> {
    if (options.childIds.length === 0) {
      if (options.clearAlarm) this.activeAlarmCard.set(null);
      if (options.clearNearbySchool) this.nearbyConfirmSchool.set(null);
      if (options.finalizeAfter) {
        this.showFinishGuardModal.set(false);
        await this.finalizarViagem();
      }
      return true;
    }

    const results = await Promise.allSettled(
      options.childIds.map((criancaId) =>
        this.vanKids.upsertPresenca({
          crianca_id: criancaId,
          rota_id: options.rotaId,
          sentido: options.sentido,
          status: options.status,
          data: this.todayIso,
          confirmado_manual: options.confirmadoManual,
        })
      )
    );

    const savedRows: Presenca[] = [];
    const farChildIds: string[] = [];
    let maxFarMeters = 0;
    let firstOtherError: unknown = null;

    for (let i = 0; i < results.length; i++) {
      const res = results[i];
      if (res.status === 'fulfilled') {
        savedRows.push(res.value);
      } else {
        const meters = parseLongeDoLocalMeters(res.reason);
        if (meters !== null && !options.confirmadoManual) {
          farChildIds.push(options.childIds[i]);
          if (meters > maxFarMeters) maxFarMeters = meters;
        } else if (!firstOtherError) {
          firstOtherError = res.reason;
        }
      }
    }

    if (savedRows.length > 0) {
      this.presencasHoje.update((list) => {
        const copy = [...list];
        for (const saved of savedRows) {
          const idx = copy.findIndex(
            (p) =>
              p.crianca_id === saved.crianca_id &&
              (p.sentido ?? 'ida') === (saved.sentido ?? options.sentido)
          );
          if (idx >= 0) {
            copy[idx] = { ...copy[idx], ...saved };
          } else {
            copy.push(saved);
          }
        }
        return copy;
      });
    }

    if (farChildIds.length > 0) {
      this.farFromLocationModal.set({
        distanceText: formatDistancePtBr(maxFarMeters),
        targetName: this.getTargetNameForConfirmation(
          farChildIds,
          options.status,
          options.sentido,
          options.explicitSchoolName
        ),
        rotaId: options.rotaId,
        sentido: options.sentido,
        status: options.status,
        childIds: farChildIds,
        explicitSchoolName: options.explicitSchoolName,
        finalizeAfter: Boolean(options.finalizeAfter),
        clearAlarm: Boolean(options.clearAlarm),
        clearNearbySchool: Boolean(options.clearNearbySchool),
        confettiOnSuccess: Boolean(options.confettiOnSuccess),
        successToast: options.successToast,
      });
      return false;
    }

    if (firstOtherError) {
      this.errorMsg.set(formatSupabaseError(firstOtherError));
      return false;
    }

    if (options.clearAlarm) this.activeAlarmCard.set(null);
    if (options.clearNearbySchool) this.nearbyConfirmSchool.set(null);
    if (options.confettiOnSuccess) this.triggerConfetti();

    if (options.successToast) {
      this.showToast(options.successToast);
    } else if (options.childIds.length === 1) {
      this.showToast(`${this.formatStatusLabel(options.status, options.sentido)}!`);
    } else {
      this.showToast(
        `${options.childIds.length} alunos atualizados: ${this.formatStatusLabel(options.status, options.sentido)}`
      );
    }

    if (options.finalizeAfter) {
      this.showFinishGuardModal.set(false);
      await this.finalizarViagem();
    }

    return true;
  }

  cancelarLongeDoLocal(): void {
    this.farFromLocationModal.set(null);
  }

  async confirmarLongeDoLocal(): Promise<void> {
    const modal = this.farFromLocationModal();
    if (!modal) return;
    this.confirmingManualFar.set(true);
    this.errorMsg.set(null);
    try {
      await this.executarConfirmacaoPresencas({
        rotaId: modal.rotaId,
        sentido: modal.sentido,
        status: modal.status,
        childIds: modal.childIds,
        confirmadoManual: true,
        explicitSchoolName: modal.explicitSchoolName,
        finalizeAfter: modal.finalizeAfter,
        clearAlarm: modal.clearAlarm,
        clearNearbySchool: modal.clearNearbySchool,
        confettiOnSuccess: modal.confettiOnSuccess,
        successToast: modal.successToast,
      });
      this.farFromLocationModal.set(null);
    } finally {
      this.confirmingManualFar.set(false);
    }
  }

  private async aplicarStatusEmGrupo(
    childIds: string[],
    status: StatusPresenca,
    opts?: {
      confirmadoManual?: boolean;
      explicitSchoolName?: string;
      clearAlarm?: boolean;
      confettiOnSuccess?: boolean;
      successToast?: string;
    }
  ): Promise<void> {
    const rotaId = this.selectedRouteId();
    const sentido = this.activeSentido();
    if (!rotaId || childIds.length === 0) return;

    this.bulkUpdating.set(true);
    this.errorMsg.set(null);
    try {
      await this.executarConfirmacaoPresencas({
        rotaId,
        sentido,
        status,
        childIds,
        confirmadoManual: opts?.confirmadoManual === true,
        explicitSchoolName: opts?.explicitSchoolName,
        clearAlarm: opts?.clearAlarm,
        confettiOnSuccess:
          opts?.confettiOnSuccess ??
          (status === 'chegou_escola' || (status === 'desembarcou' && sentido === 'volta')),
        successToast: opts?.successToast,
      });
    } finally {
      this.bulkUpdating.set(false);
    }
  }

  formatStatusLabel(status: StatusPresenca, sentido: SentidoViagem = this.activeSentido()): string {
    switch (status) {
      case 'embarcou':
        return sentido === 'volta' ? 'Embarcou na escola' : 'Embarcou';
      case 'chegou_escola':
        return 'Chegou na escola';
      case 'desembarcou':
        return sentido === 'volta' ? 'Entregue em casa' : 'Desembarcou';
      case 'faltou':
        return 'Faltou';
      default:
        return 'Aguardando';
    }
  }

  getPresencaForChild(criancaId: string): Presenca | null {
    const sentido = this.activeSentido();
    return (
      this.presencasHoje().find(
        (p) => p.crianca_id === criancaId && (p.sentido ?? 'ida') === sentido
      ) ?? null
    );
  }

  getValidationBadgeLabel(criancaId: string): 'fora do local' | 'sem verificação' | null {
    const val = this.getPresencaForChild(criancaId)?.validacao;
    if (val === 'manual_longe') return 'fora do local';
    if (val === 'sem_gps' || val === 'sem_referencia') return 'sem verificação';
    return null;
  }

  getStatusForChild(criancaId: string): StatusPresenca {
    return this.getPresencaForChild(criancaId)?.status ?? 'vai';
  }

  private subscribePresencas(rotaId?: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (this.presencasChannel) {
      this.vanKids.removeChannel(this.presencasChannel);
      this.presencasChannel = null;
    }
    const userId = this.auth.perfil()?.id;
    if (!userId || !rotaId) return;

    this.presencasChannel = this.vanKids.subscribePresencas(
      'driver-presencas-' + rotaId,
      (presenca) => {
        const sentidoAtivo = this.activeSentido();
        if (
          presenca.rota_id === this.selectedRouteId() &&
          presenca.data === this.todayIso &&
          (presenca.sentido ?? 'ida') === sentidoAtivo
        ) {
          const prevStatus = this.getStatusForChild(presenca.crianca_id);
          this.presencasHoje.update((list) => {
            const idx = list.findIndex(
              (p) =>
                p.crianca_id === presenca.crianca_id &&
                (p.sentido ?? 'ida') === (presenca.sentido ?? 'ida')
            );
            if (idx >= 0) {
              const updated = [...list];
              updated[idx] = { ...updated[idx], ...presenca };
              return updated;
            }
            return [...list, presenca];
          });

          if (presenca.status === 'faltou' && prevStatus !== 'faltou') {
            const matched = this.vinculosRota().find((v) => v.crianca_id === presenca.crianca_id);
            const childName = matched?.criancas?.nome || 'Aluno';
            const parentId = matched?.criancas?.pai_id || '';
            const phone = parentId ? this.parentPhones()[parentId]?.telefone ?? null : null;
            playSoundAndVibrate();
            this.absenceAlert.set({
              nome: childName,
              observacao: presenca.observacao ?? null,
              telefone: phone,
            });
          }
        }
      },
      rotaId
    );
  }

  async loadInitialData(): Promise<void> {
    const userId = this.auth.perfil()?.id;
    if (!userId) return;

    this.loadingData.set(true);
    this.errorMsg.set(null);

    try {
      const [rotas, pendentes] = await Promise.all([
        this.vanKids.getRotas(userId),
        this.vanKids.getVinculosPendentesDoMotorista(userId),
      ]);

      this.rotas.set(rotas);
      this.pendingVinculos.set(pendentes);

      const currentSelected = this.selectedRouteId();
      const target =
        rotas.find((r) => r.id === currentSelected) ??
        rotas.find((r) => r.ativa) ??
        rotas[0];

      if (target) {
        this.selectedRouteControl.setValue(target.id);
        this.selectedRouteId.set(target.id);
        this.paradaRotaFilterControl.setValue(target.id);
        this.historyRotaControl.setValue(target.id);
        await Promise.all([
          this.loadRouteOperationalData(target.id),
          this.loadParadas(target.id),
          this.loadHistorico(),
        ]);

        if (target.ativa) {
          this.startGpsWatch(target.id);
        }
      }
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err, 'Erro ao carregar dados do motorista.'));
    } finally {
      this.loadingData.set(false);
    }
  }

  async onSelectRoute(): Promise<void> {
    const rotaId = this.selectedRouteControl.value;
    this.selectedRouteId.set(rotaId);
    this.unmarkedLocationsWarning.set(0);
    this.stopGpsWatch();

    if (!rotaId) {
      this.subscribePresencas('');
      this.vinculosRota.set([]);
      this.presencasHoje.set([]);
      return;
    }

    try {
      this.subscribePresencas(rotaId);
      await this.loadRouteOperationalData(rotaId);
      const rota = this.selectedRoute();
      if (rota?.ativa) {
        this.startGpsWatch(rota.id);
      }
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    }
  }

  private async loadRouteOperationalData(rotaId: string): Promise<void> {
    const sentido = this.rotas().find((r) => r.id === rotaId)?.sentido_ativo ?? this.previewSentido();
    const [vinculos, presencas] = await Promise.all([
      this.vanKids.getVinculosDaRota(rotaId),
      this.vanKids.getPresencasRotaPorData(rotaId, this.todayIso, sentido),
    ]);
    this.vinculosRota.set(vinculos);
    this.presencasHoje.set(presencas);

    const parentIds = vinculos.map((v) => v.criancas?.pai_id || '').filter(Boolean);
    if (parentIds.length > 0) {
      const phones = await this.vanKids.getPerfisTelefones(parentIds);
      this.parentPhones.set(phones);
    }
    await this.preloadSentAvisos(rotaId, sentido);
  }

  private async preloadSentAvisos(rotaId: string, sentido: SentidoViagem = this.activeSentido()): Promise<void> {
    this.sentAvisoKeys.clear();
    this.triggeredAlarmKeys.clear();
    try {
      const avisosHoje = await this.vanKids.getAvisosHoje([rotaId]);
      for (const a of avisosHoje) {
        if (a.sentido && a.sentido !== sentido) continue;
        const key = `${a.rota_id}:${sentido}:${a.crianca_id || 'all'}:${a.tipo}`;
        this.sentAvisoKeys.add(key);
      }
    } catch {
      // Non-fatal if avisos table fails to preload
    }
  }

  requestFinalizarRota(): void {
    if (this.unconfirmedStudents().length > 0) {
      this.showFinishGuardModal.set(true);
      return;
    }
    void this.finalizarViagem();
  }

  async marcarTodosEntreguesEFinalizar(): Promise<void> {
    const rotaId = this.selectedRouteId();
    if (!rotaId) return;
    const sentido = this.activeSentido();

    this.togglingRota.set(true);
    this.errorMsg.set(null);
    try {
      const pendingIds = this.unconfirmedStudents().map((v) => v.crianca_id);
      if (pendingIds.length === 0) {
        this.showFinishGuardModal.set(false);
        await this.finalizarViagem();
        return;
      }

      const targetStatus: StatusPresenca = sentido === 'volta' ? 'desembarcou' : 'chegou_escola';
      await this.executarConfirmacaoPresencas({
        rotaId,
        sentido,
        status: targetStatus,
        childIds: pendingIds,
        confirmadoManual: false,
        finalizeAfter: true,
      });
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.togglingRota.set(false);
    }
  }

  irParaMarcarLocais(): void {
    const rotaId = this.selectedRouteId();
    if (rotaId) {
      this.paradaRotaFilterControl.setValue(rotaId);
      void this.loadParadas(rotaId);
    }
    this.switchTab('rota');
  }

  async iniciarViagem(sentido: SentidoViagem): Promise<void> {
    const userId = this.auth.perfil()?.id;
    const rotaId = this.selectedRouteId();
    if (!userId || !rotaId) return;

    this.togglingRota.set(true);
    this.errorMsg.set(null);
    this.gpsError.set(null);
    this.gpsPausedAt = null;
    this.gpsPausedBanner.set(null);
    this.activeAlarmCard.set(null);
    this.drivingListExpanded.set(false);

    try {
      // Unlock audio/speech inside user click gesture when starting a trip
      if (!this.alarmsEnabled()) {
        const ok = await unlockAlarmAndSpeech();
        if (ok) this.alarmsEnabled.set(true);
      }

      const updated = await this.vanKids.setRotaAtiva(rotaId, userId, true, sentido);
      this.previewSentido.set(sentido);
      this.rotas.update((list) =>
        list.map((r) =>
          r.id === rotaId ? { ...r, ativa: true, sentido_ativo: sentido } : r
        )
      );

      // Count unmarked schools and student stops without blocking trip start
      const rota = this.rotas().find((r) => r.id === rotaId);
      const escolasSemLocal = rota
        ? this.getRotaEscolasOrdered(rota).filter((e) => !e.hasLocation).length
        : 0;
      const alunosSemLocal = this.vinculosRota().filter(
        (v) =>
          v.status === 'aprovado' &&
          this.usaSentido(v.servico, sentido) &&
          (v.paradas?.lat === null ||
            v.paradas?.lat === undefined ||
            v.paradas?.lng === null ||
            v.paradas?.lng === undefined)
      ).length;
      this.unmarkedLocationsWarning.set(escolasSemLocal + alunosSemLocal);

      const presencas = await this.vanKids.getPresencasRotaPorData(rotaId, this.todayIso, sentido);
      this.presencasHoje.set(presencas);
      await this.preloadSentAvisos(rotaId, sentido);

      void this.vanKids
        .criarAviso(
          {
            rota_id: rotaId,
            crianca_id: null,
            sentido,
            tipo: 'rota_iniciada',
            mensagem: `A rota ${updated.nome} iniciou a viagem de ${sentido === 'volta' ? 'volta (escola → casa)' : 'ida (casa → escola)'}.`,
          },
          true
        )
        .catch(() => undefined);

      this.requestWakeLock();
      this.startGpsWatch(rotaId, true);
      this.showToast(`Viagem de ${sentido.toUpperCase()} iniciada! GPS ativado.`);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.togglingRota.set(false);
    }
  }

  async finalizarViagem(): Promise<void> {
    const userId = this.auth.perfil()?.id;
    const rotaId = this.selectedRouteId();
    if (!userId || !rotaId) return;

    const sentidoAnterior = this.activeSentido();
    this.togglingRota.set(true);
    this.errorMsg.set(null);

    try {
      const updated = await this.vanKids.setRotaAtiva(rotaId, userId, false, null);
      this.rotas.update((list) =>
        list.map((r) => (r.id === rotaId ? { ...r, ativa: false, sentido_ativo: null } : r))
      );

      this.stopGpsWatch();
      stopAlarmAndSpeech();
      this.activeAlarmCard.set(null);
      this.nearbyConfirmSchool.set(null);
      this.unmarkedLocationsWarning.set(0);
      this.gpsPausedAt = null;
      this.gpsPausedBanner.set(null);
      this.triggeredAlarmKeys.clear();

      void this.vanKids
        .criarAviso(
          {
            rota_id: rotaId,
            crianca_id: null,
            sentido: sentidoAnterior,
            tipo: 'rota_finalizada',
            mensagem: `A viagem de ${sentidoAnterior} da rota ${updated.nome} foi finalizada.`,
          },
          true
        )
        .catch(() => undefined);

      this.showToast(`Viagem de ${sentidoAnterior.toUpperCase()} finalizada.`);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.togglingRota.set(false);
    }
  }

  private requestWakeLock(): void {
    if (isPlatformBrowser(this.platformId) && 'wakeLock' in navigator && navigator.wakeLock) {
      navigator.wakeLock
        .request('screen')
        .then((sentinel) => {
          this.wakeLock = sentinel;
        })
        .catch(() => undefined);
    }
  }

  private checkPermissionsAndStartGps(rotaId: string): void {
    if (!isPlatformBrowser(this.platformId) || !('geolocation' in navigator)) {
      this.gpsError.set('Geolocalização não suportada neste navegador.');
      return;
    }

    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((result) => {
          this.gpsPermissionState.set(result.state);
          result.onchange = () => {
            this.gpsPermissionState.set(result.state);
            if (result.state === 'granted' && this.selectedRoute()?.ativa) {
              this.startGpsWatch(rotaId, true);
            }
          };

          if (result.state === 'granted') {
            this.startGpsWatch(rotaId, true);
          } else if (result.state === 'prompt') {
            this.gpsError.set('Toque em "Ativar GPS" para iniciar o rastreamento.');
          } else if (result.state === 'denied') {
            this.gpsPermissionState.set('denied');
            this.gpsError.set(
              'Localização bloqueada. Toque no cadeado ao lado do endereço > Permissões > Localização > Permitir'
            );
          }
        })
        .catch(() => {
          this.gpsPermissionState.set('prompt');
        });
    } else {
      this.gpsPermissionState.set('prompt');
    }
  }

  public requestGpsActivation(): void {
    const rotaId = this.selectedRouteId();
    if (!rotaId) {
      this.errorMsg.set('Selecione uma rota ativa primeiro.');
      return;
    }
    this.gpsError.set(null);
    this.lastErrorMessage.set(null);

    if (!('geolocation' in navigator)) {
      this.gpsError.set('Geolocalização não suportada neste navegador.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.gpsPermissionState.set('granted');
        this.gpsError.set(null);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        this.lastLat.set(Number(lat.toFixed(6)));
        this.lastLng.set(Number(lng.toFixed(6)));
        this.accuracyMeters.set(Math.round(pos.coords.accuracy));
        this.lastReadTime.set(formatTimeWithSeconds());

        this.driverCurrentPos.set({
          rota_id: rotaId,
          lat,
          lng,
          criado_em: new Date().toISOString(),
        });

        this.startGpsWatch(rotaId, true);
      },
      (err) => {
        this.lastErrorCode.set(err.code);
        this.lastErrorMessage.set(err.message);
        if (err.code === 1) {
          this.gpsPermissionState.set('denied');
          this.gpsError.set(
            'Permissão de localização negada. Toque no cadeado ao lado do endereço > Permissões > Localização > Permitir'
          );
        } else if (err.code === 2) {
          this.gpsError.set(
            'Localização indisponível. Ligue a localização do celular (alta precisão)'
          );
        } else if (err.code === 3) {
          this.gpsError.set('Sem sinal do GPS. Vá para um local aberto');
        } else {
          this.gpsError.set(err.message || 'Erro ao obter GPS.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }

  private startGpsWatch(rotaId: string, highAccuracy = true): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.stopGpsWatch();
    this.lastGpsSentAt = 0;
    this.gpsError.set(null);
    this.gpsInsertError.set(null);
    this.requestWakeLock();

    this.visibilityHandler = () => {
      if (!this.selectedRoute()?.ativa) return;
      if (document.visibilityState === 'hidden') {
        this.gpsPausedAt = formatTimeShort(new Date().toISOString());
      } else if (document.visibilityState === 'visible') {
        this.requestWakeLock();
        if (this.gpsPausedAt) {
          const resumedAt = formatTimeShort(new Date().toISOString());
          this.gpsPausedBanner.set(
            `O GPS ficou pausado de ${this.gpsPausedAt} até ${resumedAt}. Mantenha o app aberto e a tela ligada.`
          );
          this.gpsPausedAt = null;
        }
      }
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);

    if (!('geolocation' in navigator)) {
      this.gpsError.set('Geolocalização não suportada neste navegador.');
      return;
    }

    // 20 seconds timeout guard
    if (this.gpsTimeoutTimer) {
      clearTimeout(this.gpsTimeoutTimer);
    }
    this.gpsTimeoutTimer = setTimeout(() => {
      if (!this.lastGpsText() && this.selectedRoute()?.ativa) {
        this.gpsError.set('Aguardando sinal do GPS... Vá para um local aberto');
      }
    }, 20000);

    this.watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (this.gpsTimeoutTimer) {
          clearTimeout(this.gpsTimeoutTimer);
          this.gpsTimeoutTimer = null;
        }
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const acc = Math.round(position.coords.accuracy);

        this.gpsPermissionState.set('granted');
        this.gpsError.set(null);
        this.lastErrorCode.set(null);
        this.lastErrorMessage.set(null);
        this.lastLat.set(Number(lat.toFixed(6)));
        this.lastLng.set(Number(lng.toFixed(6)));
        this.accuracyMeters.set(acc);
        this.lastReadTime.set(formatTimeWithSeconds());

        this.driverCurrentPos.set({
          rota_id: rotaId,
          lat,
          lng,
          criado_em: new Date().toISOString(),
        });

        void this.evaluateProximityAlerts(rotaId, lat, lng);

        const now = Date.now();
        if (now - this.lastGpsSentAt < 5000) return;
        this.lastGpsSentAt = now;

        void this.vanKids
          .inserirPosicao(rotaId, lat, lng)
          .then(() => {
            this.gpsInsertError.set(null);
            this.lastGpsText.set(formatTimeWithSeconds());
            this.sentPositionsCount.update((c) => c + 1);
            if (this.pendingGpsQueue.length > 0) {
              void this.flushGpsQueue();
            }
          })
          .catch((err) => {
            const fullMsg = (err as Error)?.message || String(err);
            console.error('Erro ao inserir posição no Supabase (inserirPosicao):', fullMsg, err);
            this.gpsInsertError.set('Erro ao salvar posição no servidor: ' + fullMsg);
            this.pendingGpsQueue.push({ rotaId, lat, lng });
            this.pendingGpsCount.set(this.pendingGpsQueue.length);
          });
      },
      (geoErr) => {
        this.lastErrorCode.set(geoErr.code);
        this.lastErrorMessage.set(geoErr.message);

        if (geoErr.code === 1 || geoErr.code === geoErr.PERMISSION_DENIED) {
          this.gpsPermissionState.set('denied');
          this.gpsError.set(
            'Permissão de localização negada. Toque no cadeado ao lado do endereço > Permissões > Localização > Permitir'
          );
        } else if (geoErr.code === 2) {
          this.gpsError.set(
            'Localização indisponível. Ligue a localização do celular (alta precisão)'
          );
          if (highAccuracy) {
            // Fallback to low accuracy (network-based)
            setTimeout(() => {
              if (this.selectedRoute()?.ativa) {
                this.startGpsWatch(rotaId, false);
              }
            }, 3000);
          }
        } else if (geoErr.code === 3) {
          this.gpsError.set('Sem sinal do GPS. Vá para um local aberto');
          if (highAccuracy) {
            setTimeout(() => {
              if (this.selectedRoute()?.ativa) {
                this.startGpsWatch(rotaId, false);
              }
            }, 3000);
          }
        } else {
          this.gpsError.set(geoErr.message || 'Erro ao obter GPS.');
        }
      },
      {
        enableHighAccuracy: highAccuracy,
        maximumAge: 5000,
        timeout: 30000,
      }
    );
  }

  private stopGpsWatch(): void {
    if (this.watchId !== null && isPlatformBrowser(this.platformId) && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    if (this.gpsTimeoutTimer) {
      clearTimeout(this.gpsTimeoutTimer);
      this.gpsTimeoutTimer = null;
    }
    if (this.visibilityHandler && isPlatformBrowser(this.platformId)) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
    if (this.wakeLock) {
      void this.wakeLock.release().catch(() => undefined);
      this.wakeLock = null;
    }
  }

  getChildAddress(v: Vinculo): ResolvedChildAddress {
    return getEffectiveChildAddress(v.criancas, this.activeSentido());
  }

  canNavigateToChild(v: Vinculo, addr: ResolvedChildAddress): boolean {
    if (addr.hasAddress || addr.hasCoords) return true;
    return (
      v.paradas?.lat !== null &&
      v.paradas?.lat !== undefined &&
      v.paradas?.lng !== null &&
      v.paradas?.lng !== undefined
    );
  }

  openNavigateModal(v: Vinculo, addr: ResolvedChildAddress): void {
    const lat = addr.hasCoords ? addr.lat : v.paradas?.lat ?? null;
    const lng = addr.hasCoords ? addr.lng : v.paradas?.lng ?? null;
    const navInput = {
      lat,
      lng,
      rua: addr.rua,
      numero: addr.numero,
      bairro: addr.bairro || v.paradas?.bairros?.nome || '',
    };
    const label =
      addr.formattedLine ||
      v.paradas?.nome ||
      (lat !== null && lng !== null ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : 'Endereço do aluno');
    this.navigateTarget.set({
      studentName: v.criancas?.nome || 'Aluno',
      addressLabel: label,
      googleMapsUrl: buildGoogleMapsUrl(navInput),
      wazeUrl: buildWazeUrl(navInput),
    });
  }

  getBoardingProximityCheck(v: Vinculo): {
    allowed: boolean;
    reason: 'ok' | 'sem_referencia' | 'sem_gps' | 'longe';
    distanceText: string | null;
  } {
    const sentido = this.activeSentido();
    const pos = this.driverCurrentPos();
    let targetLat: number | null = null;
    let targetLng: number | null = null;

    if (sentido === 'ida') {
      const addr = getEffectiveChildAddress(v.criancas, 'ida');
      targetLat = addr.hasCoords ? addr.lat : v.paradas?.lat ?? null;
      targetLng = addr.hasCoords ? addr.lng : v.paradas?.lng ?? null;
    } else {
      const rota = this.selectedRoute();
      const schools = rota ? this.getRotaEscolasOrdered(rota) : [];
      const esc = schools.find((s) => s.id === v.criancas?.escola_id);
      if (esc && esc.lat !== null && esc.lat !== undefined && esc.lng !== null && esc.lng !== undefined) {
        targetLat = esc.lat;
        targetLng = esc.lng;
      }
    }

    if (targetLat === null || targetLng === null) {
      return { allowed: true, reason: 'sem_referencia', distanceText: null };
    }

    if (!pos) {
      return { allowed: false, reason: 'sem_gps', distanceText: null };
    }

    const dist = calculateDistanceMeters(pos.lat, pos.lng, targetLat, targetLng);
    if (dist <= RAIO_EMBARQUE_ENDERECO_METROS) {
      return { allowed: true, reason: 'ok', distanceText: formatDistancePtBr(dist) };
    }

    return { allowed: false, reason: 'longe', distanceText: formatDistancePtBr(dist) };
  }

  refreshDriverGps(): void {
    if (!isPlatformBrowser(this.platformId) || !('geolocation' in navigator)) {
      this.errorMsg.set('Geolocalização não disponível neste navegador.');
      return;
    }
    this.refreshingGps.set(true);
    navigator.geolocation.getCurrentPosition(
      (geoPos) => {
        this.driverCurrentPos.set({
          rota_id: this.selectedRouteId() || '',
          lat: geoPos.coords.latitude,
          lng: geoPos.coords.longitude,
          criado_em: new Date().toISOString(),
        });
        this.refreshingGps.set(false);
        this.showToast('Localização atualizada.');
      },
      () => {
        this.refreshingGps.set(false);
        this.errorMsg.set('Não foi possível obter sua localização agora.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async registrarPresenca(criancaId: string, status: StatusPresenca): Promise<void> {
    const rotaId = this.selectedRouteId();
    if (!rotaId) return;
    const sentido = this.activeSentido();

    if (status === 'embarcou') {
      const vinculo = this.vinculosRota().find((v) => v.crianca_id === criancaId);
      if (vinculo) {
        const check = this.getBoardingProximityCheck(vinculo);
        if (!check.allowed) {
          this.errorMsg.set(
            check.distanceText
              ? `Você está longe do endereço do aluno (${check.distanceText}).`
              : 'Você está longe do endereço do aluno.'
          );
          return;
        }
      }
    }

    this.updatingChildId.set(criancaId);
    this.errorMsg.set(null);

    try {
      await this.executarConfirmacaoPresencas({
        rotaId,
        sentido,
        status,
        childIds: [criancaId],
        confirmadoManual: false,
      });
    } finally {
      this.updatingChildId.set(null);
    }
  }

  private async evaluateProximityAlerts(rotaId: string, lat: number, lng: number): Promise<void> {
    const sentido = this.activeSentido();
    const rota = this.rotas().find((r) => r.id === rotaId);
    const schools = rota ? this.getRotaEscolasOrdered(rota) : [];
    const ativos = this.activeBoardingList();

    // 1. Van chegando na escola (RAIO_AVISO_METROS) + confirmação 100m (somente IDA)
    let schoolToConfirm: { escola_id: string; nome: string } | null = null;

    for (const esc of schools) {
      if (esc.lat === null || esc.lat === undefined || esc.lng === null || esc.lng === undefined) continue;
      const dist = calculateDistanceMeters(lat, lng, esc.lat, esc.lng);

      if (dist < RAIO_AVISO_METROS) {
        const relevant = ativos.filter((v) => {
          if (v.criancas?.escola_id !== esc.id) return false;
          const st = this.getStatusForChild(v.crianca_id);
          return sentido === 'ida' ? st === 'embarcou' : st === 'vai';
        });

        if (relevant.length > 0) {
          const alarmKey = `${rotaId}:${sentido}:escola:${esc.id}`;
          if (!this.triggeredAlarmKeys.has(alarmKey)) {
            this.triggeredAlarmKeys.add(alarmKey);
            const names = relevant.map((v) => v.criancas?.nome || 'Aluno');
            const verbo = sentido === 'ida' ? 'Desembarcar' : 'Embarcar';
            const speech = `Chegando na escola ${esc.nome}. ${verbo} ${relevant.length} ${relevant.length === 1 ? 'aluno' : 'alunos'}.`;
            this.activeAlarmCard.set({
              key: alarmKey,
              kind: 'escola',
              title: `${verbo} ${relevant.length} ${relevant.length === 1 ? 'aluno' : 'alunos'}`,
              subtitle: `Chegando na escola ${esc.nome}`,
              names,
              escolaId: esc.id,
              escolaNome: esc.nome,
              childIds: relevant.map((v) => v.crianca_id),
              actionLabel:
                sentido === 'ida'
                  ? `Confirmar chegada (${relevant.length})`
                  : `Embarcar todos (${relevant.length})`,
            });
            if (!this.alarmsMuted()) {
              triggerProximityAlarm(speech);
            }
          }

          const avisoKey = `${rotaId}:${sentido}:all:van_chegando_escola`;
          if (!this.sentAvisoKeys.has(avisoKey)) {
            this.sentAvisoKeys.add(avisoKey);
            void this.vanKids
              .criarAviso(
                {
                  rota_id: rotaId,
                  crianca_id: null,
                  sentido,
                  tipo: 'van_chegando_escola',
                  mensagem: `A van está chegando na escola ${esc.nome}.`,
                },
                true
              )
              .catch(() => {
                this.sentAvisoKeys.delete(avisoKey);
              });
          }
        }
      }

      if (sentido === 'ida' && dist <= RAIO_CONFIRMAR_ESCOLA_METROS) {
        const hasBoarded = ativos.some(
          (v) => v.criancas?.escola_id === esc.id && this.getStatusForChild(v.crianca_id) === 'embarcou'
        );
        if (hasBoarded && !schoolToConfirm) {
          schoolToConfirm = { escola_id: esc.id, nome: esc.nome };
        }
      }
    }

    this.nearbyConfirmSchool.set(schoolToConfirm);

    // 2. Van próxima da casa/endereço de entrega ou parada do aluno (agrupada por parada/aluno)
    const stopsMap = new Map<
      string,
      { paradaId: string; nome: string; lat: number; lng: number; students: Vinculo[] }
    >();
    for (const v of ativos) {
      const childAddr = getEffectiveChildAddress(v.criancas, sentido);
      const pLat = childAddr.hasCoords ? childAddr.lat : v.paradas?.lat ?? null;
      const pLng = childAddr.hasCoords ? childAddr.lng : v.paradas?.lng ?? null;
      if (pLat === null || pLat === undefined || pLng === null || pLng === undefined) continue;
      const st = this.getStatusForChild(v.crianca_id);
      const isRelevant = sentido === 'ida' ? st === 'vai' : st === 'embarcou';
      if (!isRelevant) continue;

      const dist = calculateDistanceMeters(lat, lng, pLat, pLng);
      if (dist < RAIO_AVISO_METROS) {
        const pId = childAddr.hasCoords ? `addr:${v.crianca_id}` : v.parada_id || v.crianca_id;
        let entry = stopsMap.get(pId);
        if (!entry) {
          entry = {
            paradaId: pId,
            nome: childAddr.shortLine || v.paradas?.nome || 'Parada',
            lat: pLat,
            lng: pLng,
            students: [],
          };
          stopsMap.set(pId, entry);
        }
        entry.students.push(v);

        const avisoKey = `${rotaId}:${sentido}:${v.crianca_id}:van_proxima_casa`;
        if (!this.sentAvisoKeys.has(avisoKey)) {
          this.sentAvisoKeys.add(avisoKey);
          void this.vanKids
            .criarAviso(
              {
                rota_id: rotaId,
                crianca_id: v.crianca_id,
                sentido,
                tipo: 'van_proxima_casa',
                mensagem:
                  sentido === 'volta'
                    ? `A van está chegando para entregar ${v.criancas?.nome || 'seu filho'}.`
                    : 'A van está chegando.',
              },
              true
            )
            .catch(() => {
              this.sentAvisoKeys.delete(avisoKey);
            });
        }
      }
    }

    for (const entry of stopsMap.values()) {
      const alarmKey = `${rotaId}:${sentido}:parada:${entry.paradaId}`;
      if (!this.triggeredAlarmKeys.has(alarmKey)) {
        this.triggeredAlarmKeys.add(alarmKey);
        const names = entry.students.map((v) => v.criancas?.nome || 'Aluno');
        const verbo = sentido === 'ida' ? 'Embarcar' : 'Entregar';
        const titleTarget = entry.students.length === 1 ? names[0] : `${entry.students.length} alunos`;
        const speech = `Próxima parada: ${entry.nome}. ${verbo} ${titleTarget}.`;
        this.activeAlarmCard.set({
          key: alarmKey,
          kind: 'parada',
          title: `${verbo} ${titleTarget}`,
          subtitle: `Aproximando de ${entry.nome}`,
          names,
          paradaId: entry.paradaId,
          childIds: entry.students.map((v) => v.crianca_id),
          actionLabel:
            sentido === 'ida'
              ? entry.students.length === 1
                ? 'Confirmar embarque'
                : `Embarcar grupo (${entry.students.length})`
              : entry.students.length === 1
                ? 'Entregue em casa'
                : `Entregar grupo (${entry.students.length})`,
        });
        if (!this.alarmsMuted()) {
          triggerProximityAlarm(speech);
        }
        break;
      }
    }
  }

  async confirmarChegadaEscolaEspecifica(escolaId: string, escolaNome: string): Promise<void> {
    const rotaId = this.selectedRouteId();
    if (!rotaId) return;

    const targetIds = this.activeBoardingList()
      .filter(
        (v) => v.criancas?.escola_id === escolaId && this.getStatusForChild(v.crianca_id) === 'embarcou'
      )
      .map((v) => v.crianca_id);

    this.confirmingSchoolId.set(escolaId);
    this.errorMsg.set(null);
    try {
      await this.executarConfirmacaoPresencas({
        rotaId,
        sentido: 'ida',
        status: 'chegou_escola',
        childIds: targetIds,
        confirmadoManual: false,
        explicitSchoolName: escolaNome,
        clearNearbySchool: true,
        confettiOnSuccess: true,
        successToast: `Chegada na escola ${escolaNome} confirmada!`,
      });
    } finally {
      this.confirmingSchoolId.set(null);
    }
  }

  marcarTodosEmbarcaram(): void {
    const rotaId = this.selectedRouteId();
    if (!rotaId) return;

    const targets = this.activeBoardingList().filter((v) => this.getStatusForChild(v.crianca_id) === 'vai');
    if (targets.length === 0) {
      this.showToast('Todos os alunos presentes já estão embarcados ou entregues.');
      return;
    }

    this.confirmBatchModal.set({
      action: 'todos_embarcaram',
      count: targets.length,
      title: 'Confirmar todos?',
      subtitle: `Marcar ${targets.length} ${targets.length === 1 ? 'aluno' : 'alunos'} como embarcado manualmente.`,
    });
  }

  marcarTodosEntreguesNaEscola(): void {
    const rotaId = this.selectedRouteId();
    if (!rotaId) return;

    const targetIds = this.activeBoardingList()
      .filter((v) => this.getStatusForChild(v.crianca_id) === 'embarcou')
      .map((v) => v.crianca_id);
    if (targetIds.length === 0) {
      this.showToast('Nenhum aluno embarcado aguardando entrega na escola.');
      return;
    }

    this.confirmBatchModal.set({
      action: 'todos_escola',
      count: targetIds.length,
      title: 'Confirmar todos?',
      subtitle: `Confirmar chegada na escola para ${targetIds.length} ${targetIds.length === 1 ? 'aluno' : 'alunos'} manualmente.`,
    });
  }

  marcarTodosEntreguesEmCasa(): void {
    const rotaId = this.selectedRouteId();
    if (!rotaId) return;

    const targetIds = this.activeBoardingList()
      .filter((v) => this.getStatusForChild(v.crianca_id) === 'embarcou')
      .map((v) => v.crianca_id);
    if (targetIds.length === 0) {
      this.showToast('Nenhum aluno embarcado aguardando entrega em casa.');
      return;
    }

    this.confirmBatchModal.set({
      action: 'todos_casa',
      count: targetIds.length,
      title: 'Confirmar todos?',
      subtitle: `Confirmar entrega em casa para ${targetIds.length} ${targetIds.length === 1 ? 'aluno' : 'alunos'} manualmente.`,
    });
  }

  async executarConfirmacaoEmLote(): Promise<void> {
    const batch = this.confirmBatchModal();
    const rotaId = this.selectedRouteId();
    if (!batch || !rotaId) return;
    this.confirmBatchModal.set(null);

    if (batch.action === 'todos_embarcaram') {
      const targetIds = this.activeBoardingList()
        .filter((v) => this.getStatusForChild(v.crianca_id) === 'vai')
        .map((v) => v.crianca_id);
      if (targetIds.length === 0) return;
      await this.aplicarStatusEmGrupo(targetIds, 'embarcou', {
        confirmadoManual: true,
        confettiOnSuccess: false,
        successToast: `${targetIds.length} ${targetIds.length === 1 ? 'aluno marcado' : 'alunos marcados'} como embarcado!`,
      });
    } else if (batch.action === 'todos_escola') {
      const targetIds = this.activeBoardingList()
        .filter((v) => this.getStatusForChild(v.crianca_id) === 'embarcou')
        .map((v) => v.crianca_id);
      if (targetIds.length === 0) return;
      await this.aplicarStatusEmGrupo(targetIds, 'chegou_escola', {
        confirmadoManual: true,
        confettiOnSuccess: true,
        successToast: `${targetIds.length} ${targetIds.length === 1 ? 'aluno chegou' : 'alunos chegaram'} na escola!`,
      });
    } else if (batch.action === 'todos_casa') {
      const targetIds = this.activeBoardingList()
        .filter((v) => this.getStatusForChild(v.crianca_id) === 'embarcou')
        .map((v) => v.crianca_id);
      if (targetIds.length === 0) return;
      await this.aplicarStatusEmGrupo(targetIds, 'desembarcou', {
        confirmadoManual: true,
        confettiOnSuccess: true,
        successToast: `${targetIds.length} ${targetIds.length === 1 ? 'aluno entregue' : 'alunos entregues'} em casa!`,
      });
    }
  }

  openOcorrenciaModal(): void {
    this.ocorrenciaOutroControl.setValue('');
    this.showOcorrenciaModal.set(true);
  }

  closeOcorrenciaModal(): void {
    this.showOcorrenciaModal.set(false);
    this.ocorrenciaOutroControl.setValue('');
  }

  async enviarOcorrenciaRapida(
    tipo: 'quebrou' | 'atraso' | 'transito' | 'ocorrencia',
    mensagem: string
  ): Promise<void> {
    const rotaId = this.selectedRouteId();
    if (!rotaId) return;

    this.sendingOcorrencia.set(true);
    this.errorMsg.set(null);
    try {
      await this.vanKids.criarAviso({
        rota_id: rotaId,
        crianca_id: null,
        sentido: this.activeSentido(),
        tipo,
        mensagem,
      });
      this.closeOcorrenciaModal();
      this.showToast('Pais avisados');
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.sendingOcorrencia.set(false);
    }
  }

  async enviarOcorrenciaOutro(): Promise<void> {
    const text = this.ocorrenciaOutroControl.value.trim().slice(0, 200);
    if (!text) return;
    await this.enviarOcorrenciaRapida('ocorrencia', text);
  }

  async marcarChegadaNaEscola(): Promise<void> {
    const rotaId = this.selectedRouteId();
    if (!rotaId) return;

    const targetIds = this.activeBoardingList()
      .filter((v) => {
        const status = this.getStatusForChild(v.crianca_id);
        return status === 'embarcou' || status === 'vai';
      })
      .map((v) => v.crianca_id);

    this.markingArrival.set(true);
    this.errorMsg.set(null);

    try {
      await this.executarConfirmacaoPresencas({
        rotaId,
        sentido: 'ida',
        status: 'chegou_escola',
        childIds: targetIds,
        confirmadoManual: false,
        confettiOnSuccess: true,
        successToast: 'Chegada na escola confirmada! Pais notificados.',
      });
    } finally {
      this.markingArrival.set(false);
    }
  }

  getParadasForRoute(rotaId: string): Parada[] {
    const rota = this.rotas().find((r) => r.id === rotaId);
    return lista(rota?.paradas).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  }

  getSelectedPendingParada(vinculo: Vinculo): string {
    const map = this.selectedPendingParadas();
    if (vinculo.id in map) {
      return map[vinculo.id];
    }
    return vinculo.parada_id || '';
  }

  onPendingParadaChange(vinculoId: string, event: Event): void {
    const target = event.target as HTMLSelectElement | null;
    const value = target?.value ?? '';
    this.selectedPendingParadas.update((prev) => ({
      ...prev,
      [vinculoId]: value,
    }));
  }

  async onVinculoServicoChange(vinculo: Vinculo, event: Event): Promise<void> {
    const target = event.target as HTMLSelectElement | null;
    const value = (target?.value || 'ida_e_volta') as TipoServico;
    this.updatingServicoId.set(vinculo.id);
    this.errorMsg.set(null);
    try {
      await this.vanKids.updateVinculoServico(vinculo.id, value);
      this.vinculosRota.update((list) =>
        list.map((v) => (v.id === vinculo.id ? { ...v, servico: value } : v))
      );
      this.showToast(`Serviço atualizado para ${this.formatServicoLabel(value)}.`);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.updatingServicoId.set(null);
    }
  }

  async responderVinculo(vinculo: Vinculo, status: 'aprovado' | 'recusado'): Promise<void> {
    this.errorMsg.set(null);
    this.respondingVinculoId.set(vinculo.id);
    try {
      const paradaId =
        status === 'aprovado' ? this.getSelectedPendingParada(vinculo) || null : undefined;
      await this.vanKids.updateVinculoStatus(vinculo.id, status, paradaId);
      this.pendingVinculos.update((list) => list.filter((v) => v.id !== vinculo.id));
      this.selectedPendingParadas.update((prev) => {
        const next = { ...prev };
        delete next[vinculo.id];
        return next;
      });
      if (this.selectedRouteId()) {
        await this.loadRouteOperationalData(this.selectedRouteId());
      }
      this.showToast(
        status === 'aprovado'
          ? 'Vínculo aprovado!'
          : 'Solicitação recusada. O pai não poderá pedir novamente para esta rota.'
      );
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.respondingVinculoId.set(null);
    }
  }

  async loadHistorico(): Promise<void> {
    const rotaId = this.historyRotaControl.value;
    if (!rotaId) {
      this.historicoPresencas.set([]);
      return;
    }

    this.loadingHistory.set(true);
    try {
      const dateFilter = this.historyDateControl.value || undefined;
      const list = await this.vanKids.getHistoricoPresencas(rotaId, dateFilter);
      this.historicoPresencas.set(list);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.loadingHistory.set(false);
    }
  }

  formatTipoEscola(tipo?: string | null): string {
    switch ((tipo || '').toLowerCase()) {
      case 'municipal':
        return 'Municipal';
      case 'estadual':
        return 'Estadual';
      case 'particular':
        return 'Particular';
      case 'federal':
        return 'Federal';
      default:
        return 'Escola';
    }
  }

  getTipoBadgeClass(tipo?: string | null): string {
    switch ((tipo || '').toLowerCase()) {
      case 'municipal':
        return 'bg-[#22C55E]/15 text-emerald-700 dark:bg-[#22C55E]/25 dark:text-emerald-300';
      case 'estadual':
        return 'bg-[#3B82F6]/15 text-blue-700 dark:bg-[#3B82F6]/25 dark:text-blue-300';
      case 'particular':
        return 'bg-[#FFC83D]/30 text-amber-900 dark:bg-[#FFC83D]/25 dark:text-amber-200';
      case 'federal':
        return 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200';
      default:
        return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    }
  }

  getRotaEscolasOrdered(rota: Rota): {
    id: string;
    nome: string;
    tipo?: string | null;
    endereco?: string | null;
    bairros?: { nome: string } | null;
    lat: number | null;
    lng: number | null;
    hasLocation: boolean;
  }[] {
    return lista(rota?.rota_escolas)
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .filter((re) => Boolean(re.escolas?.id && re.escolas?.nome))
      .map((re) => {
        const esc = re.escolas!;
        const lat = re.lat ?? null;
        const lng = re.lng ?? null;
        return {
          id: esc.id,
          nome: esc.nome,
          tipo: esc.tipo ?? null,
          endereco: esc.endereco ?? null,
          bairros: esc.bairros ?? null,
          lat,
          lng,
          hasLocation: lat !== null && lng !== null,
        };
      });
  }

  getPrimaryRotaSchool(rota: Rota): Escola | null {
    const first = this.getRotaEscolasOrdered(rota)[0];
    if (!first) return null;
    return {
      id: first.id,
      nome: first.nome,
      tipo: first.tipo,
      endereco: first.endereco,
      bairros: first.bairros,
      lat: first.lat,
      lng: first.lng,
    };
  }

  usarPosicaoAtualEscola(rotaId: string, escolaId: string): void {
    if (!isPlatformBrowser(this.platformId) || !('geolocation' in navigator)) {
      this.errorMsg.set('Geolocalização não disponível neste navegador.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await this.saveEscolaCoords(
          rotaId,
          escolaId,
          Number(pos.coords.latitude.toFixed(6)),
          Number(pos.coords.longitude.toFixed(6))
        );
      },
      (geoErr) =>
        this.errorMsg.set(
          geoErr.code === 1
            ? 'Permissão de localização negada. Ative a localização do navegador para este site.'
            : 'Não foi possível obter sua localização atual.'
        ),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  openMapPickerForEscola(
    rotaId: string,
    esc: { id: string; nome: string; lat: number | null; lng: number | null }
  ): void {
    this.mapPickerTarget.set({
      kind: 'escola',
      rotaId,
      id: esc.id,
      title: `Local da escola: ${esc.nome}`,
      lat: esc.lat,
      lng: esc.lng,
    });
  }

  usarPosicaoAtualParadaExistente(parada: Parada): void {
    if (!isPlatformBrowser(this.platformId) || !('geolocation' in navigator)) {
      this.errorMsg.set('Geolocalização não disponível neste navegador.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await this.saveParadaCoords(
          parada,
          Number(pos.coords.latitude.toFixed(6)),
          Number(pos.coords.longitude.toFixed(6))
        );
      },
      (geoErr) =>
        this.errorMsg.set(
          geoErr.code === 1
            ? 'Permissão de localização negada. Ative a localização do navegador para este site.'
            : 'Não foi possível obter sua localização atual.'
        ),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  openMapPickerForParada(parada: Parada): void {
    this.mapPickerTarget.set({
      kind: 'parada',
      rotaId: parada.rota_id,
      id: parada.id,
      title: `Local da parada: ${parada.nome}`,
      lat: parada.lat ?? null,
      lng: parada.lng ?? null,
      parada,
    });
  }

  async onLocationPicked(coords: { lat: number; lng: number }): Promise<void> {
    const target = this.mapPickerTarget();
    if (!target) return;
    this.mapPickerTarget.set(null);

    if (target.kind === 'escola') {
      await this.saveEscolaCoords(target.rotaId, target.id, coords.lat, coords.lng);
    } else if (target.parada) {
      await this.saveParadaCoords(target.parada, coords.lat, coords.lng);
    }
  }

  private async saveEscolaCoords(
    rotaId: string,
    escolaId: string,
    lat: number,
    lng: number
  ): Promise<void> {
    this.errorMsg.set(null);
    try {
      await this.vanKids.updateRotaEscolaLocation(rotaId, escolaId, lat, lng);
      this.rotas.update((list) =>
        list.map((r) =>
          r.id === rotaId
            ? {
                ...r,
                rota_escolas: lista(r.rota_escolas).map((re) =>
                  (re.escola_id || re.escolas?.id) === escolaId ? { ...re, lat, lng } : re
                ),
              }
            : r
        )
      );
      this.showToast('Local da escola marcado!');
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    }
  }

  private async saveParadaCoords(parada: Parada, lat: number, lng: number): Promise<void> {
    this.errorMsg.set(null);
    try {
      await this.vanKids.updateParada(parada.id, {
        nome: parada.nome,
        bairro_id: parada.bairro_id ?? null,
        ordem: parada.ordem,
        lat,
        lng,
      });
      await this.loadParadas(parada.rota_id);
      this.showToast('Local da parada marcado!');
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    }
  }

  formatRotaEscolasLabel(rota: Rota): string {
    const list = this.getRotaEscolasOrdered(rota);
    if (list.length === 0) return 'Sem escola vinculada';
    return list.map((e) => e.nome).join(' · ');
  }

  onParadaBairroChange(bairroId: string): void {
    this.paradaForm.patchValue({ bairro_id: bairroId });
  }

  // ---------------- ROTAS CRUD ----------------
  async startEditRota(r: Rota): Promise<void> {
    this.editingRotaId.set(r.id);
    this.rotaForm.setValue({
      nome: r.nome,
      turno: r.turno || 'manha',
    });

    this.loadingEditRotaEscolas.set(true);
    try {
      const rels = await this.vanKids.getRotaEscolas(r.id);
      const ids = rels
        .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
        .map((rel) => rel.escola_id || rel.escolas?.id || '')
        .filter(Boolean);
      this.selectedRotaEscolaIds.set(ids);
    } catch {
      const fallbackIds = this.getRotaEscolasOrdered(r).map((e) => e.id);
      this.selectedRotaEscolaIds.set(fallbackIds);
    } finally {
      this.loadingEditRotaEscolas.set(false);
    }
  }

  cancelEditRota(): void {
    this.editingRotaId.set(null);
    this.rotaForm.reset({ nome: '', turno: 'manha' });
    this.selectedRotaEscolaIds.set([]);
  }

  async saveRota(): Promise<void> {
    const userId = this.auth.perfil()?.id;
    if (!userId) return;

    const { nome, turno } = this.rotaForm.getRawValue();
    const escolaIds = this.selectedRotaEscolaIds();

    if (!nome.trim()) {
      this.errorMsg.set('Informe o nome da rota.');
      return;
    }
    if (escolaIds.length === 0) {
      this.errorMsg.set('Selecione pelo menos 1 escola atendida para salvar a rota.');
      return;
    }

    this.savingRota.set(true);
    this.errorMsg.set(null);

    try {
      const editId = this.editingRotaId();
      if (editId) {
        const updated = await this.vanKids.updateRota(editId, userId, {
          escola_ids: escolaIds,
          nome,
          turno,
        });
        this.rotas.update((list) => list.map((r) => (r.id === editId ? { ...r, ...updated } : r)));
        this.showToast('Rota atualizada.');
      } else {
        const created = await this.vanKids.createRota({
          motorista_id: userId,
          escola_ids: escolaIds,
          nome,
          turno,
        });
        this.rotas.update((list) => [created, ...list]);
        if (!this.selectedRouteId()) {
          this.selectedRouteControl.setValue(created.id);
          this.selectedRouteId.set(created.id);
        }
        this.paradaRotaFilterControl.setValue(created.id);
        await this.loadParadas(created.id);
        this.showToast(`Rota criada! Código: ${created.codigo_convite}`);
      }
      this.cancelEditRota();
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.savingRota.set(false);
    }
  }

  async removeRota(id: string): Promise<void> {
    const userId = this.auth.perfil()?.id;
    if (!userId) return;
    this.errorMsg.set(null);
    try {
      await this.vanKids.deleteRota(id, userId);
      this.rotas.update((list) => list.filter((r) => r.id !== id));
      if (this.selectedRouteId() === id) {
        this.selectedRouteControl.setValue('');
        this.selectedRouteId.set('');
      }
      this.showToast('Rota removida.');
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    }
  }

  async openQrModal(rota: Rota): Promise<void> {
    this.qrModalRota.set(rota);
    try {
      const dataUrl = await QRCode.toDataURL(rota.codigo_convite, {
        width: 240,
        margin: 2,
        color: { dark: '#1E293B', light: '#FFFFFF' },
      });
      this.qrCodeDataUrl.set(dataUrl);
    } catch {
      this.qrCodeDataUrl.set('');
    }
  }

  async toggleVisivelNaBusca(rota: Rota): Promise<void> {
    const userId = this.auth.perfil()?.id;
    if (!userId) return;

    const nextVal = !rota.visivel_na_busca;
    this.togglingVisibilityRotaId.set(rota.id);
    this.errorMsg.set(null);

    try {
      const updated = await this.vanKids.setRotaVisivelNaBusca(rota.id, userId, nextVal);
      this.rotas.update((list) =>
        list.map((r) => (r.id === rota.id ? { ...r, visivel_na_busca: updated.visivel_na_busca } : r))
      );
      this.showToast(
        updated.visivel_na_busca
          ? 'Rota visível na busca dos pais.'
          : 'Rota ocultada da busca dos pais.'
      );
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.togglingVisibilityRotaId.set(null);
    }
  }

  async toggleModoTeste(rota: Rota): Promise<void> {
    const userId = this.auth.perfil()?.id;
    if (!userId) return;

    const nextVal = !rota.modo_teste;
    this.togglingModoTesteRotaId.set(rota.id);
    this.errorMsg.set(null);

    try {
      const updated = await this.vanKids.setRotaModoTeste(rota.id, userId, nextVal);
      this.rotas.update((list) =>
        list.map((r) => (r.id === rota.id ? { ...r, modo_teste: updated.modo_teste } : r))
      );
      this.showToast(
        updated.modo_teste
          ? 'Modo teste ligado. A localização não será verificada.'
          : 'Modo teste desligado. Verificação de local ativa.'
      );
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.togglingModoTesteRotaId.set(null);
    }
  }

  async shareInvite(rota: Rota): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    const appUrl = window.location.origin + window.location.pathname;
    const text = `Olá! Para acompanhar seu filho na van pelo VanKids, use o código ${rota.codigo_convite} da rota ${rota.nome}. Acesse: ${appUrl}?codigo=${encodeURIComponent(rota.codigo_convite)}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Convite VanKids - ${rota.nome}`,
          text,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
      }
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async copyCode(code: string): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      await navigator.clipboard.writeText(code);
      this.showToast(`Código ${code} copiado!`);
    } catch {
      this.showToast(`Código: ${code}`);
    }
  }

  // ---------------- PARADAS CRUD ----------------
  async onSelectParadaRota(): Promise<void> {
    const rotaId = this.paradaRotaFilterControl.value;
    this.cancelEditParada();
    await this.loadParadas(rotaId);
  }

  private async loadParadas(rotaId: string): Promise<void> {
    if (!rotaId) {
      this.paradasDaRotaSelecionada.set([]);
      return;
    }
    try {
      const list = await this.vanKids.getParadas(rotaId);
      this.paradasDaRotaSelecionada.set(list);
      this.rotas.update((rotas) =>
        rotas.map((r) => (r.id === rotaId ? { ...r, paradas: list } : r))
      );
      if (!this.editingParadaId()) {
        this.paradaForm.patchValue({ ordem: list.length + 1 });
      }
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    }
  }

  captureCurrentLocationForStop(): void {
    if (!isPlatformBrowser(this.platformId) || !('geolocation' in navigator)) {
      this.errorMsg.set('Geolocalização não disponível neste navegador.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.paradaForm.patchValue({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        this.showToast('Coordenadas capturadas!');
      },
      (geoErr) => {
        this.errorMsg.set(
          geoErr.code === 1
            ? 'Permissão de localização negada. Ative a localização do navegador para este site.'
            : 'Não foi possível capturar sua localização atual.'
        );
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  startEditParada(p: Parada): void {
    this.editingParadaId.set(p.id);
    this.editingParadaBairroNome.set(p.bairros?.nome || '');
    this.paradaForm.setValue({
      nome: p.nome,
      bairro_id: p.bairro_id || '',
      ordem: p.ordem,
      lat: p.lat ?? null,
      lng: p.lng ?? null,
    });
  }

  cancelEditParada(): void {
    this.editingParadaId.set(null);
    this.editingParadaBairroNome.set('');
    this.paradaForm.reset({
      nome: '',
      bairro_id: '',
      ordem: this.paradasDaRotaSelecionada().length + 1,
      lat: null,
      lng: null,
    });
  }

  async saveParada(): Promise<void> {
    const userId = this.auth.perfil()?.id;
    const rotaId = this.paradaRotaFilterControl.value;
    if (!userId || !rotaId) return;

    const { nome, bairro_id, ordem, lat, lng } = this.paradaForm.getRawValue();
    if (!nome.trim()) {
      this.errorMsg.set('Informe o nome da parada.');
      return;
    }

    this.savingParada.set(true);
    this.errorMsg.set(null);

    try {
      const editId = this.editingParadaId();
      if (editId) {
        await this.vanKids.updateParada(editId, {
          nome,
          bairro_id: bairro_id || null,
          ordem: Number(ordem) || 1,
          lat,
          lng,
        });
        this.showToast('Parada atualizada.');
      } else {
        await this.vanKids.createParada({
          rota_id: rotaId,
          nome,
          bairro_id: bairro_id || null,
          ordem: Number(ordem) || 1,
          lat,
          lng,
        });
        this.showToast('Parada adicionada!');
      }
      this.cancelEditParada();
      await this.loadParadas(rotaId);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.savingParada.set(false);
    }
  }

  async removeParada(id: string): Promise<void> {
    const rotaId = this.paradaRotaFilterControl.value;
    this.errorMsg.set(null);
    try {
      await this.vanKids.deleteParada(id);
      await this.loadParadas(rotaId);
      this.showToast('Parada removida.');
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    }
  }
}
