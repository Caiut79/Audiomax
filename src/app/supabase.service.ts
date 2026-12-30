import { Injectable, computed, signal } from '@angular/core';
import { SupabaseClient, createClient } from '@supabase/supabase-js';

import { supabaseAuthEnabled, supabaseConfig } from './supabase.config';

let sharedSupabaseClient: SupabaseClient | null | undefined;

/**
 * Preferenza di persistenza della sessione Supabase Auth.
 * - true  → "Rimani connesso": la sessione va in localStorage.
 * - false → sessione valida solo per la scheda corrente (sessionStorage).
 * Un'unica variabile di modulo permette all'adattatore qui sotto di scegliere
 * il contenitore al momento della scrittura del token.
 */
let persistAuthSession = true;

/** Imposta la persistenza usata al prossimo salvataggio della sessione Supabase. */
export function setAuthSessionPersistence(persist: boolean): void {
  persistAuthSession = persist;
}

/**
 * Adattatore di storage per la sessione Supabase Auth: replica la stessa UX del
 * login custom (persistente oppure limitata alla scheda corrente). L'accesso in
 * lettura controlla entrambi i contenitori, così il token viene ritrovato
 * indipendentemente da dove è stato scritto.
 */
const adaptiveAuthStorage = {
  getItem(key: string): string | null {
    if (typeof window === 'undefined') {
      return null;
    }
    return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
  },
  setItem(key: string, value: string): void {
    if (typeof window === 'undefined') {
      return;
    }
    if (persistAuthSession) {
      window.localStorage.setItem(key, value);
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, value);
      window.localStorage.removeItem(key);
    }
  },
  removeItem(key: string): void {
    if (typeof window === 'undefined') {
      return;
    }
    window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(key);
  },
};

export type SupabaseConnectionState =
  | 'missing-url'
  | 'ready'
  | 'syncing'
  | 'connected'
  | 'schema-required'
  | 'error';

@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  private readonly clientInstance = this.createSharedClient();

  readonly connectionState = signal<SupabaseConnectionState>(
    this.clientInstance ? 'ready' : 'missing-url',
  );

  readonly connectionLabel = computed(() => {
    switch (this.connectionState()) {
      case 'connected':
        return 'Supabase connesso';
      case 'syncing':
        return 'Sincronizzazione in corso';
      case 'schema-required':
        return 'Schema Supabase richiesto';
      case 'error':
        return 'Errore sincronizzazione';
      case 'ready':
        return 'Supabase pronto';
      default:
        return 'URL Supabase mancante';
    }
  });

  get client(): SupabaseClient | null {
    return this.clientInstance;
  }

  get isConfigured(): boolean {
    return Boolean(this.clientInstance);
  }

  private createSharedClient(): SupabaseClient | null {
    if (sharedSupabaseClient !== undefined) {
      return sharedSupabaseClient;
    }

    if (!supabaseConfig.url.trim() || !supabaseConfig.publishableKey.trim()) {
      sharedSupabaseClient = null;
      return sharedSupabaseClient;
    }

    // In modalità Supabase Auth usiamo uno storage adattivo (localStorage oppure
    // sessionStorage) per rispettare la scelta "Rimani connesso". Nel login
    // custom lasciamo le opzioni di default per non alterare il comportamento.
    sharedSupabaseClient = supabaseAuthEnabled
      ? createClient(supabaseConfig.url, supabaseConfig.publishableKey, {
          auth: {
            storage: adaptiveAuthStorage,
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        })
      : createClient(supabaseConfig.url, supabaseConfig.publishableKey);
    return sharedSupabaseClient;
  }
}
