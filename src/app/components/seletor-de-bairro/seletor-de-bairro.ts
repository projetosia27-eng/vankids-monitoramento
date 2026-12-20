import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { VanKidsService } from '../../vankids.service';
import { Bairro } from '../../models/vankids.models';
import { formatSupabaseError, normalizeSearchText } from '../../utils/error-messages';

@Component({
  selector: 'app-seletor-de-bairro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule],
  template: `
    <div class="space-y-1.5">
      @if (label()) {
        <label [attr.for]="inputId()" class="block text-xs font-bold text-slate-600 dark:text-slate-400">
          {{ label() }}
        </label>
      }

      @if (loading()) {
        <div class="space-y-2">
          <div class="h-12 rounded-2xl bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
          <div class="h-10 rounded-xl bg-amber-100/40 dark:bg-slate-800/70 animate-pulse"></div>
        </div>
      } @else {
        @if (errorMsg(); as err) {
          <div class="rounded-xl bg-[#FF6B6B]/12 border border-[#FF6B6B]/40 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
            <span>{{ err }}</span>
            <button
              type="button"
              (click)="carregarBairros(true)"
              class="font-bold underline shrink-0"
            >
              Tentar novamente
            </button>
          </div>
        }

        <div class="relative">
          <input
            [id]="inputId()"
            type="text"
            [value]="searchTerm()"
            (focus)="dropdownOpen.set(true)"
            (input)="onSearchInput($event)"
            [placeholder]="placeholder()"
            autocomplete="off"
            class="w-full min-h-[48px] px-4 pr-10 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#FFC83D]/70"
          />
          @if (value()) {
            <button
              type="button"
              (click)="limparSelecao()"
              class="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              title="Limpar bairro"
            >
              <mat-icon class="text-[18px]">close</mat-icon>
            </button>
          } @else {
            <button
              type="button"
              (click)="toggleDropdown()"
              class="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              title="Abrir lista de bairros"
            >
              <mat-icon class="text-[19px]">{{ dropdownOpen() ? 'expand_less' : 'search' }}</mat-icon>
            </button>
          }

          @if (dropdownOpen()) {
            <div class="absolute z-40 left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 rounded-2xl border border-amber-200/90 dark:border-slate-700 shadow-lg overflow-hidden">
              <div class="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                @if (bairrosFiltrados().length === 0) {
                  <div class="p-4 text-center space-y-2">
                    <p class="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Nenhum bairro encontrado para essa busca.
                    </p>
                    <button
                      type="button"
                      (click)="abrirNovoBairro()"
                      class="btn-tactile min-h-[44px] px-4 rounded-xl bg-[#3B82F6] hover:bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <mat-icon class="text-[16px]">add</mat-icon>
                      <span>Adicionar bairro</span>
                    </button>
                  </div>
                } @else {
                  @for (b of bairrosFiltrados(); track b.id) {
                    <button
                      type="button"
                      (click)="selecionarBairro(b)"
                      class="w-full min-h-[48px] text-left px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-amber-50 dark:hover:bg-slate-800 transition-colors"
                      [class.bg-amber-50]="value() === b.id"
                      [class.dark:bg-slate-800]="value() === b.id"
                    >
                      <span class="text-sm font-semibold text-[#1E293B] dark:text-slate-100 truncate">
                        {{ b.nome }}
                      </span>
                      @if (value() === b.id) {
                        <mat-icon class="text-[18px] text-[#22C55E] shrink-0">check_circle</mat-icon>
                      }
                    </button>
                  }
                }
              </div>

              <div class="border-t border-slate-100 dark:border-slate-800 bg-[#FFFBEB]/60 dark:bg-slate-800/60 px-3 py-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  (click)="abrirNovoBairro()"
                  class="text-xs font-bold text-[#3B82F6] hover:underline inline-flex items-center gap-1"
                >
                  <mat-icon class="text-[16px]">add_circle_outline</mat-icon>
                  <span>Adicionar bairro</span>
                </button>
                <button
                  type="button"
                  (click)="dropdownOpen.set(false)"
                  class="text-xs font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400"
                >
                  Fechar
                </button>
              </div>
            </div>
          }
        </div>

        @if (selectedBairroObj(); as sel) {
          <div class="px-2 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <mat-icon class="text-[14px] text-[#22C55E]">check_circle</mat-icon>
            <span>{{ sel.nome }} (Caieiras)</span>
          </div>
        }

        <div class="flex items-center justify-between">
          <button
            type="button"
            (click)="toggleNovoBairroForm()"
            class="text-xs font-bold text-[#3B82F6] hover:underline inline-flex items-center gap-1"
          >
            <mat-icon class="text-[15px]">{{ showNovoForm() ? 'expand_less' : 'add_circle_outline' }}</mat-icon>
            <span>{{ showNovoForm() ? 'Fechar novo bairro' : 'Adicionar bairro' }}</span>
          </button>
        </div>

        @if (showNovoForm()) {
          <div
            [formGroup]="novoBairroForm"
            class="rounded-2xl bg-[#FFFBEB] dark:bg-slate-800/70 border border-amber-200/80 dark:border-slate-700 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <input
              type="text"
              formControlName="nome"
              placeholder="Nome do bairro em Caieiras"
              class="flex-1 min-h-[48px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
            />
            <button
              type="button"
              (click)="salvarNovoBairro()"
              [disabled]="savingNovo()"
              class="btn-tactile min-h-[48px] px-4 rounded-xl bg-[#3B82F6] hover:bg-blue-600 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <mat-icon class="text-[16px]">add</mat-icon>
              <span>{{ savingNovo() ? 'Salvando...' : 'Salvar bairro' }}</span>
            </button>
          </div>
        }
      }
    </div>
  `,
})
export class SeletorDeBairroComponent implements OnInit {
  private vanKids = inject(VanKidsService);

  public inputId = input<string>('seletor-bairro');
  public label = input<string>('Bairro');
  public placeholder = input<string>('Buscar bairro em Caieiras...');
  public value = input<string>('');
  public displayFallback = input<string>('');

  public valueChange = output<string>();
  public bairroChange = output<Bairro | null>();

  public loading = signal<boolean>(true);
  public errorMsg = signal<string | null>(null);
  public bairros = signal<Bairro[]>([]);
  public searchTerm = signal<string>('');
  public dropdownOpen = signal<boolean>(false);
  public showNovoForm = signal<boolean>(false);
  public savingNovo = signal<boolean>(false);

  public novoBairroForm = new FormGroup({
    nome: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  public selectedBairroObj = computed(() => {
    const id = this.value();
    if (!id) return null;
    return this.bairros().find((b) => b.id === id) ?? null;
  });

  public bairrosFiltrados = computed(() => {
    const term = normalizeSearchText(this.searchTerm());
    const selNome = normalizeSearchText(this.selectedBairroObj()?.nome || this.displayFallback());
    const list = this.bairros();
    if (!term || (this.value() && term === selNome)) {
      return list;
    }
    return list.filter((b) => normalizeSearchText(b.nome).includes(term));
  });

  private lastSyncedValue = '';

  constructor() {
    effect(() => {
      const currentVal = this.value();
      const fallback = this.displayFallback();
      const matched = this.bairros().find((b) => b.id === currentVal);
      if (currentVal !== this.lastSyncedValue) {
        this.lastSyncedValue = currentVal;
        if (!currentVal) {
          this.searchTerm.set('');
          this.dropdownOpen.set(false);
          this.showNovoForm.set(false);
        } else if (matched) {
          this.searchTerm.set(matched.nome);
        } else if (fallback) {
          this.searchTerm.set(fallback);
        }
      }
    });
  }

  async ngOnInit(): Promise<void> {
    await this.carregarBairros(false);
    const matched = this.selectedBairroObj();
    if (matched) {
      this.searchTerm.set(matched.nome);
    } else if (this.displayFallback()) {
      this.searchTerm.set(this.displayFallback());
    }
  }

  async carregarBairros(forceRefresh: boolean): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set(null);
    try {
      const list = await this.vanKids.getBairrosCaieiras(forceRefresh);
      this.bairros.set(list);
      const currentId = this.value();
      if (currentId) {
        const found = list.find((b) => b.id === currentId);
        if (found) {
          this.searchTerm.set(found.nome);
        }
      }
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err, 'Erro ao carregar bairros de Caieiras.'));
    } finally {
      this.loading.set(false);
    }
  }

  onSearchInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.searchTerm.set(val);
    this.dropdownOpen.set(true);
    if (!val.trim() && this.value()) {
      this.valueChange.emit('');
      this.bairroChange.emit(null);
    }
  }

  toggleDropdown(): void {
    this.dropdownOpen.update((v) => !v);
  }

  selecionarBairro(bairro: Bairro): void {
    this.searchTerm.set(bairro.nome);
    this.dropdownOpen.set(false);
    this.showNovoForm.set(false);
    this.errorMsg.set(null);
    this.valueChange.emit(bairro.id);
    this.bairroChange.emit(bairro);
  }

  limparSelecao(): void {
    this.searchTerm.set('');
    this.dropdownOpen.set(true);
    this.valueChange.emit('');
    this.bairroChange.emit(null);
  }

  toggleNovoBairroForm(): void {
    this.showNovoForm.update((v) => !v);
    this.dropdownOpen.set(false);
  }

  abrirNovoBairro(): void {
    const prefill = this.searchTerm().trim();
    if (prefill && !this.value()) {
      this.novoBairroForm.patchValue({ nome: prefill });
    }
    this.showNovoForm.set(true);
    this.dropdownOpen.set(false);
  }

  async salvarNovoBairro(): Promise<void> {
    const { nome } = this.novoBairroForm.getRawValue();
    if (!nome.trim()) {
      this.errorMsg.set('Informe o nome do bairro.');
      return;
    }

    this.savingNovo.set(true);
    this.errorMsg.set(null);

    try {
      const created = await this.vanKids.createBairroCaieiras(nome);
      this.bairros.update((list) =>
        [...list, created].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      );
      this.novoBairroForm.reset({ nome: '' });
      this.selecionarBairro(created);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err, 'Não foi possível adicionar o bairro.'));
    } finally {
      this.savingNovo.set(false);
    }
  }
}
