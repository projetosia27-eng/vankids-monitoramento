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

  private platformId = inject(PLATFORM_ID);
  private map: import('leaflet').Map | null = null;
  private leafletModule: typeof import('leaflet') | null = null;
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
  private consecutiveTileErrors = 0;
  private usingCartoFallback = false;

  constructor() {
    effect(() => {
      const pos = this.vanPosition() || this.latestFetchedPos();
      const stop = this.childParada();
      const school = this.school();
      const stops = this.allStops();

      if (pos?.criado_em) {
        this.activePositionTime.set(pos.criado_em);
      }

      if (this.map && this.leafletModule) {
        this.syncMapLayers(pos, stop, school, stops);
      }
    });

    effect(() => {
      const rId = this.rotaId();
      const rot = this.rota();
      if (rId && rot?.ativa && isPlatformBrowser(this.platformId)) {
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

  private async initMap(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !this.mapContainer?.nativeElement) return;
    if (this.map) return;

    this.mapError.set(null);

    try {
      const L = await import('leaflet');
      this.leafletModule = L;

      const el = this.mapContainer.nativeElement;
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

      const initialPos = this.vanPosition() || this.latestFetchedPos();
      const initialStop = this.childParada();
      const initialSchool = this.school();
      const centerLat = initialPos?.lat ?? initialStop?.lat ?? initialSchool?.lat ?? -23.3647;
      const centerLng = initialPos?.lng ?? initialStop?.lng ?? initialSchool?.lng ?? -46.7405;

      const mapInstance = L.map(el, {
        zoomControl: true,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
      }).setView([centerLat, centerLng], 13);

      this.map = mapInstance;
      this.setupTileLayer(L, mapInstance);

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
    } catch (e) {
      const msg = (e as Error)?.message || String(e);
      console.error('Erro ao inicializar o mapa do pai:', msg, e);
      this.mapError.set(msg);
    }
  }

  private triggerInvalidateSize(): void {
    if (this.map && typeof this.map.getContainer === 'function' && this.map.getContainer()) {
      try {
        this.map.invalidateSize(true);
      } catch {
        // ignore
      }
    }
  }

  private setupTileLayer(L: typeof import('leaflet'), mapInstance: import('leaflet').Map): void {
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
        this.setupTileLayer(L, mapInstance);
      }
    });

    tileLayer.addTo(mapInstance);
    this.currentTileLayer = tileLayer;
  }

  async localizarVan(): Promise<void> {
    const rot = this.rota();
    const rId = this.rotaId();

    if (!rot || !rot.ativa) {
      this.toastMsg.set('A van ainda não saiu. Você será avisado quando a rota começar.');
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

      if (this.map && this.leafletModule) {
        const L = this.leafletModule;
        const latLng = L.latLng(data.lat, data.lng);
        this.map.flyTo(latLng, 16, { animate: true, duration: 1.0 });
        this.updateVanMarker(data.lat, data.lng);

        const timeStr = formatTimeShort(data.criado_em);
        if (this.vanMarker) {
          this.vanMarker.bindPopup(`<strong>Van · atualizado às ${timeStr}</strong>`).openPopup();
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

    const rot = this.rota();
    if (!rot || !rot.ativa) {
      this.mapStatusMessage.set('A van ainda não saiu');
    } else if (!pos) {
      this.mapStatusMessage.set('Aguardando a localização da van');
    } else {
      this.mapStatusMessage.set(`Van atualizada às ${formatTimeShort(pos.criado_em)}`);
    }

    if (pos) {
      this.updateVanMarker(pos.lat, pos.lng);
    }

    if (stop?.lat != null && stop?.lng != null) {
      this.updateHomeMarker(stop.lat, stop.lng, stop.nome);
    }

    if (school?.lat != null && school?.lng != null) {
      this.updateSchoolMarker(school.lat, school.lng, school.nome);
    }

    for (const m of this.stopMarkers) {
      m.remove();
    }
    this.stopMarkers = [];
    for (const s of stops) {
      if (s.lat != null && s.lng != null) {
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
    if (stop?.lat != null && stop?.lng != null) {
      points.push([stop.lat, stop.lng]);
    } else {
      for (const s of stops) {
        if (s.lat != null && s.lng != null) {
          points.push([s.lat, s.lng]);
        }
      }
    }
    if (pos) {
      points.push([pos.lat, pos.lng]);
    }
    if (school?.lat != null && school?.lng != null) {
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
  }

  private updateVanMarker(lat: number, lng: number): void {
    const L = this.leafletModule;
    if (!this.map || !L) return;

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
      this.map.flyTo(targetLatLng, 16, { animate: true, duration: 1.0 });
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
