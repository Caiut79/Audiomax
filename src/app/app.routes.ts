import { Routes } from '@angular/router';

import { authGuard, guestGuard, roleGuard } from './auth.guard';
import { crmSections } from './crm-sections';

export const routes: Routes = [
  // ✅ La prima schermata è sempre il login: la radice non entra nel gestionale.
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'login',
  },
  // ✅ Pagina di accesso: fuori dalla shell CRM (standalonePortal) e senza guardia.
  {
    path: 'login',
    loadComponent: () =>
      import('./login-page').then((module) => module.LoginPageComponent),
    title: 'Audiomax CRM | Accesso',
    canActivate: [guestGuard],
    data: {
      standalonePortal: true,
    },
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./dashboard-page').then((module) => module.DashboardPageComponent),
    title: 'Audiomax CRM | Dashboard',
    canActivate: [authGuard],
  },
  {
    path: 'privacy-consent/:clientId',
    loadComponent: () =>
      import('./privacy-consent-page').then((module) => module.PrivacyConsentPageComponent),
    title: 'Audiomax CRM | Consensi Privacy',
    data: {
      standalonePortal: true,
    },
  },
  // ✅ Link protetto da token segreto (capability URL): il modulo viene mostrato
  // solo se il token nell'URL coincide con quello salvato sul contatto.
  {
    path: 'privacy-consent/:clientId/:secret',
    loadComponent: () =>
      import('./privacy-consent-page').then((module) => module.PrivacyConsentPageComponent),
    title: 'Audiomax CRM | Consensi Privacy',
    data: {
      standalonePortal: true,
    },
  },
  // ✅ EP v3: Portale Dipendenti STANDALONE — senza shell CRM condivisa (no sidebar, no topbar gestionale)
  // Renderizza solo il portalino dedicato del dipendente.
  {
    path: 'portale-dipendenti',
    loadComponent: () =>
      import('./section-page').then((module) => module.SectionPageComponent),
    title: 'Portale Dipendenti | Audiomax',
    data: {
      sectionId: 'employee-portal',
      standalonePortal: true,
    },
  },
  ...crmSections
    // route 'portale-dipendenti' la gestiamo a mano sopra in standalone,
    // quindi la escludiamo dalla mappa standard che usa la shell gestionale.
    .filter((s) => s.id !== 'employee-portal')
    .map((section) => ({
      path: section.route,
      loadComponent: () =>
        import('./section-page').then((module) => module.SectionPageComponent),
      title: `Audiomax CRM | ${section.label}`,
      // Il Registro attività è riservato al titolare: oltre all'autenticazione
      // serve una guardia di ruolo, così non è raggiungibile via URL diretto
      // da un profilo "Operativo".
      canActivate:
        section.id === 'registro'
          ? [authGuard, roleGuard({ ownerOnly: true })]
          : [authGuard],
      data: {
        sectionId: section.id,
        standalonePortal: false,
      },
    })),
  // ✅ URL non riconosciuto: si riparte dalla pagina di accesso (il gestionale
  // si apre solo dopo il login).
  {
    path: '**',
    redirectTo: 'login',
  },
];
