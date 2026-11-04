import { Injectable } from '@angular/core';

/** Dati anagrafici del sottoscritto riportati nel documento privacy. */
export interface PrivacyPersonData {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly city: string;
  readonly address: string;
}

/** Dati dell'azienda titolare del trattamento. */
export interface PrivacyCompanyData {
  readonly legalName: string;
  readonly vatNumber: string;
  readonly address: string;
  readonly postalCode: string;
  readonly city: string;
  readonly province: string;
  readonly phone: string;
  readonly email: string;
}

/** Consensi raccolti: la prima voce è obbligatoria, le altre opzionali. */
export interface PrivacyConsentSelection {
  readonly informativa: boolean;
  readonly emailMarketing: boolean;
  readonly whatsappMarketing: boolean;
  readonly fidelityProfiling: boolean;
}

export interface PrivacyConsentPdfOptions {
  readonly company: PrivacyCompanyData;
  readonly person: PrivacyPersonData;
  readonly consents: PrivacyConsentSelection;
  /** Firma in formato data URL (JPEG) oppure null se non disponibile. */
  readonly signatureDataUrl: string | null;
  readonly signatureMode: 'disegnata' | 'automatica' | 'cartacea';
  readonly acceptedAt: string;
  readonly noticeVersion: string;
}

export interface CompressedFile {
  readonly dataUrl: string;
  readonly fileName: string;
  readonly mimeType: string;
  /** Dimensione stimata in byte del contenuto codificato. */
  readonly size: number;
}

@Injectable({ providedIn: 'root' })
export class PrivacyDocumentService {
  /**
   * Genera il PDF del consenso privacy (A4) con dati del sottoscritto, consensi
   * accettati e firma. Restituisce un data URL base64 pronto per il download e
   * per essere conservato nel gestionale.
   */
  async buildConsentPdf(options: PrivacyConsentPdfOptions): Promise<string> {
    // Import dinamico: jsPDF viene caricato solo quando serve, in un chunk separato.
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });

    const margine = 16;
    const larghezzaUtile = 210 - margine * 2;
    let y = margine;

    const azienda = options.company;
    const persona = options.person;
    const emailPersona = this.normalizzaEmail(persona.email);

    // ---- Intestazione azienda ----
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(azienda.legalName || 'Azienda', margine, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(90);
    const sedeAzienda = [
      azienda.address,
      [azienda.postalCode, azienda.city].filter((parte) => !!parte).join(' '),
      azienda.province ? `(${azienda.province})` : '',
    ]
      .filter((parte) => !!parte && parte.trim().length > 0)
      .join(', ');
    if (sedeAzienda) {
      doc.text(sedeAzienda, margine, y);
      y += 4;
    }
    const contattiAzienda = [
      azienda.vatNumber ? `P.IVA ${azienda.vatNumber}` : '',
      azienda.phone,
      azienda.email,
    ]
      .filter((parte) => !!parte)
      .join('  ·  ');
    if (contattiAzienda) {
      doc.text(contattiAzienda, margine, y);
      y += 4;
    }
    doc.setTextColor(15);

    // ---- Titolo ----
    y += 4;
    doc.setDrawColor(15);
    doc.setLineWidth(0.5);
    doc.line(margine, y, 210 - margine, y);
    y += 8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('INFORMATIVA PRIVACY E CONSENSO AL TRATTAMENTO DEI DATI PERSONALI', 105, y, {
      align: 'center',
      maxWidth: larghezzaUtile,
    });
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(90);
    doc.text('Ai sensi del Regolamento UE 2016/679 (GDPR) e del D.lgs. 196/2003', 105, y, {
      align: 'center',
    });
    doc.setTextColor(15);
    y += 9;

    // ---- Dati del sottoscritto ----
    y = this.sezioneTitolo(doc, 'Dati del sottoscritto', margine, y);
    y = this.rigaDato(doc, 'Nome e cognome', persona.name || '—', margine, larghezzaUtile, y);
    y = this.rigaDato(doc, 'Telefono', persona.phone || '—', margine, larghezzaUtile, y);
    y = this.rigaDato(doc, 'Email', emailPersona, margine, larghezzaUtile, y);
    y = this.rigaDato(doc, 'Città', persona.city || '—', margine, larghezzaUtile, y);
    y = this.rigaDato(doc, 'Indirizzo', persona.address || '—', margine, larghezzaUtile, y);
    y += 4;

    // ---- Informativa ----
    y = this.sezioneTitolo(doc, 'Informativa', margine, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const informativa = `Il sottoscritto dichiara di aver ricevuto e preso visione dell'informativa sul trattamento dei dati personali fornita da ${azienda.legalName || 'Azienda'}, che tratterà i dati per le finalità connesse alla gestione del rapporto commerciale, agli obblighi di legge e alle attività operative (assistenza, installazione, fatturazione), conservandoli per il tempo necessario agli scopi indicati.`;
    const righeInformativa = doc.splitTextToSize(informativa, larghezzaUtile) as string[];
    doc.text(righeInformativa, margine, y);
    y += righeInformativa.length * 4.2 + 4;

    // ---- Consensi ----
    y = this.sezioneTitolo(doc, 'Consensi', margine, y);
    y = this.rigaConsenso(
      doc,
      true,
      "Informativa privacy: dichiaro di aver preso visione dell'informativa e acconsento al trattamento dei dati personali (obbligatorio).",
      margine,
      larghezzaUtile,
      y,
    );
    if (emailPersona) {
      y = this.rigaConsenso(
        doc,
        options.consents.emailMarketing,
        "Acconsento all'invio di comunicazioni commerciali via email.",
        margine,
        larghezzaUtile,
        y,
      );
    }
    y = this.rigaConsenso(
      doc,
      options.consents.whatsappMarketing,
      "Acconsento all'invio di comunicazioni commerciali via WhatsApp.",
      margine,
      larghezzaUtile,
      y,
    );
    y = this.rigaConsenso(
      doc,
      options.consents.fidelityProfiling,
      'Acconsento ad attività di fidelity e profilazione commerciale.',
      margine,
      larghezzaUtile,
      y,
    );
    y += 6;

    // ---- Luogo e data + firma ----
    const dataAccettazione = this.formattaData(options.acceptedAt);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Luogo e data: ${persona.city || '________________'} , ${dataAccettazione}`, margine, y);
    y += 12;

    doc.setFontSize(8);
    doc.setTextColor(90);
    const etichettaFirma =
      options.signatureMode === 'automatica' ? 'Firma autenticata del cliente' : 'Firma del cliente';
    doc.text(etichettaFirma, margine, y);
    doc.setTextColor(15);

    if (options.signatureDataUrl) {
      try {
        doc.addImage(options.signatureDataUrl, 'JPEG', margine, y + 7, 62, 16, undefined, 'FAST');
      } catch {
        // Se l'immagine non è leggibile si prosegue con la sola riga di firma.
      }
    }
    doc.setDrawColor(15);
    doc.setLineWidth(0.3);
    doc.line(margine, y + 24, margine + 62, y + 24);

    doc.setFontSize(8);
    doc.setTextColor(130);
    doc.text(
      `Documento generato dal gestionale · informativa ${options.noticeVersion} · consenso remoto`,
      margine,
      288,
    );

    return doc.output('datauristring');
  }

  /**
   * Converte un file caricato in data URL base64. Le immagini vengono ridotte di
   * dimensione per non appesantire il salvataggio; PDF e altri formati restano
   * invariati.
   */
  async compressFile(file: File, maxLato = 1600, qualita = 0.75): Promise<CompressedFile> {
    if (file.type.startsWith('image/')) {
      const dataUrl = await this.ridimensionaImmagine(file, maxLato, qualita);
      return {
        dataUrl,
        fileName: file.name,
        mimeType: 'image/jpeg',
        size: this.stimaByte(dataUrl),
      };
    }

    const dataUrl = await this.leggiDataUrl(file);
    return {
      dataUrl,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: this.stimaByte(dataUrl),
    };
  }

  /** Stima la dimensione in byte del contenuto di un data URL base64. */
  stimaByte(dataUrl: string): number {
    const indice = dataUrl.indexOf(',');
    const base64 = indice >= 0 ? dataUrl.slice(indice + 1) : dataUrl;
    return Math.round((base64.length * 3) / 4);
  }

  /** Formatta una dimensione in byte in una stringa leggibile (KB/MB). */
  formattaDimensione(byte: number): string {
    if (!byte || byte <= 0) {
      return '0 KB';
    }
    if (byte < 1024 * 1024) {
      return `${Math.max(1, Math.round(byte / 1024))} KB`;
    }
    return `${(byte / (1024 * 1024)).toFixed(1)} MB`;
  }

  private sezioneTitolo(
    doc: import('jspdf').jsPDF,
    testo: string,
    margine: number,
    y: number,
  ): number {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(testo.toUpperCase(), margine, y);
    doc.setTextColor(15);
    doc.setFont('helvetica', 'normal');
    return y + 6;
  }

  private rigaDato(
    doc: import('jspdf').jsPDF,
    etichetta: string,
    valore: string,
    margine: number,
    larghezza: number,
    y: number,
  ): number {
    const xEtichetta = margine;
    const xValore = margine + 45;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(etichetta, xEtichetta, y);
    doc.setFont('helvetica', 'normal');
    const righe = doc.splitTextToSize(valore, larghezza - 45) as string[];
    doc.text(righe, xValore, y);
    const altezza = Math.max(1, righe.length) * 5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(margine, y + 1.8, margine + larghezza, y + 1.8);
    return y + altezza + 1.5;
  }

  private rigaConsenso(
    doc: import('jspdf').jsPDF,
    attivo: boolean,
    testo: string,
    margine: number,
    larghezza: number,
    y: number,
  ): number {
    const lato = 3.6;
    doc.setDrawColor(15);
    doc.setLineWidth(0.3);
    doc.rect(margine, y - 3, lato, lato);
    if (attivo) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text('X', margine + 0.8, y - 0.3);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const righe = doc.splitTextToSize(testo, larghezza - 7) as string[];
    doc.text(righe, margine + 6, y);
    return y + Math.max(1, righe.length) * 4.4 + 2;
  }

  private formattaData(iso: string): string {
    const data = new Date(iso);
    if (Number.isNaN(data.getTime())) {
      return iso;
    }
    return data.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  // Nei documenti rivolti al cliente le email fittizie/non valorizzate restano vuote.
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

  private leggiDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Lettura del file non riuscita.'));
      reader.readAsDataURL(file);
    });
  }

  private async ridimensionaImmagine(file: File, maxLato: number, qualita: number): Promise<string> {
    const dataUrl = await this.leggiDataUrl(file);
    const immagine = await this.caricaImmagine(dataUrl);
    const rapporto = Math.min(1, maxLato / Math.max(immagine.width, immagine.height));
    const larghezza = Math.max(1, Math.round(immagine.width * rapporto));
    const altezza = Math.max(1, Math.round(immagine.height * rapporto));

    const canvas = document.createElement('canvas');
    canvas.width = larghezza;
    canvas.height = altezza;
    const contesto = canvas.getContext('2d');
    if (!contesto) {
      return dataUrl;
    }
    // Sfondo bianco: evita trasparenze nere quando si esporta in JPEG.
    contesto.fillStyle = '#ffffff';
    contesto.fillRect(0, 0, larghezza, altezza);
    contesto.drawImage(immagine, 0, 0, larghezza, altezza);
    return canvas.toDataURL('image/jpeg', qualita);
  }

  private caricaImmagine(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const immagine = new Image();
      immagine.onload = () => resolve(immagine);
      immagine.onerror = () => reject(new Error('Immagine non valida.'));
      immagine.src = src;
    });
  }
}
