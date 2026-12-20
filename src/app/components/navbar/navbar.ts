import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../auth.service';
import { getInitials } from '../../utils/error-messages';

@Component({
  selector: 'app-navbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <header class="sticky top-0 z-40 h-14 bg-[#FFFBEB]/90 dark:bg-[#0F172A]/90 backdrop-blur-md border-b border-amber-200/60 dark:border-slate-800 transition-colors">
      <div class="max-w-6xl mx-auto h-full px-4 flex items-center justify-between gap-4">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-10 h-10 rounded-2xl bg-[#FFC83D] text-[#1E293B] flex items-center justify-center shrink-0 shadow-sm">
            <svg class="w-7 h-5" viewBox="0 0 140 100" fill="none" aria-hidden="true">
              <path d="M22 44C22 30 33 20 47 20H92C107 20 118 31 122 44L127 59C129 66 124 72 117 72H29C24 72 22 68 22 63V44Z" fill="#FFFBEB"/>
              <rect x="22" y="56" width="105" height="6" rx="3" fill="#3B82F6"/>
              <rect x="34" y="30" width="22" height="18" rx="5" fill="#E0F2FE" stroke="#1E293B" stroke-width="3"/>
              <rect x="62" y="30" width="22" height="18" rx="5" fill="#E0F2FE" stroke="#1E293B" stroke-width="3"/>
              <path d="M90 30H107C112 30 116 33 118 38L121 47H90V30Z" fill="#E0F2FE" stroke="#1E293B" stroke-width="3"/>
              <circle cx="101" cy="39" r="3.5" fill="#1E293B"/>
              <circle cx="111" cy="39" r="3.5" fill="#1E293B"/>
              <circle cx="45" cy="74" r="10" fill="#1E293B"/>
              <circle cx="101" cy="74" r="10" fill="#1E293B"/>
            </svg>
          </div>
          <span class="font-display font-extrabold text-xl tracking-tight text-[#1E293B] dark:text-slate-50 whitespace-nowrap">
            VanKids
          </span>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            (click)="auth.toggleDarkMode()"
            class="btn-tactile min-h-[48px] min-w-[48px] flex items-center justify-center rounded-2xl text-[#1E293B] dark:text-slate-200 hover:bg-amber-100/70 dark:hover:bg-slate-800 transition-colors"
            [attr.aria-label]="auth.darkMode() ? 'Ativar modo claro' : 'Ativar modo escuro'"
            [title]="auth.darkMode() ? 'Modo claro' : 'Modo escuro'"
          >
            <mat-icon>{{ auth.darkMode() ? 'light_mode' : 'dark_mode' }}</mat-icon>
          </button>

          @if (auth.perfil(); as perfil) {
            <div class="hidden sm:flex items-center gap-2.5 pl-2 border-l border-amber-200 dark:border-slate-800">
              <div class="w-9 h-9 rounded-full bg-[#FFC83D] text-[#1E293B] font-extrabold text-xs flex items-center justify-center shrink-0">
                {{ getInitials(perfil.nome) }}
              </div>
              <div class="text-left leading-tight">
                <div class="text-sm font-bold text-[#1E293B] dark:text-slate-100 truncate max-w-[140px]">
                  {{ perfil.nome }}
                </div>
                <div class="text-xs text-slate-500 dark:text-slate-400">
                  {{ perfil.papel === 'motorista' ? 'Motorista' : 'Responsável' }}
                </div>
              </div>
            </div>

            <button
              type="button"
              (click)="onSignOut()"
              class="btn-tactile min-h-[48px] px-3.5 rounded-2xl text-sm font-bold text-[#1E293B] dark:text-slate-200 hover:bg-amber-100/70 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Sair da conta"
            >
              <mat-icon class="text-[20px]">logout</mat-icon>
              <span class="hidden sm:inline">Sair</span>
            </button>
          }
        </div>
      </div>
    </header>
  `,
})
export class Navbar {
  auth = inject(AuthService);

  getInitials(nome: string): string {
    return getInitials(nome);
  }

  async onSignOut(): Promise<void> {
    await this.auth.signOut();
  }
}
