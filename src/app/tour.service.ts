import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from './auth.service';
import { BrowserStorageService } from './browser-storage.service';

/**
 * Singolo passo del tutorial guidato.
 * Ogni passo indica la sezione da aprire e cosa deve fare l'utente.
 */
export interface TourStep {
  /** Identificativo stabile del passo (usato anche per la ripresa). */
  id: string;
  /** Titolo breve mostrato in cima alla finestra. */
  title: string;
  /** Istruzione chiara di cosa fare in questo passo. */
  body: string;
  /** Route della sezione da aprire automaticamente (null = resta dove sei). */
  route: string | null;
  /**
   * Selettore CSS dell'elemento da evidenziare (anello luminoso).
   * Compilato in una fase successiva: finché è null nessun elemento viene evidenziato.
   */
  anchor: string | null;
}

/**
 * Percorso completo del tutorial: dalla A (dati azienda) alla Z (prima vendita).
 * L'ordine di questo elenco è l'ordine in cui i passi vengono mostrati.
 */
export const TOUR_STEPS: TourStep[] = [
  {
    id: 'azienda',
    title: 'Completa i dati azienda',
    body: 'Inserisci la ragione sociale e i dati di fatturazione della tua azienda. Servono per i documenti e per la fatturazione elettronica.',
    route: '/impostazioni',
    anchor: null,
  },
  {
    id: 'titolare',
    title: 'Aggiungi il titolare',
    body: 'Registra il titolare dell\u2019azienda come operatore: avrà accesso completo al gestionale. Premi il pulsante per creare un nuovo operatore e scegli la tipologia "Titolare".',
    route: '/dipendenti',
    anchor: null,
  },
  {
    id: 'dipendenti',
    title: 'Aggiungi i dipendenti',
    body: 'Registra qui i tuoi collaboratori (dipendenti). Per ognuno potrai indicare ruolo, qualifica e ore settimanali di contratto.',
    route: '/dipendenti',
    anchor: null,
  },
  {
    id: 'orari',
    title: 'Imposta orari e turni',
    body: 'Definisci gli orari di apertura e i turni di lavoro. Aiutano a pianificare il personale e a calcolare le ore lavorate.',
    route: '/orari-dipendenti',
    anchor: null,
  },
  {
    id: 'catalogo',
    title: 'Prepara catalogo e servizi',
    body: 'Crea le categorie di servizio (o gli articoli di magazzino) che usi di più: li ritroverai pronti nei preventivi e in cassa.',
    route: '/servizi',
    anchor: null,
  },
  {
    id: 'contatto',
    title: 'Inserisci il primo contatto',
    body: 'Aggiungi un cliente: anagrafica, contatti e dati fiscali. È il punto di partenza per preventivi e vendite.',
    route: '/clienti',
    anchor: null,
  },
  {
    id: 'preventivo',
    title: 'Crea il primo preventivo',
    body: 'Prepara un preventivo per un cliente scegliendo servizi o articoli. Potrai inviarlo e, se accettato, trasformarlo in vendita.',
    route: '/preventivi',
    anchor: null,
  },
  {
    id: 'cassa',
    title: 'Registra la prima vendita in cassa',
    body: 'Apri la Cassa, seleziona cliente e operatore, aggiungi i prodotti e incassa. È l\u2019ultimo passo per iniziare a lavorare.',
    route: '/cassa',
    anchor: null,
  },
  {
    id: 'fine',
    title: 'Tutorial completato',
    body: 'Hai completato il percorso iniziale: il gestionale è pronto all\u2019uso. Puoi riaprire questa guida in qualsiasi momento dalla Dashboard.',
    route: null,
    anchor: null,
  },
];

/** Posizione e dimensione della finestra del tutorial (in pixel, coordinate schermo). */
export interface TourWindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Stato salvato in memoria per azienda, così la ripresa funziona anche dopo un ricaricamento. */
interface TourPersistedProgress {
  completed: boolean;
  disabled: boolean;
  currentIndex: number;
}

/**
 * Motore del tutorial guidato.
 * Tiene lo stato (passo corrente, finestra aperta/minimizzata, completato, disattivato),
 * salva e rilegge lo stato per ogni azienda, e gestisce la navigazione alle sezioni.
 */
@Injectable({ providedIn: 'root' })
export class TourService {
  private readonly storage = inject(BrowserStorageService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** Chiavi di memoria: isolate per azienda (tenant) tramite suffisso. */
  private readonly progressKeyBase = 'audiomax-tour-progress';
  private readonly rectKeyBase = 'audiomax-tour-window';

  /** Dimensione minima della finestra durante il ridimensionamento. */
  readonly minWidth = 300;
  readonly minHeight = 180;

  readonly steps = TOUR_STEPS;
  readonly total = TOUR_STEPS.length;

  /** Indice del passo corrente (0 = primo). */
  readonly currentIndex = signal(0);
  /** True quando la finestra del tutorial è visibile. */
  readonly active = signal(false);
  /** True quando la finestra è ridotta a linguetta (solo intestazione). */
  readonly minimized = signal(false);
  /** True quando l'utente ha completato l'intero percorso. */
  readonly completed = signal(false);
  /** True quando l'utente ha scelto "Non mostrare più". */
  readonly disabled = signal(false);

  /** Passo corrente. */
  readonly currentStep = computed(() => this.steps[Math.min(this.currentIndex(), this.total - 1)]);
  /** Percentuale di avanzamento (per la barra di progresso). */
  readonly progress = computed(() =>
    Math.round(((this.currentIndex() + 1) / this.total) * 100),
  );
  /** True se siamo al primo passo. */
  readonly isFirst = computed(() => this.currentIndex() === 0);
  /** True se siamo all'ultimo passo (di riepilogo). */
  readonly isLast = computed(() => this.currentIndex() >= this.total - 1);
  /** True se il percorso è iniziato ma non ancora completato (mostra il riquadro in Dashboard). */
  readonly resumable = computed(
    () => !this.completed() && !this.disabled() && this.currentIndex() > 0,
  );

  /** Posizione e dimensione correnti della finestra. */
  readonly windowRect = signal<TourWindowRect>(this.defaultRect());

  /** Scope (azienda) attualmente caricato, per evitare ricariche inutili. */
  private loadedScope: string | null = null;

  constructor() {
    // Quando cambia l'azienda collegata (login/logout/cambio account) ricarico
    // lo stato salvato, così ogni azienda ha il proprio avanzamento del tutorial.
    effect(() => {
      const scope = this.auth.tenantId() ?? 'shared';
      if (scope === this.loadedScope) {
        return;
      }
      this.loadedScope = scope;
      this.loadForScope(scope);
    });
  }

  // ─────────────────────────── Azioni ───────────────────────────

  /** Avvia (o riapre) il tutorial dal passo corrente. */
  start(): void {
    this.active.set(true);
    this.minimized.set(false);
    this.persistProgress();
    this.navigateToCurrentStep();
  }

  /** Passa al passo successivo; se è l'ultimo, completa il percorso. */
  next(): void {
    if (this.isLast()) {
      this.finish();
      return;
    }
    this.currentIndex.update((index) => Math.min(index + 1, this.total - 1));
    this.persistProgress();
    this.navigateToCurrentStep();
  }

  /** Torna al passo precedente. */
  prev(): void {
    if (this.isFirst()) {
      return;
    }
    this.currentIndex.update((index) => Math.max(index - 1, 0));
    this.persistProgress();
    this.navigateToCurrentStep();
  }

  /** Salta direttamente a un passo specifico (es. centesimo dalla dashboard). */
  goTo(index: number): void {
    const clamped = Math.max(0, Math.min(index, this.total - 1));
    this.currentIndex.set(clamped);
    this.completed.set(false);
    this.active.set(true);
    this.minimized.set(false);
    this.persistProgress();
    this.navigateToCurrentStep();
  }

  /**
   * Avanza automaticamente al prossimo passo quando il dato richiesto
   * è stato salvato (usato nelle fasi successive con i dati reali).
   * Non fa nulla se il tutorial non è aperto o se siamo all'ultimo passo.
   */
  advanceFrom(stepId: string): void {
    if (!this.active() || this.isLast()) {
      return;
    }
    if (this.currentStep().id !== stepId) {
      return;
    }
    this.next();
  }

  /** Sospende il tutorial: chiude la finestra ma conserva il punto raggiunto. */
  suspend(): void {
    this.active.set(false);
    this.persistProgress();
  }

  /** Chiude la finestra senza toccare l'avanzamento (usato dal tasto ×). */
  close(): void {
    this.active.set(false);
  }

  /** Riduce/ripristina la finestra a linguetta. */
  toggleMinimize(): void {
    this.minimized.update((value) => !value);
  }

  /** Completa il percorso. */
  finish(): void {
    this.completed.set(true);
    this.active.set(false);
    this.currentIndex.set(this.total - 1);
    this.persistProgress();
  }

  /** Ricomincia il percorso dall'inizio. */
  restart(): void {
    this.completed.set(false);
    this.disabled.set(false);
    this.currentIndex.set(0);
    this.minimized.set(false);
    this.active.set(true);
    this.persistProgress();
    this.navigateToCurrentStep();
  }

  /** Disattiva definitivamente il tutorial ("Non mostrare più"). */
  disable(): void {
    this.disabled.set(true);
    this.active.set(false);
    this.persistProgress();
  }

  /** Riattiva il tutorial (dalla Dashboard o dalle impostazioni). */
  enable(): void {
    this.disabled.set(false);
    this.persistProgress();
  }

  // ─────────────────── Geometria della finestra ───────────────────

  /** Aggiorna posizione/dimensione della finestra (senza scrivere su memoria). */
  setWindowRect(rect: TourWindowRect): void {
    this.windowRect.set(rect);
  }

  /** Salva su memoria la posizione/dimensione correnti (al termine del trascinamento). */
  persistWindowRect(): void {
    const scope = this.auth.tenantId() ?? 'shared';
    this.storage.setItem(`${this.rectKeyBase}:${scope}`, JSON.stringify(this.windowRect()));
  }

  /** Ripristina la finestra alla posizione/dimensione iniziale. */
  resetWindowRect(): void {
    this.windowRect.set(this.defaultRect());
    this.persistWindowRect();
  }

  // ─────────────────────────── Interno ───────────────────────────

  /** Apre la sezione prevista dal passo corrente, se diversa da quella attuale. */
  private navigateToCurrentStep(): void {
    const route = this.currentStep().route;
    if (!route) {
      return;
    }
    const current = this.router.url.split('?')[0];
    if (current !== route) {
      void this.router.navigateByUrl(route);
    }
  }

  /** Legge lo stato salvato per l'azienda indicata. */
  private loadForScope(scope: string): void {
    const progress = this.storage.getJson<TourPersistedProgress>(
      `${this.progressKeyBase}:${scope}`,
    );
    const rect = this.storage.getJson<TourWindowRect>(`${this.rectKeyBase}:${scope}`);

    this.completed.set(progress?.completed ?? false);
    this.disabled.set(progress?.disabled ?? false);
    this.currentIndex.set(progress?.currentIndex ?? 0);
    this.windowRect.set(rect ?? this.defaultRect());
  }

  /** Salva su memoria l'avanzamento corrente. */
  private persistProgress(): void {
    const scope = this.auth.tenantId() ?? 'shared';
    const state: TourPersistedProgress = {
      completed: this.completed(),
      disabled: this.disabled(),
      currentIndex: this.currentIndex(),
    };
    this.storage.setItem(`${this.progressKeyBase}:${scope}`, JSON.stringify(state));
  }

  /** Posizione/dimensione iniziale: finestra centrata nello schermo. */
  private defaultRect(): TourWindowRect {
    const w = 380;
    const h = 250;
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
    return {
      x: Math.max(16, Math.round((viewportW - w) / 2)),
      y: Math.max(16, Math.round((viewportH - h) / 2)),
      w,
      h,
    };
  }
}
