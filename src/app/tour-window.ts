import { ChangeDetectionStrategy, Component, inject, OnDestroy } from '@angular/core';

import { TourService } from './tour.service';

/**
 * Finestra del tutorial guidato: mobile, ridimensionabile e non bloccante.
 * Resta sopra il gestionale mentre l'utente lavora, senza impedire l'accesso
 * alle schermate sottostanti.
 */
@Component({
  selector: 'app-tour-window',
  templateUrl: './tour-window.html',
  styleUrl: './tour-window.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TourWindowComponent implements OnDestroy {
  protected readonly tour = inject(TourService);

  /** Punto di partenza del trascinamento (puntatore + posizione finestra). */
  private dragOrigin: { pointerX: number; pointerY: number; rectX: number; rectY: number } | null = null;
  /** Punto di partenza del ridimensionamento (puntatore + dimensione finestra). */
  private resizeOrigin: { pointerX: number; pointerY: number; w: number; h: number } | null = null;

  /** Handler attivi del trascinamento, conservati per poterli rimuovere correttamente. */
  private dragMoveHandler: ((event: PointerEvent) => void) | null = null;
  private dragEndHandler: (() => void) | null = null;
  /** Handler attivi del ridimensionamento, conservati per poterli rimuovere correttamente. */
  private resizeMoveHandler: ((event: PointerEvent) => void) | null = null;
  private resizeEndHandler: (() => void) | null = null;

  /** Al destroy rimuoviamo eventuali listener attivi per non lasciare catture "penzolanti". */
  ngOnDestroy(): void {
    this.stopDrag();
    this.stopResize();
  }

  /** Avvia il trascinamento della finestra partendo dall'intestazione. */
  protected onHeaderPointerDown(event: PointerEvent): void {
    // Non trascinare se il click è su un pulsante dell'intestazione.
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) {
      return;
    }

    // Chiudiamo un eventuale trascinamento precedente rimasto in sospeso.
    this.stopDrag();

    const rect = this.tour.windowRect();
    this.dragOrigin = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      rectX: rect.x,
      rectY: rect.y,
    };

    this.dragMoveHandler = (moveEvent: PointerEvent) => this.onDragMove(moveEvent);
    this.dragEndHandler = () => this.endDrag();
    document.addEventListener('pointermove', this.dragMoveHandler);
    // pointerup e pointercancel chiudono il drag (es. tocco interrotto o finestra che perde il focus).
    document.addEventListener('pointerup', this.dragEndHandler);
    document.addEventListener('pointercancel', this.dragEndHandler);
    event.preventDefault();
  }

  /** Sposta la finestra seguendo il puntatore, restando dentro lo schermo. */
  private onDragMove(event: PointerEvent): void {
    if (!this.dragOrigin) {
      return;
    }
    const rect = this.tour.windowRect();
    const nextX = this.dragOrigin.rectX + (event.clientX - this.dragOrigin.pointerX);
    const nextY = this.dragOrigin.rectY + (event.clientY - this.dragOrigin.pointerY);

    this.tour.setWindowRect({
      ...rect,
      x: this.clamp(nextX, 4, Math.max(4, window.innerWidth - rect.w - 4)),
      // Usiamo l'altezza reale della finestra: così il bordo inferiore resta dentro lo schermo.
      y: this.clamp(nextY, 4, Math.max(4, window.innerHeight - rect.h - 4)),
    });
  }

  /** Conclude il trascinamento: rimuove i listener e salva la posizione. */
  private endDrag(): void {
    this.stopDrag();
    // Solo al rilascio salviamo la posizione in memoria.
    this.tour.persistWindowRect();
  }

  /** Rimuove i listener del trascinamento e azzera lo stato (senza salvare). */
  private stopDrag(): void {
    if (this.dragMoveHandler) {
      document.removeEventListener('pointermove', this.dragMoveHandler);
    }
    if (this.dragEndHandler) {
      document.removeEventListener('pointerup', this.dragEndHandler);
      document.removeEventListener('pointercancel', this.dragEndHandler);
    }
    this.dragMoveHandler = null;
    this.dragEndHandler = null;
    this.dragOrigin = null;
  }

  /** Avvia il ridimensionamento dalla maniglia in basso a destra. */
  protected onResizePointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }

    // Chiudiamo un eventuale ridimensionamento precedente rimasto in sospeso.
    this.stopResize();

    const rect = this.tour.windowRect();
    this.resizeOrigin = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      w: rect.w,
      h: rect.h,
    };

    this.resizeMoveHandler = (moveEvent: PointerEvent) => this.onResizeMove(moveEvent);
    this.resizeEndHandler = () => this.endResize();
    document.addEventListener('pointermove', this.resizeMoveHandler);
    document.addEventListener('pointerup', this.resizeEndHandler);
    document.addEventListener('pointercancel', this.resizeEndHandler);
    event.preventDefault();
    event.stopPropagation();
  }

  /** Ridimensiona la finestra rispettando i limiti minimi e lo schermo. */
  private onResizeMove(event: PointerEvent): void {
    if (!this.resizeOrigin) {
      return;
    }
    const rect = this.tour.windowRect();
    const nextW = this.resizeOrigin.w + (event.clientX - this.resizeOrigin.pointerX);
    const nextH = this.resizeOrigin.h + (event.clientY - this.resizeOrigin.pointerY);

    this.tour.setWindowRect({
      ...rect,
      w: this.clamp(nextW, this.tour.minWidth, Math.max(this.tour.minWidth, window.innerWidth - rect.x - 4)),
      h: this.clamp(nextH, this.tour.minHeight, Math.max(this.tour.minHeight, window.innerHeight - rect.y - 4)),
    });
  }

  /** Conclude il ridimensionamento: rimuove i listener e salva la posizione. */
  private endResize(): void {
    this.stopResize();
    this.tour.persistWindowRect();
  }

  /** Rimuove i listener del ridimensionamento e azzera lo stato (senza salvare). */
  private stopResize(): void {
    if (this.resizeMoveHandler) {
      document.removeEventListener('pointermove', this.resizeMoveHandler);
    }
    if (this.resizeEndHandler) {
      document.removeEventListener('pointerup', this.resizeEndHandler);
      document.removeEventListener('pointercancel', this.resizeEndHandler);
    }
    this.resizeMoveHandler = null;
    this.resizeEndHandler = null;
    this.resizeOrigin = null;
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
  }
}
