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
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { Escola, Parada, Posicao } from '../../models/vankids.models';
import { formatTimeShort } from '../../utils/error-messages';
import { VanMascotComponent } from '../van-mascot/van-mascot';

@Component({
  selector: 'app-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, VanMascotComponent],
  template: `
    <div
      class="relative w-full rounded-[24px] overflow-hidden border border-amber-200/80 dark:border-slate-800 bg-amber-50 dark:bg-slate-900 shadow-sm"
      [class.h-[calc(100vh-14.5rem)]]="fullScreen()"
      [class.min-h-[380px]]="fullScreen()"
      [class.h-72]="!fullScreen()"
      [class.sm:h-96]="!fullScreen()"
    >
      <div #mapContainer class="w-full h-full z-10"></div>

      @if (!vanPosition()) {
        <div class="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#FFFBEB]/92 dark:bg-[#0F172A]/92 backdrop-blur-xs p-6 text-center space-y-3">
          <app-van-mascot sizeClass="w-24 h-16 mx-auto" />
          <p class="font-display text-base font-bold text-[#1E293B] dark:text-slate-100">
            Aguardando sinal de GPS da van
          </p>
          <p class="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
            Assim que o motorista iniciar o trajeto, o deslocamento aparece aqui em tempo real.
          </p>
        </div>
      } @else {
        <div class="absolute top-3 left-3 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-amber-200/80 dark:border-slate-700 shadow-sm flex items-center gap-2 text-xs font-semibold text-[#1E293B] dark:text-slate-200">
          <mat-icon class="text-[18px] text-[#22C55E]">gps_fixed</mat-icon>
          <span>Van ao vivo</span>
          @if (vanPosition()?.criado_em) {
            <span aria-hidden="true">·</span>
            <span class="tabular-nums">{{ formatTime(vanPosition()?.criado_em) }}</span>
          }
        </div>
      }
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

  private platformId = inject(PLATFORM_ID);
  private map: import('leaflet').Map | null = null;
  private vanMarker: import('leaflet').Marker | null = null;
  private homeMarker: import('leaflet').Marker | null = null;
  private schoolMarker: import('leaflet').Marker | null = null;
  private routeLine: import('leaflet').Polyline | null = null;
  private stopMarkers: import('leaflet').Marker[] = [];
  private leafletModule: typeof import('leaflet') | null = null;

  constructor() {
    effect(() => {
      const pos = this.vanPosition();
      const stop = this.childParada();
      const school = this.school();
      const stops = this.allStops();

      if (this.map && this.leafletModule) {
        this.syncMapLayers(pos, stop, school, stops);
      }
    });
  }

  formatTime(iso?: string): string {
    return formatTimeShort(iso);
  }

  async ngAfterViewInit(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    try {
      const L = await import('leaflet');
      this.leafletModule = L;

      if (!this.mapContainer?.nativeElement) return;

      const initialPos = this.vanPosition();
      const initialStop = this.childParada();
      const initialSchool = this.school();
      const centerLat = initialPos?.lat ?? initialStop?.lat ?? initialSchool?.lat ?? -23.5505;
      const centerLng = initialPos?.lng ?? initialStop?.lng ?? initialSchool?.lng ?? -46.6333;

      this.map = L.map(this.mapContainer.nativeElement, {
        zoomControl: true,
      }).setView([centerLat, centerLng], 15);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap',
      }).addTo(this.map);

      this.syncMapLayers(initialPos, initialStop, initialSchool, this.allStops());
    } catch {
      // Map initialization error ignored gracefully
    }
  }

  private syncMapLayers(
    pos: Posicao | null,
    stop: Parada | null,
    school: Escola | null,
    stops: Parada[]
  ): void {
    const L = this.leafletModule;
    if (!L || !this.map) return;

    if (pos) {
      this.updateVanMarker(pos.lat, pos.lng);
    }

    if (stop?.lat != null && stop?.lng != null) {
      this.updateHomeMarker(stop.lat, stop.lng, stop.nome);
    }

    if (school?.lat != null && school?.lng != null) {
      this.updateSchoolMarker(school.lat, school.lng, school.nome);
    }

    // Extra stop markers for driver route overview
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

    // Draw route polyline connecting Home -> Van -> School (or stops)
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
    if (!L || !this.map) return;

    const targetLatLng = L.latLng(lat, lng);
    if (this.vanMarker) {
      this.vanMarker.setLatLng(targetLatLng);
    } else {
      const vanIcon = L.divIcon({
        className: 'vankids-van-marker',
        html: '<div style="background:#FFC83D;color:#1E293B;width:44px;height:44px;border-radius:9999px;display:flex;align-items:center;justify-content:center;border:3px solid #ffffff;box-shadow:0 8px 18px rgba(30,41,59,0.28);transition:transform 0.35s ease;"><span class="material-icons" style="font-size:24px;">directions_bus</span></div>',
        iconSize: [44, 44],
        iconAnchor: [22, 22],
      });
      this.vanMarker = L.marker(targetLatLng, { icon: vanIcon }).addTo(this.map);
    }
    this.map.panTo(targetLatLng, { animate: true, duration: 0.8 });
  }

  private updateHomeMarker(lat: number, lng: number, nome: string): void {
    const L = this.leafletModule;
    if (!L || !this.map) return;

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
    if (!L || !this.map) return;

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
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }
}
