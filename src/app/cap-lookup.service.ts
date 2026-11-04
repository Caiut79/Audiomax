import { Injectable } from '@angular/core';

/** Comune italiano associato a un CAP. */
export interface CapComune {
  readonly comune: string;
  readonly sigla: string;
}

/** Comune italiano con CAP associato, usato per il lookup inverso da città. */
export interface ComuneCapMatch extends CapComune {
  readonly cap: string;
}

/**
 * Ricerca offline CAP → comune/provincia italiana.
 *
 * Il dataset è un file statico (`public/cap-comuni.json`) caricato una sola
 * volta alla prima richiesta: in questo modo non pesa sul bundle iniziale
 * dell'applicazione e la ricerca resta deterministica, senza chiamate esterne.
 */
@Injectable({
  providedIn: 'root',
})
export class CapLookupService {
  private indice: Record<string, string> | null = null;
  private caricamentoInCorso: Promise<Record<string, string>> | null = null;
  private indiceComuni: ReadonlyArray<ComuneCapMatch> | null = null;

  /** True quando il CAP è formalmente valido (esattamente 5 cifre). */
  isCapValido(cap: string): boolean {
    return /^\d{5}$/.test((cap ?? '').trim());
  }

  /** Restituisce i comuni italiani associati al CAP, in ordine alfabetico. */
  async cerca(cap: string): Promise<ReadonlyArray<CapComune>> {
    const codice = (cap ?? '').trim();
    if (!this.isCapValido(codice)) {
      return [];
    }

    const indice = await this.caricaIndice();
    const voce = indice[codice];
    if (!voce) {
      return [];
    }

    return voce
      .split(';')
      .map((riga) => {
        const [comune, sigla] = riga.split('|');
        return { comune: (comune ?? '').trim(), sigla: (sigla ?? '').trim() };
      })
      .filter((item) => item.comune.length > 0)
      .sort((a, b) => a.comune.localeCompare(b.comune, 'it'));
  }

  /** Restituisce i comuni compatibili con il testo digitato, inclusi CAP e provincia. */
  async cercaPerComune(query: string): Promise<ReadonlyArray<ComuneCapMatch>> {
    const termine = this.normalizzaTesto(query);
    if (termine.length < 2) {
      return [];
    }

    const indice = await this.caricaIndiceComuni();
    return indice
      .filter((item) => this.normalizzaTesto(item.comune).includes(termine))
      .sort((left, right) => {
        const leftKey = this.normalizzaTesto(left.comune);
        const rightKey = this.normalizzaTesto(right.comune);
        const leftStarts = leftKey.startsWith(termine) ? 0 : 1;
        const rightStarts = rightKey.startsWith(termine) ? 0 : 1;
        if (leftStarts !== rightStarts) {
          return leftStarts - rightStarts;
        }
        const byComune = left.comune.localeCompare(right.comune, 'it');
        if (byComune !== 0) {
          return byComune;
        }
        return left.cap.localeCompare(right.cap, 'it');
      })
      .slice(0, 30);
  }

  /** Carica il dataset una sola volta e lo tiene in memoria. */
  private async caricaIndice(): Promise<Record<string, string>> {
    if (this.indice) {
      return this.indice;
    }

    if (!this.caricamentoInCorso) {
      this.caricamentoInCorso = fetch('cap-comuni.json')
        .then((risposta) => {
          if (!risposta.ok) {
            throw new Error(`Dataset CAP non disponibile (${risposta.status})`);
          }
          return risposta.json() as Promise<Record<string, string>>;
        })
        .then((dati) => {
          this.indice = dati;
          return dati;
        })
        .catch((errore: unknown) => {
          // In caso di errore azzera la promise così un nuovo tentativo è possibile.
          this.caricamentoInCorso = null;
          throw errore;
        });
    }

    return this.caricamentoInCorso;
  }

  /** Costruisce una vista inversa comune -> CAP/provincia dal dataset locale. */
  private async caricaIndiceComuni(): Promise<ReadonlyArray<ComuneCapMatch>> {
    if (this.indiceComuni) {
      return this.indiceComuni;
    }

    const indice = await this.caricaIndice();
    const risultati: ComuneCapMatch[] = [];

    for (const [cap, voce] of Object.entries(indice)) {
      for (const riga of voce.split(';')) {
        const [comune, sigla] = riga.split('|');
        const nomeComune = (comune ?? '').trim();
        const provincia = (sigla ?? '').trim();
        if (!nomeComune) {
          continue;
        }
        risultati.push({
          comune: nomeComune,
          sigla: provincia,
          cap,
        });
      }
    }

    this.indiceComuni = risultati;
    return risultati;
  }

  private normalizzaTesto(value: string): string {
    return (value ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }
}
