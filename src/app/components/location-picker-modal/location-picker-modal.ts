import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import {
  LeafletLib,
  MapStageError,
  formatMapStageError,
  isValidCoord,
  loadLeaflet,
} from '../../utils/leaflet-helpers';

@Component({
  selector: 'app-location-picker-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 max-w-lg w-full p-5 space-y-4 shadow-xl animate-view-enter">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h3 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50 truncate">
              {{ title() }}
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Toque no mapa ou arraste o marcador para confirmar o ponto exato.
            </p>
          </div>
          <button
            type="button"
            (click)="cancelled.emit()"
            class="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Fechar mapa"
          >
            <mat-icon>close</mat-icon>
          </button>
        </div>

        <div class="relative w-full h-72 sm:h-80 rounded-2xl overflow-hidden border border-amber-200/70 dark:border-slate-700 bg-amber-50 dark:bg-slate-800">
          <div #mapEl class="w-full h-full"></div>

          @if (stageError(); as err) {
            <div class="absolute inset-0 z-30 bg-slate-900/90 text-white p-4 flex flex-col items-center justify-center text-center space-y-2">
              <mat-icon class="text-[30px] text-red-400">error_outline</mat-icon>
              <div class="font-bold text-xs text-amber-300">Etapa: {{ err.stage }}</div>
              <div class="text-xs text-slate-200 max-w-sm break-words">{{ err.message }}</div>
              @if (err.stackLines.length > 0) {
                <pre class="text-[10px] text-slate-400 font-mono text-left max-w-full overflow-x-auto bg-slate-950/70 p-2 rounded-xl">{{ err.stackLines.join('\n') }}</pre>
              }
            </div>
          }
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          @if (selectedLat() !== null && selectedLng() !== null) {
            <span class="font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
              {{ selectedLat()!.toFixed(6) }}, {{ selectedLng()!.toFixed(6) }}
            </span>
          } @else {
            <span class="text-slate-500 dark:text-slate-400">Nenhum ponto selecionado</span>
          }

          <button
            type="button"
            (click)="useCurrentGps()"
            [disabled]="locating()"
            class="btn-tactile min-h-[40px] px-3 rounded-xl bg-amber-50 dark:bg-slate-800 text-[#1E293B] dark:text-slate-100 font-bold flex items-center gap-1.5"
          >
            <mat-icon class="text-[16px]">my_location</mat-icon>
            <span>{{ locating() ? 'Obtendo localização...' : 'Usar minha localização atual' }}</span>
          </button>
        </div>

        @if (geoError()) {
          <p class="text-xs font-semibold text-red-600 dark:text-red-400">{{ geoError() }}</p>
        }

        <div class="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            (click)="cancelled.emit()"
            class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#1E293B] dark:text-slate-100 font-bold text-sm"
          >
            Cancelar
          </button>
          <button
            type="button"
            [disabled]="selectedLat() === null || selectedLng() === null"
            (click)="confirm()"
            class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#22C55E] hover:bg-green-600 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-1.5"
          >
            <mat-icon class="text-[18px]">check</mat-icon>
            <span>Salvar local</span>
          </button>
        </div>
      </div>
    </div>
  `,
})
export class LocationPickerModalComponent implements AfterViewInit, OnDestroy {
  public title = input<string>('Marcar local no mapa');
  public initialLat = input<number | null>(null);
  public initialLng = input<number | null>(null);

  public locationPicked = output<{ lat: number; lng: number }>();
  public cancelled = output<void>();

  @ViewChild('mapEl') private mapEl?: ElementRef<HTMLDivElement>;

  private platformId = inject(PLATFORM_ID);
  private map: import('leaflet').Map | null = null;
  private marker: import('leaflet').Marker | null = null;
  private leafletLib: LeafletLib | null = null;

  public selectedLat = signal<number | null>(null);
  public selectedLng = signal<number | null>(null);
  public locating = signal<boolean>(false);
  public geoError = signal<string | null>(null);
  public stageError = signal<MapStageError | null>(null);

  async ngAfterViewInit(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !this.mapEl?.nativeElement) return;
    this.stageError.set(null);

    const el = this.mapEl.nativeElement;
    const initLat = this.initialLat();
    const initLng = this.initialLng();
    const hasInit = isValidCoord(initLat) && isValidCoord(initLng);
    const centerLat = hasInit ? initLat : -23.3647;
    const centerLng = hasInit ? initLng : -46.7405;

    let L: LeafletLib;
    let mapInstance: import('leaflet').Map;

    try {
      L = await loadLeaflet();
      this.leafletLib = L;

      const containerEl = el as unknown as { _leaflet_id?: unknown };
      if (containerEl._leaflet_id) {
        containerEl._leaflet_id = undefined;
      }

      mapInstance = L.map(el, {
        center: [centerLat, centerLng],
        zoom: hasInit ? 16 : 13,
        zoomControl: true,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
      });
      this.map = mapInstance;
    } catch (err) {
      this.stageError.set(formatMapStageError('criar mapa', err));
      return;
    }

    try {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(mapInstance);
    } catch (err) {
      formatMapStageError('camada de tiles', err);
    }

    if (hasInit) {
      try {
        this.placeMarker(initLat, initLng);
      } catch (err) {
        formatMapStageError('marcador da van', err);
      }
    }

    mapInstance.on('click', (event: import('leaflet').LeafletMouseEvent) => {
      try {
        this.placeMarker(event.latlng.lat, event.latlng.lng);
      } catch (err) {
        formatMapStageError('marcador da van', err);
      }
    });

    setTimeout(() => {
      try {
        this.map?.invalidateSize(true);
      } catch (err) {
        formatMapStageError('ajustar zoom', err);
      }
    }, 150);
  }

  ngOnDestroy(): void {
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
    this.marker = null;
  }

  private placeMarker(lat: number, lng: number): void {
    if (!isValidCoord(lat) || !isValidCoord(lng)) return;
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    this.selectedLat.set(roundedLat);
    this.selectedLng.set(roundedLng);

    if (!this.map || !this.leafletLib) return;
    const L = this.leafletLib;
    const icon = L.divIcon({
      className: 'vankids-picker-pin',
      html: '<div style="background:#3B82F6;color:#fff;width:36px;height:36px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 4px 12px rgba(59,130,246,0.45);"><span class="material-icons" style="font-size:20px;">place</span></div>',
      iconSize: [36, 36],
      iconAnchor: [18, 36],
    });

    if (this.marker) {
      this.marker.setLatLng([roundedLat, roundedLng]);
    } else {
      const marker = L.marker([roundedLat, roundedLng], { icon, draggable: true }).addTo(this.map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        if (isValidCoord(pos.lat) && isValidCoord(pos.lng)) {
          this.selectedLat.set(Number(pos.lat.toFixed(6)));
          this.selectedLng.set(Number(pos.lng.toFixed(6)));
        }
      });
      this.marker = marker;
    }
  }

  useCurrentGps(): void {
    if (!isPlatformBrowser(this.platformId) || !('geolocation' in navigator)) {
      this.geoError.set('Geolocalização não disponível neste navegador.');
      return;
    }
    this.locating.set(true);
    this.geoError.set(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.placeMarker(pos.coords.latitude, pos.coords.longitude);
        try {
          this.map?.setView([pos.coords.latitude, pos.coords.longitude], 16, { animate: false });
        } catch (err) {
          formatMapStageError('ajustar zoom', err);
        }
        this.locating.set(false);
      },
      () => {
        this.geoError.set('Não foi possível obter sua localização agora.');
        this.locating.set(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  confirm(): void {
    const lat = this.selectedLat();
    const lng = this.selectedLng();
    if (lat === null || lng === null) return;
    this.locationPicked.emit({ lat, lng });
  }
}
