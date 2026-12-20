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
              Toque no mapa para posicionar o pino no local exato.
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

        <div
          #mapEl
          class="w-full h-72 sm:h-80 rounded-2xl overflow-hidden border border-amber-200/70 dark:border-slate-700 bg-amber-50 dark:bg-slate-800"
        ></div>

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
            <span>{{ locating() ? 'Obtendo...' : 'Minha posição' }}</span>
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
  private leafletLib: typeof import('leaflet') | null = null;

  public selectedLat = signal<number | null>(null);
  public selectedLng = signal<number | null>(null);
  public locating = signal<boolean>(false);
  public geoError = signal<string | null>(null);

  async ngAfterViewInit(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !this.mapEl) return;

    const L = await import('leaflet');
    this.leafletLib = L;

    const initLat = this.initialLat();
    const initLng = this.initialLng();
    const centerLat = initLat ?? -23.3647;
    const centerLng = initLng ?? -46.7408;

    this.map = L.map(this.mapEl.nativeElement, {
      center: [centerLat, centerLng],
      zoom: initLat !== null && initLng !== null ? 16 : 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(this.map);

    if (initLat !== null && initLng !== null) {
      this.placeMarker(initLat, initLng);
    }

    this.map.on('click', (event: import('leaflet').LeafletMouseEvent) => {
      this.placeMarker(event.latlng.lat, event.latlng.lng);
    });

    setTimeout(() => {
      this.map?.invalidateSize();
    }, 120);
  }

  ngOnDestroy(): void {
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
    this.marker = null;
  }

  private placeMarker(lat: number, lng: number): void {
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
      this.marker = L.marker([roundedLat, roundedLng], { icon }).addTo(this.map);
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
        this.map?.setView([pos.coords.latitude, pos.coords.longitude], 16, { animate: true });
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
