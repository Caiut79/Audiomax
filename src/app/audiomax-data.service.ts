import { computed, effect, inject, Injectable, OnDestroy, signal, WritableSignal } from '@angular/core';

import {
  AppointmentRecord,
  AudiomaxState,
  CashFiscalSettings,
  CashOperatorRecord,
  CashPaymentSplit,
  CashRegisterProductRecord,
  CashShiftRecord,
  CashTransactionLine,
  CashTransactionRecord,
  ClientRecord,
  ClientPrivacyProfile,
  CompanyProfileRecord,
  EmployeeAttendanceRecord,
  EmployeeLeaveRecord,
  ExpenseAuditRecord,
  ExpenseCategoryRecord,
  ExpenseInstallmentRecord,
  ExpenseNotificationRecord,
  ExpensePaymentMethodRecord,
  ExpenseRecord,
  ExpenseSupplierRecord,
  PaymentExecutionMode,
  PaymentProviderKind,
  PaymentProviderRecord,
  InventoryItemRecord,
  QuoteHistoryEntry,
  QuoteRecord,
  ServiceTicketMaterialLine,
  ServiceTicketRecord,
  WarehouseAdjustmentRecord,
  WarehouseAuditRecord,
  WarehouseLotRecord,
  WarehouseMovementRecord,
  WarehousePositionRecord,
  WarehousePurchaseRecord,
  WarehouseDdtLineRecord,
  WarehouseDdtPartySnapshot,
  WarehouseDdtRecord,
  WarehouseDdtStatusHistoryEntry,
  PendingServiceRecord,
  WarehouseOrderLineRecord,
  WarehouseOrderRecord,
  PortalCommunicationRecord,
  PortalCommunicationLine,
  PortalSettings,
  StoreDayOpeningHours,
  StoreOpeningHours,
  StoreWeekdayKey,
  generatePortaleDipendentiCode,
  createClientPrivacyProfile,
  createEmptyAudiomaxState,
  initialAudiomaxState,
} from './crm-runtime-data';
import { AuthService, SUPER_ADMIN_TENANT_ID } from './auth.service';
import { BrowserStorageService } from './browser-storage.service';
import { lanSyncToken, portalRpcEnabled, supabaseConfig } from './supabase.config';
import { SupabaseService } from './supabase.service';

interface ClientRow {
  id: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  segment: string;
  preferred_contact: ClientRecord['preferredContact'];
  notes: string;
  favorite_brands: string;
  last_contact: string;
  status: ClientRecord['status'];
  privacy_profile: ClientPrivacyProfile | null;
}

interface QuoteRow {
  id: string;
  customer_name: string;
  project_type: string;
  value: number | string;
  stage: QuoteRecord['stage'];
  due_date: string;
  discount_amount?: number | string | null;
  is_anonymous?: boolean | null;
  /** Storico operativo del preventivo: colonna jsonb opzionale (migrazione richiesta). */
  history?: QuoteHistoryEntry[] | null;
}

interface AppointmentRow {
  id: string;
  title: string;
  customer_name: string;
  appointment_type: AppointmentRecord['appointmentType'];
  location_type: AppointmentRecord['locationType'];
  scheduled_at: string;
  duration_minutes: number | string;
  technician: string;
  linked_quote_id: string | null;
  status: AppointmentRecord['status'];
}

interface InventoryItemRow {
  id: string;
  sku: string;
  barcode?: string | null;
  name: string;
  category: string;
  usage_type?: InventoryItemRecord['usageType'] | null;
  stock: number | string;
  min_stock: number | string;
  unit_cost: number | string;
  sale_price?: number | string | null;
  supplier: string;
  location: string;
  cable_rolls?: number | string | null;
  cable_meters_per_roll?: number | string | null;
  status: InventoryItemRecord['status'];
}

interface CashProductRow {
  id: string;
  name: string;
  category: CashRegisterProductRecord['category'];
  price: number | string;
  shortcut: boolean;
  pricing_mode: CashRegisterProductRecord['pricingMode'];
  linked_inventory_item_id: string | null;
}

interface CashTransactionRow {
  id: string;
  reference: string;
  client_id: string | null;
  customer_name: string;
  document_type?: CashTransactionRecord['documentType'];
  payment_method: CashTransactionRecord['paymentMethod'];
  status: CashTransactionRecord['status'];
  created_at: string;
  notes: string;
  received_amount: number | string;
  total: number | string;
  change_amount: number | string;
  discount_amount?: number | string;
  discount_note?: string;
  receipt_number?: number | null;
  invoice_number?: number | null;
  linked_quote_id?: string | null;
  payment_split?: CashPaymentSplit | null;
  settled_at?: string | null;
  lines: CashTransactionLine[];
}

interface CashShiftRow {
  id: string;
  label: string;
  opened_at: string;
  closed_at: string;
  transactions_count: number | string;
  paid_total: number | string;
  suspended_total: number | string;
  by_method: CashShiftRecord['byMethod'];
}

interface ServiceTicketRow {
  id: string;
  title: string;
  customer_name: string;
  inserted_at?: string | null;
  service_type: ServiceTicketRecord['serviceType'];
  location_type: ServiceTicketRecord['locationType'];
  priority: ServiceTicketRecord['priority'];
  status: ServiceTicketRecord['status'];
  technician: string;
  linked_quote_id: string | null;
  linked_appointment_id: string | null;
  material_summary: string;
  material_cost: number | string;
  material_lines: ServiceTicketMaterialLine[];
  work_summary: string;
  notes?: string | null;
  resolution_status: ServiceTicketRecord['resolutionStatus'];
  closed_at: string | null;
  created_at: string;
  updated_at?: string | null;
}

interface CashOperatorRow {
  id: string;
  name: string;
  role: CashOperatorRecord['role'];
  active: boolean;
  employment_type: CashOperatorRecord['employmentType'];
  job_title: string;
  contract_hours_weekly: number;
  shift_patterns: CashOperatorRecord['shiftPatterns'];
  shift_cycle_start_date: string;
  default_weekly_shift: CashOperatorRecord['defaultWeeklyShift'];
  ep_portal_enabled: boolean;
  ep_portal_username: string | null;
  ep_portal_password_hash: string | null;
  ep_portal_access_revoked_at: string | null;
  ep_portal_last_login_at: string | null;
}

interface PortalCommunicationRow {
  id: string;
  created_at: string;
  created_by: string;
  title: string;
  body: string;
  priority: PortalCommunicationRecord['priority'];
  target_technician_ids: string[];
  linked_quote_id: string | null;
  linked_appointment_id: string | null;
  status: PortalCommunicationRecord['status'];
  lines: PortalCommunicationLine[];
  read_by: PortalCommunicationRecord['readBy'];
}

interface WarehouseReceivePayload {
  inventoryItemId?: string | null;
  sku: string;
  barcode?: string;
  name: string;
  description: string;
  category: string;
  usageType: InventoryItemRecord['usageType'];
  unitOfMeasure: string;
  quantity: number;
  cableRolls?: number;
  cableMetersPerRoll?: number;
  unitCost: number;
  salePrice?: number;
  receivedDate: string;
  supplier: string;
  lotNumber: string;
  expiryDate: string | null;
  shelfCode: string;
  minStock: number;
  purchaseDocumentNumber: string;
  operator: string;
  transportCost: number;
  customsCost: number;
  packagingCost: number;
}

interface ExpenseCreatePayload {
  description: string;
  categoryId: string;
  supplierId: string | null;
  genericSupplierLabel: string | null;
  paymentMode: ExpenseRecord['paymentMode'];
  recurringFrequency: ExpenseRecord['recurringFrequency'];
  paymentMethodId: string;
  amountGross: number;
  vatRate: number;
  expenseDate: string;
  dueDate: string;
  notes: string;
  attachmentName: string | null;
  projectCode: string | null;
  costCenterCode: string | null;
  createdBy: string;
  sourceType: ExpenseRecord['sourceType'];
  sourceReferenceId: string | null;
  installmentsCount?: number;
  noticeDaysBefore?: number;
  // ⭐ Metodo di calcolo IVA (vedi ExpenseRecord per dettagli)
  amountAlreadyIvato?: boolean;
  amountSplitVat?: boolean;
  amountIsReverseCharge?: boolean;
  // Valori netto/iva finali calcolati lato UI (se presenti, hanno priorità sullo standard gross/(1+vat/100))
  amountNetFinal?: number;
  amountVatFinal?: number;
  // ⭐ Pagamento · Provider integrato (es. Stripe) + Manuale/Automatico
  paymentProviderId?: string | null;
  paymentExecution?: PaymentExecutionMode;
  paymentAutoStartDate?: string | null;
  paymentNotes?: string | null;
}

type ExpensePermission =
  | 'expense:view'
  | 'expense:create'
  | 'expense:update'
  | 'expense:delete'
  // ⭐ Gestione pagamenti integrati (provider tipo Stripe, IBAN, API key)
  // richiede livello admin/system: usato in CRUD paymentProviders.
  | 'system:manage';
type AppUserRole = 'admin' | 'finance' | 'operations' | 'viewer';

export interface GlobalSearchResult {
  id: string;
  category: 'Cliente' | 'Preventivo' | 'Agenda' | 'Ticket' | 'Magazzino' | 'Cassa' | 'Spese';
  title: string;
  detail: string;
  status: string;
  route: string;
}

interface IndexedGlobalSearchResult extends GlobalSearchResult {
  searchIndex: string;
}

/**
 * Riga già "mappata" (nomi colonna DB in snake_case) per le collezioni estese:
 * il payload dell'upsert coincide con la riga inviata a Supabase.
 */
type ExtendedRemoteRow = { id: string } & Record<string, unknown>;

/** Tipi delle entità sincronizzabili con Supabase (usati dalla coda di sync). */
type RemoteSyncKind =
  | 'client'
  | 'quote'
  | 'appointment'
  | 'inventory'
  | 'cash-product'
  | 'cash-transaction'
  | 'cash-shift'
  | 'ticket'
  | 'cash-operator'
  | 'warehouse-ddt'
  | 'pending-service'
  | 'warehouse-order'
  | 'portal-communication'
  // ===== Collezioni "estese" (sync a diff, vedi extendedSyncCollections) =====
  | 'inventory-lot'
  | 'inventory-movement'
  | 'inventory-position'
  | 'inventory-purchase'
  | 'inventory-adjustment'
  | 'inventory-audit'
  | 'expense-category'
  | 'expense-supplier'
  | 'expense-payment-method'
  | 'expense'
  | 'expense-installment'
  | 'expense-notification'
  | 'expense-audit'
  | 'payment-provider'
  | 'employee-leave'
  | 'employee-attendance'
  | 'store-extra-opening'
  | 'store-bulk-closure'
  | 'service-category';

type RemoteSyncPayload =
  | ClientRecord
  | QuoteRecord
  | AppointmentRecord
  | InventoryItemRecord
  | CashRegisterProductRecord
  | CashTransactionRecord
  | CashShiftRecord
  | ServiceTicketRecord
  | CashOperatorRecord
  | WarehouseDdtRecord
  | PendingServiceRecord
  | WarehouseOrderRecord
  | PortalCommunicationRecord
  | ExtendedRemoteRow;

/** Voce della coda di sync: upsert oppure delete per una specifica entità. */
type RemoteSyncUpsert = { kind: RemoteSyncKind; payload: RemoteSyncPayload };
type RemoteSyncDelete = { kind: RemoteSyncKind; id: string };

/**
 * Collezione sincronizzata con Supabase riga-per-riga tramite DIFF.
 * Le collezioni estese non hanno un enqueue esplicito nei punti di modifica:
 * ad ogni finestra di debounce confrontiamo lo stato attuale con l'ultima
 * fotografia inviata e accodiamo solo i record nuovi/modificati/cancellati.
 */
interface ExtendedSyncCollection {
  kind: RemoteSyncKind;
  /** Nome della tabella Supabase (da `supabaseConfig.tables`). */
  table: string;
  /** Chiave di `remoteSyncEnabled`: permette di disattivare la tabella da config. */
  enabledKey: keyof typeof supabaseConfig.remoteSyncEnabled;
  /** Legge la collezione corrente dai signal. */
  read: () => { id: string }[];
  /** Sostituisce la collezione (usato dal merge con lo stato remoto). */
  write: (records: { id: string }[]) => void;
  /**
   * Mappa TS→colonna DB per i campi il cui nome NON è la semplice conversione
   * camelCase→snake_case (es. tabelle spese con nomi italiani).
   */
  toColumn?: Record<string, string>;
}

@Injectable({
  providedIn: 'root',
})
export class AudiomaxDataService implements OnDestroy {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly storage = inject(BrowserStorageService);
  /** Chiave storica di localStorage: usata dal portale dipendente e come prefisso per le aziende. */
  private readonly legacyStorageKey = 'audiomax-crm-state';
  private readonly localPersistDelayMs = 180;
  /**
   * ===== Portale Dipendenti via RPC (dietro flag portalRpcEnabled) =====
   * Token della sessione server-side dell'operatore + id operatore associato.
   * Con portalRpcEnabled = false restano SEMPRE null e nulla cambia.
   */
  private portalRpcToken: string | null = null;
  private portalRpcOperatorId: string | null = null;
  /** Chiave localStorage del token di sessione RPC del portale. */
  private readonly epPortalRpcTokenKey = 'audiomax.ep.rpctoken';
  /**
   * Stato di partenza dei signal.
   * - super admin (e fallback senza sessione, es. portale dipendente o account
   *   database non ancora creato): dati di prova come sempre;
   * - azienda cliente autenticata: gestionale vuoto, senza dati di esempio.
   */
  private readonly bootState: AudiomaxState = this.isClientTenant
    ? createEmptyAudiomaxState()
    : initialAudiomaxState;
  /**
   * True quando l'utente corrente è un'azienda cliente (non super admin).
   * In questo caso i dati sono isolati, il seed demo è disattivato e lo stato
   * LAN condiviso non viene usato. Senza sessione si mantiene il comportamento
   * storico (ambiente principale / portale dipendente).
   */
  private get isClientTenant(): boolean {
    const session = this.auth.session();
    return !!session && session.role !== 'super-admin';
  }
  /**
   * Chiave di localStorage isolata per azienda.
   * - Super admin: mantiene la chiave storica (compatibilità col portale dipendente);
   * - Altre aziende: chiave prefissata con il tenant, così i dati locali non si mescolano.
   */
  private get storageKey(): string {
    const tenant = this.auth.tenantId();
    if (!tenant || tenant === SUPER_ADMIN_TENANT_ID) {
      return this.legacyStorageKey;
    }
    return `${this.legacyStorageKey}:${tenant}`;
  }
  private localPersistTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPersistedState = '';
  private remoteRefreshTimer: ReturnType<typeof setInterval> | null = null;
  /** True mentre un refresh remoto periodico è in corso (evita richieste sovrapposte). */
  private remoteRefreshInFlight = false;

  // ===== Coda di sync remoto: deduplica per id per evitare upsert concorrenti =====
  /** Upsert in attesa, indicizzati per `kind:id` (l'ultimo payload vince). */
  private readonly pendingRemoteUpserts = new Map<string, RemoteSyncUpsert>();
  /** Delete in attesa, indicizzate per `kind:id`. */
  private readonly pendingRemoteDeletes = new Map<string, RemoteSyncDelete>();
  /** Handle del flush differito (coalescing delle scritture ravvicinate). */
  private remoteSyncFlushHandle: ReturnType<typeof setTimeout> | null = null;
  /** True mentre un ciclo di flush è in esecuzione (evita flush concorrenti). */
  private remoteSyncRunning = false;
  // ===== Risoluzione conflitti (aggiornamenti locali non ancora risaliti) =====
  // Chiavi `kind:id` delle scritture locali ancora in coda. Durante il merge con
  // lo stato remoto queste vince la versione LOCALE, così una modifica fatta
  // mentre `loadRemoteState()` è in corso non viene sovrascritta da una risposta
  // remota "vecchia" (il record verrà comunque rispedito al termine del flush).
  private readonly pendingLocalUpsertKeys = new Set<string>();
  // Chiavi `kind:id` delle cancellazioni locali ancora in coda: se il remoto
  // restituisce ancora la riga, va scartata (altrimenti "risuscita" localmente).
  private readonly pendingLocalDeleteKeys = new Set<string>();

  /** Flag che indica se una push al server LAN è in corso (evita richieste concorrenti) */
  private isPushing = false;
  /** Ultimo stato serializzato in attesa di essere pushato (sostituito dal più recente) */
  private pendingPushState: string | null = null;
  /** Promise che si risolve quando il primo caricamento dello stato dal server LAN è completato */
  private readonly initialServerLoad: Promise<void>;
  /** True quando il primo caricamento dello stato dal server LAN è completato */
  readonly serverStateReady = signal<boolean>(false);
  readonly currentUserRole = signal<AppUserRole>('admin');

  readonly clients = signal<ClientRecord[]>(this.bootState.clients);
  readonly quotes = signal<QuoteRecord[]>(this.bootState.quotes);
  readonly appointments = signal<AppointmentRecord[]>(this.bootState.appointments);
  readonly inventoryItems = signal<InventoryItemRecord[]>(this.bootState.inventoryItems);
  readonly warehouseLots = signal<WarehouseLotRecord[]>(this.bootState.warehouseLots);
  readonly warehouseMovements = signal<WarehouseMovementRecord[]>(this.bootState.warehouseMovements);
  readonly warehousePositions = signal<WarehousePositionRecord[]>(this.bootState.warehousePositions);
  readonly warehousePurchases = signal<WarehousePurchaseRecord[]>(this.bootState.warehousePurchases);
  readonly warehouseAdjustments = signal<WarehouseAdjustmentRecord[]>(
    this.bootState.warehouseAdjustments,
  );
  readonly warehouseAuditLog = signal<WarehouseAuditRecord[]>(this.bootState.warehouseAuditLog);
  readonly serviceCategories = signal<string[]>(this.bootState.serviceCategories);
  readonly companyProfile = signal<CompanyProfileRecord>(this.bootState.companyProfile);

  // ========================================================================
  // REGIME FISCALE · IVA sulle vendite
  // ========================================================================
  /**
   * True quando il regime fiscale azzera l'IVA sulle vendite (es. forfettario).
   * Gli acquisti (spese) restano invece sempre soggetti a IVA.
   */
  readonly salesVatExempt = computed(() => this.companyProfile().fiscalRegime === 'forfettario');
  /**
   * Aliquota IVA predefinita per le nuove righe di vendita, coerente con il
   * regime fiscale dell'azienda (0 se il regime è esente).
   */
  defaultSalesVatRate(): number {
    return this.salesVatExempt() ? 0 : Math.max(0, Number(this.companyProfile().defaultVatRate ?? 22));
  }
  /**
   * Normalizza l'aliquota IVA di una riga di vendita in base al regime
   * aziendale: se il regime è esente l'IVA viene forzata a zero.
   */
  resolveSalesVatRate(rate: number): number {
    return this.salesVatExempt() ? 0 : Math.max(0, Number(rate) || 0);
  }
  readonly productCategories = signal<string[]>(
    Array.from(
      new Set(
        this.bootState.inventoryItems
          .map((item) => item.category)
          .filter((category): category is string => !!category && category.trim().length > 0),
      ),
    ).sort((left, right) => left.localeCompare(right, 'it-IT')),
  );
  readonly expenseCategories = signal<ExpenseCategoryRecord[]>(this.bootState.expenseCategories);
  readonly expenseSuppliers = signal<ExpenseSupplierRecord[]>(this.bootState.expenseSuppliers);
  readonly expensePaymentMethods = signal<ExpensePaymentMethodRecord[]>(
    this.bootState.expensePaymentMethods,
  );
  // ⭐ Provider pagamento integrati (Stripe, Adyen, Satispay, Sepa DD via API, ecc.)
  readonly paymentProviders = signal<PaymentProviderRecord[]>(this.bootState.paymentProviders);
  readonly expenseRecords = signal<ExpenseRecord[]>(this.bootState.expenseRecords);
  readonly expenseInstallments = signal<ExpenseInstallmentRecord[]>(
    this.bootState.expenseInstallments,
  );
  readonly expenseNotifications = signal<ExpenseNotificationRecord[]>(
    this.bootState.expenseNotifications,
  );
  readonly expenseAuditLog = signal<ExpenseAuditRecord[]>(this.bootState.expenseAuditLog);
  readonly cashOperators = signal<CashOperatorRecord[]>(this.bootState.cashOperators);
  readonly employeeLeaves = signal<EmployeeLeaveRecord[]>(this.bootState.employeeLeaves);
  readonly employeeAttendanceRecords = signal<EmployeeAttendanceRecord[]>(this.bootState.employeeAttendanceRecords);
  readonly cashProducts = signal<CashRegisterProductRecord[]>(this.bootState.cashProducts);
  readonly cashTransactions = signal<CashTransactionRecord[]>(this.bootState.cashTransactions);
  readonly cashShifts = signal<CashShiftRecord[]>(this.bootState.cashShifts);
  readonly cashFiscalSettings = signal<CashFiscalSettings>(this.bootState.cashFiscalSettings);
  readonly serviceTickets = signal<ServiceTicketRecord[]>(this.bootState.serviceTickets);
  /**
   * Flag che diventa vero solo dopo che loadRemoteState() ha terminato
   * tutti i merge con il server. Serve a proteggere da race-condition tra
   * modifiche locali dell'utente (prima dei 0.5-2 sec iniziali) e il set()
   * dei dati remoti che avrebbe potuto sovrascriverli.
   * Inoltre protegge le UI da operazioni premature (es. tasto Salva disabilitato
   * finché isRemoteLoaded non diventa true).
   */
  readonly isRemoteLoaded = signal(false);
  // ===== NUOVI Task 1: negozio chiusure settimanali, aperture straordinarie, chiusure collettive =====
  readonly storeClosingDaysWeekly = signal<Record<'lun' | 'mar' | 'mer' | 'gio' | 'ven' | 'sab' | 'dom', boolean>>(this.bootState.storeClosingDaysWeekly);
  // Orari di apertura/chiusura per giorno (mattina + pomeriggio) — solo informativi
  readonly storeOpeningHours = signal<StoreOpeningHours>(this.bootState.storeOpeningHours);
  readonly storeExtraOpeningDates = signal<Array<{ id: string; date: string; note?: string }>>(this.bootState.storeExtraOpeningDates);
  readonly storeBulkClosures = signal<Array<{ id: string; startDate: string; endDate: string; reason: string }>>(this.bootState.storeBulkClosures);
  // ===== Portale Dipendenti v1: nuove collection =====
  readonly warehouseDdts = signal<WarehouseDdtRecord[]>(this.bootState.warehouseDdts);
  readonly pendingServices = signal<PendingServiceRecord[]>(this.bootState.pendingServices);
  readonly warehouseOrders = signal<WarehouseOrderRecord[]>(this.bootState.warehouseOrders);
  // ===== Portale Dipendenti v2: comunicazioni dal titolare ai tecnici =====
  readonly portalCommunications = signal<PortalCommunicationRecord[]>(this.bootState.portalCommunications);
  // ===== Impostazioni Portale Dipendenti (configurabili dal CRM) =====
  readonly portalSettings = signal<PortalSettings>(this.bootState.portalSettings);

  /** Aggiorna le impostazioni del portale dipendenti */
  updatePortalSettings(patch: Partial<PortalSettings>): void {
    this.portalSettings.update((current) => ({ ...current, ...patch }));
  }
  // ===== Costante SHA-256 salt per hash password portale =====
  readonly EP_PORTAL_PASSWORD_SALT = 'AUDIOMAX_EP_V2_SALT_2026';
  // ===== Durata sessione portale: 2 ore (TTL) =====
  readonly EP_PORTAL_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

  readonly activeClients = computed(
    () => this.clients().filter((client) => client.status !== 'lead').length,
  );
  readonly openQuotes = computed(
    () =>
      this.quotes().filter((quote) => quote.stage !== 'ordine' && quote.stage !== 'confermato').length,
  );
  readonly plannedAppointments = computed(
    () => this.appointments().filter((appointment) => appointment.status !== 'chiuso').length,
  );
  readonly projectedRevenue = computed(() =>
    this.quotes().reduce((total, quote) => total + quote.value, 0),
  );
  readonly openServiceTickets = computed(
    () => this.serviceTickets().filter((ticket) => ticket.status !== 'chiuso').length,
  );
  readonly closedServiceTickets = computed(
    () => this.serviceTickets().filter((ticket) => ticket.status === 'chiuso').length,
  );
  readonly lowStockItems = computed(
    () => this.inventoryItems().filter((item) => item.status !== 'disponibile').length,
  );
  readonly todayCashRevenue = computed(() =>
    this.cashTransactions()
      .filter((transaction) => transaction.status === 'pagato')
      .reduce((total, transaction) => total + transaction.total, 0),
  );
  readonly cashTransactionsCount = computed(() => this.cashTransactions().length);
  readonly latestCashShift = computed(() => this.cashShifts()[0] ?? null);
  readonly activeCashOperators = computed(() =>
    this.cashOperators().filter((operator) => operator.active),
  );
  readonly latestClients = computed(() => this.clients().slice(0, 5));
  readonly latestQuotes = computed(() => this.quotes().slice(0, 5));
  readonly nextAppointments = computed(() =>
    [...this.appointments()]
      .sort((left, right) => left.scheduledAt.localeCompare(right.scheduledAt))
      .slice(0, 5),
  );
  readonly latestServiceTickets = computed(() => this.serviceTickets().slice(0, 5));
  readonly latestInventoryItems = computed(() => this.inventoryItems().slice(0, 5));
  readonly warehouseInventoryByLot = computed(() => {
    const itemMap = new Map(this.inventoryItems().map((item) => [item.id, item]));

    return this.warehouseLots().map((lot) => ({
      ...lot,
      productName: itemMap.get(lot.inventoryItemId)?.name ?? 'Prodotto',
      totalValue: lot.availableQuantity * lot.unitCost,
    }));
  });
  readonly warehouseInventorySummary = computed(() =>
    this.inventoryItems().map((item) => {
      const lots = this.warehouseLots()
        .filter((lot) => lot.inventoryItemId === item.id)
        .sort((left, right) => left.receivedDate.localeCompare(right.receivedDate));
      const quantityAvailable = lots.reduce((total, lot) => total + lot.availableQuantity, 0);
      const quantityReserved = lots.reduce((total, lot) => total + lot.reservedQuantity, 0);
      const quantityCommitted = this.serviceTickets()
        .filter((ticket) => ticket.status !== 'chiuso')
        .flatMap((ticket) => ticket.materialLines)
        .filter((line) => line.inventoryItemId === item.id)
        .reduce((total, line) => total + line.quantity, 0);
      const valuationByLot = lots.reduce(
        (total, lot) => total + lot.availableQuantity * lot.unitCost,
        0,
      );

      return {
        item,
        lots,
        quantityAvailable,
        quantityReserved,
        quantityCommitted,
        quantityReady: Math.max(0, quantityAvailable - quantityReserved),
        valuationByLot,
      };
    }),
  );
  readonly latestCashTransactions = computed(() => this.cashTransactions().slice(0, 5));
  readonly expenseUpcomingInstallments = computed(() =>
    this.expenseInstallments()
      .filter((entry) => entry.status !== 'pagata')
      .sort((left, right) => left.dueDate.localeCompare(right.dueDate))
      .slice(0, 12),
  );
  readonly expenseTotalCurrentMonth = computed(() => {
    // Mese corrente in ora LOCALE: `toISOString()` restituisce UTC e, a cavallo
    // di fine/inizio mese, sposterebbe le spese di un giorno falsando il totale.
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    return this.expenseRecords()
      .filter((record) => record.expenseDate.startsWith(month))
      .reduce((total, record) => total + record.amountGross, 0);
  });
  readonly expenseByCategorySummary = computed(() => {
    const categoryMap = new Map(this.expenseCategories().map((entry) => [entry.id, entry]));
    const grouped = new Map<string, { categoryLabel: string; total: number; count: number }>();

    this.expenseRecords().forEach((expense) => {
      const label = categoryMap.get(expense.categoryId)?.label ?? expense.categoryId;
      const current = grouped.get(expense.categoryId) ?? { categoryLabel: label, total: 0, count: 0 };
      current.total += expense.amountGross;
      current.count += 1;
      grouped.set(expense.categoryId, current);
    });

    return [...grouped.values()].sort((left, right) => right.total - left.total);
  });
  readonly expensePermissions = computed(() => this.resolveExpensePermissions(this.currentUserRole()));
  readonly loyalClients = computed(() =>
    this.clients()
      .map((client) => {
        // Confronto robusto per nome: ignora maiuscole/minuscole e spazi extra.
        // In cassa il nome cliente è testo libero, quindi può non combaciare
        // carattere per carattere con l'anagrafica.
        const clientName = client.name.trim().toLowerCase();
        const transactions = this.cashTransactions().filter(
          (transaction) =>
            transaction.status === 'pagato' &&
            transaction.customerName.trim().toLowerCase() === clientName,
        );
        const totalSpent = transactions.reduce((sum, transaction) => sum + transaction.total, 0);

        return {
          client,
          totalSpent,
          visits: transactions.length,
          points: Math.floor(totalSpent / 10),
        };
      })
      .filter((entry) => entry.totalSpent > 0)
      .sort((left, right) => right.totalSpent - left.totalSpent)
      .slice(0, 5),
  );

  readonly recentActivities = computed(() => [
    ...this.clients().slice(0, 2).map((client) => ({
      title: client.name,
      detail: `${client.segment} · ${client.city}`,
      meta: `Cliente ${client.status}`,
    })),
    ...this.quotes().slice(0, 2).map((quote) => ({
      title: quote.projectType,
      detail: `${quote.customerName} · € ${quote.value.toLocaleString('it-IT')}`,
      meta: `Preventivo ${quote.stage}`,
    })),
    ...this.appointments().slice(0, 2).map((appointment) => ({
      title: appointment.title,
      detail: `${appointment.customerName} · ${appointment.technician}`,
      meta: `Agenda ${appointment.status}`,
    })),
    ...this.inventoryItems().slice(0, 2).map((item) => ({
      title: item.name,
      detail: `${item.sku} · ${item.location}`,
      meta: `Magazzino ${item.status}`,
    })),
    ...this.cashTransactions().slice(0, 2).map((transaction) => ({
      title: transaction.reference,
      detail: `${transaction.customerName} · € ${transaction.total.toLocaleString('it-IT')}`,
      meta: `Cassa ${transaction.paymentMethod}`,
    })),
    ...this.serviceTickets().slice(0, 2).map((ticket) => ({
      title: ticket.title,
      detail: `${ticket.customerName} · ${ticket.technician}`,
      meta: `Ticket ${ticket.status}`,
    })),
    ...this.expenseRecords().slice(0, 2).map((expense) => ({
      title: expense.description,
      detail: `${expense.expenseDate} · € ${expense.amountGross.toLocaleString('it-IT')}`,
      meta: `Spese ${expense.status}`,
    })),
  ]);

  private readonly searchableRecordIndex = computed<IndexedGlobalSearchResult[]>(() => [
    ...this.clients().map((client) =>
      this.createSearchRecord({
        id: client.id,
        category: 'Cliente',
        title: client.name,
        detail: `${client.segment} · ${client.city} · ${client.phone} · ${client.email}`,
        status: client.status,
        route: '/clienti',
      }),
    ),
    ...this.quotes().map((quote) =>
      this.createSearchRecord({
        id: quote.id,
        category: 'Preventivo',
        title: quote.projectType,
        detail: `${quote.customerName} · € ${quote.value.toLocaleString('it-IT')}`,
        status: quote.stage,
        route: '/preventivi',
      }),
    ),
    ...this.appointments().map((appointment) =>
      this.createSearchRecord({
        id: appointment.id,
        category: 'Agenda',
        title: appointment.title,
        detail: `${appointment.customerName} · ${appointment.technician}`,
        status: appointment.status,
        route: '/agenda',
      }),
    ),
    ...this.inventoryItems().map((item) =>
      this.createSearchRecord({
        id: item.id,
        category: 'Magazzino',
        title: item.name,
        detail: `${item.sku} · ${item.category} · ${item.location}`,
        status: item.status,
        route: '/magazzino',
      }),
    ),
    ...this.cashTransactions().map((transaction) =>
      this.createSearchRecord({
        id: transaction.id,
        category: 'Cassa',
        title: transaction.reference,
        detail: `${transaction.customerName} · € ${transaction.total.toLocaleString('it-IT')}`,
        status: transaction.paymentMethod,
        route: '/cassa',
      }),
    ),
    ...this.serviceTickets().map((ticket) =>
      this.createSearchRecord({
        id: ticket.id,
        category: 'Ticket',
        title: ticket.title,
        detail: `${ticket.customerName} · ${ticket.technician}`,
        status: ticket.status,
        route: '/servizio-tecnico',
      }),
    ),
    ...this.expenseRecords().map((expense) =>
      this.createSearchRecord({
        id: expense.id,
        category: 'Spese',
        title: expense.description,
        detail: `${expense.expenseDate} · € ${expense.amountGross.toLocaleString('it-IT')}`,
        status: expense.status,
        route: '/spese',
      }),
    ),
  ]);
  readonly searchableRecords = computed<GlobalSearchResult[]>(() =>
    this.searchableRecordIndex().map(({ searchIndex: _searchIndex, ...record }) => record),
  );

  constructor() {
    this.loadLocalState();

    // Recupera l'eventuale token di sessione RPC del portale (solo se il flag è attivo).
    this.loadStoredPortalRpcToken();

    effect(() => {
      // Legge lo stato per tracciare le dipendenze dei signal, MA rimanda la
      // serializzazione (JSON.stringify) al debounce: così non paghiamo il costo
      // su ogni singolo cambiamento, ma una sola volta per finestra di debounce.
      this.snapshot();
      this.scheduleLocalPersist();
    });

    // Carica lo stato condiviso dal server LAN (per sincronizzare PC ↔ telefono).
    // Salviamo la promise così il login può aspettare che le credenziali siano caricate.
    // Non facciamo push qui: l'effect di persistenza lo farà automaticamente non appena
    // serverStateReady diventa true, evitando push duplicate/concorrenti all'avvio.
    this.initialServerLoad = this.loadFromServer()
      .finally(() => {
        this.serverStateReady.set(true);
      });

    if (this.supabase.isConfigured) {
      // Portale in modalità RPC SENZA token salvato: non scaricare l'intero
      // database e non avviare il timer. Il bootstrap avverrà dopo il login.
      const portalRpcWithoutSession =
        portalRpcEnabled && this.isEpPortalContext && !this.portalRpcToken;

      if (!portalRpcWithoutSession) {
        // Con un token RPC salvato, loadRemoteState() delega al bootstrap RPC
        // (solo dati dell'azienda dell'operatore).
        void this.loadRemoteState().catch((err) => {
          // ===== ISS-05: catturo errori loadRemoteState per non perdere visibilità di errori Supabase (rete offline, RLS, vincoli) =====
          console.error('[AudiomaxDataService] loadRemoteState fallito:', err);
          this.supabase.connectionState.set('error');
        });

        // Quando il consenso viene confermato da un altro dispositivo (es. iPhone),
        // il gestionale desktop deve recepire il nuovo stato senza refresh manuale.
        if (typeof window !== 'undefined' && !this.remoteRefreshTimer) {
          this.remoteRefreshTimer = window.setInterval(() => {
            if (document.visibilityState !== 'visible') {
              return;
            }
            // Se il giro precedente non è ancora terminato (rete lenta o molte righe),
            // salta questo ciclo: evita richieste sovrapposte che rallentano l'app.
            if (this.remoteRefreshInFlight) {
              return;
            }
            this.remoteRefreshInFlight = true;
            void this.loadRemoteState({ quiet: true })
              .catch((err) => {
                console.error('[AudiomaxDataService] refresh remoto fallito:', err);
              })
              .finally(() => {
                this.remoteRefreshInFlight = false;
              });
          }, 12000);
        }
      }
    }
  }

  /**
   * Al destroy del servizio fermiamo il timer di refresh remoto.
   * In produzione il servizio vive quanto l'app, ma nei test e durante
   * l'hot-reload un interval ancora attivo resterebbe in esecuzione e
   * continuerebbe a chiamare la rete a vuoto.
   */
  ngOnDestroy(): void {
    if (this.remoteRefreshTimer !== null) {
      clearInterval(this.remoteRefreshTimer);
      this.remoteRefreshTimer = null;
    }
  }

  // ============================================================
  // ===== PORTALE DIPENDENTI: sessione RPC (dietro portalRpcEnabled) =====
  // ============================================================

  /**
   * Secondi residui di blocco del login portale (rate limiting lato server).
   * Valorizzato quando `ep_portal_login` risponde con 'locked' dopo troppi
   * tentativi falliti; `null` = nessun blocco attivo. Usato dalla UI per
   * mostrare un messaggio dedicato.
   */
  readonly epLoginLockSeconds = signal<number | null>(null);

  /** True se il portale usa la modalità RPC (flag attivo e token di sessione presente). */
  epPortalRpcActive(): boolean {
    return portalRpcEnabled && !!this.portalRpcToken;
  }

  /** True se la route corrente è quella del Portale Dipendenti. */
  private isPortalRoute(): boolean {
    return (
      typeof window !== 'undefined' &&
      !!window.location?.pathname?.includes('portale-dipendenti')
    );
  }

  /** True se siamo nel contesto del Portale Dipendenti (route portale e nessuna sessione CRM). */
  private get isEpPortalContext(): boolean {
    return this.isPortalRoute() && !this.auth.session();
  }

  /** Salva il token di sessione RPC del portale (token + operatore + scadenza). */
  setEpPortalRpcSession(token: string, expiresAt: string, operatorId?: string | null): void {
    this.portalRpcToken = token || null;
    this.portalRpcOperatorId = operatorId ?? null;
    try {
      this.storage.setItem(
        this.epPortalRpcTokenKey,
        JSON.stringify({ token, expiresAt, operatorId: this.portalRpcOperatorId }),
      );
    } catch {
      // Lo storage non è indispensabile: la sessione resta valida in memoria.
    }
  }

  /** Cancella la sessione RPC del portale (logout o sessione non valida). */
  clearEpPortalRpcSession(): void {
    this.portalRpcToken = null;
    this.portalRpcOperatorId = null;
    try {
      this.storage.removeItem(this.epPortalRpcTokenKey);
    } catch {
      // Ignora errori di storage.
    }
  }

  /** Legge il token RPC salvato (solo se il flag è attivo). */
  private loadStoredPortalRpcToken(): void {
    if (!portalRpcEnabled) {
      return;
    }
    try {
      const parsed = this.storage.getJson<{ token?: string; operatorId?: string | null }>(
        this.epPortalRpcTokenKey,
      );
      this.portalRpcToken = parsed?.token ?? null;
      this.portalRpcOperatorId = parsed?.operatorId ?? null;
    } catch {
      this.portalRpcToken = null;
      this.portalRpcOperatorId = null;
    }
  }

  /**
   * Traduce il "kind" di sincronizzazione nell'entità RPC consentita.
   * Ritorna null per i kind non usati dal portale (nessuna traduzione RPC).
   */
  private epRpcEntityForKind(kind: RemoteSyncKind): string | null {
    switch (kind) {
      case 'inventory':
        return 'inventory_item';
      case 'warehouse-ddt':
        return 'ddt';
      case 'pending-service':
        return 'pending_service';
      case 'warehouse-order':
        return 'warehouse_order';
      case 'portal-communication':
        return 'portal_communication';
      case 'quote':
        return 'quote';
      case 'appointment':
        return 'appointment';
      default:
        return null;
    }
  }

  /** Converte il record nel payload riga (mapper toXxxRow) per la scrittura RPC. */
  private epRpcRowForKind(kind: RemoteSyncKind, payload: RemoteSyncPayload): Record<string, unknown> {
    switch (kind) {
      case 'inventory':
        return this.toInventoryItemRow(payload as InventoryItemRecord) as unknown as Record<string, unknown>;
      case 'warehouse-ddt':
        return this.toWarehouseDdtRow(payload as WarehouseDdtRecord);
      case 'pending-service':
        return this.toPendingServiceRow(payload as PendingServiceRecord);
      case 'warehouse-order':
        return this.toWarehouseOrderRow(payload as WarehouseOrderRecord);
      case 'portal-communication':
        return this.toPortalCommunicationRow(payload as PortalCommunicationRecord) as unknown as Record<string, unknown>;
      case 'quote':
        return this.toQuoteRow(payload as QuoteRecord) as unknown as Record<string, unknown>;
      case 'appointment':
        return this.toAppointmentRow(payload as AppointmentRecord) as unknown as Record<string, unknown>;
      default:
        return {};
    }
  }

  /**
   * Scrittura RPC del portale (`ep_portal_write`): upsert o delete validati lato server.
   * Aggiorna connectionState in base all'esito.
   */
  private async epPortalRpcWrite(
    entity: string,
    op: 'upsert' | 'delete',
    row: Record<string, unknown>,
    id?: string,
  ): Promise<void> {
    const client = this.supabase.client;
    if (!client || !this.portalRpcToken) {
      return;
    }

    this.supabase.connectionState.set('syncing');

    const { data, error } = await client.rpc('ep_portal_write', {
      p_token: this.portalRpcToken,
      p_entity: entity,
      p_op: op,
      p_row: row ?? {},
      p_id: id ?? (row?.['id'] as string | undefined) ?? null,
    });

    const payload = (data ?? null) as { ok?: boolean; error?: string } | null;

    if (error || !payload || payload.ok !== true) {
      console.error('[AudiomaxDataService] ep_portal_write fallito:', error ?? payload);
      this.supabase.connectionState.set('error');
      return;
    }

    this.supabase.connectionState.set('connected');
  }

  addClient(payload: Omit<ClientRecord, 'id' | 'lastContact'>): ClientRecord {
    const record: ClientRecord = {
      id: `cli-${crypto.randomUUID()}`,
      lastContact: new Date().toISOString().slice(0, 10),
      ...payload,
    };

    this.clients.update((items) => [record, ...items]);
    this.queueRemoteSync('client', record);
    return record;
  }

  updateClient(record: ClientRecord): void {
    this.clients.update((items) => items.map((item) => (item.id === record.id ? record : item)));
    this.queueRemoteSync('client', record);
  }

  /**
   * Ricarica lo stato remoto su richiesta. Utile quando un altro dispositivo
   * aggiorna Supabase e il gestionale aperto deve recepire il nuovo stato.
   */
  async refreshRemoteState(): Promise<void> {
    if (!this.supabase.isConfigured) {
      return;
    }
    await this.loadRemoteState();
  }

  /**
   * Recupera un singolo contatto per la pagina pubblica dei consensi.
   * Passa dalla RPC `app_public_consent_get`: il link è un "capability URL" e
   * il token segreto viene verificato lato server. Serve perché dopo la FASE B
   * la chiave pubblica (anon) non ha più accesso diretto alle tabelle dati.
   */
  async fetchClientForPublicConsent(
    clientId: string,
    secret: string,
  ): Promise<ClientRecord | null> {
    const client = this.supabase.client;
    if (!client || !clientId) {
      return null;
    }

    const { data, error } = await client.rpc('app_public_consent_get', {
      p_client_id: clientId,
      p_secret: secret,
    });

    const payload = (data ?? null) as { ok?: boolean; client?: ClientRow } | null;
    if (error || !payload?.ok || !payload.client) {
      return null;
    }

    return this.mapClientRow(payload.client);
  }

  /**
   * Registra i consensi (o la revoca) provenienti dal link pubblico.
   * Il token e la scadenza sono verificati lato server e viene aggiornato SOLO
   * il profilo privacy. Lancia un errore se la scrittura non riesce, così la
   * pagina pubblica può mostrare un messaggio reale invece di un falso successo.
   */
  async submitPublicConsent(
    clientId: string,
    secret: string,
    privacyProfile: ClientPrivacyProfile,
  ): Promise<void> {
    const client = this.supabase.client;
    if (!client || !clientId) {
      throw new Error('Supabase non configurato.');
    }

    const { data, error } = await client.rpc('app_public_consent_submit', {
      p_client_id: clientId,
      p_secret: secret,
      p_profile: privacyProfile,
    });

    const payload = (data ?? null) as { ok?: boolean; error?: string } | null;
    if (error || !payload?.ok) {
      throw new Error(payload?.error || error?.message || 'Salvataggio non riuscito.');
    }

    // Allineiamo anche lo stato locale, se il contatto è presente (es. test dal
    // gestionale): così l'interfaccia mostra subito lo stato aggiornato.
    this.clients.update((items) =>
      items.map((item) => (item.id === clientId ? { ...item, privacyProfile } : item)),
    );
  }

  deleteClient(id: string): void {
    this.clients.update((items) => items.filter((item) => item.id !== id));

    // Anti-orfani: gli appuntamenti collegati al cliente NON vengono cancellati
    // (restano come storico), ma perdono il riferimento al cliente eliminato per
    // non puntare a un id inesistente.
    const appuntamentiCollegati = this.appointments().filter((item) => item.clientId === id);
    if (appuntamentiCollegati.length) {
      const aggiornati = appuntamentiCollegati.map((item) => ({ ...item, clientId: null }));
      const perId = new Map(aggiornati.map((item) => [item.id, item]));
      this.appointments.update((items) => items.map((item) => perId.get(item.id) ?? item));
      aggiornati.forEach((item) => this.queueRemoteSync('appointment', item));
    }

    // Idem per scontrini/fatture di cassa collegati al cliente.
    const scontriniCollegati = this.cashTransactions().filter((item) => item.clientId === id);
    if (scontriniCollegati.length) {
      const aggiornati = scontriniCollegati.map((item) => ({ ...item, clientId: null }));
      const perId = new Map(aggiornati.map((item) => [item.id, item]));
      this.cashTransactions.update((items) => items.map((item) => perId.get(item.id) ?? item));
      aggiornati.forEach((item) => this.queueRemoteSync('cash-transaction', item));
    }

    this.queueRemoteDelete('client', id);
  }

  addQuote(payload: Omit<QuoteRecord, 'id'>): void {
    const record: QuoteRecord = {
      id: `prv-${crypto.randomUUID()}`,
      ...payload,
    };

    this.quotes.update((items) => [record, ...items]);
    this.queueRemoteSync('quote', record);
  }

  updateQuote(record: QuoteRecord): void {
    this.quotes.update((items) => items.map((item) => (item.id === record.id ? record : item)));
    this.queueRemoteSync('quote', record);
  }

  deleteQuote(id: string): void {
    this.quotes.update((items) => items.filter((item) => item.id !== id));

    // Anti-orfani: gli appuntamenti collegati al preventivo restano ma perdono
    // il riferimento al preventivo eliminato.
    const appuntamentiCollegati = this.appointments().filter((item) => item.linkedQuoteId === id);
    if (appuntamentiCollegati.length) {
      const aggiornati = appuntamentiCollegati.map((item) => ({ ...item, linkedQuoteId: null }));
      const perId = new Map(aggiornati.map((item) => [item.id, item]));
      this.appointments.update((items) => items.map((item) => perId.get(item.id) ?? item));
      aggiornati.forEach((item) => this.queueRemoteSync('appointment', item));
    }

    // Idem per scontrini/fatture di cassa collegati al preventivo.
    const scontriniCollegati = this.cashTransactions().filter((item) => item.linkedQuoteId === id);
    if (scontriniCollegati.length) {
      const aggiornati = scontriniCollegati.map((item) => ({ ...item, linkedQuoteId: null }));
      const perId = new Map(aggiornati.map((item) => [item.id, item]));
      this.cashTransactions.update((items) => items.map((item) => perId.get(item.id) ?? item));
      aggiornati.forEach((item) => this.queueRemoteSync('cash-transaction', item));
    }

    this.queueRemoteDelete('quote', id);
  }

  addAppointment(payload: Omit<AppointmentRecord, 'id'>): void {
    const record: AppointmentRecord = {
      id: `app-${crypto.randomUUID()}`,
      ...payload,
    };

    this.appointments.update((items) => [record, ...items]);
    this.queueRemoteSync('appointment', record);
  }

  updateCashTransaction(record: CashTransactionRecord): void {
    this.cashTransactions.update((items) => items.map((item) => (item.id === record.id ? record : item)));
    this.queueRemoteSync('cash-transaction', record);
  }

  reviseCashTransaction(record: CashTransactionRecord, previousRecord: CashTransactionRecord): void {
    const productMap = new Map(this.cashProducts().map((item) => [item.id, item]));
    const previousByInventory = new Map<string, number>();
    const nextByInventory = new Map<string, number>();

    const collectQuantities = (
      lines: CashTransactionLine[],
      bucket: Map<string, number>,
    ): void => {
      for (const line of lines) {
        const product = productMap.get(line.productId);
        if (!product?.linkedInventoryItemId) {
          continue;
        }

        bucket.set(
          product.linkedInventoryItemId,
          (bucket.get(product.linkedInventoryItemId) ?? 0) + line.quantity,
        );
      }
    };

    collectQuantities(previousRecord.lines, previousByInventory);
    collectQuantities(record.lines, nextByInventory);

    const inventoryIds = new Set([...previousByInventory.keys(), ...nextByInventory.keys()]);

    inventoryIds.forEach((inventoryItemId) => {
      const previousQuantity = previousByInventory.get(inventoryItemId) ?? 0;
      const nextQuantity = nextByInventory.get(inventoryItemId) ?? 0;
      const delta = nextQuantity - previousQuantity;

      if (!delta) {
        return;
      }

      const item = this.inventoryItems().find((entry) => entry.id === inventoryItemId);
      if (!item) {
        return;
      }

      this.adjustInventoryQuantity({
        inventoryItemId,
        actualQuantity: Math.max(0, item.stock - delta),
        reason: `Correzione documento ${record.reference}`,
        operator: 'Cassa',
      });
    });

    this.updateCashTransaction(record);
  }

  addInventoryItem(payload: Omit<InventoryItemRecord, 'id' | 'status'>): void {
    const record: InventoryItemRecord = {
      id: `inv-${crypto.randomUUID()}`,
      ...payload,
      status: this.resolveInventoryStatus(payload.stock, payload.minStock),
    };

    this.inventoryItems.update((items) => [record, ...items]);
    this.queueRemoteSync('inventory', record);
  }

  addExpenseCategory(payload: Omit<ExpenseCategoryRecord, 'id'>): void {
    if (!this.canExpense('expense:update')) {
      return;
    }
    const record: ExpenseCategoryRecord = {
      id: `exp-cat-${crypto.randomUUID()}`,
      ...payload,
    };
    this.expenseCategories.update((items) => [record, ...items]);
    this.appendExpenseAudit({
      entityType: 'category',
      entityId: record.id,
      action: 'create',
      detail: `Nuova categoria spese ${record.label}`,
      actor: 'Sistema',
      createdAt: new Date().toISOString(),
    });
  }

  addExpenseSupplier(payload: Omit<ExpenseSupplierRecord, 'id'>): ExpenseSupplierRecord | null {
    if (!this.canExpense('expense:update')) {
      return null;
    }
    const record: ExpenseSupplierRecord = {
      id: `exp-sup-${crypto.randomUUID()}`,
      ...payload,
    };
    this.expenseSuppliers.update((items) => [record, ...items]);
    this.appendExpenseAudit({
      entityType: 'supplier',
      entityId: record.id,
      action: 'create',
      detail: `Nuovo fornitore ${record.businessName}`,
      actor: 'Sistema',
      createdAt: new Date().toISOString(),
    });
    return record;
  }

  // ═══════════════════════════════════════════════
  // PAYMENT PROVIDERS (Stripe, Satispay, Bonifico, ecc.)
  // ═══════════════════════════════════════════════

  addPaymentProvider(payload: Omit<PaymentProviderRecord, 'id' | 'createdAt'>): PaymentProviderRecord | null {
    if (!this.canExpense('system:manage')) return null;
    const record: PaymentProviderRecord = {
      id: `pp-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
      ...payload,
    };
    this.paymentProviders.update((items) => [record, ...items]);
    return record;
  }

  updatePaymentProvider(
    id: string,
    patch: Partial<Omit<PaymentProviderRecord, 'id' | 'createdAt'>>,
  ): PaymentProviderRecord | null {
    if (!this.canExpense('system:manage')) return null;
    let updated: PaymentProviderRecord | null = null;
    this.paymentProviders.update((items) =>
      items.map((pp) => {
        if (pp.id !== id) return pp;
        updated = { ...pp, ...patch };
        return updated;
      }),
    );
    return updated;
  }

  removePaymentProvider(id: string): boolean {
    if (!this.canExpense('system:manage')) return false;
    const before = this.paymentProviders().length;
    this.paymentProviders.update((items) => items.filter((pp) => pp.id !== id));
    return this.paymentProviders().length < before;
  }

  togglePaymentProviderActive(id: string): PaymentProviderRecord | null {
    const existing = this.paymentProviders().find((pp) => pp.id === id);
    if (!existing) return null;
    return this.updatePaymentProvider(id, { active: !existing.active });
  }

  // ═══════════════════════════════════════════════
  // SPESA · UPDATE (Modificabile dopo la registrazione)
  // ═══════════════════════════════════════════════

  updateExpense(
    id: string,
    patch: Partial<
      Pick<
        ExpenseRecord,
        | 'description'
        | 'categoryId'
        | 'supplierId'
        | 'genericSupplierLabel'
        | 'paymentMode'
        | 'recurringFrequency'
        | 'paymentMethodId'
        | 'amountGross'
        | 'vatRate'
        | 'amountNet'
        | 'amountVat'
        | 'expenseDate'
        | 'dueDate'
        | 'status'
        | 'notes'
        | 'attachmentName'
        | 'projectCode'
        | 'costCenterCode'
        | 'amountAlreadyIvato'
        | 'amountSplitVat'
        | 'amountIsReverseCharge'
        | 'paymentProviderId'
        | 'paymentExecution'
        | 'paymentAutoStartDate'
        | 'paymentNotes'
      >
    >,
  ): ExpenseRecord | null {
    if (!this.canExpense('expense:update')) return null;
    let updated: ExpenseRecord | null = null;
    const now = new Date().toISOString();
    // Se modifico importo o metodo IVA, ricalcolo netto e iva al salvataggio se non forniti
    const effectivePatch: typeof patch & { paymentModifiedAt?: string } = { ...patch };
    if (
      effectivePatch.amountGross !== undefined ||
      effectivePatch.vatRate !== undefined ||
      effectivePatch.amountAlreadyIvato !== undefined ||
      effectivePatch.amountSplitVat !== undefined ||
      effectivePatch.amountIsReverseCharge !== undefined
    ) {
      if (effectivePatch.amountNet === undefined || effectivePatch.amountVat === undefined) {
        // Re-calc di sicurezza se chiamante non ha già fornito i valori
        const old = this.expenseRecords().find((r) => r.id === id);
        const gross = Number(effectivePatch.amountGross ?? old?.amountGross ?? 0);
        const vatRate = Number(effectivePatch.vatRate ?? old?.vatRate ?? 0);
        const alreadyIvato = Boolean(
          effectivePatch.amountAlreadyIvato ?? old?.amountAlreadyIvato ?? true,
        );
        const splitVat = Boolean(effectivePatch.amountSplitVat ?? old?.amountSplitVat ?? true);
        const reverse = Boolean(
          effectivePatch.amountIsReverseCharge ?? old?.amountIsReverseCharge ?? false,
        );
        let net = gross;
        let vat = 0;
        if (reverse) {
          net = gross;
          vat = 0;
        } else if (!alreadyIvato) {
          net = gross;
          vat = gross * (vatRate / 100);
        } else if (splitVat && vatRate > 0) {
          net = gross / (1 + vatRate / 100);
          vat = gross - net;
        }
        if (effectivePatch.amountNet === undefined) {
          effectivePatch.amountNet = Number(net.toFixed(2));
        }
        if (effectivePatch.amountVat === undefined) {
          effectivePatch.amountVat = Number(vat.toFixed(2));
        }
      }
    }
    // Se modifichiamo qualcosa del pagamento → paymentModifiedAt
    const paymentRelated: (keyof typeof patch)[] = [
      'paymentProviderId',
      'paymentExecution',
      'paymentAutoStartDate',
      'paymentNotes',
      'paymentMethodId',
      'paymentMode',
      'recurringFrequency',
    ];
    if (paymentRelated.some((k) => k in patch)) {
      effectivePatch.paymentModifiedAt = now;
    }
    this.expenseRecords.update((items) =>
      items.map((r) => {
        if (r.id !== id) return r;
        updated = { ...r, ...effectivePatch };
        return updated;
      }),
    );
    if (updated) {
      this.appendExpenseAudit({
        entityType: 'expense',
        entityId: id,
        action: 'update',
        detail: `Spesa aggiornata: ${Object.keys(patch).join(', ')}`,
        actor: 'Amministrazione',
        createdAt: now,
      });
    }
    return updated;
  }

  createExpense(payload: ExpenseCreatePayload): ExpenseRecord {
    if (!this.canExpense('expense:create')) {
      throw new Error('Permessi insufficienti per creare spese');
    }
    const gross = Math.max(0, Number(payload.amountGross) || 0);
    const vatRate = Math.max(0, Number(payload.vatRate) || 0);

    // ⭐ Calcolo Netto IVA:
    // Se l'UI ha già calcolato i valori finali (3 scenari),
    // usiamo quelli. Altrimenti comportamento standard (scorporo classico).
    let amountNet: number;
    let amountVat: number;
    const hasFinalCalculation =
      payload.amountNetFinal !== null && payload.amountNetFinal !== undefined &&
      payload.amountVatFinal !== null && payload.amountVatFinal !== undefined &&
      !Number.isNaN(Number(payload.amountNetFinal)) &&
      !Number.isNaN(Number(payload.amountVatFinal));
    if (hasFinalCalculation) {
      amountNet = Math.max(0, Number(payload.amountNetFinal) || 0);
      amountVat = Math.max(0, Number(payload.amountVatFinal) || 0);
    } else {
      amountNet = gross / (1 + vatRate / 100);
      amountVat = gross - amountNet;
    }

    const nowIso = new Date().toISOString();
    const expenseId = `exp-${crypto.randomUUID()}`;
    const record: ExpenseRecord = {
      id: expenseId,
      description: payload.description,
      categoryId: payload.categoryId,
      supplierId: payload.supplierId,
      genericSupplierLabel: payload.genericSupplierLabel,
      paymentMode: payload.paymentMode,
      recurringFrequency: payload.recurringFrequency,
      paymentMethodId: payload.paymentMethodId,
      amountGross: gross,
      vatRate,
      amountNet: Number(amountNet.toFixed(2)),
      amountVat: Number(amountVat.toFixed(2)),
      expenseDate: payload.expenseDate,
      dueDate: payload.dueDate,
      status: 'prevista',
      notes: payload.notes,
      attachmentName: payload.attachmentName,
      projectCode: payload.projectCode,
      costCenterCode: payload.costCenterCode,
      sourceType: payload.sourceType,
      sourceReferenceId: payload.sourceReferenceId,
      createdBy: payload.createdBy,
      createdAt: nowIso,
      amountAlreadyIvato: payload.amountAlreadyIvato,
      amountSplitVat: payload.amountSplitVat,
      amountIsReverseCharge: payload.amountIsReverseCharge,
      // ⭐ Pagamento: provider integrato + manuale/automatico
      paymentProviderId: payload.paymentProviderId ?? null,
      paymentExecution: payload.paymentExecution ?? 'manuale',
      paymentAutoStartDate:
        payload.paymentAutoStartDate ?? (payload.paymentExecution === 'automatico' ? payload.dueDate : null),
      paymentNotes: payload.paymentNotes ?? null,
      paymentModifiedAt:
        payload.paymentProviderId || payload.paymentExecution === 'automatico' ? nowIso : null,
    };

    this.expenseRecords.update((items) => [record, ...items]);

    const installmentsCount =
      payload.paymentMode === 'rateale' ? Math.max(1, Number(payload.installmentsCount) || 1) : 1;
    const noticeDaysBefore = Math.max(1, Math.min(30, Number(payload.noticeDaysBefore) || 7));
    const installmentAmount = Number((gross / installmentsCount).toFixed(2));

    const installments: ExpenseInstallmentRecord[] = Array.from({ length: installmentsCount }).map(
      (_, index) => ({
        id: `exp-inst-${crypto.randomUUID()}`,
        expenseId,
        installmentNumber: index + 1,
        dueDate: this.addMonthsToDate(payload.dueDate, payload.paymentMode === 'rateale' ? index : 0),
        amount:
          index === installmentsCount - 1
            ? Number((gross - installmentAmount * (installmentsCount - 1)).toFixed(2))
            : installmentAmount,
        status: 'prevista',
        noticeDaysBefore,
        paidAt: null,
      }),
    );

    this.expenseInstallments.update((items) => [...installments, ...items]);
    this.appendExpenseAudit({
      entityType: 'expense',
      entityId: expenseId,
      action: 'create',
      detail: `Creata spesa ${record.description} per € ${record.amountGross.toLocaleString('it-IT')}`,
      actor: payload.createdBy,
      createdAt: nowIso,
    });

    return record;
  }

  markExpenseInstallmentPaid(installmentId: string, actor: string): void {
    if (!this.canExpense('expense:update')) {
      return;
    }
    const installment = this.expenseInstallments().find((entry) => entry.id === installmentId);

    if (!installment) {
      return;
    }

    const nowIso = new Date().toISOString();
    this.expenseInstallments.update((items) =>
      items.map((entry) =>
        entry.id === installmentId ? { ...entry, status: 'pagata', paidAt: nowIso } : entry,
      ),
    );

    const expenseInstallments = this.expenseInstallments().filter(
      (entry) => entry.expenseId === installment.expenseId,
    );
    const allPaid = expenseInstallments.every((entry) => entry.status === 'pagata');
    this.expenseRecords.update((items) =>
      items.map((entry) =>
        entry.id === installment.expenseId
          ? {
            ...entry,
            status: allPaid ? 'pagata' : 'parziale',
          }
          : entry,
      ),
    );

    this.appendExpenseAudit({
      entityType: 'installment',
      entityId: installmentId,
      action: 'payment',
      detail: `Pagata rata ${installment.installmentNumber} spesa ${installment.expenseId}`,
      actor,
      createdAt: nowIso,
    });
  }

  setCurrentUserRole(role: AppUserRole): void {
    this.currentUserRole.set(role);
  }

  runExpenseReminderSweep(referenceDate = new Date().toISOString().slice(0, 10)): void {
    const alerts = [7, 3, 1];
    const reference = new Date(referenceDate);

    if (Number.isNaN(reference.getTime())) {
      return;
    }

    this.expenseInstallments.update((items) =>
      items.map((installment) => {
        if (installment.status === 'pagata') {
          return installment;
        }

        const due = new Date(installment.dueDate);
        const diff = Math.floor((due.getTime() - reference.getTime()) / (1000 * 60 * 60 * 24));

        if (diff < 0 && installment.status === 'prevista') {
          return {
            ...installment,
            status: 'scaduta',
          };
        }

        return installment;
      }),
    );

    const nowIso = new Date().toISOString();
    const newNotifications: ExpenseNotificationRecord[] = [];

    this.expenseInstallments().forEach((installment) => {
      if (installment.status === 'pagata') {
        return;
      }

      const due = new Date(installment.dueDate);
      const diff = Math.floor((due.getTime() - reference.getTime()) / (1000 * 60 * 60 * 24));

      alerts.forEach((daysBefore) => {
        if (diff !== daysBefore || daysBefore > installment.noticeDaysBefore) {
          return;
        }

        const alreadyExists = this.expenseNotifications().some(
          (notification) =>
            notification.installmentId === installment.id &&
            notification.daysBeforeDue === daysBefore &&
            notification.channel === 'push',
        );

        if (alreadyExists) {
          return;
        }

        newNotifications.push({
          id: `exp-not-${crypto.randomUUID()}`,
          expenseId: installment.expenseId,
          installmentId: installment.id,
          channel: 'push',
          daysBeforeDue: daysBefore,
          sentAt: nowIso,
          readAt: null,
        });
      });
    });

    if (newNotifications.length) {
      this.expenseNotifications.update((items) => [...newNotifications, ...items]);
      newNotifications.forEach((entry) => {
        this.appendExpenseAudit({
          entityType: 'notification',
          entityId: entry.id,
          action: 'create',
          detail: `Notifica promemoria inviata (-${entry.daysBeforeDue} giorni)`,
          actor: 'Sistema',
          createdAt: nowIso,
        });
      });
    }
  }

  markExpenseNotificationRead(notificationId: string): void {
    const nowIso = new Date().toISOString();
    this.expenseNotifications.update((items) =>
      items.map((notification) =>
        notification.id === notificationId ? { ...notification, readAt: nowIso } : notification,
      ),
    );
  }

  receiveWarehouseStock(payload: WarehouseReceivePayload, syncCashPrices = true): void {
    const normalizedQuantity = Math.max(0, Number(payload.quantity) || 0);
    const normalizedCableRolls = Math.max(0, Number(payload.cableRolls) || 0);
    const normalizedCableMetersPerRoll = Math.max(0, Number(payload.cableMetersPerRoll) || 0);
    const normalizedUnitCost = Math.max(0, Number(payload.unitCost) || 0);
    const normalizedSalePrice = Math.max(0, Number(payload.salePrice) || 0);
    const normalizedMinStock = Math.max(0, Number(payload.minStock) || 0);
    const normalizedTransport = Math.max(0, Number(payload.transportCost) || 0);
    const normalizedCustoms = Math.max(0, Number(payload.customsCost) || 0);
    const normalizedPackaging = Math.max(0, Number(payload.packagingCost) || 0);

    if (!normalizedQuantity) {
      return;
    }

    const existingItem =
      this.inventoryItems().find((item) => item.id === payload.inventoryItemId) ??
      this.inventoryItems().find((item) => item.sku === payload.sku) ??
      null;
    const inventoryItemId = existingItem?.id ?? `inv-${crypto.randomUUID()}`;
    const resolvedBarcode = (payload.barcode ?? '').trim() || existingItem?.barcode || '';
    const resolvedSalePrice =
      payload.salePrice === undefined && existingItem ? existingItem.salePrice : normalizedSalePrice;
    const existingLots = this.warehouseLots()
      .filter((lot) => lot.inventoryItemId === inventoryItemId)
      .sort((left, right) => right.receivedDate.localeCompare(left.receivedDate));
    const latestLot = existingLots[0] ?? null;
    const shouldCreateNewLot =
      !latestLot ||
      latestLot.unitCost !== normalizedUnitCost ||
      (latestLot.barcode ?? '') !== resolvedBarcode ||
      Number(latestLot.salePrice ?? 0) !== resolvedSalePrice;
    const generatedLotCode = shouldCreateNewLot
      ? `LOTTO-${String(existingLots.length + 1).padStart(3, '0')}`
      : latestLot!.lotCode;
    const lotCode = payload.lotNumber.trim() || generatedLotCode;
    const lotId = shouldCreateNewLot ? `lot-${crypto.randomUUID()}` : latestLot!.id;
    const nowIso = new Date().toISOString();
    const totalCost =
      normalizedQuantity * normalizedUnitCost +
      normalizedTransport +
      normalizedCustoms +
      normalizedPackaging;

    if (existingItem) {
      const updatedStock = existingItem.stock + normalizedQuantity;
      // ✅ Fix ISS-08: sync listino cassa opzionale (flag propagato dalla UI checkbox)
      this.updateInventoryItem({
        ...existingItem,
        sku: payload.sku.trim() || existingItem.sku,
        barcode: resolvedBarcode,
        name: payload.name.trim() || existingItem.name,
        category: payload.category?.trim() || existingItem.category,
        usageType: payload.usageType || existingItem.usageType,
        stock: updatedStock,
        unitCost: normalizedUnitCost,
        salePrice: resolvedSalePrice,
        minStock: normalizedMinStock,
        supplier: payload.supplier,
        location: payload.shelfCode,
        cableRolls:
          normalizedCableRolls > 0
            ? (existingItem.cableRolls ?? 0) + normalizedCableRolls
            : existingItem.cableRolls ?? null,
        cableMetersPerRoll:
          normalizedCableMetersPerRoll > 0
            ? normalizedCableMetersPerRoll
            : existingItem.cableMetersPerRoll ?? null,
      }, syncCashPrices);
    } else {
      const itemName = payload.description.trim() || payload.name.trim();
      const resolvedCategory = payload.category?.trim() || 'Generale';
      this.addProductCategory(resolvedCategory);
      const newItem: InventoryItemRecord = {
        id: inventoryItemId,
        sku: payload.sku,
        barcode: resolvedBarcode,
        name: itemName,
        category: resolvedCategory,
        usageType: payload.usageType || 'rivendita',
        stock: normalizedQuantity,
        minStock: normalizedMinStock,
        unitCost: normalizedUnitCost,
        salePrice: resolvedSalePrice,
        supplier: payload.supplier,
        location: payload.shelfCode,
        cableRolls: normalizedCableRolls > 0 ? normalizedCableRolls : null,
        cableMetersPerRoll: normalizedCableMetersPerRoll > 0 ? normalizedCableMetersPerRoll : null,
        status: this.resolveInventoryStatus(normalizedQuantity, normalizedMinStock),
      };

      this.inventoryItems.update((items) => [newItem, ...items]);
      this.queueRemoteSync('inventory', newItem);
    }

    if (shouldCreateNewLot) {
      const newLot: WarehouseLotRecord = {
        id: lotId,
        inventoryItemId,
        lotCode,
        barcode: resolvedBarcode,
        supplier: payload.supplier,
        receivedDate: payload.receivedDate,
        receivedQuantity: normalizedQuantity,
        availableQuantity: normalizedQuantity,
        reservedQuantity: 0,
        unitCost: normalizedUnitCost,
        salePrice: resolvedSalePrice,
        expiryDate: payload.expiryDate || null,
        shelfCode: payload.shelfCode,
        purchaseDocumentNumber: payload.purchaseDocumentNumber,
      };
      this.warehouseLots.update((items) => [newLot, ...items]);
    } else {
      this.warehouseLots.update((items) =>
        items.map((lot) =>
          lot.id === lotId
            ? {
              ...lot,
              receivedQuantity: lot.receivedQuantity + normalizedQuantity,
              availableQuantity: lot.availableQuantity + normalizedQuantity,
              receivedDate: payload.receivedDate,
              barcode: resolvedBarcode,
              purchaseDocumentNumber: payload.purchaseDocumentNumber || lot.purchaseDocumentNumber,
              salePrice: resolvedSalePrice,
              shelfCode: payload.shelfCode || lot.shelfCode,
            }
            : lot,
        ),
      );
    }

    const linkedExpenseId = `EXP-${payload.receivedDate.replaceAll('-', '')}-${String(this.warehousePurchases().length + 1).padStart(3, '0')}`;
    this.warehousePurchases.update((items) => [
      {
        id: `wpur-${crypto.randomUUID()}`,
        inventoryItemId,
        lotId,
        supplier: payload.supplier,
        documentNumber: payload.purchaseDocumentNumber,
        receivedDate: payload.receivedDate,
        quantity: normalizedQuantity,
        unitCost: normalizedUnitCost,
        transportCost: normalizedTransport,
        customsCost: normalizedCustoms,
        packagingCost: normalizedPackaging,
        totalCost,
        linkedExpenseId,
      },
      ...items,
    ]);

    const warehouseExpenseCategory =
      this.expenseCategories().find((entry) => entry.parentCategory === 'magazzino') ??
      this.expenseCategories()[0];
    const warehousePaymentMethod = this.expensePaymentMethods()[0];
    const supplierMatch =
      this.expenseSuppliers().find((entry) => entry.businessName === payload.supplier) ?? null;
    this.createExpense({
      description: `Acquisto magazzino ${payload.description || payload.name}`,
      categoryId: warehouseExpenseCategory?.id ?? 'exp-cat-004',
      supplierId: supplierMatch?.id ?? null,
      genericSupplierLabel: supplierMatch ? null : payload.supplier,
      paymentMode: 'singolo',
      recurringFrequency: null,
      paymentMethodId: warehousePaymentMethod?.id ?? 'pay-001',
      amountGross: totalCost,
      vatRate: 22,
      expenseDate: payload.receivedDate,
      dueDate: payload.receivedDate,
      notes: `Generata automaticamente da carico magazzino ${payload.purchaseDocumentNumber}`,
      attachmentName: null,
      projectCode: null,
      costCenterCode: 'CC-MAGAZZINO',
      createdBy: payload.operator,
      sourceType: 'magazzino',
      sourceReferenceId: linkedExpenseId,
      installmentsCount: 1,
      noticeDaysBefore: 7,
    });

    this.warehouseMovements.update((items) => [
      {
        id: `wmov-${crypto.randomUUID()}`,
        inventoryItemId,
        lotId,
        movementType: 'carico',
        quantity: normalizedQuantity,
        unitCost: normalizedUnitCost,
        totalCost: normalizedQuantity * normalizedUnitCost,
        documentNumber: payload.purchaseDocumentNumber,
        reason: `Carico merce ${payload.description || payload.name}`,
        operator: payload.operator,
        sourceModule: 'magazzino',
        movedAt: nowIso,
      },
      ...items,
    ]);

    this.registerWarehousePosition(payload.shelfCode, inventoryItemId);
    this.appendWarehouseAudit({
      entityType: 'lot',
      entityId: lotId,
      action: shouldCreateNewLot ? 'create' : 'update',
      detail: `Ricevuti ${normalizedQuantity} pezzi a € ${normalizedUnitCost.toLocaleString('it-IT')} (${lotCode})`,
      actor: payload.operator,
      createdAt: nowIso,
    });
  }

  consumeInventoryFifoByItemId(params: {
    inventoryItemId: string;
    quantity: number;
    reason: string;
    documentNumber: string;
    operator: string;
    sourceModule: WarehouseMovementRecord['sourceModule'];
  }): number {
    const requestedQuantity = Math.max(0, Number(params.quantity) || 0);

    if (!requestedQuantity) {
      return 0;
    }

    const inventoryItem = this.inventoryItems().find((item) => item.id === params.inventoryItemId);

    if (!inventoryItem) {
      return 0;
    }

    const fifoLots = this.warehouseLots()
      .filter((lot) => lot.inventoryItemId === params.inventoryItemId && lot.availableQuantity > 0)
      .sort((left, right) => left.receivedDate.localeCompare(right.receivedDate));
    let remaining = requestedQuantity;
    const nowIso = new Date().toISOString();
    const consumedByLot = new Map<string, number>();

    for (const lot of fifoLots) {
      if (!remaining) {
        break;
      }

      const consumed = Math.min(lot.availableQuantity, remaining);
      remaining -= consumed;
      consumedByLot.set(lot.id, consumed);
    }

    const consumedTotal = requestedQuantity - remaining;

    if (!consumedTotal) {
      return 0;
    }

    this.warehouseLots.update((items) =>
      items.map((lot) => {
        const consumed = consumedByLot.get(lot.id) ?? 0;

        return consumed
          ? {
            ...lot,
            availableQuantity: Math.max(0, lot.availableQuantity - consumed),
          }
          : lot;
      }),
    );

    const movementRows = fifoLots.reduce<WarehouseMovementRecord[]>((acc, lot) => {
      const consumed = consumedByLot.get(lot.id) ?? 0;

      if (!consumed) {
        return acc;
      }

      acc.push({
        id: `wmov-${crypto.randomUUID()}`,
        inventoryItemId: lot.inventoryItemId,
        lotId: lot.id,
        movementType: 'scarico',
        quantity: consumed,
        unitCost: lot.unitCost,
        totalCost: consumed * lot.unitCost,
        documentNumber: params.documentNumber,
        reason: params.reason,
        operator: params.operator,
        sourceModule: params.sourceModule,
        movedAt: nowIso,
      });

      return acc;
    }, []);

    if (movementRows.length) {
      this.warehouseMovements.update((items) => [...movementRows, ...items]);
      movementRows.forEach((movement) => {
        this.appendWarehouseAudit({
          entityType: 'movement',
          entityId: movement.id,
          action: 'consume-fifo',
          detail: `Scarico FIFO ${movement.quantity} pz dal lotto ${movement.lotId}`,
          actor: params.operator,
          createdAt: nowIso,
        });
      });
    }

    const newStock = Math.max(0, inventoryItem.stock - consumedTotal);
    this.updateInventoryItem({
      ...inventoryItem,
      stock: newStock,
    });

    return consumedTotal;
  }

  returnInventoryStockByItemId(params: {
    inventoryItemId: string;
    quantity: number;
    reason: string;
    documentNumber: string;
    operator: string;
    sourceModule: WarehouseMovementRecord['sourceModule'];
  }): number {
    const quantity = Math.max(0, Number(params.quantity) || 0);

    if (!quantity) {
      return 0;
    }

    const inventoryItem = this.inventoryItems().find((item) => item.id === params.inventoryItemId);

    if (!inventoryItem) {
      return 0;
    }

    const nowIso = new Date().toISOString();
    const lastLot = this.warehouseLots()
      .filter((lot) => lot.inventoryItemId === params.inventoryItemId)
      .sort((left, right) => right.receivedDate.localeCompare(left.receivedDate))[0];
    const lotId = `lot-${crypto.randomUUID()}`;
    const lotCode = `RET-${String(this.warehouseLots().filter((lot) => lot.inventoryItemId === params.inventoryItemId).length + 1).padStart(3, '0')}`;
    const unitCost = lastLot?.unitCost ?? inventoryItem.unitCost;
    const salePrice = lastLot?.salePrice ?? inventoryItem.salePrice;

    this.warehouseLots.update((items) => [
      {
        id: lotId,
        inventoryItemId: inventoryItem.id,
        lotCode,
        barcode: lastLot?.barcode ?? inventoryItem.barcode,
        supplier: inventoryItem.supplier,
        receivedDate: nowIso.slice(0, 10),
        receivedQuantity: quantity,
        availableQuantity: quantity,
        reservedQuantity: 0,
        unitCost,
        salePrice,
        expiryDate: null,
        shelfCode: inventoryItem.location,
        purchaseDocumentNumber: params.documentNumber,
      },
      ...items,
    ]);

    this.warehouseMovements.update((items) => [
      {
        id: `wmov-${crypto.randomUUID()}`,
        inventoryItemId: inventoryItem.id,
        lotId,
        movementType: 'rettifica+/-',
        quantity,
        unitCost,
        totalCost: quantity * unitCost,
        documentNumber: params.documentNumber,
        reason: params.reason,
        operator: params.operator,
        sourceModule: params.sourceModule,
        movedAt: nowIso,
      },
      ...items,
    ]);

    this.updateInventoryItem({
      ...inventoryItem,
      stock: inventoryItem.stock + quantity,
    });

    this.appendWarehouseAudit({
      entityType: 'movement',
      entityId: lotId,
      action: 'create',
      detail: `Rientro magazzino ${quantity} pz documento ${params.documentNumber}`,
      actor: params.operator,
      createdAt: nowIso,
    });

    return quantity;
  }

  adjustInventoryQuantity(params: {
    inventoryItemId: string;
    actualQuantity: number;
    reason: string;
    operator: string;
  }): void {
    const item = this.inventoryItems().find((entry) => entry.id === params.inventoryItemId);

    if (!item) {
      return;
    }

    const actualQuantity = Math.max(0, Number(params.actualQuantity) || 0);
    const deltaQuantity = actualQuantity - item.stock;
    const nowIso = new Date().toISOString();

    if (!deltaQuantity) {
      return;
    }

    this.warehouseAdjustments.update((items) => [
      {
        id: `wadj-${crypto.randomUUID()}`,
        inventoryItemId: item.id,
        lotId: null,
        previousQuantity: item.stock,
        actualQuantity,
        deltaQuantity,
        reason: params.reason,
        operator: params.operator,
        adjustedAt: nowIso,
      },
      ...items,
    ]);

    if (deltaQuantity < 0) {
      this.consumeInventoryFifoByItemId({
        inventoryItemId: item.id,
        quantity: Math.abs(deltaQuantity),
        reason: `Rettifica inventario: ${params.reason}`,
        documentNumber: `RET-${nowIso.slice(0, 10)}`,
        operator: params.operator,
        sourceModule: 'inventario',
      });
    } else {
      const lastLot = this.warehouseLots()
        .filter((lot) => lot.inventoryItemId === item.id)
        .sort((left, right) => right.receivedDate.localeCompare(left.receivedDate))[0];
      const lotId = `lot-${crypto.randomUUID()}`;
      const lotCode = `RET-${String(this.warehouseLots().filter((lot) => lot.inventoryItemId === item.id).length + 1).padStart(3, '0')}`;
      const unitCost = lastLot?.unitCost ?? item.unitCost;

      this.warehouseLots.update((items) => [
        {
          id: lotId,
          inventoryItemId: item.id,
          lotCode,
          barcode: lastLot?.barcode ?? item.barcode,
          supplier: item.supplier,
          receivedDate: nowIso.slice(0, 10),
          receivedQuantity: deltaQuantity,
          availableQuantity: deltaQuantity,
          reservedQuantity: 0,
          unitCost,
          salePrice: lastLot?.salePrice ?? item.salePrice,
          expiryDate: null,
          shelfCode: item.location,
          purchaseDocumentNumber: `RET-${nowIso.slice(0, 10)}`,
        },
        ...items,
      ]);
      this.warehouseMovements.update((items) => [
        {
          id: `wmov-${crypto.randomUUID()}`,
          inventoryItemId: item.id,
          lotId,
          movementType: 'rettifica+/-',
          quantity: deltaQuantity,
          unitCost,
          totalCost: deltaQuantity * unitCost,
          documentNumber: `RET-${nowIso.slice(0, 10)}`,
          reason: params.reason,
          operator: params.operator,
          sourceModule: 'inventario',
          movedAt: nowIso,
        },
        ...items,
      ]);
      this.updateInventoryItem({
        ...item,
        stock: actualQuantity,
      });
    }

    this.appendWarehouseAudit({
      entityType: 'adjustment',
      entityId: params.inventoryItemId,
      action: 'adjust',
      detail: `Rettifica inventario da ${item.stock} a ${actualQuantity}`,
      actor: params.operator,
      createdAt: nowIso,
    });
  }

  addCashProduct(payload: Omit<CashRegisterProductRecord, 'id'>): void {
    const record: CashRegisterProductRecord = {
      id: `cash-prod-${crypto.randomUUID()}`,
      ...payload,
    };

    this.cashProducts.update((items) => [record, ...items]);
    this.queueRemoteSync('cash-product', record);
  }

  updateCashProduct(record: CashRegisterProductRecord): void {
    this.cashProducts.update((items) => items.map((item) => (item.id === record.id ? record : item)));
    this.queueRemoteSync('cash-product', record);
  }

  addCashOperator(payload: Omit<CashOperatorRecord, 'id'>): void {
    const record: CashOperatorRecord = {
      id: `cash-op-${crypto.randomUUID()}`,
      ...payload,
      // ===== Defaults Portale Dipendenti v2 =====
      epPortalEnabled: payload.epPortalEnabled ?? false,
      epPortalUsername: payload.epPortalUsername ?? null,
      epPortalPasswordHash: payload.epPortalPasswordHash ?? null,
      epPortalAccessRevokedAt: payload.epPortalAccessRevokedAt ?? null,
      epPortalLastLoginAt: payload.epPortalLastLoginAt ?? null,
    };

    this.cashOperators.update((items) => [record, ...items]);
    this.queueRemoteSync('cash-operator', record);
  }

  addServiceTicket(
    payload: Omit<ServiceTicketRecord, 'id' | 'createdAt' | 'updatedAt'> & {
      updatedAt?: string | null;
    },
  ): ServiceTicketRecord {
    const record: ServiceTicketRecord = {
      id: `srv-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
      ...payload,
      updatedAt: payload.updatedAt ?? null,
    };

    this.serviceTickets.update((items) => [record, ...items]);
    this.queueRemoteSync('ticket', record);
    return record;
  }

  // ============ Portale Dipendenti v1: DDT ============
  private emptyDdtPartySnapshot(): WarehouseDdtPartySnapshot {
    return {
      name: '',
      address: '',
      postalCode: '',
      city: '',
      province: '',
      vatNumber: '',
      taxCode: '',
    };
  }

  private buildDefaultSenderSnapshot(): WarehouseDdtPartySnapshot {
    const company = this.companyProfile();
    return {
      name: company.legalName ?? '',
      address: company.address ?? '',
      postalCode: company.postalCode ?? '',
      city: company.city ?? '',
      province: company.province ?? '',
      vatNumber: company.vatNumber ?? '',
      taxCode: company.taxCode ?? '',
    };
  }

  private buildWarehouseDdtNumberFallback(
    referenceDate: string,
    series = 'A',
    source: WarehouseDdtRecord[] = this.warehouseDdts(),
  ): string {
    const date = new Date(referenceDate || new Date().toISOString());
    const year = String(date.getFullYear());
    const normalizedSeries = (series || 'A').trim().toUpperCase() || 'A';
    let max = 0;

    for (const item of source) {
      const number = String(item.number || '').trim();
      if (!number) {
        continue;
      }

      const current =
        number.match(new RegExp(`^DDT-${year}-${normalizedSeries}-(\\d{4})$`)) ??
        (normalizedSeries === 'A' ? number.match(new RegExp(`^DDT-EP-${year}-(\\d{4})$`)) : null);

      if (!current) {
        continue;
      }

      const parsed = Number(current[1] ?? 0);
      if (Number.isFinite(parsed) && parsed > max) {
        max = parsed;
      }
    }

    return `DDT-${year}-${normalizedSeries}-${String(max + 1).padStart(4, '0')}`;
  }

  async reserveWarehouseDdtNumber(referenceDate: string, series = 'A'): Promise<string> {
    const date = new Date(referenceDate || new Date().toISOString());
    const documentYear = date.getFullYear();
    const normalizedSeries = (series || 'A').trim().toUpperCase() || 'A';
    const client = this.supabase.client;

    if (client && this.isRemoteTableEnabled('warehouseDdts')) {
      try {
        const { data, error } = await client.rpc('crm_next_ddt_number', {
          p_document_year: documentYear,
          p_series: normalizedSeries,
        });

        if (!error && typeof data === 'string' && data.trim().length > 0) {
          return data;
        }
      } catch {
        // Fallback locale: mantiene la compatibilità anche senza funzione SQL.
      }
    }

    return this.buildWarehouseDdtNumberFallback(referenceDate, normalizedSeries);
  }

  /**
   * Crea un nuovo DDT come bozza. Il numero progressivo viene assegnato
   * nel momento dell'emissione (updateWarehouseDdtStatus → 'emesso').
   */
  addWarehouseDdt(
    payload: Omit<WarehouseDdtRecord, 'id' | 'number' | 'createdAt' | 'emittedAt' | 'deliveredAt' | 'status'> & {
      number?: string;
      createdAt?: string;
    },
  ): WarehouseDdtRecord {
    const record: WarehouseDdtRecord = {
      id: `ddt-${crypto.randomUUID()}`,
      number: payload.number ?? '', // numero assegnato in emissione
      createdAt: payload.createdAt ?? new Date().toISOString(),
      documentDate: payload.documentDate ?? (payload.createdAt ?? new Date().toISOString()).slice(0, 10),
      emittedAt: null,
      deliveredAt: null,
      annulledAt: null,
      transportStartAt: payload.transportStartAt ?? null,
      status: 'bozza',
      lines: payload.lines ?? [],
      clientCode: payload.clientCode ?? '',
      originType: payload.originType ?? 'manuale',
      series: payload.series ?? 'A',
      linkedQuoteId: payload.linkedQuoteId ?? null,
      linkedQuoteNumber: payload.linkedQuoteNumber ?? null,
      linkedTicketId: payload.linkedTicketId ?? null,
      linkedAppointmentId: payload.linkedAppointmentId ?? null,
      causale: payload.causale ?? 'Vendita',
      departurePlace: payload.departurePlace ?? '',
      destinationPlace: payload.destinationPlace ?? payload.destination ?? '',
      carrierName: payload.carrierName ?? '',
      transportMethod: payload.transportMethod ?? '',
      packageCount: payload.packageCount ?? null,
      packagingType: payload.packagingType ?? '',
      weight: payload.weight ?? '',
      vehicle: payload.vehicle ?? '',
      destination: payload.destination ?? '',
      note: payload.note ?? '',
      internalNote: payload.internalNote ?? '',
      referenceOrder: payload.referenceOrder ?? '',
      referenceJob: payload.referenceJob ?? '',
      referenceOther: payload.referenceOther ?? '',
      clientId: payload.clientId ?? null,
      clientSnapshot: payload.clientSnapshot ?? '',
      senderSnapshot: payload.senderSnapshot ?? this.buildDefaultSenderSnapshot(),
      recipientSnapshot: payload.recipientSnapshot ?? this.emptyDdtPartySnapshot(),
      deliverySnapshot: payload.deliverySnapshot ?? this.emptyDdtPartySnapshot(),
      inventoryMode: payload.inventoryMode ?? (payload.alsoDeduct ? 'scarico' : 'nessuno'),
      inventoryMovementAppliedAt: payload.inventoryMovementAppliedAt ?? null,
      inventoryReturnAppliedAt: payload.inventoryReturnAppliedAt ?? null,
      alsoDeduct: payload.alsoDeduct ?? false,
      cancellationReason: payload.cancellationReason ?? '',
      statusHistory: payload.statusHistory ?? [{
        status: 'bozza',
        at: payload.createdAt ?? new Date().toISOString(),
        byOperatorId: payload.createdByOperatorId,
        byOperatorName: payload.createdByOperatorName,
        note: 'Creazione documento',
      }],
      createdByOperatorId: payload.createdByOperatorId,
      createdByOperatorName: payload.createdByOperatorName,
    };
    this.warehouseDdts.update((items) => [record, ...items]);
    this.queueRemoteSync('warehouse-ddt', record);
    return record;
  }

  /**
   * Aggiorna lo stato del DDT. Se passiamo a 'emesso' assegniamo anche
   * il numero progressivo DDT-EP-YYYY-NNNN e la data emissione.
   */
  updateWarehouseDdtStatus(
    id: string,
    next: WarehouseDdtRecord['status'],
    opts: {
      assignNumberIfMissing?: boolean;
      assignedNumber?: string;
      operatorId?: string;
      operatorName?: string;
      note?: string;
      cancellationReason?: string;
    } = { assignNumberIfMissing: true },
  ): WarehouseDdtRecord | null {
    let updated: WarehouseDdtRecord | null = null;
    this.warehouseDdts.update((items) =>
      items.map((it) => {
        if (it.id !== id) return it;
        const now = new Date().toISOString();
        let number = it.number;
        if (next === 'emesso' && !number && opts.assignedNumber) {
          number = opts.assignedNumber;
        } else if (next === 'emesso' && opts.assignNumberIfMissing && !number) {
          number = this.buildWarehouseDdtNumberFallback(it.documentDate || it.createdAt || now, it.series ?? 'A', items);
        }
        const historyEntry: WarehouseDdtStatusHistoryEntry = {
          status: next,
          at: now,
          byOperatorId: opts.operatorId ?? it.createdByOperatorId,
          byOperatorName: opts.operatorName ?? it.createdByOperatorName,
          note:
            opts.note ??
            (next === 'annullato'
              ? opts.cancellationReason || 'Documento annullato'
              : `Stato aggiornato a ${next}`),
        };
        const patch: Partial<WarehouseDdtRecord> = {
          status: next,
          number,
          cancellationReason: next === 'annullato' ? opts.cancellationReason ?? it.cancellationReason ?? '' : it.cancellationReason ?? '',
          statusHistory: [...(it.statusHistory ?? []), historyEntry],
        };
        if (next === 'emesso' && !it.emittedAt) patch.emittedAt = now;
        if (next === 'consegnato' && !it.deliveredAt) patch.deliveredAt = now;
        if (next === 'annullato' && !it.annulledAt) patch.annulledAt = now;
        updated = { ...it, ...patch };
        return updated;
      }),
    );
    if (updated) this.queueRemoteSync('warehouse-ddt', updated);
    return updated;
  }

  /** Aggiorna l'intero record DDT (righe, note, veicolo, ecc.) finché è in bozza. */
  updateWarehouseDdt(record: WarehouseDdtRecord): void {
    this.warehouseDdts.update((items) => items.map((it) => (it.id === record.id ? record : it)));
    this.queueRemoteSync('warehouse-ddt', record);
  }

  deleteWarehouseDdt(id: string): void {
    this.warehouseDdts.update((items) => items.filter((item) => item.id !== id));
    this.queueRemoteDelete('warehouse-ddt', id);
  }

  // ============ Portale Dipendenti v1: Servizi pendenti da incassare ============
  addPendingService(
    payload: Omit<
      PendingServiceRecord,
      | 'id'
      | 'createdAt'
      | 'status'
      | 'paidAt'
      | 'linkedCashTransactionId'
      | 'totalAmount'
      | 'targetCashOperatorId'
      | 'targetCashOperatorName'
    > & {
      totalAmount?: number;
      /** Operatore di cassa assegnato (opzionale) */
      targetCashOperatorId?: string | null;
      targetCashOperatorName?: string | null;
    },
  ): PendingServiceRecord {
    const total = payload.totalAmount ?? payload.priceUnit * payload.quantity;
    const record: PendingServiceRecord = {
      id: `ps-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
      status: 'inviato',
      paidAt: null,
      linkedCashTransactionId: null,
      targetCashOperatorId: payload.targetCashOperatorId ?? null,
      targetCashOperatorName: payload.targetCashOperatorName ?? null,
      totalAmount: total,
      ...payload,
    };
    this.pendingServices.update((items) => [record, ...items]);
    this.queueRemoteSync('pending-service', record);
    return record;
  }

  /** Marca il servizio come pagato (tipicamente dopo che in cassa è stato incassato). */
  markPendingServicePaid(
    id: string,
    transactionId: string | null = null,
    paidAt: string = new Date().toISOString(),
  ): PendingServiceRecord | null {
    let updated: PendingServiceRecord | null = null;
    this.pendingServices.update((items) =>
      items.map((it) => {
        if (it.id !== id) return it;
        updated = { ...it, status: 'pagato', paidAt, linkedCashTransactionId: transactionId };
        return updated;
      }),
    );
    if (updated) this.queueRemoteSync('pending-service', updated);
    return updated;
  }

  deletePendingService(id: string): void {
    this.pendingServices.update((items) => items.filter((it) => it.id !== id));
    this.queueRemoteDelete('pending-service', id);
  }

  // ============ Portale Dipendenti v1: Ordini da portale ============
  addWarehouseOrder(
    payload: Omit<WarehouseOrderRecord, 'id' | 'number' | 'createdAt' | 'updatedAt' | 'status'> & {
      createdAt?: string;
    },
  ): WarehouseOrderRecord {
    const now = new Date();
    const createdAt = payload.createdAt ?? now.toISOString();
    // Assegno già il numero ORD in fase di creazione: lo usiamo come
    // riferimento immediato sia per il dipendente che per il gestionale.
    const existing = this.warehouseOrders();
    const number = generatePortaleDipendentiCode('ORD', createdAt, existing);
    const record: WarehouseOrderRecord = {
      id: `ord-${crypto.randomUUID()}`,
      number,
      createdAt,
      updatedAt: createdAt,
      status: 'pending',
      lines: payload.lines ?? [],
      note: payload.note ?? '',
      orderType: payload.orderType,
      clientId: payload.clientId ?? null,
      clientSnapshot: payload.clientSnapshot ?? '',
      urgency: payload.urgency,
      expectedDeliveryDate: payload.expectedDeliveryDate ?? null,
      createdByOperatorId: payload.createdByOperatorId,
      createdByOperatorName: payload.createdByOperatorName,
    };
    this.warehouseOrders.update((items) => [record, ...items]);
    this.queueRemoteSync('warehouse-order', record);
    return record;
  }

  updateWarehouseOrderStatus(id: string, next: WarehouseOrderRecord['status']): WarehouseOrderRecord | null {
    let updated: WarehouseOrderRecord | null = null;
    const now = new Date().toISOString();
    this.warehouseOrders.update((items) =>
      items.map((it) => {
        if (it.id !== id) return it;
        updated = { ...it, status: next, updatedAt: now };
        return updated;
      }),
    );
    if (updated) this.queueRemoteSync('warehouse-order', updated);
    return updated;
  }

  updateWarehouseOrder(record: WarehouseOrderRecord): void {
    const patched: WarehouseOrderRecord = { ...record, updatedAt: new Date().toISOString() };
    this.warehouseOrders.update((items) => items.map((it) => (it.id === record.id ? patched : it)));
    this.queueRemoteSync('warehouse-order', patched);
  }

  // ============ Fine Portale Dipendenti v1 ============

  updateAppointment(record: AppointmentRecord): void {
    this.appointments.update((items) => items.map((item) => (item.id === record.id ? record : item)));
    this.queueRemoteSync('appointment', record);
  }

  updateInventoryItem(record: InventoryItemRecord, syncCashPrices = true): void {
    const normalizedRecord: InventoryItemRecord = {
      ...record,
      status: this.resolveInventoryStatus(record.stock, record.minStock),
    };

    this.inventoryItems.update((items) =>
      items.map((item) => (item.id === normalizedRecord.id ? normalizedRecord : item)),
    );
    // ✅ Fix ISS-08: sync listino cassa reso opzionale (default=true retrocompatibile).
    // Flag guidato dalla checkbox UI "Aggiorna anche listino prezzi".
    if (syncCashPrices) {
      this.syncCashProductsForInventoryItem(normalizedRecord);
    }
    this.queueRemoteSync('inventory', normalizedRecord);
  }

  updateServiceTicket(record: ServiceTicketRecord): void {
    this.serviceTickets.update((items) => items.map((item) => (item.id === record.id ? record : item)));
    this.queueRemoteSync('ticket', record);
  }

  deleteAppointment(id: string): void {
    this.appointments.update((items) => items.filter((item) => item.id !== id));
    this.queueRemoteDelete('appointment', id);
  }

  deleteInventoryItem(id: string): void {
    this.inventoryItems.update((items) => items.filter((item) => item.id !== id));
    this.warehouseLots.update((items) => items.filter((lot) => lot.inventoryItemId !== id));
    this.warehouseMovements.update((items) => items.filter((movement) => movement.inventoryItemId !== id));
    this.warehousePurchases.update((items) => items.filter((purchase) => purchase.inventoryItemId !== id));
    this.warehouseAdjustments.update((items) =>
      items.filter((adjustment) => adjustment.inventoryItemId !== id),
    );
    this.warehousePositions.update((items) =>
      items
        .map((position) => ({
          ...position,
          occupiedInventoryItemIds: position.occupiedInventoryItemIds.filter((itemId) => itemId !== id),
        }))
        .filter((position) => position.occupiedInventoryItemIds.length > 0),
    );
    this.queueRemoteDelete('inventory', id);
  }

  deleteCashProduct(id: string): void {
    this.cashProducts.update((items) => items.filter((item) => item.id !== id));
    this.queueRemoteDelete('cash-product', id);
  }

  addServiceCategory(name: string): void {
    const label = name.trim();
    if (!label) {
      return;
    }
    const exists = this.serviceCategories().some((entry) => entry.toLowerCase() === label.toLowerCase());
    if (exists) {
      return;
    }
    this.serviceCategories.update((items) =>
      [...items, label].sort((left, right) => left.localeCompare(right, 'it-IT')),
    );
  }

  removeServiceCategory(name: string): void {
    const label = name.trim();
    if (!label) {
      return;
    }
    this.serviceCategories.update((items) => items.filter((entry) => entry !== label));
  }

  addProductCategory(name: string): string | null {
    const label = name.trim();
    if (!label) {
      return null;
    }
    const existing = this.productCategories().find(
      (entry) => entry.toLowerCase() === label.toLowerCase(),
    );
    if (existing) {
      return existing;
    }
    this.productCategories.update((items) =>
      [...items, label].sort((left, right) => left.localeCompare(right, 'it-IT')),
    );
    return label;
  }

  updateCashOperator(record: CashOperatorRecord): void {
    this.cashOperators.update((items) => items.map((item) => (item.id === record.id ? record : item)));
    this.queueRemoteSync('cash-operator', record);
  }

  addEmployeeLeave(payload: Omit<EmployeeLeaveRecord, 'id'>): void {
    const record: EmployeeLeaveRecord = {
      id: `leave-${crypto.randomUUID()}`,
      ...payload,
    };

    this.employeeLeaves.update((items) => [record, ...items]);
  }

  deleteEmployeeLeave(id: string): void {
    this.employeeLeaves.update((items) => items.filter((item) => item.id !== id));
  }

  // ============================================================
  // ===== PORTALE DIPENDENTI v2 - Autenticazione e sicurezza =====
  // ============================================================

  /**
   * Calcola l'hash SHA-256 di (salt + password) e lo restituisce in base64.
   * MAI salvare password in chiaro.
   *
   * Usa crypto.subtle su contesti sicuri (HTTPS/localhost). Su HTTP (es. LAN da
   * iPhone) crypto.subtle non è disponibile: usa un fallback SHA-256 in puro JS.
   */
  private async epHashPassword(plainPassword: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(this.EP_PORTAL_PASSWORD_SALT + String(plainPassword ?? ''));
    let hashBuf: ArrayBuffer;
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
        hashBuf = await crypto.subtle.digest('SHA-256', data);
      } else {
        hashBuf = this.epSha256Fallback(data);
      }
    } catch {
      // crypto.subtle a volte lancia su contesti non sicuri
      hashBuf = this.epSha256Fallback(data);
    }
    // Converti ArrayBuffer in base64
    const bytes = new Uint8Array(hashBuf);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  /**
   * Fallback SHA-256 in puro JS (per contesti non sicuri dove crypto.subtle manca).
   * Implementazione standard FIPS 180-4.
   */
  private epSha256Fallback(data: Uint8Array): ArrayBuffer {
    const K = new Uint32Array([
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ]);
    const H = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ]);
    const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
    const len = data.length;
    const bitLen = len * 8;
    const blockCount = Math.ceil((len + 9) / 64);
    const buf = new Uint8Array(blockCount * 64);
    buf.set(data);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(buf.length - 8, Math.floor(bitLen / 0x100000000));
    dv.setUint32(buf.length - 4, bitLen >>> 0);
    const w = new Uint32Array(64);
    for (let i = 0; i < blockCount; i++) {
      for (let t = 0; t < 16; t++) w[t] = dv.getUint32(i * 64 + t * 4);
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32);
    const outDv = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) outDv.setUint32(i * 4, H[i]);
    return out.buffer;
  }

  /**
   * Imposta (o sovrascrive) username e password per l'accesso al Portale Dipendenti.
   * Richiede l'operatore esistente (non crea nuovi operatori da qui).
   *
   * Regola password:
   *  - Se plainPassword è valorizzato → salva il nuovo hash (cambia password).
   *  - Se plainPassword è vuoto:
   *      • se l'operatore ha già un hash salvato → MANTIENE la password attuale
   *        (aggiorna solo username / flag abilitazione).
   *      • se non ha hash → restituisce false (bisogna fornire una password).
   *
   * @returns true se le credenziali sono state salvate.
   */
  async setEpPortalCredentials(operatorId: string, username: string, plainPassword: string): Promise<boolean> {
    const target = this.cashOperators().find((op) => op.id === operatorId);
    if (!target) return false;
    if (!username) return false;
    const usernameClean = String(username).trim().toLowerCase();

    // Password vuota: mantieni quella esistente se presente, altrimenti fallisci.
    let hash = target.epPortalPasswordHash;
    if (plainPassword && plainPassword.trim().length > 0) {
      hash = await this.epHashPassword(plainPassword);
    } else if (!hash) {
      // Nessuna password fornita e nessuna esistente: non possiamo salvare.
      return false;
    }

    const updated: CashOperatorRecord = {
      ...target,
      epPortalEnabled: true,
      epPortalUsername: usernameClean,
      epPortalPasswordHash: hash,
      // Quando si assegnano nuove credenziali, si ripristina anche una eventuale revoca
      epPortalAccessRevokedAt: null,
    };
    this.updateCashOperator(updated);
    return true;
  }

  /**
   * REVOCA A TEMPO ZERO l'accesso di un operatore al Portale Dipendenti.
   * Imposta epPortalAccessRevokedAt = now(). I check JIT (just-in-time) su ogni render
   * e su ogni submit cacceranno fuori il tecnico immediatamente, anche se aveva una sessione attiva.
   */
  revokeEpPortalAccess(operatorId: string): void {
    const target = this.cashOperators().find((op) => op.id === operatorId);
    if (!target) return;
    const updated: CashOperatorRecord = {
      ...target,
      epPortalAccessRevokedAt: new Date().toISOString(),
    };
    this.updateCashOperator(updated);
  }

  /**
   * Ripristina l'accesso dopo una revoca. Non genera nuove credenziali (il chiamante
   * è invitato a chiamare setEpPortalCredentials per fare reset password).
   */
  restoreEpPortalAccess(operatorId: string): void {
    const target = this.cashOperators().find((op) => op.id === operatorId);
    if (!target) return;
    const updated: CashOperatorRecord = {
      ...target,
      epPortalAccessRevokedAt: null,
    };
    this.updateCashOperator(updated);
  }

  /**
   * Sincrono. Verifica che per l'operatore:
   *   - esista ancora e sia active
   *   - role === 'tecnico'
   *   - epPortalEnabled === true
   *   - epPortalAccessRevokedAt === null
   *   - hash password salvato
   *
   * Usato per il CHECK JUST-IN-TIME a tempo zero: dopo una revoca,
   * al prossimo render/submit torna false e l'utente viene cacciato.
   */
  isEpPortalSessionValid(operatorId: string): boolean {
    if (!operatorId) return false;
    const op = this.cashOperators().find((o) => o.id === operatorId);
    if (!op) return false;
    if (!op.active) return false;
    if (op.role !== 'tecnico') return false;
    if (!op.epPortalEnabled) return false;
    if (op.epPortalAccessRevokedAt) return false;
    // Modalità RPC: il client NON riceve l'hash password, quindi non lo richiediamo.
    // Verifichiamo solo che l'operatore sia quello della sessione server-side.
    if (this.epPortalRpcActive()) {
      return !!this.portalRpcOperatorId && this.portalRpcOperatorId === operatorId;
    }
    // Modalità storica: serve l'hash password presente.
    if (!op.epPortalPasswordHash) return false;
    return true;
  }

  /**
   * Verifica le credenziali al login. Se corrette, aggiorna last login e ritorna l'operatore.
   * Se NON valide (utente non trovato, password errata, ruolo non tecnico, revocato, disabilitato),
   * ritorna null.
   */
  async verifyEpPortalLogin(
    username: string,
    plainPassword: string,
  ): Promise<CashOperatorRecord | null> {
    if (!username || !plainPassword) return null;

    // Reset del blocco rate-limiting: il ramo RPC lo reimposta se il server blocca.
    this.epLoginLockSeconds.set(null);

    // Modalità RPC del portale: verifica credenziali e sessione lato server.
    if (portalRpcEnabled && this.isEpPortalContext) {
      return this.verifyEpPortalLoginRpc(String(username).trim(), String(plainPassword));
    }

    // Aspetta che il caricamento iniziale dello stato dal server LAN sia completato,
    // così le credenziali impostate dal titolare sono disponibili anche su dispositivi nuovi.
    await this.initialServerLoad;
    const usernameClean = String(username).trim().toLowerCase();
    let candidate = this.cashOperators().find(
      (op) => !!op.epPortalUsername && op.epPortalUsername.toLowerCase() === usernameClean,
    );
    // Fallback: se l'utente non è trovato in locale, ricarica lo stato dal server
    // (potrebbe essere stato creato/modificato dopo il primo caricamento).
    if (!candidate && this.isLanSyncEnabled) {
      await this.loadFromServer();
      candidate = this.cashOperators().find(
        (op) => !!op.epPortalUsername && op.epPortalUsername.toLowerCase() === usernameClean,
      );
    }
    if (!candidate) return null;
    if (!candidate.epPortalPasswordHash) return null;
    // Check prima i controlli semplici (prima di spendere tempo nell'hash)
    if (!this.isEpPortalSessionValid(candidate.id)) return null;
    const hashAttempt = await this.epHashPassword(plainPassword);
    if (hashAttempt !== candidate.epPortalPasswordHash) return null;
    // Login OK: marca ultimo login
    const updated: CashOperatorRecord = {
      ...candidate,
      epPortalLastLoginAt: new Date().toISOString(),
    };
    this.updateCashOperator(updated);
    return updated;
  }

  /**
   * Login del portale in modalità RPC: verifica le credenziali lato server
   * (`ep_portal_login`), salva il token di sessione e fa il bootstrap dei dati.
   */
  private async verifyEpPortalLoginRpc(
    username: string,
    plainPassword: string,
  ): Promise<CashOperatorRecord | null> {
    const client = this.supabase.client;
    if (!client) return null;

    const { data, error } = await client.rpc('ep_portal_login', {
      p_username: username,
      p_password: plainPassword,
    });

    const payload = (data ?? null) as {
      ok?: boolean;
      token?: string;
      expires_at?: string;
      locked?: boolean;
      retry_after_secs?: number;
      operator?: Record<string, unknown>;
    } | null;

    if (error || !payload || payload.ok !== true || !payload.token) {
      // Rate limiting lato server: memorizza i secondi di blocco per la UI.
      this.epLoginLockSeconds.set(
        payload?.locked === true && typeof payload.retry_after_secs === 'number'
          ? payload.retry_after_secs
          : null,
      );
      return null;
    }
    this.epLoginLockSeconds.set(null);

    // Salva la sessione e carica SOLO i dati dell'azienda dell'operatore.
    this.setEpPortalRpcSession(
      payload.token,
      payload.expires_at ?? '',
      (payload.operator?.['id'] as string | undefined) ?? null,
    );
    await this.loadPortalBootstrapRpc();

    // Cerca l'operatore tra quelli appena caricati, altrimenti lo costruisce dalla risposta.
    const opId = payload.operator?.['id'] as string | undefined;
    const found = opId ? this.cashOperators().find((o) => o.id === opId) : undefined;
    if (found) return found;
    return payload.operator
      ? this.mapCashOperatorRow(payload.operator as unknown as CashOperatorRow)
      : null;
  }

  // ============================================================
  // ===== PORTALE DIPENDENTI v2 - Comunicazioni Portale =====
  // ============================================================

  /** Crea una nuova comunicazione portale (bozza o inviata). */
  addPortalCommunication(
    payload: Omit<PortalCommunicationRecord, 'id' | 'createdAt' | 'readBy'> & {
      createdAt?: string;
      readBy?: PortalCommunicationRecord['readBy'];
    },
  ): PortalCommunicationRecord {
    const record: PortalCommunicationRecord = {
      id: `com-ep-${crypto.randomUUID()}`,
      createdAt: payload.createdAt ?? new Date().toISOString(),
      readBy: payload.readBy ?? [],
      lines: payload.lines ?? [],
      status: payload.status ?? 'bozza',
      priority: payload.priority ?? 'media',
      targetTechnicianIds: payload.targetTechnicianIds ?? [],
      linkedQuoteId: payload.linkedQuoteId ?? null,
      linkedAppointmentId: payload.linkedAppointmentId ?? null,
      title: payload.title,
      body: payload.body ?? '',
      createdBy: payload.createdBy ?? 'Sistema',
    };
    this.portalCommunications.update((items) => [record, ...items]);
    this.queueRemoteSync('portal-communication', record);
    return record;
  }

  /** Aggiorna una comunicazione esistente. */
  updatePortalCommunication(record: PortalCommunicationRecord): void {
    this.portalCommunications.update((items) =>
      items.map((item) => (item.id === record.id ? record : item)),
    );
    this.queueRemoteSync('portal-communication', record);
  }

  /**
   * Marca la comunicazione come "letta" dal tecnico specificato.
   * Se lo stato è 'inviata', lo promuove a 'letta'.
   */
  markPortalCommunicationRead(commId: string, operatorId: string): void {
    if (!commId || !operatorId) return;
    this.portalCommunications.update((items) =>
      items.map((item) => {
        if (item.id !== commId) return item;
        const already = item.readBy.find((r) => r.operatorId === operatorId);
        const readBy = already
          ? item.readBy
          : [...item.readBy, { operatorId, at: new Date().toISOString() }];
        const status: PortalCommunicationRecord['status'] =
          item.status === 'inviata' ? 'letta' : item.status;
        return { ...item, readBy, status };
      }),
    );
  }

  /**
   * DATA QUALUNQUE COMUNICAZIONE + RIGA:
   *  - verifica JIT revoca sessione tecnico
   *  - chiama consumeInventoryFifoByItemId (FIFO scarico)
   *  - marca loadedQuantity / loadedBy / loadedAt / warehouseMovementId
   *  - promuove stato comunicazione (se tutte le righe con inventoryItemId sono caricate → 'materiale-caricato')
   * @returns Quantità effettivamente scaricata (0 se qualcosa è fallito).
   */
  loadPortalCommunicationLine(params: {
    commId: string;
    lineId: string;
    operatorId: string;
    operatorName: string;
  }): number {
    const { commId, lineId, operatorId, operatorName } = params;
    if (!commId || !lineId || !operatorId) return 0;
    // 1) Check JIT revoca (tempo zero)
    if (!this.isEpPortalSessionValid(operatorId)) return 0;
    let loadedQty = 0;
    let lastMovementId: string | null = null;

    this.portalCommunications.update((items) =>
      items.map((comm) => {
        if (comm.id !== commId) return comm;
        const line = comm.lines.find((l) => l.id === lineId);
        if (!line) return comm;
        if (!line.inventoryItemId) return comm; // riga non scaricabile
        if (line.loadedQuantity >= Math.max(1, line.requiredQuantity)) return comm; // già caricata
        const item = this.inventoryItems().find((it) => it.id === line.inventoryItemId);
        if (!item) return comm;
        // 2) Scarico FIFO
        const qty = line.requiredQuantity;
        loadedQty = this.consumeInventoryFifoByItemId({
          inventoryItemId: line.inventoryItemId,
          quantity: qty,
          reason: `Prelievo servizio portale - ${comm.id}${comm.linkedQuoteId ? ` - ${comm.linkedQuoteId}` : ''}`,
          documentNumber: `PORTALE-${comm.id.slice(0, 10)}`,
          operator: operatorName ?? 'Portale Dipendenti',
          sourceModule: 'magazzino',
        });
        if (!loadedQty) return comm;
        // 3) Prendi ID ultimo movimento (inserito in testa da consumeInventoryFifoByItemId)
        const lastMov = this.warehouseMovements()[0];
        if (lastMov && lastMov.inventoryItemId === line.inventoryItemId) {
          lastMovementId = lastMov.id;
        }
        // 4) Aggiorna riga
        const lines = comm.lines.map((l) =>
          l.id === lineId
            ? {
              ...l,
              loadedQuantity: loadedQty,
              loadedByOperatorId: operatorId,
              loadedAt: new Date().toISOString(),
              warehouseMovementId: lastMovementId,
            }
            : l,
        );
        // 5) Promuovi stato se tutte le righe "caricabili" sono caricate
        const loadableLines = lines.filter((l) => !!l.inventoryItemId && l.requiredQuantity > 0);
        const allLoaded =
          loadableLines.length > 0 &&
          loadableLines.every((l) => l.loadedQuantity >= Math.max(1, l.requiredQuantity));
        const status: PortalCommunicationRecord['status'] =
          allLoaded ? 'materiale-caricato' : comm.status === 'bozza' ? 'letta' : comm.status;
        return { ...comm, lines, status };
      }),
    );
    return loadedQty;
  }

  upsertEmployeeAttendanceRecord(payload: Omit<EmployeeAttendanceRecord, 'id'>): void {
    this.employeeAttendanceRecords.update((items) => {
      const existing = items.find((item) => item.employeeId === payload.employeeId && item.date === payload.date);
      if (existing) {
        return items.map((item) =>
          item.id === existing.id
            ? {
              ...existing,
              ...payload,
            }
            : item,
        );
      }

      return [
        {
          id: `attendance-${crypto.randomUUID()}`,
          ...payload,
        },
        ...items,
      ];
    });
  }

  upsertEmployeeAttendanceRecords(payloads: Omit<EmployeeAttendanceRecord, 'id'>[]): void {
    if (!payloads.length) {
      return;
    }

    this.employeeAttendanceRecords.update((items) => {
      let nextItems = [...items];

      for (const payload of payloads) {
        const existing = nextItems.find(
          (item) => item.employeeId === payload.employeeId && item.date === payload.date,
        );

        if (existing) {
          nextItems = nextItems.map((item) =>
            item.id === existing.id
              ? {
                ...existing,
                ...payload,
              }
              : item,
          );
          continue;
        }

        nextItems = [
          {
            id: `attendance-${crypto.randomUUID()}`,
            ...payload,
          },
          ...nextItems,
        ];
      }

      return nextItems;
    });
  }

  deleteEmployeeAttendanceRecord(employeeId: string, date: string): void {
    this.employeeAttendanceRecords.update((items) =>
      items.filter((item) => !(item.employeeId === employeeId && item.date === date)),
    );
  }

  // ✅ Fix REV-001 (Hard constraint): soft delete invece hard delete.
  //    Mantieni record con active=false per audit trail e riferimenti storici
  //    (transazioni cassa, ferie, presenze non diventano dangling refs).
  deleteCashOperator(id: string): void {
    this.cashOperators.update((items) =>
      items.map((item) => (item.id === id ? { ...item, active: false } : item)),
    );
  }

  closeCashShift(label: string): void {
    const paidTransactions = this.cashTransactions().filter((transaction) => transaction.status === 'pagato');
    const suspendedTransactions = this.cashTransactions().filter(
      (transaction) => transaction.status === 'sospeso',
    );
    const fiscal = this.cashFiscalSettings();
    const receiptNumbers = paidTransactions
      .filter((transaction) => transaction.receiptNumber !== null)
      .map((transaction) => transaction.receiptNumber!)
      .sort((left, right) => left - right);
    const invoiceNumbers = paidTransactions
      .filter((transaction) => transaction.invoiceNumber !== null)
      .map((transaction) => transaction.invoiceNumber!)
      .sort((left, right) => left - right);

    const shift: CashShiftRecord = {
      id: `shift-${crypto.randomUUID()}`,
      label,
      openedAt: new Date(Date.now() - 1000 * 60 * 60 * 8).toISOString(),
      closedAt: new Date().toISOString(),
      closureNumber: fiscal.nextClosureNumber,
      transactionsCount: this.cashTransactions().length,
      paidTotal: paidTransactions.reduce((sum, transaction) => sum + transaction.total, 0),
      suspendedTotal: suspendedTransactions.reduce((sum, transaction) => sum + transaction.total, 0),
      receiptNumbers,
      invoiceNumbers,
      byMethod: {
        contanti: paidTransactions
          .filter((transaction) => transaction.paymentMethod === 'contanti')
          .reduce((sum, transaction) => sum + transaction.total, 0),
        pos: paidTransactions
          .filter((transaction) => transaction.paymentMethod === 'pos')
          .reduce((sum, transaction) => sum + transaction.total, 0),
        bonifico: paidTransactions
          .filter((transaction) => transaction.paymentMethod === 'bonifico')
          .reduce((sum, transaction) => sum + transaction.total, 0),
        misto: paidTransactions
          .filter((transaction) => transaction.paymentMethod === 'misto')
          .reduce((sum, transaction) => sum + transaction.total, 0),
      },
    };

    this.cashFiscalSettings.update((settings) => ({
      ...settings,
      nextClosureNumber: settings.nextClosureNumber + 1,
    }));
    this.cashShifts.update((items) => [shift, ...items]);
    this.queueRemoteSync('cash-shift', shift);
  }

  updateCashFiscalSettings(settings: Partial<CashFiscalSettings>): void {
    this.cashFiscalSettings.update((current) => ({ ...current, ...settings }));
  }

  updateCompanyProfile(settings: Partial<CompanyProfileRecord>): void {
    this.companyProfile.update((current) => ({ ...current, ...settings }));
  }

  deleteServiceTicket(id: string): void {
    this.serviceTickets.update((items) => items.filter((item) => item.id !== id));
    this.queueRemoteDelete('ticket', id);
  }

  advanceQuote(id: string): void {
    let updatedQuote: QuoteRecord | null = null;

    this.quotes.update((items) =>
      items.map((item) => {
        if (item.id !== id) {
          return item;
        }

        if (item.stage === 'bozza') {
          updatedQuote = { ...item, stage: 'trattativa' };
          return updatedQuote;
        }

        if (item.stage === 'trattativa') {
          updatedQuote = { ...item, stage: 'ordine' };
          return updatedQuote;
        }

        return item;
      }),
    );

    if (updatedQuote) {
      this.queueRemoteSync('quote', updatedQuote);
    }
  }

  completeAppointment(id: string): void {
    let updatedAppointment: AppointmentRecord | null = null;

    this.appointments.update((items) =>
      items.map((item) => {
        if (item.id !== id) {
          return item;
        }

        updatedAppointment = { ...item, status: 'chiuso' };
        return updatedAppointment;
      }),
    );

    if (updatedAppointment) {
      this.queueRemoteSync('appointment', updatedAppointment);
    }
  }

  progressServiceTicket(id: string): void {
    let updatedTicket: ServiceTicketRecord | null = null;

    this.serviceTickets.update((items) =>
      items.map((item) => {
        if (item.id !== id) {
          return item;
        }

        if (item.status === 'aperto') {
          updatedTicket = { ...item, status: 'pianificato', updatedAt: new Date().toISOString() };
          return updatedTicket;
        }

        if (item.status === 'pianificato') {
          updatedTicket = { ...item, status: 'in-lavorazione', updatedAt: new Date().toISOString() };
          return updatedTicket;
        }

        if (item.status === 'in-lavorazione') {
          updatedTicket = { ...item, status: 'chiuso', updatedAt: new Date().toISOString() };
          return updatedTicket;
        }

        return item;
      }),
    );

    if (updatedTicket) {
      this.queueRemoteSync('ticket', updatedTicket);
    }
  }

  createServiceTicketFromQuote(quoteId: string): void {
    const quote = this.quotes().find((item) => item.id === quoteId);

    if (!quote) {
      return;
    }

    this.addServiceTicket({
      title: `Ticket ${quote.projectType}`,
      customerName: quote.customerName,
      insertedAt: new Date().toISOString().slice(0, 10),
      serviceType: 'installazione',
      locationType: 'domicilio',
      priority: quote.stage === 'ordine' || quote.stage === 'confermato' ? 'alta' : 'media',
      status: quote.stage === 'ordine' || quote.stage === 'confermato' ? 'pianificato' : 'aperto',
      technician: 'Da assegnare',
      linkedQuoteId: quote.id,
      linkedAppointmentId: null,
      materialSummary: '',
      materialCost: 0,
      workSummary: '',
      notes: '',
      resolutionStatus: 'da-verificare',
      closedAt: null,
      materialLines: [],
    });
  }

  scheduleAppointmentFromTicket(ticketId: string): void {
    const ticket = this.serviceTickets().find((item) => item.id === ticketId);

    if (!ticket) {
      return;
    }

    const appointmentId = `app-${crypto.randomUUID()}`;
    const appointment: AppointmentRecord = {
      id: appointmentId,
      title: ticket.title,
      customerName: ticket.customerName,
      appointmentType: 'installazione',
      locationType: ticket.locationType,
      scheduledAt: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
      durationMinutes: 120,
      technician: ticket.technician,
      linkedQuoteId: ticket.linkedQuoteId,
      status: 'programmato',
    };

    this.appointments.update((items) => [appointment, ...items]);
    this.queueRemoteSync('appointment', appointment);

    const updatedTicket: ServiceTicketRecord = {
      ...ticket,
      linkedAppointmentId: appointmentId,
      status: ticket.status === 'aperto' ? 'pianificato' : ticket.status,
      updatedAt: new Date().toISOString(),
    };

    this.serviceTickets.update((items) => items.map((item) => (item.id === ticket.id ? updatedTicket : item)));
    this.queueRemoteSync('ticket', updatedTicket);
  }

  closeServiceTicket(id: string): void {
    let updatedTicket: ServiceTicketRecord | null = null;

    this.serviceTickets.update((items) =>
      items.map((item) => {
        if (item.id !== id) {
          return item;
        }

        updatedTicket = {
          ...item,
          status: 'chiuso',
          closedAt: item.closedAt ?? new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          resolutionStatus:
            item.resolutionStatus === 'da-verificare' ? 'risolto' : item.resolutionStatus,
        };
        return updatedTicket;
      }),
    );

    if (updatedTicket) {
      this.queueRemoteSync('ticket', updatedTicket);
    }
  }

  assignInventoryToTicket(ticketId: string, inventoryItemId: string, quantity: number): void {
    if (quantity <= 0) {
      return;
    }

    const inventoryItem = this.inventoryItems().find((item) => item.id === inventoryItemId);
    const ticket = this.serviceTickets().find((item) => item.id === ticketId);

    if (!inventoryItem || !ticket || inventoryItem.stock < quantity) {
      return;
    }
    const consumedQuantity = this.consumeInventoryFifoByItemId({
      inventoryItemId,
      quantity,
      reason: `Materiale ticket ${ticket.title}`,
      documentNumber: ticket.id,
      operator: ticket.technician || 'Tecnico',
      sourceModule: 'tecnico',
    });

    if (!consumedQuantity) {
      return;
    }

    const existingLine =
      ticket.materialLines.find((line) => line.inventoryItemId === inventoryItem.id) ?? null;

    const updatedLine: ServiceTicketMaterialLine = existingLine
      ? {
        ...existingLine,
        quantity: existingLine.quantity + consumedQuantity,
        totalCost: (existingLine.quantity + consumedQuantity) * existingLine.unitCost,
      }
      : {
        inventoryItemId: inventoryItem.id,
        itemName: inventoryItem.name,
        quantity: consumedQuantity,
        unitCost: inventoryItem.unitCost,
        totalCost: consumedQuantity * inventoryItem.unitCost,
      };

    const otherLines = ticket.materialLines.filter((line) => line.inventoryItemId !== inventoryItem.id);
    const materialLines = [...otherLines, updatedLine];
    const materialCost = materialLines.reduce((total, line) => total + line.totalCost, 0);

    const updatedTicket: ServiceTicketRecord = {
      ...ticket,
      materialLines,
      materialSummary: materialLines.map((line) => `${line.itemName} x${line.quantity}`).join(', '),
      materialCost,
      updatedAt: new Date().toISOString(),
    };

    this.serviceTickets.update((items) => items.map((item) => (item.id === updatedTicket.id ? updatedTicket : item)));
    this.queueRemoteSync('ticket', updatedTicket);
  }

  completeCashTransaction(payload: {
    clientId?: string | null;
    customerName: string;
    documentType: CashTransactionRecord['documentType'];
    paymentMethod: CashTransactionRecord['paymentMethod'];
    electronicMethod: CashTransactionRecord['electronicMethod'];
    status: CashTransactionRecord['status'];
    notes: string;
    receivedAmount: number;
    discountAmount: number;
    discountNote: string;
    linkedQuoteId: string | null;
    paymentSplit: CashPaymentSplit | null;
    lines: CashTransactionLine[];
  }): CashTransactionRecord {
    const linesTotal = payload.lines.reduce((sum, line) => sum + line.total, 0);
    const total = Math.max(linesTotal - (payload.discountAmount || 0), 0);
    const matchedClient =
      this.clients().find(
        (client) => client.id === payload.clientId || client.name === payload.customerName.trim(),
      ) ?? null;
    // ✅ Fix ISS-03: lettura + incremento del numero documento atomico
    // all'interno di un singolo .update() invece di leggere fiscal.*
    // esternamente (2 step non atomici → race condition con doppio
    // salvataggio simultaneo che assegna lo stesso numero a 2 documenti).
    const fiscal = this.cashFiscalSettings();
    const isInvoice = payload.documentType === 'fattura';
    let docNumber = isInvoice ? fiscal.nextInvoiceNumber : fiscal.nextReceiptNumber;
    this.cashFiscalSettings.update((settings) => {
      const currentNumber = isInvoice ? settings.nextInvoiceNumber : settings.nextReceiptNumber;
      docNumber = currentNumber;
      return {
        ...settings,
        ...(isInvoice
          ? { nextInvoiceNumber: settings.nextInvoiceNumber + 1 }
          : { nextReceiptNumber: settings.nextReceiptNumber + 1 }),
      };
    });
    const resolvedElectronicMethod = this.resolveElectronicMethod(
      payload.paymentMethod,
      payload.paymentSplit,
      payload.electronicMethod,
    );
    const electronicAmount =
      payload.paymentMethod === 'pos'
        ? total
        : payload.paymentMethod === 'misto'
          ? payload.paymentSplit?.elettronico ?? 0
          : 0;
    const electronicFeePercent =
      resolvedElectronicMethod === 'bancomat'
        ? fiscal.posDebitFeePercent
        : resolvedElectronicMethod === 'carta'
          ? fiscal.posCreditFeePercent
          : 0;
    const electronicFeeAmount =
      resolvedElectronicMethod && electronicFeePercent > 0
        ? Math.round((electronicAmount * electronicFeePercent) / 100 * 100) / 100
        : 0;
    const record: CashTransactionRecord = {
      id: `cash-tx-${crypto.randomUUID()}`,
      reference: `CAS-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${crypto.randomUUID().slice(0, 8)}`,
      clientId: matchedClient?.id ?? null,
      createdAt: new Date().toISOString(),
      customerName: payload.customerName || 'Banco',
      documentType: payload.documentType,
      paymentMethod: payload.paymentMethod,
      electronicMethod: resolvedElectronicMethod,
      electronicFeePercent,
      electronicFeeAmount,
      status: payload.status,
      notes: payload.notes,
      receivedAmount: payload.receivedAmount,
      total,
      changeAmount: this.resolveCashChangeAmount(
        payload.paymentMethod,
        payload.receivedAmount,
        total,
        payload.paymentSplit,
      ),
      discountAmount: payload.discountAmount || 0,
      discountNote: payload.discountNote || '',
      receiptNumber: isInvoice ? null : docNumber,
      invoiceNumber: isInvoice ? docNumber : null,
      linkedQuoteId: payload.linkedQuoteId || null,
      paymentSplit: payload.paymentSplit,
      settledAt: payload.status === 'pagato' ? new Date().toISOString() : null,
      lines: payload.lines,
    };

    const stockDeductions = new Map<string, number>();

    for (const line of payload.lines) {
      const product = this.cashProducts().find((item) => item.id === line.productId);

      if (product?.linkedInventoryItemId) {
        stockDeductions.set(
          product.linkedInventoryItemId,
          (stockDeductions.get(product.linkedInventoryItemId) ?? 0) + line.quantity,
        );
      }
    }

    if (stockDeductions.size) {
      stockDeductions.forEach((quantity, inventoryItemId) => {
        this.consumeInventoryFifoByItemId({
          inventoryItemId,
          quantity,
          reason: `Scarico vendita ${record.reference}`,
          documentNumber: record.reference,
          operator: 'Cassa',
          sourceModule: 'cassa',
        });
      });
    }

    if (matchedClient && payload.status === 'pagato') {
      let updatedClient: ClientRecord | null = null;

      this.clients.update((items) =>
        items.map((client) => {
          if (client.id !== matchedClient.id) {
            return client;
          }

          updatedClient = { ...client, lastContact: new Date().toISOString().slice(0, 10) };
          return updatedClient;
        }),
      );

      if (updatedClient) {
        this.queueRemoteSync('client', updatedClient);
      }
    }

    this.cashTransactions.update((items) => [record, ...items]);
    this.queueRemoteSync('cash-transaction', record);
    return record;
  }

  settleCashTransaction(
    transactionId: string,
    payload: {
      paymentMethod: CashTransactionRecord['paymentMethod'];
      electronicMethod: CashTransactionRecord['electronicMethod'];
      receivedAmount: number;
      notes: string;
      paymentSplit: CashPaymentSplit | null;
    },
  ): CashTransactionRecord | null {
    const transaction = this.cashTransactions().find((item) => item.id === transactionId);
    if (!transaction) {
      return null;
    }

    const settledAt = new Date().toISOString();
    const fiscal = this.cashFiscalSettings();
    const resolvedElectronicMethod = this.resolveElectronicMethod(
      payload.paymentMethod,
      payload.paymentSplit,
      payload.electronicMethod,
    );
    const electronicAmount =
      payload.paymentMethod === 'pos'
        ? transaction.total
        : payload.paymentMethod === 'misto'
          ? payload.paymentSplit?.elettronico ?? 0
          : 0;
    const electronicFeePercent =
      resolvedElectronicMethod === 'bancomat'
        ? fiscal.posDebitFeePercent
        : resolvedElectronicMethod === 'carta'
          ? fiscal.posCreditFeePercent
          : 0;
    const electronicFeeAmount =
      resolvedElectronicMethod && electronicFeePercent > 0
        ? Math.round((electronicAmount * electronicFeePercent) / 100 * 100) / 100
        : 0;
    const updated: CashTransactionRecord = {
      ...transaction,
      paymentMethod: payload.paymentMethod,
      electronicMethod: resolvedElectronicMethod,
      electronicFeePercent,
      electronicFeeAmount,
      status: 'pagato',
      notes: payload.notes.trim() || transaction.notes,
      receivedAmount: payload.receivedAmount,
      changeAmount: this.resolveCashChangeAmount(
        payload.paymentMethod,
        payload.receivedAmount,
        transaction.total,
        payload.paymentSplit,
      ),
      paymentSplit: payload.paymentSplit,
      settledAt,
    };

    this.updateCashTransaction(updated);

    if (updated.clientId) {
      const matchedClient = this.clients().find((client) => client.id === updated.clientId) ?? null;
      if (matchedClient) {
        const refreshedClient = {
          ...matchedClient,
          lastContact: settledAt.slice(0, 10),
        };
        this.updateClient(refreshedClient);
      }
    }

    return updated;
  }

  annulCashTransaction(transactionId: string): CashTransactionRecord | null {
    const transaction = this.cashTransactions().find((item) => item.id === transactionId);
    if (!transaction || transaction.status === 'annullato') {
      return transaction ?? null;
    }

    const productMap = new Map(this.cashProducts().map((item) => [item.id, item]));
    const inventoryRestores = new Map<string, number>();

    for (const line of transaction.lines) {
      const product = productMap.get(line.productId);
      const inventoryItemId = product?.linkedInventoryItemId;
      if (!inventoryItemId) {
        continue;
      }

      inventoryRestores.set(
        inventoryItemId,
        (inventoryRestores.get(inventoryItemId) ?? 0) + line.quantity,
      );
    }

    inventoryRestores.forEach((quantity, inventoryItemId) => {
      const item = this.inventoryItems().find((entry) => entry.id === inventoryItemId);
      if (!item) {
        return;
      }

      this.adjustInventoryQuantity({
        inventoryItemId,
        actualQuantity: item.stock + quantity,
        reason: `Annullamento documento ${transaction.reference}`,
        operator: 'Cassa',
      });
    });

    const annullamentoTag = `Documento annullato il ${new Date().toISOString().slice(0, 10)}`;
    const updated: CashTransactionRecord = {
      ...transaction,
      status: 'annullato',
      settledAt: null,
      notes: transaction.notes.includes(annullamentoTag)
        ? transaction.notes
        : [transaction.notes.trim(), annullamentoTag].filter(Boolean).join(' · '),
    };

    this.updateCashTransaction(updated);
    return updated;
  }

  searchRecords(query: string): GlobalSearchResult[] {
    const normalizedQuery = this.normalizeSearchValue(query);

    if (!normalizedQuery) {
      return [];
    }

    return this.searchableRecordIndex()
      .filter((item) => item.searchIndex.includes(normalizedQuery))
      .map(({ searchIndex: _searchIndex, ...record }) => record)
      .slice(0, 8);
  }

  private snapshot(): AudiomaxState {
    return {
      clients: this.clients(),
      quotes: this.quotes(),
      appointments: this.appointments(),
      inventoryItems: this.inventoryItems(),
      warehouseLots: this.warehouseLots(),
      warehouseMovements: this.warehouseMovements(),
      warehousePositions: this.warehousePositions(),
      warehousePurchases: this.warehousePurchases(),
      warehouseAdjustments: this.warehouseAdjustments(),
      warehouseAuditLog: this.warehouseAuditLog(),
      serviceCategories: this.serviceCategories(),
      companyProfile: this.companyProfile(),
      expenseCategories: this.expenseCategories(),
      expenseSuppliers: this.expenseSuppliers(),
      expensePaymentMethods: this.expensePaymentMethods(),
      // ⭐ Provider pagamento integrati (salvataggio persistente)
      paymentProviders: this.paymentProviders(),
      expenseRecords: this.expenseRecords(),
      expenseInstallments: this.expenseInstallments(),
      expenseNotifications: this.expenseNotifications(),
      expenseAuditLog: this.expenseAuditLog(),
      cashOperators: this.cashOperators(),
      employeeLeaves: this.employeeLeaves(),
      employeeAttendanceRecords: this.employeeAttendanceRecords(),
      cashProducts: this.cashProducts(),
      cashTransactions: this.cashTransactions(),
      cashShifts: this.cashShifts(),
      cashFiscalSettings: this.cashFiscalSettings(),
      serviceTickets: this.serviceTickets(),
      // ===== Portale Dipendenti v1 =====
      warehouseDdts: this.warehouseDdts(),
      pendingServices: this.pendingServices(),
      warehouseOrders: this.warehouseOrders(),
      // ===== Portale Dipendenti v2 =====
      portalCommunications: this.portalCommunications(),
      // ===== Impostazioni Portale Dipendenti =====
      portalSettings: this.portalSettings(),
      // ===== NUOVI Task 1: negozio chiusure =====
      storeClosingDaysWeekly: this.storeClosingDaysWeekly(),
      storeExtraOpeningDates: this.storeExtraOpeningDates(),
      storeBulkClosures: this.storeBulkClosures(),
      storeOpeningHours: this.storeOpeningHours(),
    };
  }

  private loadLocalState(): void {
    const rawState = this.storage.getItem(this.storageKey);

    if (!rawState) {
      return;
    }

    this.applyRawState(rawState);
  }

  /**
   * Applica uno stato serializzato (JSON) ai signal del servizio.
   * Usato sia per il caricamento da localStorage che per la sincronizzazione LAN.
   */
  private applyRawState(rawState: string): void {
    try {
      const parsedState = JSON.parse(rawState) as Partial<AudiomaxState>;
      this.restoreCollectionState(this.clients, parsedState.clients);
      this.restoreCollectionState(this.quotes, parsedState.quotes);
      this.restoreCollectionState(this.appointments, parsedState.appointments);
      this.restoreCollectionState(this.inventoryItems, parsedState.inventoryItems);
      this.restoreCollectionState(this.serviceCategories, parsedState.serviceCategories);
      this.restoreValueState(this.companyProfile, parsedState.companyProfile);
      this.companyProfile.update((current) => ({ ...this.bootState.companyProfile, ...current }));
      this.restoreCollectionState(this.warehouseLots, parsedState.warehouseLots);
      this.restoreCollectionState(this.warehouseMovements, parsedState.warehouseMovements);
      this.restoreCollectionState(this.warehousePositions, parsedState.warehousePositions);
      this.restoreCollectionState(this.warehousePurchases, parsedState.warehousePurchases);
      this.restoreCollectionState(this.warehouseAdjustments, parsedState.warehouseAdjustments);
      this.restoreCollectionState(this.warehouseAuditLog, parsedState.warehouseAuditLog);
      this.restoreCollectionState(this.expenseCategories, parsedState.expenseCategories);
      this.restoreCollectionState(this.expenseSuppliers, parsedState.expenseSuppliers);
      this.restoreCollectionState(this.expensePaymentMethods, parsedState.expensePaymentMethods);
      // ⭐ Provider pagamento integrati (retrocompatibile: seed di default se assenti)
      if (parsedState.paymentProviders && Array.isArray(parsedState.paymentProviders)) {
        this.restoreCollectionState(this.paymentProviders, parsedState.paymentProviders);
      }
      this.restoreCollectionState(this.expenseRecords, parsedState.expenseRecords);
      this.restoreCollectionState(this.expenseInstallments, parsedState.expenseInstallments);
      this.restoreCollectionState(this.expenseNotifications, parsedState.expenseNotifications);
      this.restoreCollectionState(this.expenseAuditLog, parsedState.expenseAuditLog);
      // ===== Merge cashOperators: preserva i campi epPortal* (credenziali/revoche) locali =====
      // Non sovrascriviamo ciecamente gli operatori locali con quelli remoti: se il locale
      // ha credenziali attive o una revoca e il remoto no, teniamo i campi epPortal del locale.
      // Questo evita che un dispositivo con stato seed (senza credenziali) sovrascriva
      // le credenziali impostate dal titolare sul PC.
      this.mergeCashOperatorsFromRemote(parsedState.cashOperators);
      this.restoreCollectionState(this.employeeLeaves, parsedState.employeeLeaves);
      this.restoreCollectionState(this.employeeAttendanceRecords, parsedState.employeeAttendanceRecords);
      this.cashOperators.update((items) =>
        items.map((operator: any) => ({
          ...operator,
          employmentType: operator.employmentType ?? 'dipendente',
          jobTitle: operator.jobTitle ?? operator.role,
          contractHoursWeekly: operator.contractHoursWeekly ?? (operator.employmentType === 'titolare' ? 0 : 40),
          shiftPatterns:
            operator.shiftPatterns ?? [operator.weeklyShifts ?? { lun: '', mar: '', mer: '', gio: '', ven: '', sab: '', dom: '' }],
          shiftCycleStartDate: operator.shiftCycleStartDate ?? '2025-01-01',
        })),
      );
      this.restoreCollectionState(this.cashProducts, parsedState.cashProducts);
      this.restoreCollectionState(this.cashTransactions, parsedState.cashTransactions);
      this.restoreCollectionState(this.cashShifts, parsedState.cashShifts);
      this.restoreValueState(this.cashFiscalSettings, parsedState.cashFiscalSettings);
      this.cashFiscalSettings.update((current) => ({ ...this.bootState.cashFiscalSettings, ...current }));
      this.restoreCollectionState(this.serviceTickets, parsedState.serviceTickets);
      // ===== Portale Dipendenti v1 =====
      this.restoreCollectionState(this.warehouseDdts, parsedState.warehouseDdts);
      this.restoreCollectionState(this.pendingServices, parsedState.pendingServices);
      // Retrocompatibilità: garantisce i nuovi campi di assegnazione operatore di cassa
      this.pendingServices.update((items) =>
        items.map((item) => ({
          ...item,
          targetCashOperatorId: item.targetCashOperatorId ?? null,
          targetCashOperatorName: item.targetCashOperatorName ?? null,
        })),
      );
      this.restoreCollectionState(this.warehouseOrders, parsedState.warehouseOrders);
      // ===== Portale Dipendenti v2: comunicazioni gestionale → tecnici =====
      // Senza questo ripristino le comunicazioni inviate dal titolare non arrivano mai
      // al portale del dipendente: restano solo in memoria fino al primo reload.
      this.restoreCollectionState(this.portalCommunications, parsedState.portalCommunications);
      // ===== Impostazioni Portale Dipendenti (con fallback ai default per retrocompatibilità) =====
      this.restoreValueState(this.portalSettings, parsedState.portalSettings);
      this.portalSettings.update((current) => ({
        ...this.bootState.portalSettings,
        ...(current ?? ({} as PortalSettings)),
      }));
      // ===== NUOVI Task 1: ripristina impostazioni negozio + fallback defaults per retrocompatibilità =====
      this.restoreCollectionState(this.storeExtraOpeningDates, parsedState.storeExtraOpeningDates);
      this.restoreCollectionState(this.storeBulkClosures, parsedState.storeBulkClosures);
      this.restoreValueState(this.storeClosingDaysWeekly, parsedState.storeClosingDaysWeekly);
      this.storeClosingDaysWeekly.update((current) => ({ ...this.bootState.storeClosingDaysWeekly, ...(current ?? ({} as any)) }));
      // Orari di apertura/chiusura: merge con i default per coprire gli stati salvati
      // prima dell'introduzione del campo (o con giorni/fasce mancanti).
      this.restoreValueState(this.storeOpeningHours, parsedState.storeOpeningHours);
      this.storeOpeningHours.update((current) => AudiomaxDataService.mergeStoreOpeningHours(this.bootState.storeOpeningHours, current));
      this.migrateLegacyWarehouseCablingState();
      this.lastPersistedState = rawState;
    } catch {
      this.storage.removeItem(this.storageKey);
    }
  }

  /**
   * Indica se la sincronizzazione LAN è abilitata.
   * È attiva solo in sviluppo su localhost o su indirizzi di rete locale,
   * dove il server Vite espone l'endpoint /api/state.
   * In produzione (Vercel) questo flag è falso e vengono usati solo i dati locali.
   */
  private get isLanSyncEnabled(): boolean {
    // Lo stato LAN è unico e condiviso tra i dispositivi: se un'azienda cliente
    // lo usasse riceverebbe i dati dell'ambiente principale. Resta quindi attivo
    // solo per il super admin e per il portale dipendente (accesso senza sessione).
    if (this.isClientTenant) {
      return false;
    }
    const host = location.hostname;
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
    );
  }

  /**
   * Header per il server LAN.
   * Aggiunge il token condiviso SOLO se configurato (`lanToken`): quando è vuoto
   * l'oggetto è vuoto e le richieste restano identiche a prima.
   */
  private lanHeaders(): Record<string, string> {
    return lanSyncToken ? { 'x-audiomax-token': lanSyncToken } : {};
  }

  /**
   * Carica lo stato condiviso dal server LAN (endpoint /api/state).
   * Se il server non risponde o non ha dati, lascia invariato lo stato locale.
   * Questo permette al dipendente di vedere le credenziali create dal titolare sul PC.
   */
  private async loadFromServer(): Promise<void> {
    if (!this.isLanSyncEnabled) return;
    try {
      const res = await fetch('/api/state', { cache: 'no-store', headers: this.lanHeaders() });
      if (!res.ok) return;
      const rawState = await res.text();
      if (!rawState || rawState === '{}') return;
      this.applyRawState(rawState);
    } catch {
      // Server non disponibile: uso i dati locali
    }
  }

  /**
   * Invia lo stato corrente al server LAN per condividerlo con altri dispositivi.
   * Chiamato automaticamente dopo la persistenza locale.
   *
   * Evita richieste concorrenti: se una push è già in corso, salva l'ultimo stato
   * in attesa e lo invia subito dopo il completamento della push corrente.
   * NON usa AbortController perché l'abort di una fetch genera log `net::ERR_ABORTED`
   * in console a livello di rete (non sopprimibili con try/catch).
   */
  private async pushToServer(serializedState: string): Promise<void> {
    if (!this.isLanSyncEnabled) return;

    // Se una push è già in corso, tieni da parte l'ultimo stato (sovrascrive il precedente)
    // e invialo appena la push corrente termina.
    if (this.isPushing) {
      this.pendingPushState = serializedState;
      return;
    }

    this.isPushing = true;

    try {
      await fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.lanHeaders() },
        body: serializedState,
      });
    } catch {
      // Ignoro errori di rete (server non disponibile): i dati restano salvati in locale
    } finally {
      this.isPushing = false;
      // Se c'è uno stato in attesa più recente, lo invio subito
      if (this.pendingPushState) {
        const nextState = this.pendingPushState;
        this.pendingPushState = null;
        void this.pushToServer(nextState);
      }
    }
  }

  private serializeSnapshot(): string {
    return JSON.stringify(this.snapshot());
  }

  private scheduleLocalPersist(): void {
    if (this.localPersistTimer !== null) {
      clearTimeout(this.localPersistTimer);
    }

    this.localPersistTimer = setTimeout(() => {
      this.localPersistTimer = null;

      // Serializzazione "lazy": eseguita una sola volta per finestra di debounce,
      // non a ogni singolo cambiamento di signal (ottimizzazione CPU).
      const serializedState = this.serializeSnapshot();
      if (serializedState === this.lastPersistedState) {
        return;
      }

      const didPersist = this.storage.setItem(this.storageKey, serializedState);
      if (didPersist) {
        this.lastPersistedState = serializedState;
      }

      // Sincronizza a DIFF le collezioni "estese" (magazzino di dettaglio, spese,
      // HR, provider): nessun enqueue nei punti di modifica, solo i delta.
      this.runExtendedRemoteSync();

      // Sincronizza lo stato con il server LAN per condividerlo con altri dispositivi.
      // ⚠️ Non pushare finché non abbiamo caricato lo stato dal server, altrimenti
      //    sovrascriveremmo i dati condivisi (es. credenziali portale) con lo stato locale vuoto.
      if (this.serverStateReady()) {
        void this.pushToServer(serializedState);
      }
    }, this.localPersistDelayMs);
  }

  private restoreCollectionState<T>(target: { set(value: T[]): void }, value: T[] | undefined): void {
    if (value?.length) {
      target.set(value);
    }
  }

  private restoreValueState<T>(target: { set(value: T): void }, value: T | undefined): void {
    if (value !== undefined) {
      target.set(value);
    }
  }

  /**
   * Aggiorna un signal di collezione SOLO se il contenuto è realmente cambiato.
   *
   * Perché serve: il refresh periodico dal remoto (ogni 12 s) ricostruisce le
   * collezioni con nuovi array. Se scrivessimo sempre, ogni giro creerebbe nuovi
   * riferimenti e Angular ridisegnerebbe tutte le liste della pagina, producendo
   * il fastidioso "scatto" periodico. Il confronto è una serializzazione JSON,
   * molto più economica di un re-render completo.
   */
  private applyCollectionIfChanged<T>(target: WritableSignal<T>, next: T): void {
    this.applyReadWriteIfChanged(() => target(), (value) => target.set(value), next);
  }

  /**
   * Variante per le collezioni "estese" che non espongono un signal ma una
   * coppia read()/write(). Stessa logica: scrive solo se il contenuto cambia.
   */
  private applyReadWriteIfChanged<T>(read: () => T, write: (value: T) => void, next: T): void {
    const current = read();
    if (current === next) {
      return;
    }
    try {
      if (JSON.stringify(current) === JSON.stringify(next)) {
        return;
      }
    } catch {
      // In caso di errore di serializzazione preferiamo aggiornare (comportamento storico).
    }
    write(next);
  }

  /**
   * Unisce gli orari negozio salvati con i valori di default.
   * Garantisce che tutti i giorni e tutte le fasce esistano anche quando lo stato
   * salvato è precedente all'introduzione del campo (retrocompatibilità).
   */
  private static mergeStoreOpeningHours(
    defaults: StoreOpeningHours,
    saved: StoreOpeningHours | undefined,
  ): StoreOpeningHours {
    const result = {} as StoreOpeningHours;
    for (const key of Object.keys(defaults) as StoreWeekdayKey[]) {
      result[key] = { ...defaults[key], ...(saved?.[key] ?? ({} as StoreDayOpeningHours)) };
    }
    return result;
  }

  /**
   * Merge degli operatori di cassa dallo stato remoto (LAN o localStorage).
   * Preserva i campi epPortal* locali (credenziali/revoche) quando lo stato remoto
   * non li contiene, evitando che un dispositivo senza credenziali sovrascriva
   * quelle impostate dal titolare.
   *
   * Regola: per ogni operatore, se il locale ha epPortalEnabled===true O una revoca
   * e il remoto non ha nessuno dei due, teniamo i campi epPortal del locale.
   * Operatori presenti solo in locale vengono mantenuti (append).
   */
  private mergeCashOperatorsFromRemote(remoteOperators: CashOperatorRecord[] | undefined): void {
    if (!remoteOperators?.length) {
      // Nessun operatore remoto: mantieni lo stato locale invariato
      return;
    }
    const localOperators = this.cashOperators();
    const localById = new Map(localOperators.map((o) => [o.id, o]));
    const remoteIds = new Set(remoteOperators.map((o) => o.id));

    const merged: CashOperatorRecord[] = remoteOperators.map((remoteOp) => {
      const localOp = localById.get(remoteOp.id);
      if (!localOp) return remoteOp;

      const localHasPortal = localOp.epPortalEnabled === true || !!localOp.epPortalAccessRevokedAt;
      const remoteHasPortal = remoteOp.epPortalEnabled === true || !!remoteOp.epPortalAccessRevokedAt;

      if (localHasPortal && !remoteHasPortal) {
        return {
          ...remoteOp,
          epPortalEnabled: localOp.epPortalEnabled,
          epPortalUsername: localOp.epPortalUsername,
          epPortalPasswordHash: localOp.epPortalPasswordHash,
          epPortalAccessRevokedAt: localOp.epPortalAccessRevokedAt,
          epPortalLastLoginAt: localOp.epPortalLastLoginAt,
        };
      }
      return remoteOp;
    });

    // Aggiungi operatori presenti solo in locale (non nel remoto)
    for (const localOp of localOperators) {
      if (!remoteIds.has(localOp.id)) {
        merged.push(localOp);
      }
    }

    this.cashOperators.set(merged);
  }

  private migrateLegacyWarehouseCablingState(): void {
    const seedItem = initialAudiomaxState.inventoryItems.find((item) => item.id === 'inv-001');
    const currentItem = this.inventoryItems().find((item) => item.id === 'inv-001');

    if (!seedItem || !currentItem) {
      return;
    }

    // ✅ Fix ISS-04: migrazione legacy cablaggio DISABILITATA definitivamente
    // per evitare che modifiche legittime al prezzo o personalizzazioni di
    // inv-001 inneschino una sovrascrittura distruttiva di dati custom, lotti,
    // movimenti, ticket e prodotti di cassa collegati.
    // La migrazione viene considerata conclusa e non ripetibile.
    return;
  }

  private normalizeSearchValue(value: string): string {
    return value.trim().toLowerCase();
  }

  private createSearchRecord(record: GlobalSearchResult): IndexedGlobalSearchResult {
    return {
      ...record,
      searchIndex: this.normalizeSearchValue(
        `${record.category} ${record.title} ${record.detail} ${record.status}`,
      ),
    };
  }

  // ===== ISS-02 helper: merge locale ↔ remoto senza perdere modifiche utente nel frattempo =====
  // Strategia: Unione per id. Se un id esiste SIA nel remoto SIA nel locale (è stato aggiornato
  // dall'utente mentre loadRemoteState girava) vince sempre **remoto come fonte**. Se invece un id
  // esiste SOLO in locale (è stato creato ex-novo dall'utente nel lasso temporale), viene MANTENUTO
  // e non viene sovrascritto. Così non si perdono record creati dall'utente tra login e fetch.
  //
  // ✅ Conflitti `updated_at` (ISS-25): se per `kind:id` esiste una scrittura locale ANCORA in coda
  // (non risalita al server), la versione locale è per definizione la più recente → vince lei,
  // altrimenti una risposta remota "vecchia" (SELECT partita prima della modifica) cancellerebbe
  // la modifica appena fatta. Le righe già risalite restano invece governate dal remoto
  // (last-writer-wins), così il multi-dispositivo continua a funzionare.
  private mergeRemoteWithLocalUpdates<T extends { id: string }>(
    remoteRows: T[],
    currentLocal: T[],
    kind: RemoteSyncKind,
  ): T[] {
    if (!remoteRows.length) {
      return currentLocal;
    }
    const localById = new Map(currentLocal.map((row) => [row.id, row]));
    // Scarta le righe remote cancellate localmente e non ancora risalite (no "resurrezione").
    const usableRemote = remoteRows.filter((row) => !this.hasPendingLocalDelete(kind, row.id));
    if (!usableRemote.length) {
      return currentLocal;
    }
    const merged: T[] = usableRemote.map((row) => {
      const localRow = localById.get(row.id);
      if (localRow && this.hasPendingLocalUpsert(kind, row.id)) {
        return localRow;
      }
      return row;
    });
    const mergedIds = new Set(merged.map((row) => row.id));
    for (const localRow of currentLocal) {
      if (!mergedIds.has(localRow.id)) {
        merged.push(localRow);
      }
    }
    return merged;
  }

  private mergeRemoteQuotesWithLocalDetails(
    remoteRows: QuoteRecord[],
    currentLocal: QuoteRecord[],
    kind: RemoteSyncKind = 'quote',
  ): QuoteRecord[] {
    if (!remoteRows.length) {
      return currentLocal;
    }

    const localById = new Map(currentLocal.map((item) => [item.id, item]));
    const usableRemote = remoteRows.filter((row) => !this.hasPendingLocalDelete(kind, row.id));
    const merged = usableRemote.map((remoteRow) => {
      const localRow = localById.get(remoteRow.id);
      if (!localRow) {
        return remoteRow;
      }

      // Preventivo modificato localmente e non ancora risalito: mantieni i campi
      // locali (più recenti) ma continua a unire lo storico additivo.
      if (this.hasPendingLocalUpsert(kind, remoteRow.id)) {
        return {
          ...localRow,
          history: this.mergeQuoteHistory(remoteRow.history, localRow.history),
        };
      }

      return {
        ...localRow,
        ...remoteRow,
        // Lo storico è additivo: uniamo remoto e locale per non perdere eventi
        // registrati su un altro dispositivo (o ancora non ancora risaliti).
        history: this.mergeQuoteHistory(remoteRow.history, localRow.history),
      };
    });

    for (const localRow of currentLocal) {
      if (!usableRemote.some((remoteRow) => remoteRow.id === localRow.id)) {
        merged.push(localRow);
      }
    }

    return merged;
  }

  /**
   * Unisce due storici operativi di preventivo senza duplicati (dedup per id),
   * ordinati dal più recente al più vecchio e limitati alle ultime 200 voci
   * per non far crescere la colonna jsonb in modo indefinito.
   */
  private mergeQuoteHistory(
    remoteHistory: QuoteHistoryEntry[] | undefined,
    localHistory: QuoteHistoryEntry[] | undefined,
  ): QuoteHistoryEntry[] | undefined {
    const byId = new Map<string, QuoteHistoryEntry>();
    for (const entry of [...(remoteHistory ?? []), ...(localHistory ?? [])]) {
      if (entry?.id) {
        byId.set(entry.id, entry);
      }
    }

    if (!byId.size) {
      return undefined;
    }

    return [...byId.values()]
      .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
      .slice(0, 200);
  }

  /**
   * Riconosce gli errori di "tabella inesistente" restituiti da Supabase.
   * PostgREST restituisce `PGRST205` (tabella assente dalla cache dello schema),
   * mentre PostgreSQL restituisce `42P01` (relation does not exist).
   * Entrambi vanno trattati come "schema mancante" e NON come errore bloccante,
   * altrimenti una tabella opzionale assente bloccherebbe l'intera sincronizzazione.
   */
  private isMissingTableError(error: { code?: string } | null | undefined): boolean {
    // 42P01/PGRST205 = tabella mancante; 42703/PGRST204 = colonna mancante (schema da aggiornare)
    return (
      error?.code === '42P01' ||
      error?.code === 'PGRST205' ||
      error?.code === '42703' ||
      error?.code === 'PGRST204'
    );
  }

  /**
   * Alcune tabelle opzionali non sono ancora state create su Supabase.
   * Quando sono disattivate in config evitiamo direttamente le chiamate remote,
   * così non produciamo 404 in console ma manteniamo il badge "schema richiesto".
   */
  private isRemoteTableEnabled(
    table: keyof typeof supabaseConfig.remoteSyncEnabled,
  ): boolean {
    return supabaseConfig.remoteSyncEnabled[table] !== false;
  }

  private hasDisabledOptionalRemoteTables(): boolean {
    return Object.values(supabaseConfig.remoteSyncEnabled).some((enabled) => enabled === false);
  }

  private isRemoteKindEnabled(kind: RemoteSyncKind): boolean {
    if (kind === 'cash-operator') return this.isRemoteTableEnabled('cashOperators');
    if (kind === 'warehouse-ddt') return this.isRemoteTableEnabled('warehouseDdts');
    if (kind === 'pending-service') return this.isRemoteTableEnabled('pendingServices');
    if (kind === 'warehouse-order') return this.isRemoteTableEnabled('warehouseOrders');
    if (kind === 'portal-communication') return this.isRemoteTableEnabled('portalCommunications');
    // Collezioni estese: il flag di abilitazione è quello dichiarato nella config.
    const extended = this.extendedCollectionForKind(kind);
    if (extended) return this.isRemoteTableEnabled(extended.enabledKey);
    return true;
  }

  private async loadRemoteState(options: { quiet?: boolean } = {}): Promise<void> {
    // Modalità RPC del portale: carica solo i dati dell'azienda dell'operatore.
    if (this.epPortalRpcActive()) {
      await this.loadPortalBootstrapRpc(options);
      return;
    }

    const client = this.supabase.client;

    if (!client) {
      return;
    }

    // Il refresh periodico è "silenzioso": non fa lampeggiare l'indicatore di
    // sincronizzazione, perché non è un'azione avviata dall'utente.
    if (!options.quiet) {
      this.supabase.connectionState.set('syncing');
    }

    // Isolamento multi-azienda: le aziende "normali" vedono solo le proprie righe.
    // Il super admin mantiene il comportamento storico (nessun filtro) per non
    // dipendere dalla presenza della colonna tenant_id prima della migrazione.
    const tenantId = this.auth.tenantId();
    const scopeByTenant = !!tenantId && tenantId !== SUPER_ADMIN_TENANT_ID;
    const scope = <T>(query: T): T =>
      scopeByTenant ? (query as unknown as { eq: (c: string, v: string) => T }).eq('tenant_id', tenantId!) : query;

    const [
      clientsResult,
      quotesResult,
      appointmentsResult,
      inventoryItemsResult,
      cashProductsResult,
      cashTransactionsResult,
      cashShiftsResult,
      serviceTicketsResult,
      warehouseDdtsResult,
      pendingServicesResult,
      warehouseOrdersResult,
    ] =
      await Promise.all([
        scope(client
          .from(supabaseConfig.tables.clients)
          .select(
            'id, name, phone, email, city, address, segment, preferred_contact, notes, favorite_brands, last_contact, status, privacy_profile',
          )
          .order('last_contact', { ascending: false })),
        scope(client
          .from(supabaseConfig.tables.quotes)
          .select('*')
          .order('due_date', { ascending: true })),
        scope(client
          .from(supabaseConfig.tables.appointments)
          .select(
            'id, title, customer_name, appointment_type, location_type, scheduled_at, duration_minutes, technician, linked_quote_id, status',
          )
          .order('scheduled_at', { ascending: true })),
        scope(client
          .from(supabaseConfig.tables.inventoryItems)
          .select('id, sku, name, category, stock, min_stock, unit_cost, supplier, location, status')
          .order('name', { ascending: true })),
        scope(client
          .from(supabaseConfig.tables.cashProducts)
          .select('id, name, category, price, shortcut, pricing_mode, linked_inventory_item_id')
          .order('name', { ascending: true })),
        scope(client
          .from(supabaseConfig.tables.cashTransactions)
          .select(
            'id, reference, client_id, customer_name, payment_method, status, created_at, notes, received_amount, total, change_amount, lines',
          )
          .order('created_at', { ascending: false })),
        scope(client
          .from(supabaseConfig.tables.cashShifts)
          .select(
            'id, label, opened_at, closed_at, transactions_count, paid_total, suspended_total, by_method',
          )
          .order('closed_at', { ascending: false })),
        scope(client
          .from(supabaseConfig.tables.serviceTickets)
          .select(
            'id, title, customer_name, service_type, location_type, priority, status, technician, linked_quote_id, linked_appointment_id, material_summary, material_cost, material_lines, work_summary, resolution_status, closed_at, created_at',
          )
          .order('created_at', { ascending: false })),
        // ===== Portale Dipendenti v1 =====
        this.isRemoteTableEnabled('warehouseDdts')
          ? scope(client
            .from(supabaseConfig.tables.warehouseDdts)
            .select('*')
            .order('created_at', { ascending: false }))
          : Promise.resolve({ data: [], error: null }),
        this.isRemoteTableEnabled('pendingServices')
          ? scope(client
            .from(supabaseConfig.tables.pendingServices)
            .select('*')
            .order('created_at', { ascending: false }))
          : Promise.resolve({ data: [], error: null }),
        this.isRemoteTableEnabled('warehouseOrders')
          ? scope(client
            .from(supabaseConfig.tables.warehouseOrders)
            .select('*')
            .order('created_at', { ascending: false }))
          : Promise.resolve({ data: [], error: null }),
      ]);

    // Raccogli gli errori di tutte le query. Gli errori di "tabella mancante"
    // (PGRST205/42P01) NON sono bloccanti: le tabelle del portale vivono anche in
    // localStorage e la loro assenza non deve impedire il caricamento delle altre.
    const allResults = [
      clientsResult,
      quotesResult,
      appointmentsResult,
      inventoryItemsResult,
      cashProductsResult,
      cashTransactionsResult,
      cashShiftsResult,
      serviceTicketsResult,
      warehouseDdtsResult,
      pendingServicesResult,
      warehouseOrdersResult,
    ];

    // Un errore reale (non "tabella mancante") blocca il caricamento.
    const blockingError = allResults
      .map((result) => result?.error)
      .find((error) => error && !this.isMissingTableError(error));

    if (blockingError) {
      this.supabase.connectionState.set('error');
      return;
    }

    // Se manca una tabella opzionale, lo segnaliamo con 'schema-required' ma
    // continuiamo a caricare i dati disponibili (comportamento non bloccante).
    const hasMissingTable =
      allResults.some((result) => this.isMissingTableError(result?.error)) ||
      this.hasDisabledOptionalRemoteTables();

    const remoteClients = (clientsResult.data ?? []).map((row) => this.mapClientRow(row));
    const remoteQuotes = (quotesResult.data ?? []).map((row) => this.mapQuoteRow(row));
    const remoteAppointments = (appointmentsResult.data ?? []).map((row) =>
      this.mapAppointmentRow(row),
    );
    const remoteInventoryItems = (inventoryItemsResult.data ?? []).map((row) =>
      this.mapInventoryItemRow(row),
    );
    const remoteCashProducts = (cashProductsResult.data ?? []).map((row) => this.mapCashProductRow(row));
    const remoteCashTransactions = (cashTransactionsResult.data ?? []).map((row) =>
      this.mapCashTransactionRow(row),
    );
    const remoteCashShifts = (cashShiftsResult.data ?? []).map((row) => this.mapCashShiftRow(row));
    const remoteServiceTickets = (serviceTicketsResult?.data ?? []).map((row: ServiceTicketRow) =>
      this.mapServiceTicketRow(row),
    );
    // ===== Portale Dipendenti v1: merge remoto (se tabelle esistono) =====
    const remoteWarehouseDdts: WarehouseDdtRecord[] = (warehouseDdtsResult?.data ?? []).map((row: any) =>
      this.mapWarehouseDdtRow(row),
    );
    const remotePendingServices: PendingServiceRecord[] = (pendingServicesResult?.data ?? []).map((row: any) =>
      this.mapPendingServiceRow(row),
    );
    const remoteWarehouseOrders: WarehouseOrderRecord[] = (warehouseOrdersResult?.data ?? []).map((row: any) =>
      this.mapWarehouseOrderRow(row),
    );

    if (
      !remoteClients.length &&
      !remoteQuotes.length &&
      !remoteAppointments.length &&
      !remoteInventoryItems.length &&
      !remoteCashProducts.length &&
      !remoteCashTransactions.length &&
      !remoteCashShifts.length &&
      !remoteServiceTickets.length
    ) {
      // Il seed dei dati dimostrativi va eseguito solo per il super admin
      // (e per l'ambiente senza sessione): le aziende clienti restano vuote.
      if (!this.isClientTenant) {
        await this.seedRemoteTables();
      }
      this.isRemoteLoaded.set(true);
      return;
    }

    // ===== ISS-02: tutti i .set() sostituiti con merge (locale + remoto) =====
    // Le scritture passano da applyCollectionIfChanged: durante il refresh
    // periodico, se il remoto è identico, il signal NON viene toccato e la
    // pagina non viene ridisegnata (niente "scatto" ogni 12 s).
    if (remoteClients.length) {
      this.applyCollectionIfChanged(this.clients, this.mergeRemoteWithLocalUpdates(remoteClients, this.clients(), 'client'));
    }

    if (remoteQuotes.length) {
      this.applyCollectionIfChanged(this.quotes, this.mergeRemoteQuotesWithLocalDetails(remoteQuotes, this.quotes(), 'quote'));
    }

    if (remoteAppointments.length) {
      this.applyCollectionIfChanged(
        this.appointments,
        this.mergeRemoteWithLocalUpdates(remoteAppointments, this.appointments(), 'appointment'),
      );
    }

    if (remoteInventoryItems.length) {
      this.applyCollectionIfChanged(
        this.inventoryItems,
        this.mergeRemoteWithLocalUpdates(remoteInventoryItems, this.inventoryItems(), 'inventory'),
      );
    }

    if (remoteCashProducts.length) {
      this.applyCollectionIfChanged(
        this.cashProducts,
        this.mergeRemoteWithLocalUpdates(remoteCashProducts, this.cashProducts(), 'cash-product'),
      );
    }

    if (remoteCashTransactions.length) {
      this.applyCollectionIfChanged(
        this.cashTransactions,
        this.mergeRemoteWithLocalUpdates(remoteCashTransactions, this.cashTransactions(), 'cash-transaction'),
      );
    }

    if (remoteCashShifts.length) {
      this.applyCollectionIfChanged(
        this.cashShifts,
        this.mergeRemoteWithLocalUpdates(remoteCashShifts, this.cashShifts(), 'cash-shift'),
      );
    }

    if (remoteServiceTickets.length) {
      this.applyCollectionIfChanged(
        this.serviceTickets,
        this.mergeRemoteWithLocalUpdates(remoteServiceTickets, this.serviceTickets(), 'ticket'),
      );
    }

    // ===== Portale Dipendenti v1 merge =====
    if (remoteWarehouseDdts.length) {
      this.applyCollectionIfChanged(
        this.warehouseDdts,
        this.mergeRemoteWithLocalUpdates(remoteWarehouseDdts, this.warehouseDdts(), 'warehouse-ddt'),
      );
    }
    if (remotePendingServices.length) {
      this.applyCollectionIfChanged(
        this.pendingServices,
        this.mergeRemoteWithLocalUpdates(remotePendingServices, this.pendingServices(), 'pending-service'),
      );
    }
    if (remoteWarehouseOrders.length) {
      this.applyCollectionIfChanged(
        this.warehouseOrders,
        this.mergeRemoteWithLocalUpdates(remoteWarehouseOrders, this.warehouseOrders(), 'warehouse-order'),
      );
    }

    // ===== Collezioni estese (magazzino di dettaglio, spese, HR, provider) =====
    // Caricamento non bloccante: una tabella mancante segnala 'schema-required'
    // ma non impedisce il caricamento delle altre collezioni.
    const extendedMissingTable = await this.loadExtendedRemoteCollections(scope);

    this.supabase.connectionState.set(
      hasMissingTable || extendedMissingTable ? 'schema-required' : 'connected',
    );
    this.isRemoteLoaded.set(true);
  }

  /**
   * Bootstrap RPC del Portale Dipendenti.
   * Chiama `ep_portal_bootstrap` e popola i signal ESISTENTI con i SOLI dati
   * dell'azienda dell'operatore. Se il token non è più valido, pulisce la sessione.
   */
  private async loadPortalBootstrapRpc(options: { quiet?: boolean } = {}): Promise<void> {
    const client = this.supabase.client;
    if (!client || !this.portalRpcToken) {
      return;
    }

    if (!options.quiet) {
      this.supabase.connectionState.set('syncing');
    }

    const { data, error } = await client.rpc('ep_portal_bootstrap', {
      p_token: this.portalRpcToken,
    });

    const payload = (data ?? null) as {
      ok?: boolean;
      operator?: Record<string, unknown>;
      cash_operators?: Record<string, unknown>[];
      clients?: Record<string, unknown>[];
      quotes?: Record<string, unknown>[];
      appointments?: Record<string, unknown>[];
      inventory_items?: Record<string, unknown>[];
      cash_products?: Record<string, unknown>[];
      warehouse_ddts?: Record<string, unknown>[];
      pending_services?: Record<string, unknown>[];
      warehouse_orders?: Record<string, unknown>[];
      portal_communications?: Record<string, unknown>[];
    } | null;

    if (error || !payload || payload.ok !== true) {
      // Sessione scaduta o revocata: pulizia e stop (nessun errore bloccante per la UI).
      console.error('[AudiomaxDataService] bootstrap RPC portale non valido:', error ?? payload);
      this.clearEpPortalRpcSession();
      this.supabase.connectionState.set('error');
      return;
    }

    // Popola i signal con i mapper esistenti (dati già filtrati per tenant dal server).
    // applyCollectionIfChanged evita di ridisegnare la pagina quando il bootstrap
    // periodico riporta dati identici (causa dello "scatto" ogni 12 s).
    this.applyCollectionIfChanged(
      this.cashOperators,
      (payload.cash_operators ?? []).map((row) => this.mapCashOperatorRow(row as unknown as CashOperatorRow)),
    );
    this.applyCollectionIfChanged(this.clients, (payload.clients ?? []).map((row) => this.mapClientRow(row as unknown as ClientRow)));
    this.applyCollectionIfChanged(this.quotes, (payload.quotes ?? []).map((row) => this.mapQuoteRow(row as unknown as QuoteRow)));
    this.applyCollectionIfChanged(
      this.appointments,
      (payload.appointments ?? []).map((row) => this.mapAppointmentRow(row as unknown as AppointmentRow)),
    );
    this.applyCollectionIfChanged(
      this.inventoryItems,
      (payload.inventory_items ?? []).map((row) => this.mapInventoryItemRow(row as unknown as InventoryItemRow)),
    );
    this.applyCollectionIfChanged(
      this.cashProducts,
      (payload.cash_products ?? []).map((row) => this.mapCashProductRow(row as unknown as CashProductRow)),
    );
    this.applyCollectionIfChanged(this.warehouseDdts, (payload.warehouse_ddts ?? []).map((row) => this.mapWarehouseDdtRow(row)));
    this.applyCollectionIfChanged(this.pendingServices, (payload.pending_services ?? []).map((row) => this.mapPendingServiceRow(row)));
    this.applyCollectionIfChanged(this.warehouseOrders, (payload.warehouse_orders ?? []).map((row) => this.mapWarehouseOrderRow(row)));
    this.applyCollectionIfChanged(
      this.portalCommunications,
      (payload.portal_communications ?? []).map((row) =>
        this.mapPortalCommunicationRow(row as unknown as PortalCommunicationRow),
      ),
    );

    this.supabase.connectionState.set('connected');
    this.serverStateReady.set(true);
    this.isRemoteLoaded.set(true);
  }

  private queueRemoteSync(kind: RemoteSyncKind, payload: RemoteSyncPayload): void {
    if (!this.supabase.isConfigured) {
      return;
    }

    // Deduplica per id: le scritture ravvicinate sullo stesso record vengono
    // coalesciate (vince l'ultimo payload). Un eventuale delete pendente per lo
    // stesso record viene annullato (ricreazione).
    const key = `${kind}:${(payload as { id?: string }).id ?? 'n/a'}`;
    this.pendingRemoteDeletes.delete(key);
    this.pendingRemoteUpserts.set(key, { kind, payload });
    // Traccia la scrittura locale in coda: vince sul remoto fino al flush.
    this.pendingLocalDeleteKeys.delete(key);
    this.pendingLocalUpsertKeys.add(key);
    this.scheduleRemoteSyncFlush();
  }

  private queueRemoteDelete(kind: RemoteSyncKind, id: string): void {
    if (!this.supabase.isConfigured) {
      return;
    }

    // L'ultima operazione vince: un delete annulla l'upsert pendente per lo
    // stesso record, e viene a sua volta coalesciato con delete successivi.
    const key = `${kind}:${id}`;
    this.pendingRemoteUpserts.delete(key);
    this.pendingRemoteDeletes.set(key, { kind, id });
    // Una delete pendente annulla l'upsert pendente e impedisce al remoto di
    // "risuscitare" la riga durante il merge.
    this.pendingLocalUpsertKeys.delete(key);
    this.pendingLocalDeleteKeys.add(key);
    this.scheduleRemoteSyncFlush();
  }

  /** Pianifica il flush della coda accumulando le scritture ravvicinate. */
  private scheduleRemoteSyncFlush(): void {
    if (this.remoteSyncFlushHandle !== null) {
      return;
    }

    // Piccolo debounce: consente di coalesciare più modifiche dello stesso
    // record (es. durante un form) in un'unica scrittura remota.
    this.remoteSyncFlushHandle = setTimeout(() => {
      this.remoteSyncFlushHandle = null;
      void this.flushRemoteSyncQueue();
    }, 150);
  }

  /**
   * Svuota la coda di sync in modo SEQUENZIALE (una scrittura per volta).
   *
   * Prima gli upsert erano fire-and-forget e concorrenti: due scritture sullo
   * stesso record potevano risolversi fuori ordine e sovrascriversi a vicenda.
   * Ora ogni record è scritto una sola volta, con l'ultimo payload disponibile.
   */
  private async flushRemoteSyncQueue(): Promise<void> {
    if (this.remoteSyncRunning) {
      return;
    }

    this.remoteSyncRunning = true;

    try {
      while (this.pendingRemoteUpserts.size > 0 || this.pendingRemoteDeletes.size > 0) {
        // Priorità agli upsert; le delete seguono.
        const nextUpsert = this.pendingRemoteUpserts.entries().next();
        if (!nextUpsert.done) {
          const [key, entry] = nextUpsert.value;
          this.pendingRemoteUpserts.delete(key);
          try {
            await this.saveRemoteRecord(entry.kind, entry.payload);
          } catch (err) {
            console.error(`[flushRemoteSyncQueue] upsert fallito kind=${entry.kind} id=${key}:`, err);
            this.supabase.connectionState.set('error');
          }
          this.settlePendingLocalKey(key);
          continue;
        }

        const nextDelete = this.pendingRemoteDeletes.entries().next();
        if (!nextDelete.done) {
          const [key, entry] = nextDelete.value;
          this.pendingRemoteDeletes.delete(key);
          try {
            await this.deleteRemoteRecord(entry.kind, entry.id);
          } catch (err) {
            console.error(`[flushRemoteSyncQueue] delete fallito kind=${entry.kind} id=${entry.id}:`, err);
            this.supabase.connectionState.set('error');
          }
          this.settlePendingLocalKey(key);
        }
      }
    } finally {
      this.remoteSyncRunning = false;
      // Se durante il flush sono arrivate nuove scritture, riprogramma il flush.
      if (this.pendingRemoteUpserts.size > 0 || this.pendingRemoteDeletes.size > 0) {
        this.scheduleRemoteSyncFlush();
      }
    }
  }

  /**
   * Rimuove il tracciamento della scrittura locale per una chiave `kind:id`
   * SOLO se non ci sono più operazioni in coda per quella chiave: così una
   * scrittura arrivata durante il flush continua a vincere sul remoto.
   */
  private settlePendingLocalKey(key: string): void {
    if (!this.pendingRemoteUpserts.has(key) && !this.pendingRemoteDeletes.has(key)) {
      this.pendingLocalUpsertKeys.delete(key);
      this.pendingLocalDeleteKeys.delete(key);
    }
  }

  /** True se per `kind:id` esiste una scrittura locale non ancora risalita. */
  private hasPendingLocalUpsert(kind: string, id: string): boolean {
    return this.pendingLocalUpsertKeys.has(`${kind}:${id}`);
  }

  /** True se per `kind:id` esiste una cancellazione locale non ancora risalita. */
  private hasPendingLocalDelete(kind: string, id: string): boolean {
    return this.pendingLocalDeleteKeys.has(`${kind}:${id}`);
  }

  // ==========================================================================
  // Sync delle collezioni "estese" (magazzino di dettaglio, spese, HR, provider)
  // --------------------------------------------------------------------------
  //  A differenza delle entità principali (che accodano la scrittura nel punto
  //  di modifica), queste collezioni usano un DIFF: ad ogni finestra di debounce
  //  confrontiamo lo stato attuale con l'ultima fotografia inviata a Supabase e
  //  accodiamo solo i record nuovi/modificati/cancellati. Così la copertura è
  //  completa anche per gli aggiornamenti "bulk" senza toccare ogni mutazione.
  // ==========================================================================

  /** Ultima fotografia inviata al remoto: `kind` → (id → riga serializzata). */
  private readonly extendedSyncBaseline = new Map<RemoteSyncKind, Map<string, string>>();
  private extendedSyncCollectionsCache: ExtendedSyncCollection[] | null = null;

  /**
   * Registro delle collezioni estese. L'ORDINE conta: le entità "padre" (categorie,
   * fornitori, lotti, articoli) vengono accodate prima delle "figlie", così il
   * flush sequenziale scrive prima i riferimenti e riduce i conflitti di chiave.
   */
  private extendedSyncCollections(): ExtendedSyncCollection[] {
    if (this.extendedSyncCollectionsCache) {
      return this.extendedSyncCollectionsCache;
    }

    const list: ExtendedSyncCollection[] = [
      { kind: 'inventory-lot', table: supabaseConfig.tables.inventoryLots, enabledKey: 'inventoryLots', read: () => this.warehouseLots(), write: (records) => this.warehouseLots.set(records as WarehouseLotRecord[]) },
      { kind: 'inventory-movement', table: supabaseConfig.tables.inventoryMovements, enabledKey: 'inventoryMovements', read: () => this.warehouseMovements(), write: (records) => this.warehouseMovements.set(records as WarehouseMovementRecord[]) },
      { kind: 'inventory-position', table: supabaseConfig.tables.inventoryPositions, enabledKey: 'inventoryPositions', read: () => this.warehousePositions(), write: (records) => this.warehousePositions.set(records as WarehousePositionRecord[]) },
      { kind: 'inventory-purchase', table: supabaseConfig.tables.inventoryPurchases, enabledKey: 'inventoryPurchases', read: () => this.warehousePurchases(), write: (records) => this.warehousePurchases.set(records as WarehousePurchaseRecord[]) },
      { kind: 'inventory-adjustment', table: supabaseConfig.tables.inventoryAdjustments, enabledKey: 'inventoryAdjustments', read: () => this.warehouseAdjustments(), write: (records) => this.warehouseAdjustments.set(records as WarehouseAdjustmentRecord[]) },
      { kind: 'inventory-audit', table: supabaseConfig.tables.inventoryAuditLog, enabledKey: 'inventoryAuditLog', read: () => this.warehouseAuditLog(), write: (records) => this.warehouseAuditLog.set(records as WarehouseAuditRecord[]) },
      { kind: 'expense-category', table: supabaseConfig.tables.expenseCategories, enabledKey: 'expenseCategories', read: () => this.expenseCategories(), write: (records) => this.expenseCategories.set(records as ExpenseCategoryRecord[]), toColumn: { code: 'codice', label: 'nome', parentCategory: 'categoria_padre', active: 'attiva' } },
      { kind: 'expense-supplier', table: supabaseConfig.tables.expenseSuppliers, enabledKey: 'expenseSuppliers', read: () => this.expenseSuppliers(), write: (records) => this.expenseSuppliers.set(records as ExpenseSupplierRecord[]), toColumn: { businessName: 'ragione_sociale', vatNumber: 'partita_iva', address: 'indirizzo', contactName: 'contatto', phone: 'telefono', supplyType: 'tipo_fornitura', active: 'attivo' } },
      { kind: 'expense-payment-method', table: supabaseConfig.tables.expensePaymentMethods, enabledKey: 'expensePaymentMethods', read: () => this.expensePaymentMethods(), write: (records) => this.expensePaymentMethods.set(records as ExpensePaymentMethodRecord[]), toColumn: { label: 'nome', active: 'attivo' } },
      { kind: 'expense', table: supabaseConfig.tables.expenseRecords, enabledKey: 'expenseRecords', read: () => this.expenseRecords(), write: (records) => this.expenseRecords.set(records as ExpenseRecord[]), toColumn: { description: 'descrizione', categoryId: 'categoria_id', supplierId: 'fornitore_id', genericSupplierLabel: 'fornitore_generico', paymentMode: 'tipo_pagamento', recurringFrequency: 'frequenza_ricorrente', paymentMethodId: 'metodo_pagamento_id', amountGross: 'importo_lordo', vatRate: 'aliquota_iva', amountNet: 'imponibile', amountVat: 'imposta_iva', expenseDate: 'data_spesa', dueDate: 'data_scadenza', status: 'stato', notes: 'note', attachmentName: 'allegato_nome', projectCode: 'codice_progetto', costCenterCode: 'centro_costo', sourceType: 'source_type', sourceReferenceId: 'source_reference_id', createdBy: 'created_by' } },
      { kind: 'expense-installment', table: supabaseConfig.tables.expenseInstallments, enabledKey: 'expenseInstallments', read: () => this.expenseInstallments(), write: (records) => this.expenseInstallments.set(records as ExpenseInstallmentRecord[]), toColumn: { expenseId: 'spesa_id', installmentNumber: 'numero_rata', dueDate: 'data_scadenza', amount: 'importo', status: 'stato', noticeDaysBefore: 'giorni_preavviso_notifica', paidAt: 'pagata_il' } },
      { kind: 'expense-notification', table: supabaseConfig.tables.expenseNotifications, enabledKey: 'expenseNotifications', read: () => this.expenseNotifications(), write: (records) => this.expenseNotifications.set(records as ExpenseNotificationRecord[]), toColumn: { expenseId: 'spesa_id', installmentId: 'rata_id', channel: 'canale', daysBeforeDue: 'giorni_prima', sentAt: 'inviato_il', readAt: 'letto_il' } },
      { kind: 'expense-audit', table: supabaseConfig.tables.expenseAuditLog, enabledKey: 'expenseAuditLog', read: () => this.expenseAuditLog(), write: (records) => this.expenseAuditLog.set(records as ExpenseAuditRecord[]) },
      { kind: 'payment-provider', table: supabaseConfig.tables.paymentProviders, enabledKey: 'paymentProviders', read: () => this.paymentProviders(), write: (records) => this.paymentProviders.set(records as PaymentProviderRecord[]) },
      { kind: 'employee-leave', table: supabaseConfig.tables.employeeLeaves, enabledKey: 'employeeLeaves', read: () => this.employeeLeaves(), write: (records) => this.employeeLeaves.set(records as EmployeeLeaveRecord[]) },
      { kind: 'employee-attendance', table: supabaseConfig.tables.employeeAttendance, enabledKey: 'employeeAttendance', read: () => this.employeeAttendanceRecords(), write: (records) => this.employeeAttendanceRecords.set(records as EmployeeAttendanceRecord[]), toColumn: { date: 'attendance_date' } },
      { kind: 'store-extra-opening', table: supabaseConfig.tables.storeExtraOpenings, enabledKey: 'storeExtraOpenings', read: () => this.storeExtraOpeningDates(), write: (records) => this.storeExtraOpeningDates.set(records as Array<{ id: string; date: string; note?: string }>), toColumn: { date: 'opening_date' } },
      { kind: 'store-bulk-closure', table: supabaseConfig.tables.storeBulkClosures, enabledKey: 'storeBulkClosures', read: () => this.storeBulkClosures(), write: (records) => this.storeBulkClosures.set(records as Array<{ id: string; startDate: string; endDate: string; reason: string }>) },
      // Categorie di servizio: nel gestionale sono semplici stringhe; come righe
      // remote usiamo l'etichetta stessa come `id` (tabella crm_service_categories).
      { kind: 'service-category', table: supabaseConfig.tables.serviceCategories, enabledKey: 'serviceCategories', read: () => this.serviceCategories().map((label) => ({ id: label, label })), write: (records) => this.serviceCategories.set(records.map((record) => (record as unknown as { label: string }).label)) },
    ];

    this.extendedSyncCollectionsCache = list;
    return list;
  }

  /** Converte una chiave camelCase in snake_case (es. inventoryItemId → inventory_item_id). */
  private static toSnakeKey(key: string): string {
    return key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);
  }

  /** Converte una chiave snake_case in camelCase (es. inventory_item_id → inventoryItemId). */
  private static toCamelKey(key: string): string {
    return key.replace(/_([a-z0-9])/g, (_match, char: string) => char.toUpperCase());
  }

  /** Record TS → riga Supabase (nomi colonna in snake_case). */
  private toExtendedRow(collection: ExtendedSyncCollection, record: Record<string, unknown>): ExtendedRemoteRow {
    const row: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(record)) {
      if (value === undefined) {
        continue;
      }
      // tenant_id non è mai presente nei record locali: viene aggiunto al momento della scrittura.
      const column = field === 'tenantId' ? 'tenant_id' : collection.toColumn?.[field] ?? AudiomaxDataService.toSnakeKey(field);
      row[column] = value;
    }
    return row as ExtendedRemoteRow;
  }

  /** Riga Supabase → record TS (nomi campo in camelCase). */
  private fromExtendedRow(collection: ExtendedSyncCollection, row: Record<string, unknown>): { id: string } {
    const inverse: Record<string, string> = {};
    for (const [field, column] of Object.entries(collection.toColumn ?? {})) {
      inverse[column] = field;
    }

    const record: Record<string, unknown> = {};
    for (const [column, value] of Object.entries(row)) {
      // Le colonne di servizio non fanno parte del record applicativo.
      if (column === 'tenant_id' || column === 'updated_at') {
        continue;
      }
      record[inverse[column] ?? AudiomaxDataService.toCamelKey(column)] = value;
    }
    return record as { id: string };
  }

  /** Collezione estesa associata a un `kind` (o null per i kind storici). */
  private extendedCollectionForKind(kind: RemoteSyncKind): ExtendedSyncCollection | null {
    return this.extendedSyncCollections().find((collection) => collection.kind === kind) ?? null;
  }

  /**
   * Confronta le collezioni estese con l'ultima fotografia inviata e accoda solo
   * le differenze. Gira nella finestra di debounce di `scheduleLocalPersist`,
   * quando lo stato è già stato serializzato una volta (nessun costo aggiuntivo).
   */
  private runExtendedRemoteSync(): void {
    if (!this.supabase.isConfigured || !this.isRemoteLoaded() || this.epPortalRpcActive()) {
      return;
    }

    for (const collection of this.extendedSyncCollections()) {
      if (!this.isRemoteTableEnabled(collection.enabledKey)) {
        continue;
      }

      const rowsById = new Map<string, ExtendedRemoteRow>();
      for (const record of collection.read()) {
        rowsById.set(record.id, this.toExtendedRow(collection, record as unknown as Record<string, unknown>));
      }

      // Prima esecuzione (o dopo un caricamento remoto): la fotografia corrente
      // diventa la base, senza accodare nulla (evita un push massivo all'avvio).
      const previous = this.extendedSyncBaseline.get(collection.kind) ?? new Map<string, string>();
      const current = new Map<string, string>();
      for (const [id, row] of rowsById) {
        current.set(id, JSON.stringify(row));
      }

      for (const [id, serialized] of current) {
        if (previous.get(id) !== serialized) {
          this.queueRemoteSync(collection.kind, rowsById.get(id)!);
        }
      }
      for (const id of previous.keys()) {
        if (!current.has(id)) {
          this.queueRemoteDelete(collection.kind, id);
        }
      }

      this.extendedSyncBaseline.set(collection.kind, current);
    }
  }

  /**
   * Legge da Supabase le collezioni estese e le fonde con lo stato locale.
   * È non bloccante: una tabella mancante viene segnalata con 'schema-required'
   * ma non impedisce il caricamento delle altre (stesso criterio delle tabelle
   * opzionali del portale).
   */
  private async loadExtendedRemoteCollections(
    scope: <T>(query: T) => T,
  ): Promise<boolean> {
    const client = this.supabase.client;
    if (!client) {
      return false;
    }

    const collections = this.extendedSyncCollections().filter((collection) =>
      this.isRemoteTableEnabled(collection.enabledKey),
    );

    const results = await Promise.all(
      collections.map(async (collection) => ({
        collection,
        result: await scope(client.from(collection.table).select('*')),
      })),
    );

    let missingTable = false;
    for (const { collection, result } of results) {
      const error = (result as { error?: unknown }).error;
      if (error) {
        if (this.isMissingTableError(error)) {
          missingTable = true;
        }
        continue;
      }

      const rows = ((result as { data?: Record<string, unknown>[] }).data ?? []);
      if (!rows.length) {
        // Tabella esistente ma vuota: NON impostiamo la fotografia, così i record
        // solo-locali (es. prima migrazione) vengono risaliti al primo diff.
        continue;
      }

      const remoteRecords = rows.map((row) => this.fromExtendedRow(collection, row));
      this.applyReadWriteIfChanged(
        () => collection.read(),
        (value) => collection.write(value),
        this.mergeRemoteWithLocalUpdates(remoteRecords, collection.read(), collection.kind),
      );
      // La fotografia del remoto diventa la base del DIFF: le righe appena lette
      // non vengono rispedite, mentre i record solo-locali o "local wins" sì.
      const baseline = new Map<string, string>();
      for (const record of remoteRecords) {
        baseline.set(
          record.id,
          JSON.stringify(this.toExtendedRow(collection, record as unknown as Record<string, unknown>)),
        );
      }
      this.extendedSyncBaseline.set(collection.kind, baseline);
    }

    return missingTable;
  }

  private async seedRemoteTables(): Promise<void> {
    const client = this.supabase.client;

    if (!client) {
      return;
    }

    const snapshot = this.snapshot();

    const [
      clientsResult,
      quotesResult,
      appointmentsResult,
      inventoryItemsResult,
      cashProductsResult,
      cashTransactionsResult,
      cashShiftsResult,
      serviceTicketsResult,
      warehouseDdtsResult,
      pendingServicesResult,
      warehouseOrdersResult,
    ] =
      await Promise.all([
        snapshot.clients.length
          ? client
            .from(supabaseConfig.tables.clients)
            .upsert(snapshot.clients.map((item) => this.toClientRow(item)))
          : Promise.resolve({ error: null }),
        snapshot.quotes.length
          ? client
            .from(supabaseConfig.tables.quotes)
            .upsert(snapshot.quotes.map((item) => this.toQuoteRow(item)))
          : Promise.resolve({ error: null }),
        snapshot.appointments.length
          ? client
            .from(supabaseConfig.tables.appointments)
            .upsert(snapshot.appointments.map((item) => this.toAppointmentRow(item)))
          : Promise.resolve({ error: null }),
        snapshot.inventoryItems.length
          ? client
            .from(supabaseConfig.tables.inventoryItems)
            .upsert(snapshot.inventoryItems.map((item) => this.toInventoryItemRow(item)))
          : Promise.resolve({ error: null }),
        snapshot.cashProducts.length
          ? client
            .from(supabaseConfig.tables.cashProducts)
            .upsert(snapshot.cashProducts.map((item) => this.toCashProductRow(item)))
          : Promise.resolve({ error: null }),
        snapshot.cashTransactions.length
          ? client
            .from(supabaseConfig.tables.cashTransactions)
            .upsert(snapshot.cashTransactions.map((item) => this.toCashTransactionRow(item)))
          : Promise.resolve({ error: null }),
        snapshot.cashShifts.length
          ? client
            .from(supabaseConfig.tables.cashShifts)
            .upsert(snapshot.cashShifts.map((item) => this.toCashShiftRow(item)))
          : Promise.resolve({ error: null }),
        snapshot.serviceTickets.length
          ? client
            .from(supabaseConfig.tables.serviceTickets)
            .upsert(snapshot.serviceTickets.map((item) => this.toServiceTicketRow(item)))
          : Promise.resolve({ error: null }),
        // ===== Portale Dipendenti v1 =====
        snapshot.warehouseDdts.length && this.isRemoteTableEnabled('warehouseDdts')
          ? client
            .from(supabaseConfig.tables.warehouseDdts)
            .upsert(snapshot.warehouseDdts.map((item) => this.toWarehouseDdtRow(item)))
          : Promise.resolve({ error: null }),
        snapshot.pendingServices.length && this.isRemoteTableEnabled('pendingServices')
          ? client
            .from(supabaseConfig.tables.pendingServices)
            .upsert(snapshot.pendingServices.map((item) => this.toPendingServiceRow(item)))
          : Promise.resolve({ error: null }),
        snapshot.warehouseOrders.length && this.isRemoteTableEnabled('warehouseOrders')
          ? client
            .from(supabaseConfig.tables.warehouseOrders)
            .upsert(snapshot.warehouseOrders.map((item) => this.toWarehouseOrderRow(item)))
          : Promise.resolve({ error: null }),
      ]);

    // Raccogli gli errori dei seed. Le tabelle opzionali mancanti (PGRST205/42P01)
    // non sono bloccanti: le saltiamo e proseguiamo con le altre.
    const allResults = [
      clientsResult,
      quotesResult,
      appointmentsResult,
      inventoryItemsResult,
      cashProductsResult,
      cashTransactionsResult,
      cashShiftsResult,
      serviceTicketsResult,
      warehouseDdtsResult,
      pendingServicesResult,
      warehouseOrdersResult,
    ] as Array<{ error: { code?: string } | null }>;

    const blockingError = allResults
      .map((result) => result?.error)
      .find((error) => error && !this.isMissingTableError(error));

    if (blockingError) {
      this.supabase.connectionState.set('error');
      return;
    }

    const hasMissingTable =
      allResults.some((result) => this.isMissingTableError(result?.error)) ||
      this.hasDisabledOptionalRemoteTables();
    this.supabase.connectionState.set(hasMissingTable ? 'schema-required' : 'connected');
  }

  private async saveRemoteRecord(
    kind: RemoteSyncKind,
    payload: RemoteSyncPayload,
  ): Promise<void> {
    // Modalità RPC del portale: scrittura validata lato server (solo entità ammesse).
    if (this.epPortalRpcActive()) {
      const entity = this.epRpcEntityForKind(kind);
      if (entity) {
        await this.epPortalRpcWrite(entity, 'upsert', this.epRpcRowForKind(kind, payload));
        return;
      }
      // Kind non usato dal portale (client, cash-product, ...): comportamento attuale.
    }

    const client = this.supabase.client;

    if (!client) {
      return;
    }

    if (!this.isRemoteKindEnabled(kind)) {
      this.supabase.connectionState.set('schema-required');
      return;
    }

    this.supabase.connectionState.set('syncing');

    // Marca le righe con l'azienda di appartenenza: necessario solo per le
    // aziende "normali" (il super admin resta senza filtro per retrocompatibilità).
    const tenantId = this.auth.tenantId();
    const tag = <T extends object>(row: T): T =>
      tenantId && tenantId !== SUPER_ADMIN_TENANT_ID ? ({ ...row, tenant_id: tenantId } as T) : row;

    // Collezioni estese: il payload è già una riga con nomi colonna DB (snake_case)
    // preparata dal diff di sync; nessuna traduzione aggiuntiva è richiesta.
    const extendedCollection = this.extendedCollectionForKind(kind);
    if (extendedCollection) {
      const extendedResult = await client
        .from(extendedCollection.table)
        .upsert(tag(payload as ExtendedRemoteRow));
      if (extendedResult.error) {
        this.supabase.connectionState.set(
          this.isMissingTableError(extendedResult.error) ? 'schema-required' : 'error',
        );
        return;
      }
      this.supabase.connectionState.set('connected');
      return;
    }

    const result =
      kind === 'client'
        ? await client
          .from(supabaseConfig.tables.clients)
          .upsert(tag(this.toClientRow(payload as ClientRecord)))
        : kind === 'quote'
          ? await client
            .from(supabaseConfig.tables.quotes)
            .upsert(tag(this.toQuoteRow(payload as QuoteRecord)))
          : kind === 'inventory'
            ? await client
              .from(supabaseConfig.tables.inventoryItems)
              .upsert(tag(this.toInventoryItemRow(payload as InventoryItemRecord)))
            : kind === 'cash-product'
              ? await client
                .from(supabaseConfig.tables.cashProducts)
                .upsert(tag(this.toCashProductRow(payload as CashRegisterProductRecord)))
              : kind === 'cash-transaction'
                ? await client
                  .from(supabaseConfig.tables.cashTransactions)
                  .upsert(tag(this.toCashTransactionRow(payload as CashTransactionRecord)))
                : kind === 'cash-shift'
                  ? await client
                    .from(supabaseConfig.tables.cashShifts)
                    .upsert(tag(this.toCashShiftRow(payload as CashShiftRecord)))
                  : kind === 'appointment'
                    ? await client
                      .from(supabaseConfig.tables.appointments)
                      .upsert(tag(this.toAppointmentRow(payload as AppointmentRecord)))
                    : kind === 'ticket'
                      ? await client
                        .from(supabaseConfig.tables.serviceTickets)
                        .upsert(tag(this.toServiceTicketRow(payload as ServiceTicketRecord)))
                      : kind === 'warehouse-ddt'
                        ? await client
                          .from(supabaseConfig.tables.warehouseDdts)
                          .upsert(tag(this.toWarehouseDdtRow(payload as WarehouseDdtRecord)))
                        : kind === 'pending-service'
                          ? await client
                            .from(supabaseConfig.tables.pendingServices)
                            .upsert(tag(this.toPendingServiceRow(payload as PendingServiceRecord)))
                          : kind === 'warehouse-order'
                            ? await client
                              .from(supabaseConfig.tables.warehouseOrders)
                              .upsert(tag(this.toWarehouseOrderRow(payload as WarehouseOrderRecord)))
                            : kind === 'cash-operator'
                              ? await client
                                .from(supabaseConfig.tables.cashOperators)
                                .upsert(tag(this.toCashOperatorRow(payload as CashOperatorRecord)))
                              : // portal-communication
                              await client
                                .from(supabaseConfig.tables.portalCommunications)
                                .upsert(tag(this.toPortalCommunicationRow(payload as PortalCommunicationRecord)));

    if (result.error) {
      // Preventivo + storico: se la colonna `history` non esiste ancora sul
      // database remoto (migrazione non applicata) ritentiamo l'upsert senza
      // storico, così il resto del preventivo continua a sincronizzarsi e
      // segnaliamo comunque che lo schema va aggiornato.
      if (kind === 'quote' && this.isMissingTableError(result.error)) {
        const { history, ...rowWithoutHistory } = this.toQuoteRow(payload as QuoteRecord);
        if (history) {
          const retry = await client
            .from(supabaseConfig.tables.quotes)
            .upsert(tag(rowWithoutHistory));
          if (!retry.error) {
            this.supabase.connectionState.set('schema-required');
            return;
          }
        }
      }

      this.supabase.connectionState.set(
        this.isMissingTableError(result.error) ? 'schema-required' : 'error',
      );
      return;
    }

    this.supabase.connectionState.set('connected');
  }

  private async deleteRemoteRecord(kind: RemoteSyncKind, id: string): Promise<void> {
    // Modalità RPC del portale: cancellazione validata lato server.
    if (this.epPortalRpcActive()) {
      const entity = this.epRpcEntityForKind(kind);
      if (entity) {
        await this.epPortalRpcWrite(entity, 'delete', {}, id);
        return;
      }
      // Kind non usato dal portale: comportamento attuale.
    }

    const client = this.supabase.client;

    if (!client) {
      return;
    }

    if (!this.isRemoteKindEnabled(kind)) {
      this.supabase.connectionState.set('schema-required');
      return;
    }

    this.supabase.connectionState.set('syncing');

    // Collezioni estese: la tabella è risolta dal registro delle collezioni.
    const extendedCollection = this.extendedCollectionForKind(kind);
    if (extendedCollection) {
      const extendedResult = await client.from(extendedCollection.table).delete().eq('id', id);
      if (extendedResult.error) {
        this.supabase.connectionState.set(
          this.isMissingTableError(extendedResult.error) ? 'schema-required' : 'error',
        );
        return;
      }
      this.supabase.connectionState.set('connected');
      return;
    }

    const table =
      kind === 'client'
        ? supabaseConfig.tables.clients
        : kind === 'quote'
          ? supabaseConfig.tables.quotes
          : kind === 'inventory'
            ? supabaseConfig.tables.inventoryItems
            : kind === 'cash-product'
              ? supabaseConfig.tables.cashProducts
              : kind === 'cash-transaction'
                ? supabaseConfig.tables.cashTransactions
                : kind === 'cash-shift'
                  ? supabaseConfig.tables.cashShifts
                  : kind === 'appointment'
                    ? supabaseConfig.tables.appointments
                    : kind === 'ticket'
                      ? supabaseConfig.tables.serviceTickets
                      : kind === 'cash-operator'
                        ? supabaseConfig.tables.cashOperators
                        : kind === 'warehouse-ddt'
                          ? supabaseConfig.tables.warehouseDdts
                          : kind === 'pending-service'
                            ? supabaseConfig.tables.pendingServices
                            : kind === 'warehouse-order'
                              ? supabaseConfig.tables.warehouseOrders
                              : supabaseConfig.tables.portalCommunications;

    const result = await client.from(table).delete().eq('id', id);

    if (result.error) {
      this.supabase.connectionState.set(
        this.isMissingTableError(result.error) ? 'schema-required' : 'error',
      );
      return;
    }

    this.supabase.connectionState.set('connected');
  }

  private toClientRow(item: ClientRecord): ClientRow {
    return {
      id: item.id,
      name: item.name,
      phone: item.phone,
      email: item.email,
      city: item.city,
      address: item.address,
      segment: item.segment,
      preferred_contact: item.preferredContact,
      notes: item.notes,
      favorite_brands: item.favoriteBrands,
      last_contact: item.lastContact,
      status: item.status,
      privacy_profile: item.privacyProfile,
    };
  }

  private toQuoteRow(item: QuoteRecord): QuoteRow {
    return {
      id: item.id,
      customer_name: item.customerName,
      project_type: item.projectType,
      value: item.value,
      stage: item.stage === 'ordine' ? 'confermato' : item.stage,
      due_date: item.dueDate,
      discount_amount: item.discountAmount,
      is_anonymous: item.isAnonymous,
      // Se lo storico è vuoto non inviamo la chiave: così i preventivi continuano
      // a sincronizzarsi anche su database non ancora migrati.
      history: item.history?.length ? item.history : undefined,
    };
  }

  private toAppointmentRow(item: AppointmentRecord): AppointmentRow {
    return {
      id: item.id,
      title: item.title,
      customer_name: item.customerName,
      appointment_type: item.appointmentType,
      location_type: item.locationType,
      scheduled_at: item.scheduledAt,
      duration_minutes: item.durationMinutes,
      technician: item.technician,
      linked_quote_id: item.linkedQuoteId,
      status: item.status,
    };
  }

  private toInventoryItemRow(item: InventoryItemRecord): InventoryItemRow {
    return {
      id: item.id,
      sku: item.sku,
      barcode: item.barcode,
      name: item.name,
      category: item.category,
      usage_type: item.usageType,
      stock: item.stock,
      min_stock: item.minStock,
      unit_cost: item.unitCost,
      sale_price: item.salePrice,
      supplier: item.supplier,
      location: item.location,
      cable_rolls: item.cableRolls ?? null,
      cable_meters_per_roll: item.cableMetersPerRoll ?? null,
      status: item.status,
    };
  }

  private toCashProductRow(item: CashRegisterProductRecord): CashProductRow {
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      price: item.price,
      shortcut: item.shortcut,
      pricing_mode: item.pricingMode,
      linked_inventory_item_id: item.linkedInventoryItemId,
    };
  }

  private toCashTransactionRow(item: CashTransactionRecord): CashTransactionRow {
    return {
      id: item.id,
      reference: item.reference,
      client_id: item.clientId,
      customer_name: item.customerName,
      document_type: item.documentType,
      payment_method: item.paymentMethod,
      status: item.status,
      created_at: item.createdAt,
      notes: item.notes,
      received_amount: item.receivedAmount,
      total: item.total,
      change_amount: item.changeAmount,
      discount_amount: item.discountAmount,
      discount_note: item.discountNote,
      receipt_number: item.receiptNumber,
      invoice_number: item.invoiceNumber,
      linked_quote_id: item.linkedQuoteId,
      payment_split: item.paymentSplit,
      settled_at: item.settledAt,
      lines: item.lines,
    };
  }

  private toCashShiftRow(item: CashShiftRecord): CashShiftRow {
    return {
      id: item.id,
      label: item.label,
      opened_at: item.openedAt,
      closed_at: item.closedAt,
      transactions_count: item.transactionsCount,
      paid_total: item.paidTotal,
      suspended_total: item.suspendedTotal,
      by_method: item.byMethod,
    };
  }

  private toServiceTicketRow(item: ServiceTicketRecord): ServiceTicketRow {
    return {
      id: item.id,
      title: item.title,
      customer_name: item.customerName,
      service_type: item.serviceType,
      location_type: item.locationType,
      priority: item.priority,
      status: item.status,
      technician: item.technician,
      linked_quote_id: item.linkedQuoteId,
      linked_appointment_id: item.linkedAppointmentId,
      material_summary: item.materialSummary,
      material_cost: item.materialCost,
      material_lines: item.materialLines,
      work_summary: item.workSummary,
      resolution_status: item.resolutionStatus,
      closed_at: item.closedAt,
      created_at: item.createdAt,
    };
  }

  // ============ Portale Dipendenti v1: row mapper (flat per Supabase) ============
  private toWarehouseDdtRow(item: WarehouseDdtRecord) {
    return {
      id: item.id,
      number: item.number,
      created_at: item.createdAt,
      document_date: item.documentDate,
      emitted_at: item.emittedAt,
      delivered_at: item.deliveredAt,
      annulled_at: item.annulledAt ?? null,
      transport_start_at: item.transportStartAt ?? null,
      created_by_operator_id: item.createdByOperatorId,
      created_by_operator_name: item.createdByOperatorName,
      client_id: item.clientId,
      client_code: item.clientCode ?? '',
      client_snapshot: item.clientSnapshot,
      origin_type: item.originType ?? 'manuale',
      series: item.series ?? 'A',
      linked_quote_id: item.linkedQuoteId ?? null,
      linked_quote_number: item.linkedQuoteNumber ?? null,
      linked_ticket_id: item.linkedTicketId ?? null,
      linked_appointment_id: item.linkedAppointmentId ?? null,
      causale: item.causale ?? 'Vendita',
      departure_place: item.departurePlace ?? '',
      destination_place: item.destinationPlace ?? '',
      carrier_name: item.carrierName ?? '',
      transport_method: item.transportMethod ?? '',
      package_count: item.packageCount ?? null,
      packaging_type: item.packagingType ?? '',
      weight: item.weight ?? '',
      vehicle: item.vehicle,
      destination: item.destination,
      note: item.note,
      internal_note: item.internalNote ?? '',
      reference_order: item.referenceOrder ?? '',
      reference_job: item.referenceJob ?? '',
      reference_other: item.referenceOther ?? '',
      lines: item.lines,
      sender_snapshot: item.senderSnapshot ?? this.emptyDdtPartySnapshot(),
      recipient_snapshot: item.recipientSnapshot ?? this.emptyDdtPartySnapshot(),
      delivery_snapshot: item.deliverySnapshot ?? this.emptyDdtPartySnapshot(),
      inventory_mode: item.inventoryMode ?? 'nessuno',
      inventory_movement_applied_at: item.inventoryMovementAppliedAt ?? null,
      inventory_return_applied_at: item.inventoryReturnAppliedAt ?? null,
      also_deduct: item.alsoDeduct ?? false,
      cancellation_reason: item.cancellationReason ?? '',
      status_history: item.statusHistory ?? [],
      status: item.status,
    };
  }
  private toPendingServiceRow(item: PendingServiceRecord) {
    return {
      id: item.id,
      created_at: item.createdAt,
      created_by_operator_id: item.createdByOperatorId,
      created_by_operator_name: item.createdByOperatorName,
      service_date: item.serviceDate,
      client_id: item.clientId,
      client_snapshot: item.clientSnapshot,
      type: item.type,
      description: item.description,
      price_unit: item.priceUnit,
      quantity: item.quantity,
      total_amount: item.totalAmount,
      status: item.status,
      paid_at: item.paidAt,
      linked_cash_transaction_id: item.linkedCashTransactionId,
      target_cash_operator_id: item.targetCashOperatorId,
      target_cash_operator_name: item.targetCashOperatorName,
    };
  }
  private toWarehouseOrderRow(item: WarehouseOrderRecord) {
    return {
      id: item.id,
      number: item.number,
      created_at: item.createdAt,
      updated_at: item.updatedAt,
      created_by_operator_id: item.createdByOperatorId,
      created_by_operator_name: item.createdByOperatorName,
      order_type: item.orderType,
      client_id: item.clientId,
      client_snapshot: item.clientSnapshot,
      urgency: item.urgency,
      note: item.note,
      expected_delivery_date: item.expectedDeliveryDate,
      lines: item.lines,
      status: item.status,
    };
  }

  // ===== Portale Dipendenti v2: Row mapper per cash-operators =====
  private toCashOperatorRow(item: CashOperatorRecord): CashOperatorRow {
    return {
      id: item.id,
      name: item.name,
      role: item.role,
      active: item.active,
      employment_type: item.employmentType,
      job_title: item.jobTitle,
      contract_hours_weekly: item.contractHoursWeekly,
      shift_patterns: item.shiftPatterns,
      shift_cycle_start_date: item.shiftCycleStartDate,
      default_weekly_shift: item.defaultWeeklyShift,
      ep_portal_enabled: item.epPortalEnabled,
      ep_portal_username: item.epPortalUsername,
      ep_portal_password_hash: item.epPortalPasswordHash,
      ep_portal_access_revoked_at: item.epPortalAccessRevokedAt,
      ep_portal_last_login_at: item.epPortalLastLoginAt,
    };
  }

  // ===== Portale Dipendenti v2: Row mapper per portal-communications =====
  private toPortalCommunicationRow(item: PortalCommunicationRecord): PortalCommunicationRow {
    return {
      id: item.id,
      created_at: item.createdAt,
      created_by: item.createdBy,
      title: item.title,
      body: item.body,
      priority: item.priority,
      target_technician_ids: item.targetTechnicianIds,
      linked_quote_id: item.linkedQuoteId,
      linked_appointment_id: item.linkedAppointmentId,
      status: item.status,
      lines: item.lines,
      read_by: item.readBy,
    };
  }

  private mapWarehouseDdtRow(row: any): WarehouseDdtRecord {
    return {
      id: row.id,
      number: row.number ?? '',
      createdAt: row.created_at,
      documentDate: row.document_date ?? row.created_at?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
      emittedAt: row.emitted_at ?? null,
      deliveredAt: row.delivered_at ?? null,
      annulledAt: row.annulled_at ?? null,
      transportStartAt: row.transport_start_at ?? null,
      createdByOperatorId: row.created_by_operator_id,
      createdByOperatorName: row.created_by_operator_name ?? '',
      clientId: row.client_id ?? null,
      clientCode: row.client_code ?? '',
      clientSnapshot: row.client_snapshot ?? '',
      originType: row.origin_type ?? 'manuale',
      series: row.series ?? 'A',
      linkedQuoteId: row.linked_quote_id ?? null,
      linkedQuoteNumber: row.linked_quote_number ?? null,
      linkedTicketId: row.linked_ticket_id ?? null,
      linkedAppointmentId: row.linked_appointment_id ?? null,
      causale: row.causale ?? 'Vendita',
      departurePlace: row.departure_place ?? '',
      destinationPlace: row.destination_place ?? row.destination ?? '',
      carrierName: row.carrier_name ?? '',
      transportMethod: row.transport_method ?? '',
      packageCount: row.package_count != null ? Number(row.package_count) : null,
      packagingType: row.packaging_type ?? '',
      weight: row.weight ?? '',
      vehicle: row.vehicle ?? '',
      destination: row.destination ?? '',
      note: row.note ?? '',
      internalNote: row.internal_note ?? '',
      referenceOrder: row.reference_order ?? '',
      referenceJob: row.reference_job ?? '',
      referenceOther: row.reference_other ?? '',
      lines: (row.lines ?? []) as WarehouseDdtLineRecord[],
      senderSnapshot: (row.sender_snapshot ?? this.emptyDdtPartySnapshot()) as WarehouseDdtPartySnapshot,
      recipientSnapshot: (row.recipient_snapshot ?? this.emptyDdtPartySnapshot()) as WarehouseDdtPartySnapshot,
      deliverySnapshot: (row.delivery_snapshot ?? this.emptyDdtPartySnapshot()) as WarehouseDdtPartySnapshot,
      inventoryMode: row.inventory_mode ?? 'nessuno',
      inventoryMovementAppliedAt: row.inventory_movement_applied_at ?? null,
      inventoryReturnAppliedAt: row.inventory_return_applied_at ?? null,
      alsoDeduct: Boolean(row.also_deduct ?? false),
      cancellationReason: row.cancellation_reason ?? '',
      statusHistory: (row.status_history ?? []) as WarehouseDdtStatusHistoryEntry[],
      status: (row.status ?? 'bozza') as WarehouseDdtRecord['status'],
    };
  }
  private mapPendingServiceRow(row: any): PendingServiceRecord {
    return {
      id: row.id,
      createdAt: row.created_at,
      createdByOperatorId: row.created_by_operator_id,
      createdByOperatorName: row.created_by_operator_name ?? '',
      serviceDate: row.service_date,
      clientId: row.client_id,
      clientSnapshot: row.client_snapshot ?? '',
      type: row.type as PendingServiceRecord['type'],
      description: row.description ?? '',
      priceUnit: Number(row.price_unit ?? 0),
      quantity: Number(row.quantity ?? 1),
      totalAmount: Number(row.total_amount ?? 0),
      status: (row.status ?? 'inviato') as PendingServiceRecord['status'],
      paidAt: row.paid_at ?? null,
      linkedCashTransactionId: row.linked_cash_transaction_id ?? null,
      targetCashOperatorId: row.target_cash_operator_id ?? null,
      targetCashOperatorName: row.target_cash_operator_name ?? null,
    };
  }
  private mapWarehouseOrderRow(row: any): WarehouseOrderRecord {
    return {
      id: row.id,
      number: row.number ?? '',
      createdAt: row.created_at,
      updatedAt: row.updated_at ?? row.created_at,
      createdByOperatorId: row.created_by_operator_id,
      createdByOperatorName: row.created_by_operator_name ?? '',
      orderType: row.order_type as WarehouseOrderRecord['orderType'],
      clientId: row.client_id ?? null,
      clientSnapshot: row.client_snapshot ?? '',
      urgency: row.urgency as WarehouseOrderRecord['urgency'],
      note: row.note ?? '',
      expectedDeliveryDate: row.expected_delivery_date ?? null,
      lines: (row.lines ?? []) as WarehouseOrderLineRecord[],
      status: (row.status ?? 'pending') as WarehouseOrderRecord['status'],
    };
  }
  // ============ Fine Portale Dipendenti v1 row mapper ============

  private mapClientRow(row: ClientRow): ClientRecord {
    const fallbackPrivacyProfile = createClientPrivacyProfile();
    const privacyProfile = row.privacy_profile
      ? {
        ...fallbackPrivacyProfile,
        ...row.privacy_profile,
        emailMarketing: {
          ...fallbackPrivacyProfile.emailMarketing,
          ...row.privacy_profile.emailMarketing,
        },
        whatsappMarketing: {
          ...fallbackPrivacyProfile.whatsappMarketing,
          ...row.privacy_profile.whatsappMarketing,
        },
        fidelityProfiling: {
          ...fallbackPrivacyProfile.fidelityProfiling,
          ...row.privacy_profile.fidelityProfiling,
        },
        audit: row.privacy_profile.audit ?? fallbackPrivacyProfile.audit,
        archive: row.privacy_profile.archive ?? fallbackPrivacyProfile.archive,
      }
      : fallbackPrivacyProfile;

    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      email: row.email,
      city: row.city,
      address: row.address,
      segment: row.segment,
      preferredContact: row.preferred_contact,
      notes: row.notes,
      favoriteBrands: row.favorite_brands,
      lastContact: row.last_contact,
      status: row.status,
      privacyProfile,
    };
  }

  private mapQuoteRow(row: QuoteRow): QuoteRecord {
    return {
      id: row.id,
      customerName: row.customer_name,
      projectType: row.project_type,
      value: Number(row.value),
      stage: row.stage === 'confermato' ? 'ordine' : row.stage,
      dueDate: row.due_date,
      discountAmount: row.discount_amount != null ? Number(row.discount_amount) : undefined,
      isAnonymous: row.is_anonymous != null ? Boolean(row.is_anonymous) : undefined,
      history: Array.isArray(row.history) && row.history.length ? row.history : undefined,
    };
  }

  private mapAppointmentRow(row: AppointmentRow): AppointmentRecord {
    return {
      id: row.id,
      title: row.title,
      customerName: row.customer_name,
      appointmentType: row.appointment_type,
      locationType: row.location_type,
      scheduledAt: row.scheduled_at,
      durationMinutes: Number(row.duration_minutes),
      technician: row.technician,
      linkedQuoteId: row.linked_quote_id,
      status: row.status,
    };
  }

  private mapInventoryItemRow(row: InventoryItemRow): InventoryItemRecord {
    return {
      id: row.id,
      sku: row.sku,
      barcode: row.barcode ?? '',
      name: row.name,
      category: row.category,
      usageType: row.usage_type ?? 'rivendita',
      stock: Number(row.stock),
      minStock: Number(row.min_stock),
      unitCost: Number(row.unit_cost),
      salePrice: Number(row.sale_price ?? 0),
      supplier: row.supplier,
      location: row.location,
      cableRolls: Number(row.cable_rolls ?? 0) || null,
      cableMetersPerRoll: Number(row.cable_meters_per_roll ?? 0) || null,
      status: row.status,
    };
  }

  private syncCashProductsForInventoryItem(item: InventoryItemRecord): void {
    const linkedProducts = this.cashProducts().filter((product) => product.linkedInventoryItemId === item.id);

    if (!linkedProducts.length) {
      return;
    }

    this.cashProducts.update((items) =>
      items.map((product) =>
        product.linkedInventoryItemId === item.id
          ? {
            ...product,
            price: item.salePrice,
          }
          : product,
      ),
    );

    for (const product of linkedProducts) {
      this.queueRemoteSync('cash-product', {
        ...product,
        price: item.salePrice,
      });
    }
  }

  private mapCashProductRow(row: CashProductRow): CashRegisterProductRecord {
    return {
      id: row.id,
      name: row.name,
      category: row.category,
      price: Number(row.price),
      shortcut: row.shortcut,
      pricingMode: row.pricing_mode,
      linkedInventoryItemId: row.linked_inventory_item_id,
    };
  }

  private mapCashTransactionRow(row: CashTransactionRow): CashTransactionRecord {
    return {
      id: row.id,
      reference: row.reference,
      clientId: row.client_id,
      customerName: row.customer_name,
      documentType: row.document_type ?? 'scontrino',
      paymentMethod: row.payment_method,
      status: row.status,
      createdAt: row.created_at,
      notes: row.notes,
      receivedAmount: Number(row.received_amount),
      total: Number(row.total),
      changeAmount: Number(row.change_amount),
      discountAmount: Number(row.discount_amount ?? 0),
      discountNote: String(row.discount_note ?? ''),
      receiptNumber: row.receipt_number ?? null,
      invoiceNumber: row.invoice_number ?? null,
      linkedQuoteId: row.linked_quote_id ?? null,
      paymentSplit: row.payment_split ?? null,
      settledAt: row.settled_at ?? null,
      lines: (row.lines ?? []).map((line) => ({
        ...line,
        excludeFromReceipt: line.excludeFromReceipt ?? false,
      })),
    };
  }

  private resolveCashChangeAmount(
    paymentMethod: CashTransactionRecord['paymentMethod'],
    receivedAmount: number,
    total: number,
    paymentSplit: CashPaymentSplit | null,
  ): number {
    if (paymentMethod === 'contanti') {
      return Math.max(receivedAmount - total, 0);
    }

    if (paymentMethod === 'misto' && paymentSplit) {
      return Math.max(receivedAmount - paymentSplit.contanti, 0);
    }

    return 0;
  }

  private resolveElectronicMethod(
    paymentMethod: CashTransactionRecord['paymentMethod'],
    paymentSplit: CashPaymentSplit | null,
    electronicMethod: CashTransactionRecord['electronicMethod'],
  ): CashTransactionRecord['electronicMethod'] {
    if (paymentMethod === 'pos') {
      return electronicMethod ?? 'bancomat';
    }

    if (paymentMethod === 'misto') {
      const method = paymentSplit?.elettronicoMethod ?? null;
      return method === 'bonifico' ? null : method;
    }

    return null;
  }

  private mapCashShiftRow(row: CashShiftRow): CashShiftRecord {
    return {
      id: row.id,
      label: row.label,
      openedAt: row.opened_at,
      closedAt: row.closed_at,
      closureNumber: Number((row as unknown as Record<string, unknown>)['closure_number'] ?? 0),
      transactionsCount: Number(row.transactions_count),
      paidTotal: Number(row.paid_total),
      suspendedTotal: Number(row.suspended_total),
      receiptNumbers: ((row as unknown as Record<string, unknown>)['receipt_numbers'] as number[]) ?? [],
      invoiceNumbers: ((row as unknown as Record<string, unknown>)['invoice_numbers'] as number[]) ?? [],
      byMethod: row.by_method,
    };
  }

  private mapServiceTicketRow(row: ServiceTicketRow): ServiceTicketRecord {
    return {
      id: row.id,
      title: row.title,
      customerName: row.customer_name,
      insertedAt: row.inserted_at ?? row.created_at.slice(0, 10),
      serviceType: row.service_type,
      locationType: row.location_type,
      priority: row.priority,
      status: row.status,
      technician: row.technician,
      linkedQuoteId: row.linked_quote_id,
      linkedAppointmentId: row.linked_appointment_id,
      materialSummary: row.material_summary,
      materialCost: Number(row.material_cost),
      materialLines: row.material_lines ?? [],
      workSummary: row.work_summary,
      notes: row.notes ?? '',
      resolutionStatus: row.resolution_status,
      closedAt: row.closed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at ?? null,
    };
  }

  // ===== Portale Dipendenti v2: map row -> CashOperatorRecord =====
  private mapCashOperatorRow(row: CashOperatorRow): CashOperatorRecord {
    return {
      id: row.id,
      name: row.name,
      role: row.role,
      active: row.active,
      employmentType: row.employment_type,
      jobTitle: row.job_title,
      contractHoursWeekly: Number(row.contract_hours_weekly) || 0,
      shiftPatterns: row.shift_patterns ?? [
        { lun: '', mar: '', mer: '', gio: '', ven: '', sab: '', dom: '' },
      ],
      shiftCycleStartDate: row.shift_cycle_start_date ?? new Date().toISOString().slice(0, 10),
      defaultWeeklyShift: row.default_weekly_shift ?? {
        lun: '', mar: '', mer: '', gio: '', ven: '', sab: '', dom: '',
      },
      epPortalEnabled: !!row.ep_portal_enabled,
      epPortalUsername: row.ep_portal_username ?? null,
      epPortalPasswordHash: row.ep_portal_password_hash ?? null,
      epPortalAccessRevokedAt: row.ep_portal_access_revoked_at ?? null,
      epPortalLastLoginAt: row.ep_portal_last_login_at ?? null,
    };
  }

  // ===== Portale Dipendenti v2: map row -> PortalCommunicationRecord =====
  private mapPortalCommunicationRow(row: PortalCommunicationRow): PortalCommunicationRecord {
    return {
      id: row.id,
      createdAt: row.created_at,
      createdBy: row.created_by ?? 'Sistema',
      title: row.title,
      body: row.body ?? '',
      priority: row.priority,
      targetTechnicianIds: Array.isArray(row.target_technician_ids) ? row.target_technician_ids : [],
      linkedQuoteId: row.linked_quote_id ?? null,
      linkedAppointmentId: row.linked_appointment_id ?? null,
      status: row.status,
      lines: Array.isArray(row.lines) ? (row.lines as PortalCommunicationLine[]) : [],
      readBy: Array.isArray(row.read_by) ? (row.read_by as PortalCommunicationRecord['readBy']) : [],
    };
  }

  private resolveInventoryStatus(
    stock: number,
    minStock: number,
  ): InventoryItemRecord['status'] {
    if (stock <= 0) {
      return 'esaurito';
    }

    if (stock <= minStock) {
      return 'bassa-scorta';
    }

    return 'disponibile';
  }

  private registerWarehousePosition(code: string, inventoryItemId: string): void {
    const normalizedCode = code.trim().toUpperCase();

    if (!normalizedCode) {
      return;
    }

    const [zone = 'A', shelf = '01', level = '01'] = normalizedCode.split('-');
    const existingPosition = this.warehousePositions().find((position) => position.code === normalizedCode);

    if (existingPosition) {
      this.warehousePositions.update((items) =>
        items.map((position) =>
          position.id === existingPosition.id
            ? {
              ...position,
              occupiedInventoryItemIds: Array.from(
                new Set([...position.occupiedInventoryItemIds, inventoryItemId]),
              ),
            }
            : position,
        ),
      );
      return;
    }

    this.warehousePositions.update((items) => [
      {
        id: `wpos-${crypto.randomUUID()}`,
        code: normalizedCode,
        zone,
        shelf,
        level,
        occupiedInventoryItemIds: [inventoryItemId],
      },
      ...items,
    ]);
  }

  private appendWarehouseAudit(entry: Omit<WarehouseAuditRecord, 'id'>): void {
    this.warehouseAuditLog.update((items) => [
      {
        id: `waudit-${crypto.randomUUID()}`,
        ...entry,
      },
      ...items,
    ]);
  }

  private appendExpenseAudit(entry: Omit<ExpenseAuditRecord, 'id'>): void {
    this.expenseAuditLog.update((items) => [
      {
        id: `exp-audit-${crypto.randomUUID()}`,
        ...entry,
      },
      ...items,
    ]);
  }

  private addMonthsToDate(date: string, months: number): string {
    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) {
      return date;
    }

    parsed.setMonth(parsed.getMonth() + months);
    return parsed.toISOString().slice(0, 10);
  }

  private canExpense(permission: ExpensePermission): boolean {
    return this.expensePermissions()[permission];
  }

  private resolveExpensePermissions(role: AppUserRole): Record<ExpensePermission, boolean> {
    if (role === 'admin') {
      return {
        'expense:view': true,
        'expense:create': true,
        'expense:update': true,
        'expense:delete': true,
        // ⭐ System:manage: solo admin gestisce provider pagamento integrati
        'system:manage': true,
      };
    }

    if (role === 'finance') {
      return {
        'expense:view': true,
        'expense:create': true,
        'expense:update': true,
        'expense:delete': false,
        // Finance non tocca IBAN/API key dei provider: solo visualizza
        'system:manage': false,
      };
    }

    if (role === 'operations') {
      return {
        'expense:view': true,
        'expense:create': true,
        'expense:update': false,
        'expense:delete': false,
        'system:manage': false,
      };
    }

    return {
      'expense:view': true,
      'expense:create': false,
      'expense:update': false,
      'expense:delete': false,
      'system:manage': false,
    };
  }
}
