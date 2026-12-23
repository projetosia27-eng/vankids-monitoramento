import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { RealtimeChannel } from '@supabase/supabase-js';
import { Escola, Parada, Posicao, Rota } from '../../models/vankids.models';
import { supabase } from '../../../lib/supabase';
import { APP_VERSION } from '../../constants/vankids.constants';
import { formatTimeShort } from '../../utils/error-messages';
import {
  LeafletLib,
  MapStageError,
  formatMapStageError,
  isValidCoord,
  lista,
  loadLeaflet,
} from '../../utils/leaflet-helpers';


@Component({
  selector: 'app-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div
      class="relative w-full h-full rounded-[24px] overflow-hidden border border-amber-200/80 dark:border-slate-800 bg-amber-50 dark:bg-slate-900 shadow-sm"
      [class.absolute]="absoluteFill()"
      [class.inset-0]="absoluteFill()"
      [class.z-0]="absoluteFill()"
      [class.h-[calc(100vh-14.5rem)]]="fullScreen() && !absoluteFill()"
      [class.min-h-[380px]]="fullScreen()"
      [class.h-72]="!fullScreen() && !absoluteFill()"
      [class.sm:h-96]="!fullScreen() && !absoluteFill()"
    >
      <div #mapContainer class="w-full h-full z-10" style="width: 100%; height: 100%; position: relative;"></div>

      <!-- Map Error Overlay if "criar mapa" failed -->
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
        <div class="absolute top-16 left-3 right-3 z-30 bg-slate-900/92 text-white p-3 rounded-2xl border border-red-400/50 shadow-lg text-[11px] space-y-1 max-w-md mx-auto">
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

      <!-- Toast / Notice Overlay -->
      @if (toastMsg(); as toast) {
        <div class="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-sm bg-[#1E293B] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-3 text-xs font-bold animate-view-enter">
          <div class="flex items-center gap-2">
            <mat-icon class="text-[18px] text-[#22C55E]">info</mat-icon>
            <span>{{ toast }}</span>
          </div>
          <button type="button" (click)="toastMsg.set(null)" class="text-slate-300 hover:text-white p-1">
            <mat-icon class="text-[16px]">close</mat-icon>
          </button>
        </div>
      }

      <!-- Translucent Status Chip at the top -->
      <div class="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-2 rounded-2xl border border-amber-200/80 dark:border-slate-700 shadow-sm flex items-center gap-2 text-xs font-bold text-[#1E293B] dark:text-slate-200 pointer-events-none">
        <mat-icon class="text-[18px]" [class.text-[#22C55E]]="activePositionTime()" [class.text-amber-500]="!activePositionTime()">
          {{ activePositionTime() ? 'gps_fixed' : 'gps_not_fixed' }}
        </mat-icon>
        <span>{{ mapStatusMessage() }}</span>
      </div>

      <!-- Floating "Localizar a van" Button -->
      <button
        type="button"
        (click)="localizarVan()"
        class="btn-tactile absolute top-3 right-3 z-20 min-h-[44px] px-4 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 text-[#1E293B] font-extrabold text-xs flex items-center gap-1.5 shadow-lg"
      >
        <mat-icon class="text-[18px]">my_location</mat-icon>
        <span>Localizar a van</span>
      </button>

      <!-- Collapsible Van Diagnostics Panel ("Detalhes da van") -->
      <div class="absolute bottom-16 sm:bottom-3 right-3 z-20">
        <button
          type="button"
          (click)="toggleDiagnostics()"
          class="btn-tactile px-3 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-amber-200/80 dark:border-slate-700 text-[11px] font-bold text-[#1E293B] dark:text-slate-200 shadow-sm flex items-center gap-1.5"
        >
          <mat-icon class="text-[15px] text-amber-600">bug_report</mat-icon>
          <span>Detalhes da van</span>
        </button>

        @if (showDiagnostics()) {
          <div class="absolute bottom-11 right-0 w-72 p-3.5 rounded-2xl bg-slate-900 text-slate-100 font-mono text-[11px] space-y-1.5 shadow-2xl z-40 leading-relaxed">
            <div class="text-amber-400 font-bold border-b border-slate-800 pb-1 flex justify-between">
              <span>Diagnóstico da Van</span>
              <span>{{ APP_VERSION }}</span>
            </div>
            <div><strong>Rota ID:</strong> {{ rotaId() ?? 'N/A' }}</div>
            <div><strong>Rota Ativa:</strong> {{ rota()?.ativa ? 'Sim' : 'Não' }}</div>
            <div><strong>Última Posição:</strong> {{ activePositionTime() ?? 'Nenhuma' }}</div>
            <div><strong>Realtime:</strong> {{ realtimeStatus() }}</div>
            <div><strong>Contêiner:</strong> {{ containerWidth() }}px × {{ containerHeight() }}px</div>
            <div><strong>Tiles Carregados:</strong> {{ loadedTilesCount() }}</div>
            <div><strong>Erros de Tiles:</strong> <span class="text-orange-400">{{ tileErrorCount() }}</span></div>
            <div><strong>Último Erro:</strong> <span class="text-red-400">{{ mapError() ?? 'Nenhum' }}</span></div>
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
export class MapComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer') mapContainer!: ElementRef<HTMLDivElement>;

  public vanPosition = input<Posicao | null>(null);
  public childParada = input<Parada | null>(null);
  public school = input<Escola | null>(null);
  public allStops = input<Parada[]>([]);
  public fullScreen = input<boolean>(false);
  public absoluteFill = input<boolean>(false);
  public rotaId = input<string | null>(null);
  public rota = input<Rota | null>(null);
  public hideVan = input<boolean>(false);
  public blockedMessage = input<string | null>(null);

  private platformId = inject(PLATFORM_ID);
  private map: import('leaflet').Map | null = null;
  private leafletModule: LeafletLib | null = null;
  private vanMarker: import('leaflet').Marker | null = null;
  private homeMarker: import('leaflet').Marker | null = null;
  private schoolMarker: import('leaflet').Marker | null = null;
  private routeLine: import('leaflet').Polyline | null = null;
  private stopMarkers: import('leaflet').Marker[] = [];
  private currentTileLayer: import('leaflet').TileLayer | null = null;

  private realtimeChannel: RealtimeChannel | null = null;
  private fallbackPollingTimer: ReturnType<typeof setInterval> | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private hasCenteredOnBoarded = false;

  public APP_VERSION = APP_VERSION;
  public toastMsg = signal<string | null>(null);
  public showDiagnostics = signal<boolean>(false);
  public latestFetchedPos = signal<Posicao | null>(null);
  public activePositionTime = signal<string | null>(null);
  public realtimeStatus = signal<string>('Desconectado');
  public containerWidth = signal<number>(0);
  public containerHeight = signal<number>(0);
  public loadedTilesCount = signal<number>(0);
  public tileErrorCount = signal<number>(0);
  public mapError = signal<string | null>(null);
  public fatalMapError = signal<MapStageError | null>(null);
  public stageErrors = signal<MapStageError[]>([]);
  private consecutiveTileErrors = 0;
  private usingCartoFallback = false;

  constructor() {
    effect(() => {
      const hidden = this.hideVan();
      const pos = hidden ? null : this.vanPosition() || this.latestFetchedPos();
      const stop = this.childParada();
      const school = this.school();
      const stops = this.allStops();
      const _blocked = this.blockedMessage();
      void _blocked;

      if (!hidden && pos?.criado_em) {
        this.activePositionTime.set(pos.criado_em);
      } else if (hidden) {
        this.activePositionTime.set(null);
      }

      if (this.map && this.leafletModule) {
        this.syncMapLayers(pos, stop, school, stops);
      }
    });

    effect(() => {
      const rId = this.rotaId();
      const rot = this.rota();
      const hidden = this.hideVan();
      if (rId && rot?.ativa && !hidden && isPlatformBrowser(this.platformId)) {
        this.startRealtimeAndPolling(rId);
      } else {
        this.stopRealtimeAndPolling();
      }
    });
  }

  formatTime(iso?: string | null): string {
    return formatTimeShort(iso);
  }

  mapStatusMessage = signal<string>('Aguardando a localização da van');

  toggleDiagnostics(): void {
    this.showDiagnostics.update((v) => !v);
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    requestAnimationFrame(() => {
      void this.initMap();
    });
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
    this.homeMarker = null;
    this.schoolMarker = null;
    this.routeLine = null;
    this.stopMarkers = [];
    setTimeout(() => {
      void this.initMap();
    }, 100);
  }

  private async initMap(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !this.mapContainer?.nativeElement) return;
    if (this.map) return;

    this.mapError.set(null);
    this.fatalMapError.set(null);
    this.stageErrors.set([]);

    const el = this.mapContainer.nativeElement;
    const initialPos = this.vanPosition() || this.latestFetchedPos();
    const initialStop = this.childParada();
    const initialSchool = this.school();

    let L: LeafletLib;
    let mapInstance: import('leaflet').Map;

    // Etapa 1: criar mapa
    try {
      L = await loadLeaflet();
      this.leafletModule = L;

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
      const containerEl = el as unknown as { _leaflet_id?: unknown };
      if (containerEl._leaflet_id) {
        containerEl._leaflet_id = undefined;
      }

      this.containerWidth.set(el.clientWidth || 320);
      this.containerHeight.set(el.clientHeight || 320);

      const centerLat = isValidCoord(initialPos?.lat)
        ? initialPos.lat
        : isValidCoord(initialStop?.lat)
          ? initialStop.lat
          : isValidCoord(initialSchool?.lat)
            ? initialSchool.lat
            : -23.3647;
      const centerLng = isValidCoord(initialPos?.lng)
        ? initialPos.lng
        : isValidCoord(initialStop?.lng)
          ? initialStop.lng
          : isValidCoord(initialSchool?.lng)
            ? initialSchool.lng
            : -46.7405;

      mapInstance = L.map(el, {
        zoomControl: true,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
      }).setView([centerLat, centerLng], 13);

      this.map = mapInstance;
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

    this.syncMapLayers(initialPos, initialStop, initialSchool, this.allStops());

    // Invalidate size at 100ms and 400ms after mount
    setTimeout(() => this.triggerInvalidateSize(), 100);
    setTimeout(() => this.triggerInvalidateSize(), 400);
  }

  private triggerInvalidateSize(): void {
    if (this.map && typeof this.map.getContainer === 'function' && this.map.getContainer()) {
      try {
        this.map.invalidateSize(true);
      } catch (e) {
        this.recordStageError('ajustar zoom', e, false);
      }
    }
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

  async localizarVan(): Promise<void> {
    const rot = this.rota();
    const rId = this.rotaId();
    const blocked = this.blockedMessage();

    if (blocked) {
      this.toastMsg.set(blocked);
      return;
    }

    if (!rot || !rot.ativa) {
      this.toastMsg.set('A van ainda não saiu. Você será avisado quando a rota começar.');
      return;
    }

    if (this.hideVan()) {
      this.toastMsg.set('A localização da van não está disponível para este sentido.');
      return;
    }

    if (!rId) {
      this.toastMsg.set('Rota não identificada.');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('posicoes')
        .select('lat, lng, criado_em')
        .eq('rota_id', rId)
        .order('criado_em', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error('Erro ao buscar posição da van no Supabase:', error);
        this.toastMsg.set('Erro ao localizar a van: ' + (error.message || String(error)));
        return;
      }

      if (!data) {
        this.toastMsg.set('Aguardando a primeira localização da van.');
        return;
      }

      this.latestFetchedPos.set({ ...data, rota_id: rId } as Posicao);
      this.activePositionTime.set(data.criado_em);

      if (this.map && this.leafletModule && isValidCoord(data.lat) && isValidCoord(data.lng)) {
        const L = this.leafletModule;
        const latLng = L.latLng(data.lat, data.lng);
        try {
          this.map.setView(latLng, 16, { animate: false });
        } catch (zoomErr) {
          this.recordStageError('ajustar zoom', zoomErr, false);
        }
        try {
          this.updateVanMarker(data.lat, data.lng);
          const timeStr = formatTimeShort(data.criado_em);
          if (this.vanMarker) {
            this.vanMarker.bindPopup(`<strong>Van · atualizado às ${timeStr}</strong>`).openPopup();
          }
        } catch (markerErr) {
          this.recordStageError('marcador da van', markerErr, false);
        }
      }

      this.toastMsg.set(`Van localizada às ${formatTimeShort(data.criado_em)}`);
    } catch (err) {
      console.error('Erro inesperado ao localizar van:', err);
      this.toastMsg.set('Erro inesperado ao localizar a van.');
    }
  }

  private startRealtimeAndPolling(rId: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.stopRealtimeAndPolling();

    this.realtimeStatus.set('Conectando...');
    this.realtimeChannel = supabase
      .channel(`public:posicoes:rota_id=eq.${rId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'posicoes', filter: `rota_id=eq.${rId}` },
        (payload: { new: Posicao }) => {
          const newPos = payload.new;
          if (newPos?.lat != null && newPos?.lng != null) {
            this.latestFetchedPos.set(newPos);
            this.activePositionTime.set(newPos.criado_em ?? null);
            this.realtimeStatus.set('Conectado (Realtime)');
            if (this.map) {
              this.updateVanMarker(newPos.lat, newPos.lng);
            }
          }
        }
      )
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          this.realtimeStatus.set('Conectado (Realtime)');
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          this.realtimeStatus.set('Desconectado / Erro');
        }
      });

    // Fallback polling every 10 seconds
    this.fallbackPollingTimer = setInterval(() => {
      void this.pollLatestPosition(rId);
    }, 10000);
  }

  private async pollLatestPosition(rId: string): Promise<void> {
    try {
      const { data } = await supabase
        .from('posicoes')
        .select('lat, lng, criado_em')
        .eq('rota_id', rId)
        .order('criado_em', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data) {
        const current = this.latestFetchedPos();
        if (!current || current.criado_em !== data.criado_em) {
          this.latestFetchedPos.set({ ...data, rota_id: rId } as Posicao);
          this.activePositionTime.set(data.criado_em);
          if (this.map) {
            this.updateVanMarker(data.lat, data.lng);
          }
        }
      }
    } catch {
      // Ignore polling network blips
    }
  }

  private stopRealtimeAndPolling(): void {
    if (this.realtimeChannel) {
      void supabase.removeChannel(this.realtimeChannel);
      this.realtimeChannel = null;
    }
    if (this.fallbackPollingTimer) {
      clearInterval(this.fallbackPollingTimer);
      this.fallbackPollingTimer = null;
    }
    this.realtimeStatus.set('Desconectado');
  }

  private syncMapLayers(
    pos: Posicao | null,
    stop: Parada | null,
    school: Escola | null,
    stops: Parada[]
  ): void {
    const L = this.leafletModule;
    if (!this.map || !L) return;

    const safeStops = lista(stops);
    const rot = this.rota();
    const hidden = this.hideVan();
    const blocked = this.blockedMessage();
    if (blocked) {
      this.mapStatusMessage.set(blocked);
    } else if (!rot || !rot.ativa) {
      this.mapStatusMessage.set('A van ainda não saiu');
    } else if (hidden || !pos) {
      this.mapStatusMessage.set('Aguardando a localização da van');
    } else {
      this.mapStatusMessage.set(`Van atualizada às ${formatTimeShort(pos.criado_em)}`);
    }

    // Etapa: marcador da van
    try {
      if (hidden || !pos || !isValidCoord(pos.lat) || !isValidCoord(pos.lng)) {
        if (this.vanMarker) {
          this.vanMarker.remove();
          this.vanMarker = null;
        }
      } else {
        this.updateVanMarker(pos.lat, pos.lng);
      }
      this.clearStageError('marcador da van');
    } catch (e) {
      this.recordStageError('marcador da van', e, false);
    }

    // Etapa: pinos das escolas
    try {
      if (school && isValidCoord(school.lat) && isValidCoord(school.lng)) {
        this.updateSchoolMarker(school.lat, school.lng, school.nome);
      }
      this.clearStageError('pinos das escolas');
    } catch (e) {
      this.recordStageError('pinos das escolas', e, false);
    }

    // Etapa: pinos das paradas
    try {
      if (stop && isValidCoord(stop.lat) && isValidCoord(stop.lng)) {
        this.updateHomeMarker(stop.lat, stop.lng, stop.nome);
      }

      for (const m of this.stopMarkers) {
        m.remove();
      }
      this.stopMarkers = [];
      for (const s of safeStops) {
        if (isValidCoord(s.lat) && isValidCoord(s.lng)) {
          const stopPin = L.divIcon({
            className: 'vankids-stop-pin',
            html: `<div style="background:#3B82F6;color:#ffffff;width:28px;height:28px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;border:2px solid #ffffff;box-shadow:0 4px 10px rgba(0,0,0,0.2);">${s.ordem}</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          });
          const marker = L.marker([s.lat, s.lng], { icon: stopPin })
            .bindTooltip(`${s.ordem}. ${s.nome}`, { direction: 'top' })
            .addTo(this.map);
          this.stopMarkers.push(marker);
        }
      }

      const points: [number, number][] = [];
      if (stop && isValidCoord(stop.lat) && isValidCoord(stop.lng)) {
        points.push([stop.lat, stop.lng]);
      } else {
        for (const s of safeStops) {
          if (isValidCoord(s.lat) && isValidCoord(s.lng)) {
            points.push([s.lat, s.lng]);
          }
        }
      }
      if (pos && isValidCoord(pos.lat) && isValidCoord(pos.lng)) {
        points.push([pos.lat, pos.lng]);
      }
      if (school && isValidCoord(school.lat) && isValidCoord(school.lng)) {
        points.push([school.lat, school.lng]);
      }

      if (this.routeLine) {
        this.routeLine.remove();
        this.routeLine = null;
      }

      if (points.length >= 2) {
        this.routeLine = L.polyline(points, {
          color: '#3B82F6',
          weight: 4,
          opacity: 0.85,
          dashArray: '8, 8',
        }).addTo(this.map);
      }
      this.clearStageError('pinos das paradas');
    } catch (e) {
      this.recordStageError('pinos das paradas', e, false);
    }
  }

  private updateVanMarker(lat: number, lng: number): void {
    const L = this.leafletModule;
    if (!this.map || !L || !isValidCoord(lat) || !isValidCoord(lng)) return;

    const targetLatLng = L.latLng(lat, lng);
    if (this.vanMarker) {
      this.vanMarker.setLatLng(targetLatLng);
    } else {
      const vanIcon = L.divIcon({
        className: 'vankids-van-marker',
        html: '<div style="background:#FFC83D;color:#1E293B;width:44px;height:44px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:3px solid #ffffff;box-shadow:0 8px 18px rgba(30,41,59,0.28);"><span class="material-icons" style="font-size:24px;">directions_bus</span></div>',
        iconSize: [44, 44],
        iconAnchor: [22, 22],
      });
      this.vanMarker = L.marker(targetLatLng, { icon: vanIcon }).addTo(this.map);
    }

    if (!this.hasCenteredOnBoarded) {
      this.hasCenteredOnBoarded = true;
      try {
        this.map.setView(targetLatLng, 16, { animate: false });
      } catch (e) {
        this.recordStageError('ajustar zoom', e, false);
      }
    }
  }

  private updateHomeMarker(lat: number, lng: number, nome: string): void {
    const L = this.leafletModule;
    if (!this.map || !L) return;

    const homeLatLng = L.latLng(lat, lng);
    if (this.homeMarker) {
      this.homeMarker.setLatLng(homeLatLng);
    } else {
      const homeIcon = L.divIcon({
        className: 'vankids-home-marker',
        html: '<div style="background:#3B82F6;color:#ffffff;width:36px;height:36px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(59,130,246,0.35);"><span class="material-icons" style="font-size:19px;">home</span></div>',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      this.homeMarker = L.marker(homeLatLng, { icon: homeIcon })
        .bindTooltip(`Embarque: ${nome}`, { direction: 'top' })
        .addTo(this.map);
    }
  }

  private updateSchoolMarker(lat: number, lng: number, nome: string): void {
    const L = this.leafletModule;
    if (!this.map || !L) return;

    const schoolLatLng = L.latLng(lat, lng);
    if (this.schoolMarker) {
      this.schoolMarker.setLatLng(schoolLatLng);
    } else {
      const schoolIcon = L.divIcon({
        className: 'vankids-school-marker',
        html: '<div style="background:#22C55E;color:#ffffff;width:36px;height:36px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(34,197,94,0.35);"><span class="material-icons" style="font-size:19px;">school</span></div>',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      this.schoolMarker = L.marker(schoolLatLng, { icon: schoolIcon })
        .bindTooltip(`Escola: ${nome}`, { direction: 'top' })
        .addTo(this.map);
    }
  }

  ngOnDestroy(): void {
    this.stopRealtimeAndPolling();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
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
  }
}
