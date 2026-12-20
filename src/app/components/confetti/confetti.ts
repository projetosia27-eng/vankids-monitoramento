import { ChangeDetectionStrategy, Component, input } from '@angular/core';

interface ConfettiPiece {
  id: number;
  left: string;
  color: string;
  delay: string;
  duration: string;
  size: string;
}

@Component({
  selector: 'app-confetti',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (active()) {
      <div class="fixed inset-0 pointer-events-none z-50 overflow-hidden" aria-hidden="true">
        @for (p of pieces; track p.id) {
          <span
            class="confetti-piece absolute top-0 rounded-sm"
            [style.left]="p.left"
            [style.background-color]="p.color"
            [style.width]="p.size"
            [style.height]="p.size"
            [style.--fall-delay]="p.delay"
            [style.--fall-duration]="p.duration"
          ></span>
        }
      </div>
    }
  `,
})
export class ConfettiComponent {
  public active = input<boolean>(false);

  public readonly pieces: ConfettiPiece[] = Array.from({ length: 36 }, (_, idx) => {
    const colors = ['#FFC83D', '#3B82F6', '#22C55E', '#FF6B6B'];
    return {
      id: idx,
      left: `${(idx * 2.8 + (idx % 3) * 1.4) % 98}%`,
      color: colors[idx % colors.length],
      delay: `${(idx % 6) * 0.08}s`,
      duration: `${2.1 + (idx % 5) * 0.25}s`,
      size: `${idx % 2 === 0 ? 10 : 8}px`,
    };
  });
}
