import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, ParamMap } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

import { AudiomaxDataService } from './audiomax-data.service';
import { ClientPrivacyProfile, ClientRecord } from './crm-runtime-data';
import { PrivacyDocumentService } from './privacy-document.service';

@Component({
  selector: 'app-privacy-consent-page',
  templateUrl: './privacy-consent-page.html',
  styleUrl: './privacy-consent-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyConsentPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly data = inject(AudiomaxDataService);
  private readonly privacyDocs = inject(PrivacyDocumentService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly clientId = signal(this.route.snapshot.paramMap.get('clientId') ?? '');
  /**
   * Token segreto del link pubblico dei consensi (capability URL).
   * Il link è `/privacy-consent/<clientId>/<secret>`: per i link già inviati
   * prima di questa protezione il parametro è assente e resta vuoto.
   */
  protected readonly linkSecret = signal(this.route.snapshot.paramMap.get('secret') ?? '');
  /** True quando il link non è più valido (token errato oppure scaduto). */
  protected readonly linkNonValido = signal(false);
  /** Contatto letto da Supabase quando il link è aperto fuori dal gestionale. */
  private readonly remoteClient = signal<ClientRecord | null>(null);
  protected readonly caricamentoContatto = signal(false);
  protected readonly client = computed(
    () =>
      this.data.clients().find((item) => item.id === this.clientId()) ??
      this.remoteClient(),
  );

  // Consensi: la prima voce è obbligatoria, le altre opzionali.
  protected readonly informativaAccettata = signal(false);
  protected readonly emailMarketing = signal(false);
  protected readonly whatsappMarketing = signal(false);
  protected readonly fidelityProfiling = signal(false);

  // Firma del cliente: disegnata a dito/mouse oppure generata dal nome digitato.
  protected readonly nomeFirma = signal('');
  protected readonly firmaMode = signal<'disegnata' | 'automatica' | null>(null);
  protected readonly firmaPresente = signal(false);
  protected readonly firmaCanvas = viewChild<ElementRef<HTMLCanvasElement>>('firmaCanvas');

  protected readonly elaborazione = signal(false);
  protected readonly completato = signal(false);
  protected readonly faseConclusa = signal(false);
  protected readonly messaggio = signal('');
  protected readonly informativaCompletaAperta = signal(false);
  protected readonly pdfFinaleUrl = signal<string | null>(null);
  protected readonly pdfFinaleNome = signal('consenso-privacy.pdf');

  protected readonly archivePreview = computed(
    () => this.client()?.privacyProfile.archive.slice(0, 5) ?? [],
  );
  protected readonly emailCliente = computed(() => this.normalizzaEmail(this.client()?.email));
  protected readonly mostraEmailMarketing = computed(() => !!this.emailCliente());
  protected readonly informativaCompleta = computed(() => {
    const cliente = this.client();
    const azienda = this.data.companyProfile();
    const baseGiuridica = cliente?.privacyProfile.lawfulBasis || 'contratto';
    const notaConservazione =
      cliente?.privacyProfile.dataRetentionNote ||
      'I dati vengono conservati per il tempo necessario alla gestione del rapporto commerciale e agli obblighi di legge.';

    return [
      {
        titolo: '1. Titolare del trattamento',
        paragrafi: [
          `${azienda.legalName || 'Audiomax'} e' il titolare del trattamento dei dati personali raccolti tramite questo modulo di consenso.`,
          `Recapiti principali: ${azienda.email || 'email non indicata'}${azienda.phone ? ` - ${azienda.phone}` : ''}.`,
        ],
      },
      {
        titolo: '2. Dati trattati',
        paragrafi: [
          'Possono essere trattati dati anagrafici e di contatto come nome, telefono, email, indirizzo, citta\' e ogni informazione necessaria alla gestione del rapporto commerciale o di assistenza.',
        ],
      },
      {
        titolo: '3. Finalita\' del trattamento',
        paragrafi: [
          'I dati sono trattati per gestire richieste, preventivi, vendite, agenda, assistenza tecnica, consegne, installazioni, fatturazione e adempimenti amministrativi e fiscali.',
          'Con specifico consenso facoltativo, i dati possono inoltre essere usati per inviare comunicazioni promozionali via email o WhatsApp e per attivita\' di fidelizzazione e profilazione commerciale.',
        ],
      },
      {
        titolo: '4. Base giuridica',
        paragrafi: [
          `La base giuridica principale del trattamento e' ${baseGiuridica}. Il consenso resta facoltativo per le finalita\' marketing e fidelity/profilazione.`,
        ],
      },
      {
        titolo: '5. Modalita\' del trattamento',
        paragrafi: [
          'Il trattamento avviene con strumenti informatici e organizzativi adeguati, secondo principi di correttezza, liceita\', trasparenza, minimizzazione e riservatezza.',
        ],
      },
      {
        titolo: '6. Conferimento dei dati',
        paragrafi: [
          'Il conferimento dei dati necessari alla gestione del rapporto commerciale e\' obbligatorio; in mancanza non sara\' possibile completare correttamente il servizio o mantenere la relativa scheda cliente.',
          'Il conferimento per finalita\' promozionali e di profilazione e\' invece facoltativo e non incide sull\'erogazione del servizio principale.',
        ],
      },
      {
        titolo: '7. Destinatari dei dati',
        paragrafi: [
          'I dati possono essere trattati da personale autorizzato e da fornitori che operano per conto del titolare per servizi tecnici, gestionali, amministrativi, fiscali o di comunicazione, nei limiti strettamente necessari.',
        ],
      },
      {
        titolo: '8. Conservazione',
        paragrafi: [
          notaConservazione,
        ],
      },
      {
        titolo: '9. Diritti dell\'interessato',
        paragrafi: [
          'L\'interessato puo\' chiedere accesso, rettifica, aggiornamento, limitazione, portabilita\', cancellazione dei dati nei casi previsti dalla legge, oltre a opporsi al trattamento e revocare in qualsiasi momento i consensi facoltativi.',
        ],
      },
      {
        titolo: '10. Revoca e reclamo',
        paragrafi: [
          'La revoca dei consensi facoltativi produce effetti per il futuro e non pregiudica la liceita\' del trattamento effettuato prima della revoca. Resta salvo il diritto di proporre reclamo all\'Autorita\' Garante per la protezione dei dati personali.',
        ],
      },
      {
        titolo: '11. Versione informativa',
        paragrafi: [
          `Versione documento: ${cliente?.privacyProfile.noticeVersion || 'N/D'}.`,
        ],
      },
    ];
  });
  protected readonly documentiFirmati = computed(() =>
    (this.client()?.privacyProfile.archive ?? []).filter(
      (voce) => voce.type === 'consenso-firmato' || voce.type === 'scansione-firmata',
    ),
  );
  protected readonly puoConfermare = computed(
    () => this.informativaAccettata() && this.firmaPresente() && !this.elaborazione() && !this.linkNonValido(),
  );

  private contestoCanvas: CanvasRenderingContext2D | null = null;
  private disegnoInCorso = false;
  private ultimoPunto: { x: number; y: number } | null = null;

  constructor() {
    effect(() => {
      const client = this.client();
      if (!client) {
        return;
      }

      // 🛡️ Capability URL: senza il token segreto corretto (o se il link è
      // scaduto) non mostriamo il modulo né accettiamo firme. La verifica
      // protegge i contatti anche quando l'id cliente viene indovinato.
      const secretAtteso = client.privacyProfile.remoteConsentSecret ?? null;
      if (secretAtteso && this.linkSecret() !== secretAtteso) {
        this.linkNonValido.set(true);
        this.faseConclusa.set(true);
        this.messaggio.set('Questo link per i consensi non è più valido. Chiedi ad Audiomax di inviarti un nuovo link.');
        return;
      }
      const scadenza = client.privacyProfile.remoteConsentExpiresAt ?? null;
      if (scadenza && new Date(scadenza).getTime() < Date.now()) {
        this.linkNonValido.set(true);
        this.faseConclusa.set(true);
        this.messaggio.set('Questo link per i consensi è scaduto. Chiedi ad Audiomax di inviarti un nuovo link.');
        return;
      }

      if (!this.normalizzaEmail(client.email)) {
        this.emailMarketing.set(false);
      }
      // Riporta i consensi opzionali già registrati, se presenti.
      this.emailMarketing.set(
        this.normalizzaEmail(client.email) ? client.privacyProfile.emailMarketing.granted : false,
      );
      this.whatsappMarketing.set(client.privacyProfile.whatsappMarketing.granted);
      this.fidelityProfiling.set(client.privacyProfile.fidelityProfiling.granted);

      // Una volta confermato il consenso, il link non deve più restare operativo.
      if (client.privacyProfile.remoteConsentStatus === 'completato' && !this.elaborazione()) {
        this.completato.set(true);
        this.faseConclusa.set(true);
        this.messaggio.set('Grazie. Il consenso privacy risulta già registrato correttamente.');
      }
    });

    this.route.paramMap
      .pipe(
        map((params: ParamMap) => ({
          clientId: params.get('clientId') ?? '',
          secret: params.get('secret') ?? '',
        })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ clientId, secret }) => {
        this.clientId.set(clientId);
        this.linkSecret.set(secret);
      });

    // Il link viene aperto dal cliente, spesso su un dispositivo diverso da
    // quello del gestionale: se il contatto non è nei dati locali lo leggiamo
    // direttamente da Supabase con le credenziali pubbliche.
    effect(() => {
      const clientId = this.clientId();
      const secret = this.linkSecret();
      if (!clientId || this.data.clients().some((item) => item.id === clientId)) {
        return;
      }
      void this.caricaContattoRemoto(clientId, secret);
    });
  }

  private async caricaContattoRemoto(clientId: string, secret: string): Promise<void> {
    if (this.remoteClient()?.id === clientId) {
      return;
    }

    this.caricamentoContatto.set(true);
    try {
      const remoto = await this.data.fetchClientForPublicConsent(clientId, secret);
      this.remoteClient.set(remoto);
    } finally {
      this.caricamentoContatto.set(false);
    }
  }

  /**
   * Genera un identificatore per le voci di audit/archivio. `crypto.randomUUID`
   * esiste solo nei contesti sicuri: il link aperto su un indirizzo HTTP di rete
   * (es. dal telefono) non lo espone, quindi serve un ripiego.
   */
  private generaId(prefisso: string): string {
    const casuale =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    return `${prefisso}-${casuale}`;
  }

  protected setInformativaAccettata(value: boolean): void {
    this.informativaAccettata.set(value);
  }

  protected toggleInformativaCompleta(): void {
    this.informativaCompletaAperta.update((current) => !current);
  }

  protected setEmailMarketing(value: boolean): void {
    if (!this.mostraEmailMarketing()) {
      this.emailMarketing.set(false);
      return;
    }
    this.emailMarketing.set(value);
  }

  protected setWhatsappMarketing(value: boolean): void {
    this.whatsappMarketing.set(value);
  }

  protected setFidelityProfiling(value: boolean): void {
    this.fidelityProfiling.set(value);
  }

  protected setNomeFirma(event: Event): void {
    this.nomeFirma.set((event.target as HTMLInputElement).value);
  }

  // ---- Disegno della firma su canvas ----

  /** Prepara il canvas (risoluzione/DPI) prima di iniziare a disegnare. */
  private preparaCanvas(): CanvasRenderingContext2D | null {
    const canvas = this.firmaCanvas()?.nativeElement;
    if (!canvas) {
      return null;
    }
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    if (!canvas.dataset['inizializzato']) {
      const larghezza = canvas.clientWidth || 480;
      const altezza = canvas.clientHeight || 160;
      canvas.width = Math.round(larghezza * dpr);
      canvas.height = Math.round(altezza * dpr);
      canvas.dataset['inizializzato'] = '1';
    }
    const contesto = canvas.getContext('2d');
    if (!contesto) {
      return null;
    }
    contesto.setTransform(dpr, 0, 0, dpr, 0, 0);
    contesto.lineWidth = 2.2;
    contesto.lineCap = 'round';
    contesto.lineJoin = 'round';
    contesto.strokeStyle = '#0f172a';
    if (!canvas.dataset['sfondoBianco']) {
      this.riempiCanvasBianco(contesto, canvas);
      canvas.dataset['sfondoBianco'] = '1';
    }
    this.contestoCanvas = contesto;
    return contesto;
  }

  protected iniziaFirma(event: PointerEvent): void {
    const contesto = this.preparaCanvas();
    if (!contesto) {
      return;
    }
    this.disegnoInCorso = true;
    this.ultimoPunto = { x: event.offsetX, y: event.offsetY };
    try {
      (event.target as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      // Ambienti senza pointer capture: il disegno funziona comunque.
    }
  }

  protected disegnaFirma(event: PointerEvent): void {
    if (!this.disegnoInCorso || !this.contestoCanvas || !this.ultimoPunto) {
      return;
    }
    const contesto = this.contestoCanvas;
    contesto.beginPath();
    contesto.moveTo(this.ultimoPunto.x, this.ultimoPunto.y);
    contesto.lineTo(event.offsetX, event.offsetY);
    contesto.stroke();
    this.ultimoPunto = { x: event.offsetX, y: event.offsetY };
  }

  protected terminaFirma(): void {
    if (!this.disegnoInCorso) {
      return;
    }
    this.disegnoInCorso = false;
    this.ultimoPunto = null;
    this.firmaMode.set('disegnata');
    this.firmaPresente.set(true);
    this.pdfNonGenerato();
  }

  /** Cancella la firma e riporta il canvas allo stato vuoto. */
  protected pulisciFirma(): void {
    const canvas = this.firmaCanvas()?.nativeElement;
    if (canvas) {
      const contesto = canvas.getContext('2d');
      if (contesto) {
        this.riempiCanvasBianco(contesto, canvas);
      }
    }
    this.firmaMode.set(null);
    this.firmaPresente.set(false);
    this.pdfNonGenerato();
  }

  /** Genera automaticamente la firma dal nome e cognome digitato. */
  protected firmaAutomatica(): void {
    const nome = this.nomeFirma().trim();
    if (!nome) {
      this.messaggio.set('Inserisci nome e cognome per generare la firma.');
      return;
    }
    const contesto = this.preparaCanvas();
    const canvas = this.firmaCanvas()?.nativeElement;
    if (!contesto || !canvas) {
      return;
    }
    this.riempiCanvasBianco(contesto, canvas);
    const larghezza = canvas.clientWidth || 480;
    const altezza = canvas.clientHeight || 160;
    contesto.font = 'italic 34px "Snell Roundhand","Brush Script MT","Segoe Script",cursive';
    contesto.fillStyle = '#0f172a';
    contesto.textBaseline = 'middle';
    contesto.fillText(nome, 18, altezza * 0.68, larghezza - 36);
    this.firmaMode.set('automatica');
    this.firmaPresente.set(true);
    this.messaggio.set('');
    this.pdfNonGenerato();
  }

  private pdfNonGenerato(): void {
    this.completato.set(false);
  }

  /** Codifica il contenuto del canvas in JPEG data URL. */
  private firmaDataUrl(): string | null {
    const canvas = this.firmaCanvas()?.nativeElement;
    if (!canvas || !this.firmaPresente()) {
      return null;
    }
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const exportContext = exportCanvas.getContext('2d');
    if (!exportContext) {
      return canvas.toDataURL('image/jpeg', 0.82);
    }
    exportContext.fillStyle = '#ffffff';
    exportContext.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    exportContext.drawImage(canvas, 0, 0);
    return exportCanvas.toDataURL('image/jpeg', 0.88);
  }

  /**
   * Conferma i consensi: genera il PDF con firma, lo fa scaricare al cliente e
   * ne conserva una copia nel gestionale sul contatto.
   */
  protected async confermaConsensi(): Promise<void> {
    const client = this.client();
    if (!client) {
      return;
    }
    // 🛡️ Link non valido (token errato o scaduto): nessuna firma accettata.
    if (this.linkNonValido()) {
      return;
    }
    if (!this.informativaAccettata()) {
      this.messaggio.set("È necessario accettare l'informativa privacy per proseguire.");
      return;
    }
    if (!this.firmaPresente()) {
      this.messaggio.set('Apponi la firma prima di confermare.');
      return;
    }

    this.elaborazione.set(true);
    this.messaggio.set('');

    try {
      const timestamp = new Date().toISOString();
      const azienda = this.data.companyProfile();
      const firma = this.firmaDataUrl();
      const emailCliente = this.emailCliente();
      const emailMarketingConsentito = this.mostraEmailMarketing() && this.emailMarketing();

      const pdfDataUrl = await this.privacyDocs.buildConsentPdf({
        company: {
          legalName: azienda.legalName,
          vatNumber: azienda.vatNumber,
          address: azienda.address,
          postalCode: azienda.postalCode,
          city: azienda.city,
          province: azienda.province,
          phone: azienda.phone,
          email: azienda.email,
        },
        person: {
          name: client.name,
          phone: client.phone,
          email: emailCliente,
          city: client.city,
          address: client.address,
        },
        consents: {
          informativa: true,
          emailMarketing: emailMarketingConsentito,
          whatsappMarketing: this.whatsappMarketing(),
          fidelityProfiling: this.fidelityProfiling(),
        },
        signatureDataUrl: firma,
        signatureMode: this.firmaMode() ?? 'disegnata',
        acceptedAt: timestamp,
        noticeVersion: client.privacyProfile.noticeVersion,
      });

      const nomeFile = `consenso-privacy-${this.slug(client.name)}.pdf`;
      const clientAggiornato: ClientRecord = {
        ...client,
        privacyProfile: {
          ...client.privacyProfile,
          noticeAcknowledged: true,
          noticeShownAt: timestamp,
          remoteConsentStatus: 'completato',
          emailMarketing: {
            granted: emailMarketingConsentito,
            grantedAt: emailMarketingConsentito ? timestamp : null,
            channel: emailMarketingConsentito ? 'link-remoto' : null,
          },
          whatsappMarketing: {
            granted: this.whatsappMarketing(),
            grantedAt: this.whatsappMarketing() ? timestamp : null,
            channel: this.whatsappMarketing() ? 'link-remoto' : null,
          },
          fidelityProfiling: {
            granted: this.fidelityProfiling(),
            grantedAt: this.fidelityProfiling() ? timestamp : null,
            channel: this.fidelityProfiling() ? 'link-remoto' : null,
          },
          audit: [
            {
              id: this.generaId('privacy-audit'),
              action: 'consenso-confermato',
              detail: `Cliente ha confermato i consensi dal link remoto (firma ${
                this.firmaMode() === 'automatica' ? 'automatica' : 'a mano'
              }).`,
              operator: 'Portale consenso',
              channel: 'link-remoto',
              createdAt: timestamp,
            },
            ...client.privacyProfile.audit,
          ],
          archive: [
            {
              id: this.generaId('privacy-archive'),
              type: 'consenso-firmato',
              title: 'Consenso privacy firmato (PDF)',
              status: 'confermato',
              channel: 'link-remoto',
              url: pdfDataUrl,
              fileName: nomeFile,
              mimeType: 'application/pdf',
              signatureMode: this.firmaMode() ?? 'disegnata',
              createdAt: timestamp,
            },
            ...client.privacyProfile.archive,
          ],
        },
      };

      await this.data.submitPublicConsent(client.id, this.linkSecret(), clientAggiornato.privacyProfile);
      this.remoteClient.set(clientAggiornato);

      await this.preparaConsegnaPdf(pdfDataUrl, nomeFile);
      this.completato.set(true);
      this.faseConclusa.set(true);
      this.messaggio.set(
        'Grazie! Il consenso è stato registrato correttamente.',
      );
    } catch (error) {
      console.error('[PrivacyConsentPage] confermaConsensi fallita:', error);
      this.messaggio.set('Non è stato possibile registrare il consenso. Riprova.');
    } finally {
      this.elaborazione.set(false);
    }
  }

  /** Riscarica la copia PDF già registrata. */
  protected scaricaDocumento(record: { url: string | null; fileName?: string }): void {
    if (!record.url) {
      return;
    }
    void this.preparaConsegnaPdf(record.url, record.fileName || 'consenso-privacy.pdf');
  }

  protected apriPdfFinale(): void {
    const pdfUrl = this.pdfFinaleUrl();
    if (!pdfUrl || typeof window === 'undefined') {
      return;
    }
    window.open(pdfUrl, '_blank', 'noopener,noreferrer');
  }

  private async preparaConsegnaPdf(dataUrl: string, nomeFile: string): Promise<void> {
    const pdfFile = this.creaPdfFile(dataUrl, nomeFile);
    const objectUrl = URL.createObjectURL(pdfFile);
    this.pdfFinaleUrl.set(objectUrl);
    this.pdfFinaleNome.set(nomeFile);

    const nav = navigator as Navigator & {
      share?: (data: { files?: File[]; title?: string; text?: string }) => Promise<void>;
      canShare?: (data: { files?: File[] }) => boolean;
    };

    // Su iPhone/iPad la share sheet è il modo più affidabile per consentire
    // il salvataggio del PDF senza lasciare il cliente dentro al gestionale.
    if (nav.share && nav.canShare?.({ files: [pdfFile] })) {
      try {
        await nav.share({
          files: [pdfFile],
          title: 'Consenso privacy Audiomax',
          text: 'Copia del consenso privacy firmato.',
        });
        return;
      } catch {
        // Se il cliente chiude il pannello di condivisione lasciamo comunque il
        // pulsante "Apri il PDF" nella schermata finale.
      }
    }

    // Fallback desktop/browser tradizionali.
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = nomeFile;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  private creaPdfFile(dataUrl: string, nomeFile: string): File {
    const [meta, base64] = dataUrl.split(',', 2);
    const mimeMatch = /data:([^;]+);base64/.exec(meta || '');
    const mimeType = mimeMatch?.[1] || 'application/pdf';
    const binary = atob(base64 || '');
    const buffer = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      buffer[index] = binary.charCodeAt(index);
    }
    return new File([buffer], nomeFile, { type: mimeType });
  }

  // Riempie il canvas di bianco senza alterare il sistema di coordinate CSS.
  private riempiCanvasBianco(
    contesto: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
  ): void {
    contesto.save();
    contesto.setTransform(1, 0, 0, 1, 0, 0);
    contesto.clearRect(0, 0, canvas.width, canvas.height);
    contesto.fillStyle = '#ffffff';
    contesto.fillRect(0, 0, canvas.width, canvas.height);
    contesto.restore();
  }

  // Il link privacy, una volta usato, deve solo mostrare il ringraziamento:
  // non tentiamo più di chiudere/navigare, così non si riapre la shell CRM.
  private chiudiLinkConferma(): void {
    return;
  }

  private slug(valore: string): string {
    return (valore || 'cliente')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'cliente';
  }

  // Nasconde email sintetiche/placeholder e lascia il campo vuoto lato cliente.
  private normalizzaEmail(value: string | null | undefined): string {
    const email = (value ?? '').trim();
    if (!email || email === 'Non indicato' || email === 'Non indicata') {
      return '';
    }
    if (/@(?:crm|cash)\.local$/i.test(email)) {
      return '';
    }
    return email;
  }

  /** Revoca tutti i consensi opzionali (la base contrattuale resta invariata). */
  protected async rejectConsents(): Promise<void> {
    const client = this.client();
    if (!client || this.linkNonValido()) {
      return;
    }

    const timestamp = new Date().toISOString();
    this.emailMarketing.set(false);
    this.whatsappMarketing.set(false);
    this.fidelityProfiling.set(false);

    const privacyProfile: ClientPrivacyProfile = {
      ...client.privacyProfile,
      remoteConsentStatus: 'revocato',
      emailMarketing: { granted: false, grantedAt: null, channel: null },
      whatsappMarketing: { granted: false, grantedAt: null, channel: null },
      fidelityProfiling: { granted: false, grantedAt: null, channel: null },
      audit: [
        {
          id: this.generaId('privacy-audit'),
          action: 'consenso-revocato',
          detail: 'Cliente ha revocato i consensi opzionali dal link remoto.',
          operator: 'Portale consenso',
          channel: 'link-remoto',
          createdAt: timestamp,
        },
        ...client.privacyProfile.audit,
      ],
      archive: [
        {
          id: this.generaId('privacy-archive'),
          type: 'revoca-consenso',
          title: 'Revoca remota consensi opzionali',
          status: 'revocato',
          channel: 'link-remoto',
          url: client.privacyProfile.remoteConsentUrl,
          createdAt: timestamp,
        },
        ...client.privacyProfile.archive,
      ],
    };

    try {
      await this.data.submitPublicConsent(client.id, this.linkSecret(), privacyProfile);
      this.remoteClient.set({ ...client, privacyProfile });
      this.messaggio.set('Consensi opzionali revocati.');
    } catch (error) {
      console.error('[PrivacyConsentPage] rejectConsents fallita:', error);
      this.messaggio.set('Non è stato possibile registrare la revoca. Riprova.');
    }
  }
}
