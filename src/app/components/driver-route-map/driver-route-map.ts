import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  OnDestroy,
  Output,
  PLATFORM_ID,
  ViewChild,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { Parada, Posicao, Presenca, Rota, StatusPresenca, Vinculo } from '../../models/vankids.models';

@Component({
  selector: 'app-driver-route-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div class="rounded-[24px] overflow-hidden border border-amber-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-3">
      <!-- GPS Status Strip -->
      <div
        class="px-4 py-3 text-xs sm:text-sm font-bold flex flex-wrap items-center justify-between gap-2 border-b"
        [class]="gpsStatusClass()"
      >
        <div class="flex items-start gap-2 min-w-0">
          <mat-icon class="text-[19px] shrink-0 mt-0.5">{{ gpsStatusIcon() }}</mat-icon>
          <div class="min-w-0">
            <div>{{ gpsStatusTitle() }}</div>
            @if (gpsStatusHint()) {
              <div class="text-[11px] font-medium opacity-90 mt-0.5">{{ gpsStatusHint() }}</div>
            }
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          @if (showActivateButton()) {
            <button
              type="button"
              (click)="requestActivateGps.emit()"
              class="btn-tactile min-h-[38px] px-4 rounded-xl bg-[#22C55E] text-white font-extrabold text-xs flex items-center gap-1.5 shadow-xs"
            >
              <mat-icon class="text-[16px]">my_location</mat-icon>
              <span>Ativar GPS</span>
            </button>
          } @else if (showRetryButton()) {
            <button
              type="button"
              (click)="requestActivateGps.emit()"
              class="btn-tactile min-h-[38px] px-4 rounded-xl bg-amber-500 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-xs"
            >
              <mat-icon class="text-[16px]">refresh</mat-icon>
              <span>Tentar novamente</span>
            </button>
          }

          <button
            type="button"
            (click)="centerOnVan()"
            [disabled]="!vanPosition()"
            class="btn-tactile min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-[#1E293B] dark:text-slate-100 disabled:opacity-50 font-bold text-xs flex items-center gap-1.5 shadow-xs"
          >
            <mat-icon class="text-[16px] text-[#3B82F6]">my_location</mat-icon>
            <span>Centralizar na van</span>
          </button>
        </div>
      </div>

      <!-- Embedded Browser Warning Banner -->
      @if (embeddedBrowserWarning()) {
        <div class="mx-4 rounded-2xl bg-orange-500 text-white p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-bold shadow-sm">
          <div class="flex items-center gap-2">
            <mat-icon class="text-[18px]">open_in_browser</mat-icon>
            <span>Abra este link no Chrome para o GPS funcionar</span>
          </div>
          <button
            type="button"
            (click)="copyCurrentLink()"
            class="btn-tactile min-h-[36px] px-3 rounded-xl bg-white text-orange-800 font-extrabold text-xs"
          >
            Copiar link
          </button>
        </div>
      }

      <!-- Fixed-height Leaflet Map Container (55vh) -->
      <div class="relative w-full h-[55vh] min-h-[340px] bg-amber-50 dark:bg-slate-900">
        <div #mapContainer class="w-full h-full z-10"></div>

        <!-- Compact Legend -->
        <div class="absolute bottom-3 left-3 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 py-2 rounded-2xl border border-amber-200/70 dark:border-slate-700 shadow-sm flex flex-wrap items-center gap-3 text-[11px] font-bold text-[#1E293B] dark:text-slate-200 pointer-events-none">
          <span class="inline-flex items-center gap-1">
            <span class="w-2.5 h-2.5 rounded-full bg-[#22C55E]"></span>
            <span>Embarcou</span>
          </span>
          <span class="inline-flex items-center gap-1">
            <span class="w-2.5 h-2.5 rounded-full bg-[#3B82F6]"></span>
            <span>Falta embarcar</span>
          </span>
          <span class="inline-flex items-center gap-1">
            <span class="w-2.5 h-2.5 rounded-full bg-[#FF6B6B]"></span>
            <span>Faltou</span>
          </span>
          <span class="inline-flex items-center gap-1">
            <span class="w-2.5 h-2.5 rounded-full bg-[#7C3AED]"></span>
            <span>Escola</span>
          </span>
        </div>
      </div>

      <!-- Collapsible GPS Diagnostic Panel ("Detalhes do GPS") -->
      <div class="px-4 pb-3">
        <button
          type="button"
          (click)="toggleDiagnostics()"
          class="w-full py-2.5 px-3 rounded-2xl bg-amber-50/80 dark:bg-slate-800/80 hover:bg-amber-100/70 dark:hover:bg-slate-800 border border-amber-200/60 dark:border-slate-700 text-xs font-bold text-[#1E293B] dark:text-slate-200 flex items-center justify-between"
        >
          <div class="flex items-center gap-2">
            <mat-icon class="text-[16px] text-amber-600 dark:text-amber-400">bug_report</mat-icon>
            <span>Detalhes do GPS (Diagnóstico)</span>
          </div>
          <mat-icon class="text-[18px]">{{ showDiagnostics() ? 'expand_less' : 'expand_more' }}</mat-icon>
        </button>

        @if (showDiagnostics()) {
          <div class="mt-2 p-3.5 rounded-2xl bg-slate-900 text-slate-100 font-mono text-[11px] space-y-1.5 shadow-inner leading-relaxed">
            <div><strong class="text-amber-400">Permissão:</strong> {{ permissionState() }}</div>
            <div><strong class="text-amber-400">Último Erro (Código):</strong> {{ lastErrorCode() ?? 'Nenhum' }}</div>
            <div><strong class="text-amber-400">Mensagem de Erro:</strong> {{ lastErrorMessage() ?? 'Nenhuma' }}</div>
            <div><strong class="text-amber-400">Última Posição (Lat, Lng):</strong> {{ lastLat() !== null ? lastLat() + ', ' + lastLng() : 'Aguardando' }}</div>
            <div><strong class="text-amber-400">Precisão (metros):</strong> {{ accuracyMeters() !== null ? accuracyMeters() + ' m' : 'N/A' }}</div>
            <div><strong class="text-amber-400">Horário da Leitura:</strong> {{ lastReadTime() ?? 'N/A' }}</div>
            <div><strong class="text-amber-400">Posições Enviadas:</strong> {{ sentPositionsCount() }}</div>
            <div><strong class="text-amber-400">Último Erro Insert Supabase:</strong> <span class="text-red-400">{{ gpsInsertError() ?? 'Nenhum' }}</span></div>
            <div><strong class="text-amber-400">Navegador Embutido:</strong> {{ isEmbeddedBrowser() ? 'Sim (WebView/App)' : 'Não (Navegador Padrão)' }}</div>
          </div>
        }
      </div>
    </div>
  `,
})
export class DriverRouteMapComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer') private mapContainer?: ElementRef<HTMLDivElement>;

  public rota = input<Rota | null>(null);
  public vanPosition = input<Posicao | null>(null);
  public vinculos = input<Vinculo[]>([]);
  public presencasHoje = input<Presenca[]>([]);
  public lastGpsText = input<string | null>(null);
  public gpsError = input<string | null>(null);
  public gpsInsertError = input<string | null>(null);
  public gpsPermissionState = input<string>('prompt');
  public lastErrorCode = input<number | null>(null);
  public lastErrorMessage = input<string | null>(null);
  public lastLat = input<number | null>(null);
  public lastLng = input<number | null>(null);
  public accuracyMeters = input<number | null>(null);
  public lastReadTime = input<string | null>(null);
  public sentPositionsCount = input<number>(0);
  public pendingGpsCount = input<number>(0);
  public visibleKey = input<string>('');

  @Output() requestActivateGps = new EventEmitter<void>();

  private platformId = inject(PLATFORM_ID);
  private map: import('leaflet').Map | null = null;
  private leafletLib: typeof import('leaflet') | null = null;
  private vanMarker: import('leaflet').Marker | null = null;
  private schoolMarkers: import('leaflet').Marker[] = [];
  private stopMarkers: import('leaflet').Marker[] = [];
  private resizeObserver: ResizeObserver | null = null;
  private hasCenteredOnce = false;

  public showDiagnostics = signal<boolean>(false);
  public embeddedBrowserWarning = signal<boolean>(false);
  public permissionState = signal<string>('prompt');

  constructor() {
    effect(() => {
      const rota = this.rota();
      const pos = this.vanPosition();
      const vinculos = this.vinculos();
      const presencas = this.presencasHoje();
      const perm = this.gpsPermissionState();
      void this.visibleKey();

      this.permissionState.set(perm);

      if (this.map && this.leafletLib) {
        this.syncLayers(rota, pos, vinculos, presencas);
        setTimeout(() => {
          this.map?.invalidateSize();
        }, 80);
      }
    });
  }

  async ngAfterViewInit(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !this.mapContainer?.nativeElement) return;

    // Detect embedded browsers (WebView, Instagram, WhatsApp, FBAN, etc.)
    const ua = navigator.userAgent || navigator.vendor || (window as unknown as { opera?: string }).opera || '';
    const isEmbedded = /FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger|WebView|[^\s]+wv\b/i.test(ua);
    this.embeddedBrowserWarning.set(isEmbedded);

    try {
      const L = await import('leaflet');
      this.leafletLib = L;

      const pos = this.vanPosition();
      const centerLat = pos?.lat ?? -23.3647;
      const centerLng = pos?.lng ?? -46.7405;

      this.map = L.map(this.mapContainer.nativeElement, {
        zoomControl: true,
      }).setView([centerLat, centerLng], 13);

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap',
      }).addTo(this.map);

      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => {
          this.map?.invalidateSize();
        });
        this.resizeObserver.observe(this.mapContainer.nativeElement);
      }

      this.syncLayers(this.rota(), this.vanPosition(), this.vinculos(), this.presencasHoje());

      setTimeout(() => {
        this.map?.invalidateSize();
      }, 150);
    } catch {
      // Ignore map init failure gracefully
    }
  }

  ngOnDestroy(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
    this.vanMarker = null;
    this.schoolMarkers = [];
    this.stopMarkers = [];
  }

  toggleDiagnostics(): void {
    this.showDiagnostics.update((v: boolean) => !v);
  }

  isEmbeddedBrowser(): boolean {
    return this.embeddedBrowserWarning();
  }

  copyCurrentLink(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const url = window.location.href;
    void navigator.clipboard.writeText(url).catch(() => undefined);
  }

  gpsStatusClass(): string {
    const perm = this.permissionState();
    if (perm === 'denied' || this.gpsError() || this.gpsInsertError()) {
      return 'bg-[#FF6B6B]/15 border-[#FF6B6B]/30 text-red-800 dark:text-red-200';
    }
    if (this.lastGpsText()) {
      return 'bg-[#22C55E]/15 border-[#22C55E]/30 text-emerald-900 dark:text-emerald-200';
    }
    return 'bg-[#FFC83D]/25 border-amber-300/60 text-[#1E293B] dark:text-amber-100';
  }

  gpsStatusIcon(): string {
    const perm = this.permissionState();
    if (perm === 'denied' || this.gpsError() || this.gpsInsertError()) {
      return 'gps_off';
    }
    if (this.lastGpsText()) {
      return 'gps_fixed';
    }
    return 'gps_not_fixed';
  }

  gpsStatusTitle(): string {
    const perm = this.permissionState();
    if (perm === 'denied') {
      return 'Localização bloqueada. Toque no cadeado ao lado do endereço > Permissões > Localização > Permitir';
    }
    if (this.gpsError()) {
      return this.gpsError()!;
    }
    if (this.gpsInsertError()) {
      return this.gpsInsertError()!;
    }
    if (this.lastGpsText()) {
      const offline =
        this.pendingGpsCount() > 0 ? ` (${this.pendingGpsCount()} em fila offline)` : '';
      return `GPS ativo, enviado às ${this.lastGpsText()}${offline}`;
    }
    if (perm === 'prompt') {
      return 'GPS pausado aguardando ativação.';
    }
    return 'Aguardando sinal...';
  }

  gpsStatusHint(): string | null {
    const perm = this.permissionState();
    if (perm === 'denied') {
      return 'Após permitir no navegador, toque em Tentar novamente.';
    }
    return null;
  }

  showActivateButton(): boolean {
    return this.permissionState() === 'prompt' && !this.lastGpsText();
  }

  showRetryButton(): boolean {
    return (
      this.permissionState() === 'denied' || Boolean(this.gpsError() || this.gpsInsertError())
    );
  }

  centerOnVan(): void {
    const pos = this.vanPosition();
    if (!pos || !this.map) return;
    this.map.setView([pos.lat, pos.lng], Math.max(this.map.getZoom(), 16), {
      animate: true,
    });
  }

  private getChildStatus(criancaId: string, presencas: Presenca[]): StatusPresenca {
    return presencas.find((p) => p.crianca_id === criancaId)?.status ?? 'vai';
  }

  private getStopColorAndLabel(
    stop: Parada,
    vinculos: Vinculo[],
    presencas: Presenca[]
  ): { bg: string; statusText: string; studentNames: string[] } {
    const approvedAtStop = vinculos.filter(
      (v) => v.status === 'aprovado' && v.parada_id === stop.id
    );

    if (approvedAtStop.length === 0) {
      return {
        bg: '#3B82F6',
        statusText: 'Sem alunos vinculados',
        studentNames: [],
      };
    }

    const statuses = approvedAtStop.map((v) => this.getChildStatus(v.crianca_id, presencas));
    const studentLines = approvedAtStop.map((v) => {
      const name = v.criancas?.nome || 'Aluno';
      const st = this.getChildStatus(v.crianca_id, presencas);
      const label =
        st === 'embarcou'
          ? 'Embarcou'
          : st === 'chegou_escola'
            ? 'Chegou na escola'
            : st === 'desembarcou'
              ? 'Desembarcou'
              : st === 'faltou'
                ? 'Faltou'
                : 'Falta embarcar';
      return `${name} (${label})`;
    });

    const hasWaiting = statuses.some((s) => s === 'vai');
    const allAbsent = statuses.every((s) => s === 'faltou');
    const hasBoarded = statuses.some(
      (s) => s === 'embarcou' || s === 'chegou_escola' || s === 'desembarcou'
    );

    if (allAbsent) {
      return { bg: '#FF6B6B', statusText: 'Faltou', studentNames: studentLines };
    }
    if (hasBoarded && !hasWaiting) {
      return { bg: '#22C55E', statusText: 'Embarcado', studentNames: studentLines };
    }
    return { bg: '#3B82F6', statusText: 'Falta embarcar', studentNames: studentLines };
  }

  private escapeHtml(str: string): string {
    return str
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  private syncLayers(
    rota: Rota | null,
    pos: Posicao | null,
    vinculos: Vinculo[],
    presencas: Presenca[]
  ): void {
    const L = this.leafletLib;
    const map = this.map;
    if (!L || !map) return;

    if (pos) {
      const latLng = L.latLng(pos.lat, pos.lng);
      if (this.vanMarker) {
        this.vanMarker.setLatLng(latLng);
      } else {
        const vanIcon = L.divIcon({
          className: 'vankids-driver-van-marker',
          html: '<div style="background:#FFC83D;color:#1E293B;width:44px;height:44px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:3px solid #ffffff;box-shadow:0 8px 18px rgba(30,41,59,0.32);"><span class="material-icons" style="font-size:24px;">directions_bus</span></div>',
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        });
        this.vanMarker = L.marker(latLng, { icon: vanIcon, zIndexOffset: 500 })
          .bindPopup('<strong>Sua van (ao vivo)</strong>')
          .addTo(map);
      }

      if (!this.hasCenteredOnce) {
        this.hasCenteredOnce = true;
        map.setView(latLng, 15, { animate: true });
      }
    }

    for (const m of this.schoolMarkers) {
      m.remove();
    }
    this.schoolMarkers = [];

    const rotaEscolas = [...(rota?.rota_escolas ?? [])].sort(
      (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)
    );
    for (const rel of rotaEscolas) {
      if (rel.lat != null && rel.lng != null && rel.escolas?.nome) {
        const schoolIcon = L.divIcon({
          className: 'vankids-driver-school-marker',
          html: '<div style="background:#7C3AED;color:#ffffff;width:36px;height:36px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(124,58,237,0.4);"><span class="material-icons" style="font-size:19px;">school</span></div>',
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        });
        const marker = L.marker([rel.lat, rel.lng], { icon: schoolIcon })
          .bindPopup(`<strong>Escola:</strong> ${this.escapeHtml(rel.escolas.nome)}`)
          .addTo(map);
        this.schoolMarkers.push(marker);
      }
    }

    for (const m of this.stopMarkers) {
      m.remove();
    }
    this.stopMarkers = [];

    const stops = [...(rota?.paradas ?? [])].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
    for (const stop of stops) {
      if (stop.lat != null && stop.lng != null) {
        const meta = this.getStopColorAndLabel(stop, vinculos, presencas);
        const stopIcon = L.divIcon({
          className: 'vankids-driver-stop-marker',
          html: `<div style="background:${meta.bg};color:#ffffff;width:30px;height:30px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;border:2.5px solid #ffffff;box-shadow:0 4px 10px rgba(0,0,0,0.24);">${stop.ordem}</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });

        const studentsHtml =
          meta.studentNames.length > 0
            ? `<div style="margin-top:4px;font-size:12px;">${meta.studentNames
                .map((s) => `<div>• ${this.escapeHtml(s)}</div>`)
                .join('')}</div>`
            : `<div style="margin-top:4px;font-size:12px;color:#64748b;">${this.escapeHtml(meta.statusText)}</div>`;

        const marker = L.marker([stop.lat, stop.lng], { icon: stopIcon })
          .bindPopup(
            `<div><strong>${stop.ordem}. ${this.escapeHtml(stop.nome)}</strong>${studentsHtml}</div>`
          )
          .addTo(map);
        this.stopMarkers.push(marker);
      }
    }
  }
}
