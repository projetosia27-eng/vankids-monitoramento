import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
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
  selector: 'app-seletor-de-escolas-multiplo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatIconModule, SeletorDeBairroComponent],
  template: `
    <div class="space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <label [attr.for]="inputId()" class="block text-xs font-bold text-slate-600 dark:text-slate-400">
          {{ label() }}
        </label>
        @if (selectedIds().length > 0) {
          <span class="text-[11px] font-bold text-[#3B82F6] tabular-nums">
            {{ selectedIds().length }} {{ selectedIds().length === 1 ? 'selecionada' : 'selecionadas' }}
          </span>
        }
      </div>

      @if (loading()) {
        <div class="space-y-2">
          <div class="flex gap-1.5">
            <div class="h-8 w-16 rounded-full bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
            <div class="h-8 w-20 rounded-full bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
            <div class="h-8 w-20 rounded-full bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
            <div class="h-8 w-20 rounded-full bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
          </div>
          <div class="h-12 rounded-2xl bg-amber-100/70 dark:bg-slate-800 animate-pulse"></div>
          <div class="h-44 rounded-2xl bg-amber-100/40 dark:bg-slate-800/70 animate-pulse"></div>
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

        <!-- Selected Schools Chips (Ordered) ABOVE the list -->
        @if (selectedEscolasOrdered().length > 0) {
          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Ordem das paradas nas escolas:
            </div>
            <div class="flex flex-col gap-1.5">
              @for (sel of selectedEscolasOrdered(); track sel.id; let idx = $index; let isFirst = $first; let isLast = $last) {
                <div class="flex items-center justify-between gap-2 rounded-2xl bg-[#FFFBEB] dark:bg-slate-800 border border-[#FFC83D]/70 dark:border-amber-500/40 px-3 py-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-6 h-6 rounded-full bg-[#FFC83D] text-[#1E293B] text-xs font-extrabold flex items-center justify-center tabular-nums shrink-0">
                      {{ idx + 1 }}
                    </span>
                    <div class="min-w-0">
                      <div class="text-xs font-bold text-[#1E293B] dark:text-slate-100 truncate">
                        {{ sel.nome }}
                      </div>
                      <div class="flex items-center gap-1.5">
                        <span
                          class="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase"
                          [class]="getTipoBadgeClass(sel.tipo)"
                        >
                          {{ formatTipoEscola(sel.tipo) }}
                        </span>
                        @if (sel.bairros?.nome) {
                          <span class="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {{ sel.bairros?.nome }}
                          </span>
                        }
                      </div>
                    </div>
                  </div>

                  <div class="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      (click)="moverEscola(idx, -1)"
                      [disabled]="isFirst"
                      class="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-amber-100 dark:hover:bg-slate-700 disabled:opacity-30"
                      title="Subir na ordem"
                      aria-label="Subir escola na ordem"
                    >
                      <mat-icon class="text-[18px]">arrow_upward</mat-icon>
                    </button>
                    <button
                      type="button"
                      (click)="moverEscola(idx, 1)"
                      [disabled]="isLast"
                      class="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-amber-100 dark:hover:bg-slate-700 disabled:opacity-30"
                      title="Descer na ordem"
                      aria-label="Descer escola na ordem"
                    >
                      <mat-icon class="text-[18px]">arrow_downward</mat-icon>
                    </button>
                    <button
                      type="button"
                      (click)="removerEscola(sel.id)"
                      class="w-9 h-9 rounded-xl flex items-center justify-center text-[#FF6B6B] hover:bg-red-50 dark:hover:bg-red-950/40"
                      title="Remover escola"
                      aria-label="Remover escola"
                    >
                      <mat-icon class="text-[18px]">close</mat-icon>
                    </button>
                  </div>
                </div>
              }
            </div>
          </div>
        }

        <!-- Filter Chips -->
        <div class="flex flex-wrap gap-1.5">
          @for (chip of typeChips; track chip.value) {
            <button
              type="button"
              (click)="typeFilter.set(chip.value)"
              class="min-h-[34px] px-3 rounded-full text-xs font-bold border transition-colors"
              [class.bg-[#FFC83D]]="typeFilter() === chip.value && (chip.value === 'todas' || chip.value === 'particular')"
              [class.border-[#FFC83D]]="typeFilter() === chip.value && (chip.value === 'todas' || chip.value === 'particular')"
              [class.text-[#1E293B]]="typeFilter() === chip.value && (chip.value === 'todas' || chip.value === 'particular')"
              [class.bg-[#22C55E]]="typeFilter() === chip.value && chip.value === 'municipal'"
              [class.border-[#22C55E]]="typeFilter() === chip.value && chip.value === 'municipal'"
              [class.bg-[#3B82F6]]="typeFilter() === chip.value && chip.value === 'estadual'"
              [class.border-[#3B82F6]]="typeFilter() === chip.value && chip.value === 'estadual'"
              [class.text-white]="typeFilter() === chip.value && (chip.value === 'municipal' || chip.value === 'estadual')"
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

        <!-- Search Input -->
        <div class="relative">
          <input
            [id]="inputId()"
            type="text"
            [value]="searchTerm()"
            (input)="onSearchInput($event)"
            placeholder="Buscar escola por nome ou bairro..."
            autocomplete="off"
            class="w-full min-h-[48px] px-4 pr-10 rounded-2xl bg-[#FFFBEB]/60 dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#FFC83D]/70"
          />
          @if (searchTerm()) {
            <button
              type="button"
              (click)="searchTerm.set('')"
              class="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              title="Limpar busca"
            >
              <mat-icon class="text-[18px]">close</mat-icon>
            </button>
          } @else {
            <mat-icon class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[19px] text-slate-400">
              search
            </mat-icon>
          }
        </div>

        <!-- Always-Open Scrollable List (~260px) -->
        <div class="rounded-2xl border border-amber-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
          <div class="max-h-[260px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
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
                @let checked = isSelected(esc.id);
                <button
                  type="button"
                  (click)="toggleEscola(esc.id)"
                  class="w-full min-h-[48px] text-left px-3.5 py-2.5 flex items-center gap-3 hover:bg-amber-50 dark:hover:bg-slate-800 transition-colors"
                  [class.bg-amber-50]="checked"
                  [class.dark:bg-slate-800]="checked"
                >
                  <span
                    class="w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors"
                    [class.bg-[#22C55E]]="checked"
                    [class.border-[#22C55E]]="checked"
                    [class.border-slate-300]="!checked"
                    [class.dark:border-slate-600]="!checked"
                    aria-hidden="true"
                  >
                    @if (checked) {
                      <mat-icon class="text-[15px] text-white leading-none">check</mat-icon>
                    }
                  </span>

                  <div class="min-w-0 flex-1 space-y-0.5">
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
                </button>
              }
            }
          </div>
        </div>

        <!-- Inline Quick School Registration Link -->
        <button
          type="button"
          (click)="showCadastroForm.set(!showCadastroForm())"
          class="text-xs font-bold text-[#3B82F6] hover:underline inline-flex items-center gap-1"
        >
          <mat-icon class="text-[16px]">{{ showCadastroForm() ? 'expand_less' : 'add_circle_outline' }}</mat-icon>
          <span>{{ showCadastroForm() ? 'Fechar cadastro de escola' : 'Não achou sua escola? Cadastrar escola' }}</span>
        </button>

        @if (showCadastroForm()) {
          <div
            [formGroup]="novaEscolaForm"
            class="rounded-2xl bg-[#FFFBEB] dark:bg-slate-800/70 border border-amber-200/80 dark:border-slate-700 p-4 space-y-3"
          >
            <div class="text-xs font-bold text-[#1E293B] dark:text-slate-100">
              Cadastrar escola em Caieiras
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
            </select>

            <app-seletor-de-bairro
              [inputId]="inputId() + '-nova-escola-bairro'"
              label="Bairro"
              placeholder="Buscar bairro da escola..."
              [value]="novaEscolaForm.controls.bairro_id.value"
              (valueChange)="onNovoBairroSelected($event)"
            />

            <input
              type="text"
              formControlName="endereco"
              placeholder="Endereço (opcional)"
              class="w-full min-h-[48px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-700 text-sm text-[#1E293B] dark:text-slate-100"
            />

            <button
              type="button"
              (click)="salvarNovaEscola()"
              [disabled]="savingNova()"
              class="btn-tactile w-full min-h-[48px] rounded-xl bg-[#FFC83D] hover:bg-amber-400 disabled:opacity-60 text-[#1E293B] font-extrabold text-xs flex items-center justify-center gap-1.5"
            >
              <mat-icon class="text-[18px]">add_business</mat-icon>
              <span>{{ savingNova() ? 'Salvando...' : 'Salvar e marcar escola' }}</span>
            </button>
          </div>
        }
      }
    </div>
  `,
})
export class SeletorDeEscolasMultiploComponent implements OnInit {
  private auth = inject(AuthService);
  private vanKids = inject(VanKidsService);

  public inputId = input<string>('rotas-escolas-atendidas');
  public label = input<string>('Escolas atendidas');
  public selectedIds = input<string[]>([]);

  public selectedIdsChange = output<string[]>();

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
  public showCadastroForm = signal<boolean>(false);
  public savingNova = signal<boolean>(false);

  public novaEscolaForm = new FormGroup({
    nome: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    tipo: new FormControl<TipoEscola>('municipal', { nonNullable: true, validators: [Validators.required] }),
    bairro_id: new FormControl('', { nonNullable: true }),
    endereco: new FormControl('', { nonNullable: true }),
  });

  public selectedEscolasOrdered = computed(() => {
    const map = new Map(this.escolas().map((e) => [e.id, e]));
    return this.selectedIds()
      .map((id) => map.get(id))
      .filter((item): item is Escola => Boolean(item));
  });

  public escolasFiltradas = computed(() => {
    const term = normalizeSearchText(this.searchTerm());
    const filter = this.typeFilter();

    return this.escolas().filter((esc) => {
      const tipo = (esc.tipo || '').toLowerCase();
      if (filter !== 'todas' && tipo !== filter) {
        return false;
      }
      if (!term) return true;
      const nomeNorm = normalizeSearchText(esc.nome);
      const bairroNorm = normalizeSearchText(esc.bairros?.nome);
      return nomeNorm.includes(term) || bairroNorm.includes(term);
    });
  });

  async ngOnInit(): Promise<void> {
    await this.carregarEscolas(false);
  }

  async carregarEscolas(forceRefresh: boolean): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set(null);
    try {
      const list = await this.vanKids.getEscolasCaieiras(forceRefresh);
      this.escolas.set(list);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err, 'Erro ao carregar escolas de Caieiras.'));
    } finally {
      this.loading.set(false);
    }
  }

  onSearchInput(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  isSelected(escolaId: string): boolean {
    return this.selectedIds().includes(escolaId);
  }

  toggleEscola(escolaId: string): void {
    const current = this.selectedIds();
    if (current.includes(escolaId)) {
      this.selectedIdsChange.emit(current.filter((id) => id !== escolaId));
    } else {
      this.selectedIdsChange.emit([...current, escolaId]);
    }
  }

  removerEscola(escolaId: string): void {
    this.selectedIdsChange.emit(this.selectedIds().filter((id) => id !== escolaId));
  }

  moverEscola(index: number, delta: -1 | 1): void {
    const target = index + delta;
    const list = [...this.selectedIds()];
    if (target < 0 || target >= list.length) return;
    const temp = list[index];
    list[index] = list[target];
    list[target] = temp;
    this.selectedIdsChange.emit(list);
  }

  abrirCadastroEscola(): void {
    const prefill = this.searchTerm().trim();
    if (prefill) {
      this.novaEscolaForm.patchValue({ nome: prefill });
    }
    this.showCadastroForm.set(true);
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

    const { nome, tipo, bairro_id, endereco } = this.novaEscolaForm.getRawValue();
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
        endereco: endereco || null,
      });

      this.escolas.update((list) =>
        [...list, created].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      );

      if (!this.selectedIds().includes(created.id)) {
        this.selectedIdsChange.emit([...this.selectedIds(), created.id]);
      }

      this.novaEscolaForm.reset({
        nome: '',
        tipo: 'municipal',
        bairro_id: '',
        endereco: '',
      });
      this.showCadastroForm.set(false);
    } catch (err) {
      this.errorMsg.set(formatSupabaseError(err, 'Erro ao cadastrar escola.'));
    } finally {
      this.savingNova.set(false);
    }
  }
}
