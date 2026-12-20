import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-van-mascot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (variant() === 'hero') {
      <svg
        class="w-full max-w-[340px] h-auto mx-auto select-none"
        viewBox="0 0 360 220"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Mascote VanKids dirigindo na estrada rumo à escola"
      >
        <!-- Soft sky clouds -->
        <path d="M54 48C54 41.4 59.4 36 66 36C69.5 36 72.7 37.5 74.9 40C76.7 38.7 79 38 81.5 38C87.8 38 93 43.2 93 49.5C93 50.1 92.9 50.6 92.8 51.2C96.3 52.3 98.8 55.5 98.8 59.3C98.8 64 95 67.8 90.3 67.8H57.5C51.7 67.8 47 63.1 47 57.3C47 52.8 49.9 48.9 54 48Z" fill="#FFFFFF" fill-opacity="0.8"/>
        <path d="M256 34C256 28.5 260.5 24 266 24C269 24 271.7 25.3 273.5 27.4C275 26.3 276.9 25.7 279 25.7C284.3 25.7 288.6 30 288.6 35.3C288.6 35.8 288.5 36.2 288.5 36.7C291.4 37.6 293.5 40.3 293.5 43.5C293.5 47.4 290.3 50.6 286.4 50.6H259C254.1 50.6 250.2 46.7 250.2 41.8C250.2 38.1 252.6 34.9 256 34Z" fill="#FFFFFF" fill-opacity="0.7"/>

        <!-- Distant hills -->
        <path d="M12 162C46 122 104 126 146 154C188 120 258 118 348 162V176H12V162Z" fill="#22C55E" fill-opacity="0.22"/>

        <!-- Road -->
        <path d="M10 174C90 156 175 186 350 166V204C220 214 115 194 10 206V174Z" fill="#1E293B"/>
        <path d="M36 188C68 183 96 184 122 187M158 190C192 192 222 191 254 188M288 184C308 182 324 180 338 178" stroke="#FFC83D" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 0"/>

        <!-- Mascot School Van -->
        <g class="animate-van-bounce">
          <!-- Shadow -->
          <ellipse cx="182" cy="178" rx="84" ry="8" fill="#0F172A" fill-opacity="0.22"/>

          <!-- Van Body -->
          <path d="M98 112C98 92 114 78 134 78H222C246 78 264 95 270 116L278 138C281 147 274 156 264 156H108C101 156 98 151 98 144V112Z" fill="#FFC83D"/>
          <!-- Roof accent -->
          <rect x="136" y="70" width="76" height="10" rx="5" fill="#F59E0B"/>
          <!-- Side stripe -->
          <rect x="98" y="132" width="180" height="8" rx="4" fill="#3B82F6"/>

          <!-- Windows -->
          <rect x="114" y="92" width="38" height="28" rx="8" fill="#E0F2FE" stroke="#1E293B" stroke-width="2.5"/>
          <rect x="160" y="92" width="42" height="28" rx="8" fill="#E0F2FE" stroke="#1E293B" stroke-width="2.5"/>
          <path d="M210 92H240C248 92 254 97 257 104L262 117C263 119 261 120 259 120H210V92Z" fill="#E0F2FE" stroke="#1E293B" stroke-width="2.5"/>

          <!-- Cute Eyes on Windshield -->
          <circle cx="228" cy="106" r="6" fill="#1E293B"/>
          <circle cx="230" cy="104" r="2" fill="#FFFFFF"/>
          <circle cx="246" cy="106" r="6" fill="#1E293B"/>
          <circle cx="248" cy="104" r="2" fill="#FFFFFF"/>

          <!-- Happy Smile & Rosy Cheeks -->
          <path d="M233 139C236 144 244 144 247 139" stroke="#1E293B" stroke-width="2.8" stroke-linecap="round"/>
          <circle cx="221" cy="127" r="4.5" fill="#FF6B6B" fill-opacity="0.75"/>
          <circle cx="258" cy="127" r="4.5" fill="#FF6B6B" fill-opacity="0.75"/>

          <!-- Headlight -->
          <rect x="267" y="132" width="11" height="9" rx="4.5" fill="#FEF08A" stroke="#1E293B" stroke-width="2"/>

          <!-- Wheels -->
          <circle cx="136" cy="158" r="18" fill="#1E293B"/>
          <circle cx="136" cy="158" r="8" fill="#E2E8F0"/>
          <circle cx="232" cy="158" r="18" fill="#1E293B"/>
          <circle cx="232" cy="158" r="8" fill="#E2E8F0"/>
        </g>
      </svg>
    } @else {
      <svg
        [class]="sizeClass()"
        viewBox="0 0 140 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Mascote VanKids"
      >
        <ellipse cx="70" cy="88" rx="46" ry="5" fill="#1E293B" fill-opacity="0.12"/>
        <g class="animate-van-bounce">
          <path d="M22 44C22 30 33 20 47 20H92C107 20 118 31 122 44L127 59C129 66 124 72 117 72H29C24 72 22 68 22 63V44Z" fill="#FFC83D"/>
          <rect x="48" y="14" width="42" height="7" rx="3.5" fill="#F59E0B"/>
          <rect x="22" y="56" width="105" height="6" rx="3" fill="#3B82F6"/>

          <rect x="33" y="29" width="22" height="19" rx="6" fill="#E0F2FE" stroke="#1E293B" stroke-width="2.2"/>
          <rect x="61" y="29" width="23" height="19" rx="6" fill="#E0F2FE" stroke="#1E293B" stroke-width="2.2"/>
          <path d="M90 29H107C112 29 116 32 118 37L121 46C121 47 120 48 119 48H90V29Z" fill="#E0F2FE" stroke="#1E293B" stroke-width="2.2"/>

          <!-- Eyes -->
          <circle cx="100" cy="39" r="3.8" fill="#1E293B"/>
          <circle cx="101.2" cy="37.8" r="1.3" fill="#FFFFFF"/>
          <circle cx="111" cy="39" r="3.8" fill="#1E293B"/>
          <circle cx="112.2" cy="37.8" r="1.3" fill="#FFFFFF"/>

          <!-- Smile & cheeks -->
          <path d="M101 62C103.5 65.5 108.5 65.5 111 62" stroke="#1E293B" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="94" cy="52" r="3" fill="#FF6B6B" fill-opacity="0.75"/>
          <circle cx="118" cy="52" r="3" fill="#FF6B6B" fill-opacity="0.75"/>

          <!-- Wheels -->
          <circle cx="45" cy="74" r="11" fill="#1E293B"/>
          <circle cx="45" cy="74" r="4.8" fill="#E2E8F0"/>
          <circle cx="101" cy="74" r="11" fill="#1E293B"/>
          <circle cx="101" cy="74" r="4.8" fill="#E2E8F0"/>
        </g>
      </svg>
    }
  `,
})
export class VanMascotComponent {
  public variant = input<'hero' | 'mascot'>('mascot');
  public sizeClass = input<string>('w-28 h-20 mx-auto select-none');
}
