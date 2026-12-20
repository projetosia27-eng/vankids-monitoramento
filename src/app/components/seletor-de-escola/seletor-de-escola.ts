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
import { AuthService } from '../../auth.service';
import { VanKidsService } from '../../vankids.service';
import { Escola, TipoEscola } from '../../models/vankids.models';
import { formatSupabaseError, normalizeSearchText } from '../../utils/error-messages';
import { SeletorDeBairroComponent } from '../seletor-de-bairro/seletor-de-bairro';

type TipoFiltro = 'todas' | 'municipal' | 'estadual' | 'particular';

@Component({
  selector: 'app-seletor-de-escola',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule, SeletorDeBairroComponent],
  template: `
    <div class="space-y-2">
      @if (label()) {
        <label [attr.for]="inputId()" class="block text-xs font-bold text-slate-600 dark:text-slate-400">
          {{ label() }}
        </label>
      }

      @if (loading()) {
        <div class="space-y-2">
          <div class="flex gap-1.5">
            <div class="h-7 w-16 rounded-full bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
            <div class="h-7 w-20 rounded-full bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
            <div class="h-7 w-20 rounded-full bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
            <div class="h-7 w-20 rounded-full bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
          </div>
          <div class="h-12 rounded-2xl bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
          <div class="h-12 rounded-xl bg-amber-100/40 dark:bg-slate-800/70 animate-pulse"></div>
        </div>
      } @else {
        @if (errorMsg(); as err) {
          <div class="rounded-xl bg-[#FF6B6B]/12 border border-[#FF6B6B]/40 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
            <span>{{ err }}</span>
            <button
              type="button"
              (click)="carregarEscolas(true)"
              class="font-bold underline shrink-0"
            >
              Tentar novamente
            </button>
          </div>
        }

        <!-- Filter Chips: Todas, Municipal, Estadual, Particular -->
        <div class="flex flex-wrap gap-1.5">
          @for (chip of typeChips; track chip.value) {
            <button
              type="button"
              (click)="setTypeFilter(chip.value)"
              class="min-h-[34px] px-3 rounded-full text-xs font-bold border transition-colors"
              [class.bg-[#FFC83D]]="typeFilter() === chip.value && chip.value === 'todas'"
              [class.border-[#FFC83D]]="typeFilter() === chip.value && chip.value === 'todas'"
              [class.text-[#1E293B]]="typeFilter() === chip.value && chip.value === 'todas'"
              [class.bg-[#22C55E]]="typeFilter() === chip.value && chip.value === 'municipal'"
              [class.border-[#22C55E]]="typeFilter() === chip.value && chip.value === 'municipal'"
              [class.text-white]="typeFilter() === chip.value && (chip.value === 'municipal' || chip.value === 'estadual')"
              [class.bg-[#3B82F6]]="typeFilter() === chip.value && chip.value === 'estadual'"
              [class.border-[#3B82F6]]="typeFilter() === chip.value && chip.value === 'estadual'"
              [class.bg-[#FFC83D]]="typeFilter() === chip.value && chip.value === 'particular'"
              [class.border-[#FFC83D]]="typeFilter() === chip.value && chip.value === 'particular'"
              [class.text-[#1E293B]]="typeFilter() === chip.value && chip.value === 'particular'"
              [class.bg-white]="typeFilter() !== chip.value"
              [class.dark:bg-slate-800]="typeFilter() !== chip.value"
              [class.border-slate-200]="typeFilter() !== chip.value"
              [class.dark:border-slate-700]="typeFilter() !== chip.value"
              [class.text-slate-600]="typeFilter() !== chip.value"
              [class.dark:text-slate-300]="typeFilter() !== chip.value"
            >
              {{ chip.label }}
            </button>
          }
        </div>

        <!-- Search Input + Dropdown List -->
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
              title="Limpar escola"
            >
              <mat-icon class="text-[18px]">close</mat-icon>
            </button>
          } @else {
            <button
              type="button"
              (click)="toggleDropdown()"
              class="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              title="Abrir lista de escolas"
            >
              <mat-icon class="text-[19px]">{{ dropdownOpen() ? 'expand_less' : 'search' }}</mat-icon>
            </button>
          }

          @if (dropdownOpen()) {
            <div class="absolute z-40 left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 rounded-2xl border border-amber-200/90 dark:border-slate-700 shadow-lg overflow-hidden">
              <div class="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                @if (escolasFiltradas().length === 0) {
                  <div class="p-5 text-center space-y-2.5">
                    <p class="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                      Não achou sua escola?
                    </p>
                    <button
                      type="button"
                      (click)="abrirCadastroEscola()"
                      class="btn-tactile min-h-[48px] px-4 rounded-2xl bg-[#FFC83D] hover:bg-amber-400 text-[#1E293B] text-xs font-extrabold inline-flex items-center gap-1.5"
                    >
                      <mat-icon class="text-[18px]">add_business</mat-icon>
                      <span>Cadastrar escola</span>
                    </button>
                  </div>
                } @else {
                  @for (esc of escolasFiltradas(); track esc.id) {
                    <button
                      type="button"
                      (click)="selecionarEscola(esc)"
                      class="w-full min-h-[48px] text-left px-4 py-2.5 hover:bg-amber-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-between gap-2"
                      [class.bg-amber-50]="value() === esc.id"
                      [class.dark:bg-slate-800]="value() === esc.id"
                    >
                      <div class="min-w-0 space-y-0.5">
                        <div class="text-sm font-bold text-[#1E293B] dark:text-slate-100 leading-snug">
                          {{ esc.nome }}
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span
                            class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide"
                            [class]="getTipoBadgeClass(esc.tipo)"
                          >
                            {{ formatTipoEscola(esc.tipo) }}
                          </span>
                          @if (esc.bairros?.nome) {
                            <span class="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {{ esc.bairros?.nome }}
                            </span>
                          }
                        </div>
                      </div>
                      @if (value() === esc.id) {
                        <mat-icon class="text-[18px] text-[#22C55E] shrink-0">check_circle</mat-icon>
                      }
                    </button>
                  }
                }
              </div>

              <div class="border-t border-slate-100 dark:border-slate-800 bg-[#FFFBEB]/60 dark:bg-slate-800/60 px-3 py-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  (click)="abrirCadastroEscola()"
                  class="text-xs font-bold text-[#3B82F6] hover:underline inline-flex items-center gap-1"
                >
                  <mat-icon class="text-[15px]">add_circle_outline</mat-icon>
                  <span>Não achou sua escola? Cadastrar escola</span>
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

        @if (selectedEscolaObj(); as sel) {
          <div class="px-2 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
            <mat-icon class="text-[14px] text-[#22C55E] shrink-0">check_circle</mat-icon>
            <span class="font-semibold text-[#1E293B] dark:text-slate-200">{{ sel.nome }}</span>
            <span
              class="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase"
              [class]="getTipoBadgeClass(sel.tipo)"
            >
              {{ formatTipoEscola(sel.tipo) }}
            </span>
            @if (sel.bairros?.nome) {
              <span>· {{ sel.bairros?.nome }}</span>
            }
          </div>
        }

        <button
          type="button"
          (click)="toggleCadastroForm()"
          class="text-xs font-bold text-[#3B82F6] hover:underline inline-flex items-center gap-1"
        >
          <mat-icon class="text-[15px]">{{ showCadastroForm() ? 'expand_less' : 'add_circle_outline' }}</mat-icon>
          <span>{{ showCadastroForm() ? 'Fechar cadastro de escola' : 'Não achou sua escola? Cadastrar escola' }}</span>
        </button>

        @if (showCadastroForm()) {
          <div
            [formGroup]="novaEscolaForm"
            class="rounded-2xl bg-[#FFFBEB] dark:bg-slate-800/70 border border-amber-200/80 dark:border-slate-700 p-4 space-y-3"
          >
            <div class="text-xs font-bold text-[#1E293B] dark:text-slate-100">
              Cadastrar nova escola em Caieiras
            </div>

            <input
              type="text"
              formControlName="nome"
              placeholder="Nome da escola"
              class="w-full min-h-[48px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
            />

            <select
              formControlName="tipo"
              class="w-full min-h-[48px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
            >
              <option value="municipal">Municipal</option>
              <option value="estadual">Estadual</option>
              <option value="particular">Particular</option>
              <option value="federal">Federal</option>
            </select>

            <app-seletor-de-bairro
              [inputId]="inputId() + '-novo-bairro'"
              label="Bairro da escola (opcional)"
              placeholder="Buscar bairro da escola..."
              [value]="novaEscolaForm.controls.bairro_id.value"
              (valueChange)="onNovoBairroSelected($event)"
            />

            <button
              type="button"
              (click)="salvarNovaEscola()"
              [disabled]="savingNova()"
              class="btn-tactile w-full min-h-[48px] rounded-xl bg-[#FFC83D] hover:bg-amber-400 disabled:opacity-60 text-[#1E293B] font-extrabold text-xs flex items-center justify-center gap-1.5"
            >
              <mat-icon class="text-[18px]">add_business</mat-icon>
              <span>{{ savingNova() ? 'Salvando...' : 'Salvar e selecionar escola' }}</span>
            </button>
          </div>
        }
      }
    </div>
  `,
})
export class SeletorDeEscolaComponent implements OnInit {
  private auth = inject(AuthService);
  private vanKids = inject(VanKidsService);

  public inputId = input<string>('seletor-escola');
  public label = input<string>('Escola');
  public placeholder = input<string>('Buscar escola por nome ou bairro...');
  public value = input<string>('');
  public displayFallback = input<string>('');

  public valueChange = output<string>();
  public escolaChange = output<Escola | null>();

  public readonly typeChips: { value: TipoFiltro; label: string }[] = [
    { value: 'todas', label: 'Todas' },
    { value: 'municipal', label: 'Municipal' },
    { value: 'estadual', label: 'Estadual' },
    { value: 'particular', label: 'Particular' },
  ];

  public loading = signal<boolean>(true);
  public errorMsg = signal<string | null>(null);
  public escolas = signal<Escola[]>([]);
  public searchTerm = signal<string>('');
  public typeFilter = signal<TipoFiltro>('todas');
  public dropdownOpen = signal<boolean>(false);
  public showCadastroForm = signal<boolean>(false);
  public savingNova = signal<boolean>(false);

  public novaEscolaForm = new FormGroup({
    nome: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    tipo: new FormControl<TipoEscola>('municipal', { nonNullable: true, validators: [Validators.required] }),
    bairro_id: new FormControl('', { nonNullable: true }),
  });

  public selectedEscolaObj = computed(() => {
    const id = this.value();
    if (!id) return null;
    return this.escolas().find((e) => e.id === id) ?? null;
  });

  public escolasFiltradas = computed(() => {
    const term = normalizeSearchText(this.searchTerm());
    const selNome = normalizeSearchText(this.selectedEscolaObj()?.nome || this.displayFallback());
    const filter = this.typeFilter();
    const isExactSelected = Boolean(this.value() && term && term === selNome);

    return this.escolas().filter((esc) => {
      const tipo = (esc.tipo || '').toLowerCase();
      if (filter !== 'todas' && tipo !== filter) {
        return false;
      }
      if (!term || isExactSelected) {
        return true;
      }
      const nomeNorm = normalizeSearchText(esc.nome);
      const bairroNorm = normalizeSearchText(esc.bairros?.nome);
      return nomeNorm.includes(term) || bairroNorm.includes(term);
    });
  });

  private lastSyncedValue = '';

  constructor() {
    effect(() => {
      const currentVal = this.value();
      const fallback = this.displayFallback();
      const matched = this.escolas().find((e) => e.id === currentVal);
      if (currentVal !== this.lastSyncedValue) {
        this.lastSyncedValue = currentVal;
        if (!currentVal) {
          this.searchTerm.set('');
          this.dropdownOpen.set(false);
          this.showCadastroForm.set(false);
        } else if (matched) {
          this.searchTerm.set(matched.nome);
        } else if (fallback) {
          this.searchTerm.set(fallback);
        }
      }
    });
  }

  async ngOnInit(): Promise<void> {
    await this.carregarEscolas(false);
    const matched = this.selectedEscolaObj();
    if (matched) {
      this.searchTerm.set(matched.nome);
    } else if (this.displayFallback()) {
      this.searchTerm.set(this.displayFallback());
    }
  }

  async carregarEscolas(forceRefresh: boolean): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set(null);
    try {
      const list = await this.vanKids.getEscolasCaieiras(forceRefresh);
      this.escolas.set(list);
      const currentId = this.value();
      if (currentId) {
        const found = list.find((e) => e.id === currentId);
        if (found) {
          this.searchTerm.set(found.nome);
        }
      }
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err, 'Erro ao carregar escolas de Caieiras.'));
    } finally {
      this.loading.set(false);
    }
  }

  setTypeFilter(filter: TipoFiltro): void {
    this.typeFilter.set(filter);
    this.dropdownOpen.set(true);
  }

  onSearchInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.searchTerm.set(val);
    this.dropdownOpen.set(true);
    if (!val.trim() && this.value()) {
      this.valueChange.emit('');
      this.escolaChange.emit(null);
    }
  }

  toggleDropdown(): void {
    this.dropdownOpen.update((v) => !v);
  }

  selecionarEscola(escola: Escola): void {
    this.searchTerm.set(escola.nome);
    this.dropdownOpen.set(false);
    this.showCadastroForm.set(false);
    this.errorMsg.set(null);
    this.valueChange.emit(escola.id);
    this.escolaChange.emit(escola);
  }

  limparSelecao(): void {
    this.searchTerm.set('');
    this.dropdownOpen.set(true);
    this.valueChange.emit('');
    this.escolaChange.emit(null);
  }

  toggleCadastroForm(): void {
    this.showCadastroForm.update((v) => !v);
    this.dropdownOpen.set(false);
  }

  abrirCadastroEscola(): void {
    const prefill = this.searchTerm().trim();
    if (prefill && !this.value()) {
      this.novaEscolaForm.patchValue({ nome: prefill });
    }
    this.showCadastroForm.set(true);
    this.dropdownOpen.set(false);
  }

  onNovoBairroSelected(bairroId: string): void {
    this.novaEscolaForm.patchValue({ bairro_id: bairroId });
  }

  formatTipoEscola(tipo?: string | null): string {
    switch ((tipo || '').toLowerCase()) {
      case 'municipal':
        return 'Municipal';
      case 'estadual':
        return 'Estadual';
      case 'particular':
        return 'Particular';
      case 'federal':
        return 'Federal';
      default:
        return 'Escola';
    }
  }

  getTipoBadgeClass(tipo?: string | null): string {
    switch ((tipo || '').toLowerCase()) {
      case 'municipal':
        return 'bg-[#22C55E]/15 text-emerald-700 dark:bg-[#22C55E]/25 dark:text-emerald-300';
      case 'estadual':
        return 'bg-[#3B82F6]/15 text-blue-700 dark:bg-[#3B82F6]/25 dark:text-blue-300';
      case 'particular':
        return 'bg-[#FFC83D]/30 text-amber-900 dark:bg-[#FFC83D]/25 dark:text-amber-200';
      case 'federal':
        return 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200';
      default:
        return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    }
  }

  async salvarNovaEscola(): Promise<void> {
    const userId = this.auth.perfil()?.id;
    if (!userId) {
      this.errorMsg.set('Faça login novamente para cadastrar uma escola.');
      return;
    }

    const { nome, tipo, bairro_id } = this.novaEscolaForm.getRawValue();
    if (!nome.trim()) {
      this.errorMsg.set('Informe o nome da escola.');
      return;
    }

    this.savingNova.set(true);
    this.errorMsg.set(null);

    try {
      const created = await this.vanKids.createEscolaCatalogo({
        motorista_id: userId,
        nome,
        tipo,
        bairro_id: bairro_id || null,
      });
      this.escolas.update((list) =>
        [...list, created].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      );
      this.novaEscolaForm.reset({ nome: '', tipo: 'municipal', bairro_id: '' });
      this.selecionarEscola(created);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err, 'Não foi possível cadastrar a escola.'));
    } finally {
      this.savingNova.set(false);
    }
  }
}
