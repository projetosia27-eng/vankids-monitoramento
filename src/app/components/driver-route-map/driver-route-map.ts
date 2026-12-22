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
import { APP_VERSION } from '../../constants/vankids.constants';
import {
  LeafletLib,
  MapStageError,
  formatMapStageError,
  isValidCoord,
  lista,
  loadLeaflet,
} from '../../utils/leaflet-helpers';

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

      <!-- Fixed-height Leaflet Map Container (55vh, min-height 320px) -->
      <div class="relative w-full h-[55vh] min-h-[320px] bg-amber-50 dark:bg-slate-900">
        <div #mapContainer class="w-full h-full z-10" style="height: 55vh; min-height: 320px; width: 100%; position: relative;"></div>

        <!-- Map Error Box if init failed -->
        @if (fatalMapError(); as err) {
          <div class="absolute inset-0 z-30 bg-slate-900/90 text-white p-6 flex flex-col items-center justify-center text-center space-y-3">
            <mat-icon class="text-[36px] text-red-400">error_outline</mat-icon>
            <div class="font-display font-bold text-base">Não foi possível abrir o mapa</div>
            <div class="text-xs font-bold text-amber-300">Etapa: {{ err.stage }}</div>
            <div class="text-xs text-slate-200 max-w-sm break-words">{{ err.message }}</div>
            @if (err.stackLines.length > 0) {
              <pre class="text-[10px] text-slate-400 font-mono text-left max-w-full overflow-x-auto bg-slate-950/70 p-2 rounded-xl">{{ err.stackLines.join('\n') }}</pre>
            }
            <div class="text-[10px] text-slate-400 font-mono">Versão: {{ APP_VERSION }}</div>
            <button
              type="button"
              (click)="retryMapInit()"
              class="btn-tactile min-h-[40px] px-5 rounded-xl bg-amber-500 text-white font-extrabold text-xs shadow-md"
            >
              Tentar de novo
            </button>
          </div>
        } @else if (stageErrors().length > 0) {
          <div class="absolute top-3 left-3 right-3 z-30 bg-slate-900/92 text-white p-3 rounded-2xl border border-red-400/50 shadow-lg text-[11px] space-y-1">
            @let lastErr = stageErrors()[stageErrors().length - 1];
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="font-bold text-amber-300">Erro na etapa: {{ lastErr.stage }}</div>
                <div class="text-slate-200 break-words">{{ lastErr.message }}</div>
              </div>
              <button type="button" (click)="clearStageErrors()" class="text-slate-400 hover:text-white shrink-0" aria-label="Fechar aviso">
                <mat-icon class="text-[16px]">close</mat-icon>
              </button>
            </div>
            @if (lastErr.stackLines.length > 0) {
              <pre class="text-[10px] text-slate-400 font-mono overflow-x-auto bg-slate-950/70 p-1.5 rounded-lg">{{ lastErr.stackLines.join('\n') }}</pre>
            }
          </div>
        }

        <!-- Compact Legend -->
        <div class="absolute bottom-3 left-3 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 py-2 rounded-2xl border border-amber-200/70 dark:border-slate-700 shadow-sm flex flex-wrap items-center gap-3 text-[11px] font-bold text-[#1E293B] dark:text-slate-200 pointer-events-none">
          <span class="inline-flex items-center gap-1">
            <span class="w-2.5 h-2.5 rounded-full bg-[#22C55E]"></span>
            <span>Embarcar / Espera</span>
          </span>
          <span class="inline-flex items-center gap-1">
            <span class="w-2.5 h-2.5 rounded-full bg-[#64748B]"></span>
            <span>Embarcado</span>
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

      <!-- Collapsible GPS & Map Diagnostic Panel ("Detalhes do GPS") -->
      <div class="px-4 pb-3">
        <button
          type="button"
          (click)="toggleDiagnostics()"
          class="w-full py-2.5 px-3 rounded-2xl bg-amber-50/80 dark:bg-slate-800/80 hover:bg-amber-100/70 dark:hover:bg-slate-800 border border-amber-200/60 dark:border-slate-700 text-xs font-bold text-[#1E293B] dark:text-slate-200 flex items-center justify-between"
        >
          <div class="flex items-center gap-2">
            <mat-icon class="text-[16px] text-amber-600 dark:text-amber-400">bug_report</mat-icon>
            <span>Detalhes do GPS e Mapa (Diagnóstico)</span>
          </div>
          <mat-icon class="text-[18px]">{{ showDiagnostics() ? 'expand_less' : 'expand_more' }}</mat-icon>
        </button>

        @if (showDiagnostics()) {
          <div class="mt-2 p-3.5 rounded-2xl bg-slate-900 text-slate-100 font-mono text-[11px] space-y-2 shadow-inner leading-relaxed">
            <div class="text-amber-400 font-bold border-b border-slate-800 pb-1 flex justify-between">
              <span>-- GPS --</span>
              <span>{{ APP_VERSION }}</span>
            </div>
            <div><strong>Permissão:</strong> {{ permissionState() }}</div>
            <div><strong>Último Erro (Código):</strong> {{ lastErrorCode() ?? 'Nenhum' }}</div>
            <div><strong>Mensagem de Erro:</strong> {{ lastErrorMessage() ?? 'Nenhuma' }}</div>
            <div><strong>Última Posição (Lat, Lng):</strong> {{ lastLat() !== null ? lastLat() + ', ' + lastLng() : 'Aguardando' }}</div>
            <div><strong>Precisão (metros):</strong> {{ accuracyMeters() !== null ? accuracyMeters() + ' m' : 'N/A' }}</div>
            <div><strong>Horário da Leitura:</strong> {{ lastReadTime() ?? 'N/A' }}</div>
            <div><strong>Posições Enviadas:</strong> {{ sentPositionsCount() }}</div>
            <div><strong>Último Erro Insert Supabase:</strong> <span class="text-red-400">{{ gpsInsertError() ?? 'Nenhum' }}</span></div>
            <div><strong>Navegador Embutido:</strong> {{ isEmbeddedBrowser() ? 'Sim (WebView/App)' : 'Não (Navegador Padrão)' }}</div>

            <div class="text-amber-400 font-bold border-b border-slate-800 pt-2 pb-1">-- MAPA --</div>
            <div><strong>Versão Leaflet:</strong> {{ leafletVersion() }}</div>
            <div><strong>Tamanho Contêiner:</strong> {{ containerWidth() }}px × {{ containerHeight() }}px</div>
            <div><strong>Nível de Zoom:</strong> {{ currentZoom() }}</div>
            <div><strong>Tiles Carregados:</strong> {{ loadedTilesCount() }}</div>
            <div><strong>Erros de Tiles:</strong> <span class="text-orange-400">{{ tileErrorCount() }}</span></div>
            <div><strong>Erro do Mapa:</strong> <span class="text-red-400">{{ mapError() ?? 'Nenhum' }}</span></div>
            @if (fatalMapError(); as ferr) {
              <div class="mt-1 p-2 rounded-xl bg-red-950/60 border border-red-500/40 space-y-1">
                <div class="text-amber-300 font-bold">Etapa: {{ ferr.stage }}</div>
                <div class="text-red-200 break-words">{{ ferr.message }}</div>
                @if (ferr.stackLines.length > 0) {
                  <pre class="text-[10px] text-slate-300 overflow-x-auto whitespace-pre-wrap">{{ ferr.stackLines.join('\n') }}</pre>
                }
              </div>
            }
            @for (serr of stageErrors(); track serr.stage + serr.message) {
              <div class="mt-1 p-2 rounded-xl bg-red-950/60 border border-red-500/40 space-y-1">
                <div class="text-amber-300 font-bold">Etapa: {{ serr.stage }}</div>
                <div class="text-red-200 break-words">{{ serr.message }}</div>
                @if (serr.stackLines.length > 0) {
                  <pre class="text-[10px] text-slate-300 overflow-x-auto whitespace-pre-wrap">{{ serr.stackLines.join('\n') }}</pre>
                }
              </div>
            }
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
  private leafletLib: LeafletLib | null = null;
  private currentTileLayer: import('leaflet').TileLayer | null = null;
  private vanMarker: import('leaflet').Marker | null = null;
  private schoolMarkers: import('leaflet').Marker[] = [];
  private stopMarkers: import('leaflet').Marker[] = [];
  private resizeObserver: ResizeObserver | null = null;
  private hasCenteredOnce = false;
  private consecutiveTileErrors = 0;
  private usingCartoFallback = false;

  public APP_VERSION = APP_VERSION;
  public showDiagnostics = signal<boolean>(false);
  public embeddedBrowserWarning = signal<boolean>(false);
  public permissionState = signal<string>('prompt');

  public leafletVersion = signal<string>('1.9.4');
  public containerWidth = signal<number>(0);
  public containerHeight = signal<number>(0);
  public currentZoom = signal<number>(13);
  public loadedTilesCount = signal<number>(0);
  public tileErrorCount = signal<number>(0);
  public mapError = signal<string | null>(null);
  public fatalMapError = signal<MapStageError | null>(null);
  public stageErrors = signal<MapStageError[]>([]);

  private resizeListener = () => {
    this.triggerInvalidateSize();
  };

  private orientationListener = () => {
    setTimeout(() => this.triggerInvalidateSize(), 300);
  };

  constructor() {
    effect(() => {
      const rota = this.rota();
      const pos = this.vanPosition();
      const vinculos = this.vinculos();
      const presencas = this.presencasHoje();
      const perm = this.gpsPermissionState();
      const tabKey = this.visibleKey();

      this.permissionState.set(perm);

      if (this.map && this.leafletLib) {
        this.syncLayers(rota, pos, vinculos, presencas);
        this.triggerInvalidateSize();
      } else if (!this.map && tabKey && isPlatformBrowser(this.platformId)) {
        requestAnimationFrame(() => {
          void this.initMap();
        });
      }
    });
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const ua = navigator.userAgent || navigator.vendor || (window as unknown as { opera?: string }).opera || '';
    const isEmbedded = /FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger|WebView|[^\s]+wv\b/i.test(ua);
    this.embeddedBrowserWarning.set(isEmbedded);

    requestAnimationFrame(() => {
      void this.initMap();
    });
  }

  ngOnDestroy(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    window.removeEventListener('resize', this.resizeListener);
    window.removeEventListener('orientationchange', this.orientationListener);

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.map) {
      try {
        this.map.stop();
        this.map.off();
        (this.map as unknown as { remove(): void }).remove();
      } catch {
        // ignore
      }
      this.map = null;
    }
    this.currentTileLayer = null;
    this.vanMarker = null;
    this.schoolMarkers = [];
    this.stopMarkers = [];
  }

  private recordStageError(stage: string, err: unknown, fatal = false): MapStageError {
    const formatted = formatMapStageError(stage, err);
    this.mapError.set(`${formatted.stage}: ${formatted.message}`);
    if (fatal) {
      this.fatalMapError.set(formatted);
    } else {
      this.stageErrors.update((prev) => {
        const filtered = prev.filter((item) => item.stage !== stage);
        return [...filtered, formatted];
      });
    }
    return formatted;
  }

  private clearStageError(stage: string): void {
    this.stageErrors.update((prev) => prev.filter((item) => item.stage !== stage));
  }

  clearStageErrors(): void {
    this.stageErrors.set([]);
  }

  private async initMap(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !this.mapContainer?.nativeElement) return;
    if (this.map) return;

    this.mapError.set(null);
    this.fatalMapError.set(null);
    this.stageErrors.set([]);

    const el = this.mapContainer.nativeElement;
    let L: LeafletLib;
    let mapInstance: import('leaflet').Map;

    // Etapa 1: criar mapa
    try {
      L = await loadLeaflet();
      this.leafletLib = L;
      this.leafletVersion.set(L.version || '1.9.4');

      if (this.map) {
        try {
          const existing = this.map as unknown as { stop(): void; off(): void; remove(): void };
          existing.stop();
          existing.off();
          existing.remove();
        } catch {
          // ignore
        }
        this.map = null;
      }

      const containerEl = el as unknown as { _leaflet_id?: unknown };
      if (containerEl._leaflet_id) {
        containerEl._leaflet_id = undefined;
      }

      this.containerWidth.set(el.clientWidth || 320);
      this.containerHeight.set(el.clientHeight || 320);

      const pos = this.vanPosition();
      const centerLat = isValidCoord(pos?.lat) ? pos.lat : -23.3647;
      const centerLng = isValidCoord(pos?.lng) ? pos.lng : -46.7405;

      mapInstance = L.map(el, {
        zoomControl: true,
        attributionControl: true,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
      }).setView([centerLat, centerLng], 13);

      this.map = mapInstance;
      this.currentZoom.set(mapInstance.getZoom());

      mapInstance.on('zoomend', () => {
        this.currentZoom.set(mapInstance.getZoom());
      });
    } catch (e) {
      this.recordStageError('criar mapa', e, true);
      return;
    }

    // Etapa 2: camada de tiles
    try {
      this.setupTileLayer(L, mapInstance);
      this.clearStageError('camada de tiles');
    } catch (e) {
      this.recordStageError('camada de tiles', e, false);
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = entry.contentRect.width;
          const h = entry.contentRect.height;
          this.containerWidth.set(Math.round(w));
          this.containerHeight.set(Math.round(h));
        }
        this.triggerInvalidateSize();
      });
      this.resizeObserver.observe(el);
    }

    window.addEventListener('resize', this.resizeListener);
    window.addEventListener('orientationchange', this.orientationListener);

    this.syncLayers(this.rota(), this.vanPosition(), this.vinculos(), this.presencasHoje());

    this.triggerInvalidateSize();
    setTimeout(() => {
      this.triggerInvalidateSize();
    }, 300);
  }

  private setupTileLayer(L: LeafletLib, mapInstance: import('leaflet').Map): void {
    if (this.currentTileLayer) {
      this.currentTileLayer.remove();
      this.currentTileLayer = null;
    }

    const tileUrl = this.usingCartoFallback
      ? 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'
      : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

    const attribution = this.usingCartoFallback
      ? '&copy; OpenStreetMap &copy; CARTO'
      : '&copy; OpenStreetMap';

    const subdomains = this.usingCartoFallback ? 'abcd' : 'abc';

    const tileLayer = L.tileLayer(tileUrl, {
      maxZoom: 19,
      subdomains,
      attribution,
    });

    tileLayer.on('tileload', () => {
      this.loadedTilesCount.update((c) => c + 1);
      this.consecutiveTileErrors = 0;
    });

    tileLayer.on('tileerror', () => {
      this.tileErrorCount.update((c) => c + 1);
      this.consecutiveTileErrors++;
      if (this.consecutiveTileErrors >= 5 && !this.usingCartoFallback) {
        this.usingCartoFallback = true;
        try {
          this.setupTileLayer(L, mapInstance);
        } catch (err) {
          this.recordStageError('camada de tiles', err, false);
        }
      }
    });

    tileLayer.addTo(mapInstance);
    this.currentTileLayer = tileLayer;
  }

  retryMapInit(): void {
    this.mapError.set(null);
    this.fatalMapError.set(null);
    this.stageErrors.set([]);
    if (this.map) {
      try {
        const m = this.map as unknown as { stop(): void; off(): void; remove(): void };
        m.stop();
        m.off();
        m.remove();
      } catch {
        // ignore
      }
      this.map = null;
    }
    const el = this.mapContainer?.nativeElement as unknown as { _leaflet_id?: unknown } | undefined;
    if (el?._leaflet_id) {
      el._leaflet_id = undefined;
    }
    this.currentTileLayer = null;
    this.vanMarker = null;
    this.schoolMarkers = [];
    this.stopMarkers = [];
    setTimeout(() => {
      void this.initMap();
    }, 100);
  }

  private triggerInvalidateSize(): void {
    if (this.map) {
      try {
        this.map.invalidateSize(true);
      } catch (e) {
        this.recordStageError('ajustar zoom', e, false);
      }
    }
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
    if (!pos || !this.map || !isValidCoord(pos.lat) || !isValidCoord(pos.lng)) return;
    try {
      this.map.setView([pos.lat, pos.lng], Math.max(this.map.getZoom(), 16), {
        animate: false,
      });
    } catch (e) {
      this.recordStageError('ajustar zoom', e, false);
    }
  }

  private getChildStatus(criancaId: string, presencas: Presenca[]): StatusPresenca {
    return lista(presencas).find((p) => p.crianca_id === criancaId)?.status ?? 'vai';
  }

  private getStopColorAndLabel(
    stop: Parada,
    vinculos: Vinculo[],
    presencas: Presenca[]
  ): { bg: string; statusText: string; studentNames: string[] } {
    const approvedAtStop = lista(vinculos).filter(
      (v) => v.status === 'aprovado' && v.parada_id === stop.id
    );

    if (approvedAtStop.length === 0) {
      return {
        bg: '#22C55E',
        statusText: 'Sem alunos vinculados',
        studentNames: [],
      };
    }

    const safePresencas = lista(presencas);
    const statuses = approvedAtStop.map((v) => this.getChildStatus(v.crianca_id, safePresencas));
    const studentLines = approvedAtStop.map((v) => {
      const name = v.criancas?.nome || 'Aluno';
      const st = this.getChildStatus(v.crianca_id, safePresencas);
      const label =
        st === 'embarcou'
          ? 'Embarcado'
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
      return { bg: '#64748B', statusText: 'Embarcado', studentNames: studentLines };
    }
    return { bg: '#22C55E', statusText: 'Falta embarcar', studentNames: studentLines };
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

    const safeVinculos = lista(vinculos);
    const safePresencas = lista(presencas);

    // Etapa: marcador da van
    try {
      if (pos && isValidCoord(pos.lat) && isValidCoord(pos.lng)) {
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
          try {
            map.setView(latLng, 15, { animate: false });
          } catch (zoomErr) {
            this.recordStageError('ajustar zoom', zoomErr, false);
          }
        }
      }
      this.clearStageError('marcador da van');
    } catch (e) {
      this.recordStageError('marcador da van', e, false);
    }

    // Etapa: pinos das escolas
    try {
      for (const m of this.schoolMarkers) {
        m.remove();
      }
      this.schoolMarkers = [];

      const rotaEscolas = lista(rota?.rota_escolas).sort(
        (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)
      );
      for (const rel of rotaEscolas) {
        if (isValidCoord(rel.lat) && isValidCoord(rel.lng) && rel.escolas?.nome) {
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
      this.clearStageError('pinos das escolas');
    } catch (e) {
      this.recordStageError('pinos das escolas', e, false);
    }

    // Etapa: pinos das paradas
    try {
      for (const m of this.stopMarkers) {
        m.remove();
      }
      this.stopMarkers = [];

      const stops = lista(rota?.paradas).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
      for (const stop of stops) {
        if (isValidCoord(stop.lat) && isValidCoord(stop.lng)) {
          const meta = this.getStopColorAndLabel(stop, safeVinculos, safePresencas);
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
      this.clearStageError('pinos das paradas');
    } catch (e) {
      this.recordStageError('pinos das paradas', e, false);
    }
  }
}
