import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../auth.service';
import { PapelUsuario } from '../../models/vankids.models';
import { formatSupabaseError } from '../../utils/error-messages';
import { VanMascotComponent } from '../van-mascot/van-mascot';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule, VanMascotComponent],
  template: `
    <div class="min-h-[calc(100vh-3.5rem)] flex items-center justify-center px-4 py-8">
      <div class="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-stretch animate-view-enter">
        <!-- Scenic Hero Illustration Card -->
        <div class="relative overflow-hidden bg-gradient-to-br from-[#FFC83D] via-[#FFD45E] to-[#FBBF24] text-[#1E293B] rounded-[24px] p-7 sm:p-9 flex flex-col justify-between shadow-lg shadow-amber-500/15">
          <div class="space-y-3 relative z-10">
            <span class="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1E293B]/80">
              <mat-icon class="text-[16px]">verified_user</mat-icon>
              <span>Monitoramento escolar seguro</span>
            </span>
            <h1 class="font-display text-3xl sm:text-4xl font-extrabold leading-tight text-balance">
              Cada trajeto acompanhado com carinho
            </h1>
            <p class="text-sm sm:text-base text-[#1E293B]/85 leading-relaxed max-w-md">
              Pais acompanham a van no mapa em tempo real e motoristas fazem a chamada em segundos.
            </p>
          </div>

          <div class="my-6 relative z-10">
            <app-van-mascot variant="hero" />
          </div>

          <div class="grid grid-cols-3 gap-2 pt-4 border-t border-[#1E293B]/15 text-xs font-bold relative z-10">
            <div class="flex items-center gap-1.5">
              <mat-icon class="text-[18px]">my_location</mat-icon>
              <span>GPS ao vivo</span>
            </div>
            <div class="flex items-center gap-1.5">
              <mat-icon class="text-[18px]">qr_code_2</mat-icon>
              <span>QR Code</span>
            </div>
            <div class="flex items-center gap-1.5">
              <mat-icon class="text-[18px]">notifications_active</mat-icon>
              <span>Avisos na hora</span>
            </div>
          </div>
        </div>

        <!-- Login / Signup Card -->
        <div class="bg-white dark:bg-slate-900 rounded-[24px] border border-amber-200/70 dark:border-slate-800 p-6 sm:p-8 flex flex-col justify-center space-y-6 shadow-sm">
          <div class="space-y-1">
            <h2 class="font-display text-2xl sm:text-3xl font-extrabold text-[#1E293B] dark:text-slate-50">
              {{ isRegistering() ? 'Criar sua conta' : 'Entrar no VanKids' }}
            </h2>
            <p class="text-sm text-slate-500 dark:text-slate-400">
              {{ isRegistering() ? 'Escolha seu perfil abaixo para começar.' : 'Selecione seu perfil e acesse com seu e-mail.' }}
            </p>
          </div>

          <!-- Two visual profile cards -->
          <div class="grid grid-cols-2 gap-3">
            <button
              type="button"
              (click)="setPapel('motorista')"
              class="btn-tactile min-h-[84px] p-3.5 rounded-[24px] border-2 text-left flex flex-col justify-between gap-2 transition-all"
              [class.border-[#FFC83D]]="selectedPapel() === 'motorista'"
              [class.bg-[#FFFBEB]]="selectedPapel() === 'motorista'"
              [class.dark:bg-amber-500/15]="selectedPapel() === 'motorista'"
              [class.border-slate-200]="selectedPapel() !== 'motorista'"
              [class.dark:border-slate-800]="selectedPapel() !== 'motorista'"
            >
              <div
                class="w-10 h-10 rounded-2xl flex items-center justify-center"
                [class.bg-[#FFC83D]]="selectedPapel() === 'motorista'"
                [class.text-[#1E293B]]="selectedPapel() === 'motorista'"
                [class.bg-slate-100]="selectedPapel() !== 'motorista'"
                [class.dark:bg-slate-800]="selectedPapel() !== 'motorista'"
                [class.text-slate-500]="selectedPapel() !== 'motorista'"
              >
                <mat-icon>directions_bus</mat-icon>
              </div>
              <div class="font-display font-bold text-sm text-[#1E293B] dark:text-slate-100">
                Motorista
              </div>
            </button>

            <button
              type="button"
              (click)="setPapel('pai')"
              class="btn-tactile min-h-[84px] p-3.5 rounded-[24px] border-2 text-left flex flex-col justify-between gap-2 transition-all"
              [class.border-[#3B82F6]]="selectedPapel() === 'pai'"
              [class.bg-blue-50/70]="selectedPapel() === 'pai'"
              [class.dark:bg-blue-500/15]="selectedPapel() === 'pai'"
              [class.border-slate-200]="selectedPapel() !== 'pai'"
              [class.dark:border-slate-800]="selectedPapel() !== 'pai'"
            >
              <div
                class="w-10 h-10 rounded-2xl flex items-center justify-center"
                [class.bg-[#3B82F6]]="selectedPapel() === 'pai'"
                [class.text-white]="selectedPapel() === 'pai'"
                [class.bg-slate-100]="selectedPapel() !== 'pai'"
                [class.dark:bg-slate-800]="selectedPapel() !== 'pai'"
                [class.text-slate-500]="selectedPapel() !== 'pai'"
              >
                <mat-icon>family_restroom</mat-icon>
              </div>
              <div class="font-display font-bold text-sm text-[#1E293B] dark:text-slate-100">
                Pai / Responsável
              </div>
            </button>
          </div>

          @if (errorMsg()) {
            <div class="rounded-2xl bg-[#FF6B6B]/12 border border-[#FF6B6B]/40 p-3.5 text-sm text-red-700 dark:text-red-300 flex items-start gap-2.5">
              <mat-icon class="text-[20px] shrink-0 text-[#FF6B6B]">error_outline</mat-icon>
              <span>{{ errorMsg() }}</span>
            </div>
          }

          @if (successMsg()) {
            <div class="rounded-2xl bg-[#22C55E]/12 border border-[#22C55E]/40 p-3.5 text-sm text-emerald-700 dark:text-emerald-300 flex items-start gap-2.5">
              <mat-icon class="text-[20px] shrink-0 text-[#22C55E]">mark_email_read</mat-icon>
              <span>{{ successMsg() }}</span>
            </div>
          }

          <form [formGroup]="authForm" (ngSubmit)="onSubmit()" class="space-y-4">
            @if (isRegistering()) {
              <div>
                <label for="nome-input" class="block text-sm font-bold text-[#1E293B] dark:text-slate-200 mb-1.5">
                  Nome completo
                </label>
                <input
                  id="nome-input"
                  type="text"
                  formControlName="nome"
                  placeholder="Ex.: Maria Oliveira"
                  class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-[#1E293B] dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#FFC83D]"
                />
              </div>
            }

            <div>
              <label for="email-input" class="block text-sm font-bold text-[#1E293B] dark:text-slate-200 mb-1.5">
                E-mail
              </label>
              <input
                id="email-input"
                type="email"
                formControlName="email"
                placeholder="seuemail@exemplo.com"
                class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-[#1E293B] dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#FFC83D]"
              />
            </div>

            <div>
              <label for="password-input" class="block text-sm font-bold text-[#1E293B] dark:text-slate-200 mb-1.5">
                Senha
              </label>
              <input
                id="password-input"
                type="password"
                formControlName="password"
                placeholder="Mínimo de 6 caracteres"
                class="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-[#1E293B] dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#FFC83D]"
              />
            </div>

            @if (isRegistering() && selectedPapel() === 'pai') {
              <div class="rounded-2xl bg-[#FFFBEB] dark:bg-slate-800/70 border border-amber-200/70 dark:border-slate-700 p-3.5 space-y-2">
                <div class="flex items-start gap-3">
                  <input
                    id="lgpd-check"
                    type="checkbox"
                    formControlName="lgpdAccepted"
                    class="mt-0.5 h-5 w-5 rounded border-slate-300 text-[#FFC83D] focus:ring-[#FFC83D]"
                  />
                  <label for="lgpd-check" class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Li e aceito os termos de privacidade (LGPD) para tratamento dos dados do meu filho e acompanhamento da rota escolar.
                  </label>
                </div>
                <button
                  type="button"
                  (click)="showLgpdDetails.set(!showLgpdDetails())"
                  class="text-xs font-bold text-[#3B82F6] hover:underline pl-8"
                >
                  {{ showLgpdDetails() ? 'Ocultar resumo' : 'Ver detalhes da LGPD' }}
                </button>
                @if (showLgpdDetails()) {
                  <p class="text-xs text-slate-500 dark:text-slate-400 pl-8 leading-relaxed">
                    Os dados são compartilhados somente com o motorista aprovado por você para o transporte escolar. A localização fica visível apenas com a rota ativa.
                  </p>
                }
              </div>
            }

            <button
              type="submit"
              [disabled]="submitting()"
              class="btn-tactile w-full min-h-[52px] bg-[#FFC83D] hover:bg-amber-400 disabled:opacity-60 text-[#1E293B] font-extrabold rounded-2xl text-base flex items-center justify-center gap-2 shadow-md shadow-amber-500/20"
            >
              @if (submitting()) {
                <mat-icon class="animate-spin text-[20px]">autorenew</mat-icon>
                <span>Processando...</span>
              } @else {
                <mat-icon class="text-[20px]">{{ isRegistering() ? 'person_add' : 'login' }}</mat-icon>
                <span>{{ isRegistering() ? 'Criar conta' : 'Entrar agora' }}</span>
              }
            </button>
          </form>

          <div class="pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
            <button
              type="button"
              (click)="toggleMode()"
              class="btn-tactile min-h-[48px] px-4 text-sm font-bold text-[#3B82F6] hover:underline"
            >
              {{ isRegistering() ? 'Já possui conta? Entrar' : 'Novo por aqui? Criar uma conta' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private auth = inject(AuthService);

  public isRegistering = signal(false);
  public selectedPapel = signal<PapelUsuario>('pai');
  public submitting = signal(false);
  public errorMsg = signal<string | null>(null);
  public successMsg = signal<string | null>(null);
  public showLgpdDetails = signal(false);

  public authForm = new FormGroup({
    nome: new FormControl('', { nonNullable: true }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(6)],
    }),
    lgpdAccepted: new FormControl(false, { nonNullable: true }),
  });

  setPapel(papel: PapelUsuario): void {
    this.selectedPapel.set(papel);
    this.errorMsg.set(null);
  }

  toggleMode(): void {
    this.isRegistering.update((v) => !v);
    this.errorMsg.set(null);
    this.successMsg.set(null);
  }

  async onSubmit(): Promise<void> {
    this.errorMsg.set(null);
    this.successMsg.set(null);

    const { nome, email, password, lgpdAccepted } = this.authForm.getRawValue();

    if (!email.trim() || !password) {
      this.errorMsg.set('Preencha seu e-mail e senha para continuar.');
      return;
    }

    if (password.length < 6) {
      this.errorMsg.set('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }

    if (this.isRegistering()) {
      if (!nome.trim()) {
        this.errorMsg.set('Informe seu nome completo.');
        return;
      }
      if (this.selectedPapel() === 'pai' && !lgpdAccepted) {
        this.errorMsg.set('Para cadastrar como responsável, aceite os termos de privacidade (LGPD).');
        return;
      }
    }

    this.submitting.set(true);
    try {
      if (this.isRegistering()) {
        const result = await this.auth.signUp({
          email,
          password,
          nome,
          papel: this.selectedPapel(),
        });
        if (result.needsEmailConfirmation) {
          this.successMsg.set(
            'Conta criada! Verifique seu e-mail para confirmar o cadastro antes de entrar.'
          );
          this.isRegistering.set(false);
        }
      } else {
        await this.auth.signIn(email, password);
      }
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err));
    } finally {
      this.submitting.set(false);
    }
  }
}
