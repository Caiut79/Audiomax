import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Directive,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  OnDestroy,
  Output,
} from '@angular/core';

let titleSequence = 0;

/** Gestione comune del focus per i popup, senza modificare salvataggio e chiusura. */
@Directive({
  selector: '.ui-modal, .ep-modal-body, .ep-nav-drawer',
  host: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1' },
})
export class UiDialogDirective implements OnDestroy {
  private static readonly dialogs: UiDialogDirective[] = [];
  private readonly element: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private previousFocus: HTMLElement | null = null;

  constructor() {
    afterNextRender(() => {
      if (!this.element.isConnected) return;
      this.previousFocus = this.document.activeElement as HTMLElement | null;
      UiDialogDirective.dialogs.push(this);

      if (!this.element.hasAttribute('aria-label') && !this.element.hasAttribute('aria-labelledby')) {
        const title = this.element.querySelector<HTMLElement>('h1, h2, h3');
        if (title) {
          title.id ||= `ui-dialog-title-${++titleSequence}`;
          this.element.setAttribute('aria-labelledby', title.id);
        }
      }

      // Il titolo resta visibile e il focus iniziale non attiva la tastiera mobile.
      this.element.focus({ preventScroll: true });
    });
  }

  @HostListener('document:keydown', ['$event'])
  protected trapFocus(event: KeyboardEvent): void {
    const current = UiDialogDirective.dialogs.filter((dialog) => dialog.document === this.document).at(-1);
    if (current !== this) return;

    if (event.key === 'Escape') {
      // Riutilizza esclusivamente la chiusura gia' collegata allo sfondo del popup.
      const backdrop = this.element.parentElement?.closest<HTMLElement>('.ui-modal-overlay, .ep-modal-mask');
      if (backdrop) {
        event.preventDefault();
        event.stopPropagation();
        backdrop.click();
      }
      return;
    }

    if (event.key !== 'Tab') return;

    const controls = Array.from(this.element.querySelectorAll<HTMLElement>(
      'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]',
    )).filter((control) =>
      control.tabIndex >= 0 &&
      !control.matches(':disabled') &&
      !control.closest('[hidden], [inert], [aria-hidden="true"]') &&
      control.getClientRects().length > 0,
    );
    const first = controls[0];
    const last = controls.at(-1);
    const active = this.document.activeElement;

    if (!first || !last) {
      event.preventDefault();
      this.element.focus();
    } else if (!this.element.contains(active) || active === this.element) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  ngOnDestroy(): void {
    const index = UiDialogDirective.dialogs.indexOf(this);
    const wasTopmost = index === UiDialogDirective.dialogs.length - 1;
    if (index >= 0) UiDialogDirective.dialogs.splice(index, 1);
    if (wasTopmost && this.previousFocus?.isConnected) {
      this.previousFocus.focus({ preventScroll: true });
    }
  }
}

/**
 * Direttiva per lo sfondo cliccabile dei popup (overlay / maschera).
 *
 * Chiude il popup solo quando il click è realmente avvenuto sullo sfondo.
 * Il problema risolto: se l'utente inizia a selezionare del testo (o a
 * trascinare) DENTRO il popup e rilascia il mouse FUORI dalla finestra, il
 * browser genera un `click` sullo sfondo (antenato comune) e il popup si
 * chiudeva accidentalmente. Qui tracciamo dove è iniziata la pressione del
 * mouse, quindi quel caso non chiude più nulla.
 *
 * Uso: `<div class="mio-sfondo" uiBackdropClose (uiBackdropClose)="chiudi()">`.
 * Una pressione avviata sullo sfondo e rilasciata sullo sfondo chiude come prima.
 */
@Directive({ selector: '[uiBackdropClose]' })
export class UiBackdropCloseDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** True se la pressione del mouse è iniziata sullo sfondo stesso. */
  private pressedOnBackdrop = false;

  /** Emesso quando il popup va chiuso perché è stato cliccato lo sfondo. */
  @Output() readonly uiBackdropClose = new EventEmitter<void>();

  @HostListener('mousedown', ['$event'])
  protected onMouseDown(event: MouseEvent): void {
    this.pressedOnBackdrop = event.target === this.element;
  }

  @HostListener('click', ['$event'])
  protected onClick(event: MouseEvent): void {
    // I click senza interazione reale del mouse (es. Esc dalla direttiva dei
    // dialoghi, che invoca .click() sullo sfondo) devono chiudere normalmente.
    if (!event.isTrusted) {
      this.uiBackdropClose.emit();
      return;
    }
    // Chiude solo se la pressione è iniziata sullo sfondo: mai chiudere se
    // l'utente stava selezionando/trascinando dentro il popup.
    if (this.pressedOnBackdrop) {
      this.uiBackdropClose.emit();
    }
  }
}
