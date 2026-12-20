import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Session, User } from '@supabase/supabase-js';
import { initializeSupabase, isSupabaseConfigured, supabase } from '../lib/supabase';
import { PapelUsuario, Perfil } from './models/vankids.models';
import { formatSupabaseError } from './utils/error-messages';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private platformId = inject(PLATFORM_ID);

  public session = signal<Session | null>(null);
  public authUser = signal<User | null>(null);
  public perfil = signal<Perfil | null>(null);
  public loading = signal<boolean>(true);
  public configError = signal<string | null>(null);
  public authError = signal<string | null>(null);
  public darkMode = signal<boolean>(false);

  public isAuthenticated = computed(() => Boolean(this.authUser() && this.perfil()));

  private authSubscription: { unsubscribe: () => void } | null = null;

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.initTheme();
      void this.initAuth();
    } else {
      this.loading.set(false);
    }
  }

  private initTheme(): void {
    const saved = localStorage.getItem('vankids_theme');
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const isDark = saved ? saved === 'dark' : prefersDark;
    this.setDarkMode(isDark);
  }

  public toggleDarkMode(): void {
    this.setDarkMode(!this.darkMode());
  }

  private setDarkMode(isDark: boolean): void {
    this.darkMode.set(isDark);
    if (isPlatformBrowser(this.platformId)) {
      const root = document.documentElement;
      if (isDark) {
        root.classList.add('dark');
        localStorage.setItem('vankids_theme', 'dark');
      } else {
        root.classList.remove('dark');
        localStorage.setItem('vankids_theme', 'light');
      }
    }
  }

  public async initAuth(): Promise<void> {
    this.loading.set(true);
    this.configError.set(null);
    this.authError.set(null);

    await initializeSupabase(true);

    if (!isSupabaseConfigured()) {
      this.configError.set(
        'As variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY não foram configuradas no projeto.'
      );
      this.loading.set(false);
      return;
    }

    try {
      this.destroyListener();

      const { data, error } = await supabase.auth.getSession();
      if (error) {
        this.authError.set(formatSupabaseError(error));
      } else {
        this.session.set(data.session);
        this.authUser.set(data.session?.user ?? null);
        if (data.session?.user) {
          await this.loadPerfil(data.session.user.id);
        }
      }

      const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        this.session.set(nextSession);
        this.authUser.set(nextSession?.user ?? null);

        if (nextSession?.user) {
          void this.loadPerfil(nextSession.user.id);
        } else {
          this.perfil.set(null);
        }
      });

      this.authSubscription = listener.subscription;
    } catch (err) {
      this.authError.set(formatSupabaseError(err, 'Não foi possível conectar ao serviço de autenticação.'));
    } finally {
      this.loading.set(false);
    }
  }

  private loadingPerfilPromise: Promise<Perfil | null> | null = null;
  private loadingPerfilUserId: string | null = null;

  public async loadPerfil(userId: string): Promise<Perfil | null> {
    if (this.loadingPerfilPromise && this.loadingPerfilUserId === userId) {
      return this.loadingPerfilPromise;
    }

    this.loadingPerfilUserId = userId;
    this.loadingPerfilPromise = this.fetchPerfilWithRetry(userId).finally(() => {
      if (this.loadingPerfilUserId === userId) {
        this.loadingPerfilPromise = null;
        this.loadingPerfilUserId = null;
      }
    });

    return this.loadingPerfilPromise;
  }

  private async fetchPerfilWithRetry(userId: string): Promise<Perfil | null> {
    this.authError.set(null);
    this.loading.set(true);

    try {
      const maxRetries = 3;
      const retryDelayMs = 800;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const { data, error } = await supabase
          .from('perfis')
          .select('id, papel, nome')
          .eq('id', userId)
          .maybeSingle();

        if (error) {
          if (error.code === '42501') {
            console.error('Erro de permissão ao carregar perfil (42501):', error);
            this.authError.set('Sem permissão para esta ação');
          } else {
            this.authError.set(formatSupabaseError(error, 'Erro ao carregar seu perfil.'));
          }
          return null;
        }

        if (data) {
          const perfil = data as Perfil;
          this.perfil.set(perfil);
          return perfil;
        }

        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        }
      }

      this.authError.set('Perfil não encontrado. Saia e crie a conta novamente');
      return null;
    } finally {
      this.loading.set(false);
    }
  }

  public async signUp(params: {
    email: string;
    password: string;
    nome: string;
    papel: PapelUsuario;
  }): Promise<{ needsEmailConfirmation: boolean }> {
    this.authError.set(null);
    const papelNormalizado: PapelUsuario = params.papel === 'motorista' ? 'motorista' : 'pai';

    const { data, error } = await supabase.auth.signUp({
      email: params.email.trim(),
      password: params.password,
      options: {
        data: {
          papel: papelNormalizado,
          nome: params.nome.trim(),
        },
      },
    });

    if (error) {
      throw new Error(formatSupabaseError(error, 'Não foi possível criar sua conta.'));
    }

    if (data.session?.user) {
      this.session.set(data.session);
      this.authUser.set(data.session.user);
      await this.loadPerfil(data.session.user.id);
      return { needsEmailConfirmation: false };
    }

    return { needsEmailConfirmation: true };
  }

  public async signIn(email: string, password: string): Promise<Perfil | null> {
    this.authError.set(null);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      throw new Error(formatSupabaseError(error, 'Não foi possível entrar. Verifique e-mail e senha.'));
    }

    if (data.user) {
      this.session.set(data.session);
      this.authUser.set(data.user);
      return await this.loadPerfil(data.user.id);
    }

    return null;
  }

  public async signOut(): Promise<void> {
    await supabase.auth.signOut();
    this.session.set(null);
    this.authUser.set(null);
    this.perfil.set(null);
    this.authError.set(null);
    this.loadingPerfilPromise = null;
    this.loadingPerfilUserId = null;
  }

  public destroyListener(): void {
    this.authSubscription?.unsubscribe();
    this.authSubscription = null;
  }
}
