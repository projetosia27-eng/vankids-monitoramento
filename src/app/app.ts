import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from './auth.service';
import { VanKidsService } from './vankids.service';
import { Navbar } from './components/navbar/navbar';
import { LoginComponent } from './components/login/login';
import { DriverDashboardComponent } from './components/driver-dashboard/driver-dashboard';
import { ParentDashboardComponent } from './components/parent-dashboard/parent-dashboard';
import { VanMascotComponent } from './components/van-mascot/van-mascot';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatIconModule,
    Navbar,
    LoginComponent,
    DriverDashboardComponent,
    ParentDashboardComponent,
    VanMascotComponent,
  ],
  template: `
    <div class="relative min-h-screen overflow-x-hidden bg-[#FFFBEB] dark:bg-[#0F172A] text-[#1E293B] dark:text-slate-100 flex flex-col transition-colors">
      <!-- Soft decorative background blobs -->
      <div class="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div class="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[#FFC83D]/20 dark:bg-[#FFC83D]/8 blur-3xl"></div>
        <div class="absolute top-1/3 -right-24 w-80 h-80 rounded-full bg-[#3B82F6]/12 dark:bg-[#3B82F6]/8 blur-3xl"></div>
        <div class="absolute -bottom-24 left-1/4 w-72 h-72 rounded-full bg-[#22C55E]/12 dark:bg-[#22C55E]/8 blur-3xl"></div>
      </div>

      <app-navbar class="relative z-40" />

      <main class="relative z-10 flex-1">
        @if (auth.loading()) {
          <div class="min-h-[75vh] flex flex-col items-center justify-center px-4 text-center space-y-4">
            <app-van-mascot sizeClass="w-36 h-24 mx-auto" />
            <div class="space-y-1">
              <div class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-100">
                Preparando o VanKids
              </div>
              <p class="text-sm text-slate-500 dark:text-slate-400">
                Conectando ao monitoramento em tempo real...
              </p>
            </div>
          </div>
        } @else if (auth.configError(); as cfgErr) {
          <div class="min-h-[75vh] flex items-center justify-center px-4">
            <div class="max-w-lg w-full bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-8 text-center space-y-4 shadow-sm">
              <app-van-mascot sizeClass="w-28 h-20 mx-auto" />
              <h1 class="font-display text-xl font-extrabold text-[#1E293B] dark:text-slate-50">
                Configuração do Supabase pendente
              </h1>
              <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {{ cfgErr }}
              </p>
              <button
                type="button"
                (click)="auth.initAuth()"
                class="btn-tactile min-h-[48px] px-6 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 text-[#1E293B] font-extrabold text-sm inline-flex items-center gap-2"
              >
                <mat-icon class="text-[19px]">refresh</mat-icon>
                <span>Tentar novamente</span>
              </button>
            </div>
          </div>
        } @else if (!auth.authUser()) {
          <app-login />
        } @else if (!auth.perfil()) {
          <div class="min-h-[75vh] flex items-center justify-center px-4">
            <div class="max-w-md w-full bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-8 text-center space-y-4 shadow-sm">
              <app-van-mascot sizeClass="w-28 h-20 mx-auto" />
              <h2 class="font-display text-lg font-extrabold text-[#1E293B] dark:text-slate-50">
                Perfil não localizado
              </h2>
              <p class="text-sm text-slate-500 dark:text-slate-400">
                {{ auth.authError() || 'Não foi possível carregar os dados do seu perfil.' }}
              </p>
              <div class="flex items-center justify-center gap-3">
                <button
                  type="button"
                  (click)="retryPerfil()"
                  class="btn-tactile min-h-[48px] px-5 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 text-[#1E293B] font-extrabold text-sm"
                >
                  Recarregar
                </button>
                <button
                  type="button"
                  (click)="auth.signOut()"
                  class="btn-tactile min-h-[48px] px-5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm"
                >
                  Sair
                </button>
              </div>
            </div>
          </div>
        } @else if (auth.perfil()?.papel === 'motorista') {
          <app-driver-dashboard />
        } @else {
          <app-parent-dashboard />
        }
      </main>
    </div>
  `,
  styleUrl: './app.css',
})
export class App implements OnInit {
  auth = inject(AuthService);
  private vanKids = inject(VanKidsService);
  private platformId = inject(PLATFORM_ID);

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const params = new URLSearchParams(window.location.search);
    const codigo = params.get('codigo')?.trim().toUpperCase();
    if (codigo) {
      this.vanKids.pendingInviteCode.set(codigo);
    }
  }

  async retryPerfil(): Promise<void> {
    const userId = this.auth.authUser()?.id;
    if (userId) {
      await this.auth.loadPerfil(userId);
    }
  }
}
