import { Injectable, inject, signal } from '@angular/core';

import { BrowserStorageService } from './browser-storage.service';

export type RemoteDispatchChannel = 'whatsapp' | 'email' | 'firma';

// Dominio pubblico del gestionale usato come fallback dall'app desktop
// impacchettata: evita di inviare ai clienti link privacy basati su 127.0.0.1.
const DESKTOP_PUBLIC_PRIVACY_BASE_URL = 'https://audiomaxcrm.vercel.app';

export interface PrivacyDispatchResult {
  status: 'success' | 'missing-link' | 'invalid-phone' | 'invalid-email' | 'blocked' | 'local-only';
  absoluteConsentUrl: string;
}

@Injectable({
  providedIn: 'root',
})
export class PrivacyDispatchService {
  private readonly storage = inject(BrowserStorageService);
  private readonly privacyBaseUrlStorageKey = 'audiomax-privacy-base-url';

  readonly baseUrlOverride = signal(this.storage.getItem(this.privacyBaseUrlStorageKey) ?? '');

  updateBaseUrlOverride(value: string): void {
    const normalizedValue = value.trim();
    this.baseUrlOverride.set(normalizedValue);

    if (normalizedValue) {
      this.storage.setItem(this.privacyBaseUrlStorageKey, normalizedValue);
    } else {
      this.storage.removeItem(this.privacyBaseUrlStorageKey);
    }
  }

  resetBaseUrlOverride(): void {
    this.baseUrlOverride.set('');
    this.storage.removeItem(this.privacyBaseUrlStorageKey);
  }

  dispatchRemoteConsent(options: {
    clientName: string;
    clientPhone: string;
    clientEmail: string;
    remoteConsentUrl: string | null;
    dispatchChannel: RemoteDispatchChannel;
    /**
     * URL pubblico del gestionale (da Impostazioni → Dati Azienda). Se presente
     * ha priorità sull'override locale, così il link inviato al cliente è online.
     */
    baseUrl?: string;
  }): PrivacyDispatchResult {
    const absoluteConsentUrl = this.buildAbsoluteUrl(options.remoteConsentUrl ?? '', options.baseUrl);

    if (!options.remoteConsentUrl) {
      return {
        status: 'missing-link',
        absoluteConsentUrl,
      };
    }

    let targetUrl = absoluteConsentUrl;

    if (options.dispatchChannel === 'whatsapp') {
      const normalizedPhone = this.normalizeWhatsappPhone(options.clientPhone);
      if (!normalizedPhone) {
        return {
          status: 'invalid-phone',
          absoluteConsentUrl,
        };
      }

      const message =
        `Ciao ${options.clientName}, per favore conferma la privacy Audiomax qui: ${absoluteConsentUrl}`;
      targetUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
    } else if (options.dispatchChannel === 'email') {
      const email = (options.clientEmail ?? '').trim();
      if (!email || email.endsWith('@cash.local')) {
        return {
          status: 'invalid-email',
          absoluteConsentUrl,
        };
      }

      const subject = 'Conferma privacy Audiomax';
      const body =
        `Ciao ${options.clientName},\n\nper favore conferma la privacy Audiomax al link:\n${absoluteConsentUrl}\n`;
      targetUrl = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    }

    if (!this.openExternalUrl(targetUrl)) {
      return {
        status: 'blocked',
        absoluteConsentUrl,
      };
    }

    // Lasciamo comunque aprire WhatsApp/mail anche in locale, cosi` si puo`
    // vedere il messaggio generato. Segnaliamo pero` che il link resta interno.
    if (this.isLoopbackUrl(absoluteConsentUrl)) {
      return {
        status: 'local-only',
        absoluteConsentUrl,
      };
    }

    return {
      status: 'success',
      absoluteConsentUrl,
    };
  }

  normalizeWhatsappPhone(value: string): string | null {
    const raw = (value ?? '').trim();
    if (!raw || raw === 'Non indicato') {
      return null;
    }

    let digits = raw.replace(/[^\d+]/g, '');
    digits = digits.replace(/^00/, '+');
    digits = digits.replace(/^\+/, '');

    if (!digits) {
      return null;
    }

    if (!digits.startsWith('39') && digits.length === 10) {
      return `39${digits}`;
    }

    return digits;
  }

  openExternalUrl(url: string): boolean {
    if (typeof window === 'undefined') {
      return false;
    }

    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    return !!opened;
  }

  isLoopbackUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return this.isLoopbackHost(parsed.hostname);
    } catch {
      return false;
    }
  }

  buildAbsoluteUrl(pathOrUrl: string, baseUrl?: string): string {
    if (!pathOrUrl) {
      return '';
    }

    if (/^https?:\/\//i.test(pathOrUrl)) {
      return pathOrUrl;
    }

    const origin = this.resolveShareOrigin(baseUrl);
    return `${origin}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  }

  private resolveShareOrigin(baseUrl?: string): string {
    const explicitBaseUrl = this.normalizeBaseUrl(baseUrl);
    const overrideBaseUrl = this.normalizeBaseUrl(this.baseUrlOverride());
    const browserOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? this.normalizeBaseUrl(window.location.origin)
        : '';

    // Preferiamo sempre il primo origin non-loopback disponibile: evita di
    // spedire ai clienti un link basato su localhost quando l'app e` aperta da LAN.
    const preferred = [explicitBaseUrl, overrideBaseUrl, browserOrigin].find(
      (candidate) => candidate && !this.isLoopbackUrl(candidate),
    );

    if (preferred) {
      return preferred;
    }

    // L'app desktop serve Angular da un piccolo server locale interno
    // (127.0.0.1:43117-43124). In quel contesto i link condivisi devono puntare
    // al gestionale online e non all'origine locale della finestra Electron.
    if (this.isDesktopLocalOrigin(browserOrigin)) {
      return DESKTOP_PUBLIC_PRIVACY_BASE_URL;
    }

    return explicitBaseUrl || overrideBaseUrl || browserOrigin || 'http://localhost';
  }

  private normalizeBaseUrl(value?: string | null): string {
    const normalized = (value ?? '').trim().replace(/\/+$/, '');
    if (!normalized) {
      return '';
    }

    const withoutScheme = normalized.replace(/^https?:\/\//i, '');

    // Un indirizzo di rete locale non ha certificati validi: se l'utente scrive
    // "https://localhost:4300" (o il browser aggiunge https) il link non si
    // aprirebbe mai, con l'errore "Il sito non può fornire una connessione
    // protetta". Perciò per host locali/LAN forziamo sempre http.
    if (this.looksLikeLocalOrLan(withoutScheme)) {
      return `http://${withoutScheme}`;
    }

    if (/^https?:\/\//i.test(normalized)) {
      return normalized;
    }

    // Per domini pubblici senza schema preferiamo https.
    return `https://${normalized}`;
  }

  private isLoopbackHost(hostname: string): boolean {
    const normalized = (hostname ?? '').trim().toLowerCase();
    return (
      normalized === 'localhost' ||
      normalized === '0.0.0.0' ||
      normalized === '127.0.0.1' ||
      normalized === '::1'
    );
  }

  private looksLikeLocalOrLan(value: string): boolean {
    const raw = (value ?? '').trim().toLowerCase().replace(/^https?:\/\//i, '');
    if (!raw) {
      return false;
    }

    // Estraiamo l'host senza porta con il parser del browser; se l'input non è
    // un URL valido ripieghiamo su un taglio manuale.
    let host = raw;
    try {
      host = new URL(`http://${raw}`).hostname;
    } catch {
      host = raw.replace(/\/.*$/, '').replace(/:\d+$/, '');
    }

    return (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      // Nomi Bonjour/mDNS (.local) e nomi macchina senza dominio (es. "macbook"):
      // non sono raggiungibili in https.
      host.endsWith('.local') ||
      !host.includes('.') ||
      // Intervalli di rete privata e link-local.
      host.startsWith('127.') ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(host) ||
      host.startsWith('fe80:') ||
      /^f[cd][0-9a-f]{2}:/.test(host)
    );
  }

  private isDesktopLocalOrigin(value: string): boolean {
    try {
      const parsed = new URL(value);
      return (
        parsed.hostname === '127.0.0.1' &&
        /^431(1[7-9]|2[0-4])$/.test(parsed.port)
      );
    } catch {
      return false;
    }
  }
}
