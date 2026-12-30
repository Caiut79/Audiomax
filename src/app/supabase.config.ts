/**
 * Quadro di autenticazione usato dal gestionale.
 *
 * - `false` (default): login custom con hash PBKDF2 verificato lato client
 *   (comportamento storico, nessuna dipendenza da Supabase Auth).
 * - `true`: login tramite Supabase Auth (`signInWithPassword` / `signUp`).
 *   È la modalità necessaria per l'isolamento multi-tenant: le policy Row
 *   Level Security possono filtrare per azienda solo se il database conosce
 *   l'identità di chi chiama (`auth.uid()`).
 *
 * ⚠️ Attivare SOLO dopo aver completato la procedura descritta nella guida
 * `supabase/GUIDA-SUPABASE-AUTH.md` (provider Email, Access Token Hook,
 * utenti auth per gli account esistenti). Altrimenti nessun account
 * riuscirebbe più ad accedere.
 */
export const supabaseAuthEnabled = true;

/**
 * Portale Dipendenti via RPC server-side (SECURITY DEFINER).
 *
 * - `false` (default): comportamento storico — il portale usa la chiave anon e
 *   scarica le tabelle `crm_*` con il filtro tenant applicato SOLO lato client.
 * - `true`: login e dati passano dalle RPC `ep_portal_*` (token di sessione per
 *   operatore); il client NON scarica l'intero database, riceve solo i dati
 *   dell'azienda dell'operatore e le scritture sono validate lato server.
 *
 * ⚠️ Attivare SOLO dopo aver eseguito lo script
 * `supabase/audiomax_portale_rpc.sql` dall'SQL Editor di Supabase. Finché è
 * `false` NULLA cambia nel comportamento attuale (analogo a supabaseAuthEnabled).
 */
export const portalRpcEnabled = true;

/**
 * Override a runtime (opzionale).
 *
 * I valori di default restano questi, ma possono essere sostituiti SENZA
 * ricompilare il bundle definendo, PRIMA del caricamento dell'app:
 *
 *   <script>window.__AUDIOMAX_CONFIG__ = { supabaseUrl: '...', supabaseKey: '...' };</script>
 *
 * Utile per ruotare la chiave pubblica o cambiare progetto Supabase servendo un
 * piccolo file di configurazione accanto all'app (desktop/web).
 */
interface RuntimeSupabaseConfig {
  supabaseUrl?: string;
  supabaseKey?: string;
  /**
   * Token condiviso per il server LAN (`state-server.mjs`).
   * Va valorizzato SOLO se il server è stato avviato con lo stesso valore in
   * `AUDIOMAX_LAN_TOKEN`. Se resta vuoto, le richieste al server LAN partono
   * senza token e il comportamento è identico a prima (nessun impatto).
   */
  lanToken?: string;
}

function readRuntimeConfig(): RuntimeSupabaseConfig {
  const globalScope = globalThis as typeof globalThis & { __AUDIOMAX_CONFIG__?: RuntimeSupabaseConfig };
  return globalScope.__AUDIOMAX_CONFIG__ ?? {};
}

const runtimeConfig = readRuntimeConfig();

/** Token opzionale per il server LAN (vuoto = protezione non attiva). */
export const lanSyncToken = runtimeConfig.lanToken?.trim() || '';

export const supabaseConfig = {
  // Fallback ai valori storici: il comportamento non cambia se l'override non è presente.
  url: runtimeConfig.supabaseUrl?.trim() || 'https://xcwzjjxzazoummpezrdx.supabase.co',
  publishableKey: runtimeConfig.supabaseKey?.trim() || 'sb_publishable_ZqHEyRxNUSCJg5WpPNKoCw_Ja7MmyAF',
  tables: {
    // ===== Account e licenze (multi-azienda) =====
    accounts: 'app_accounts',
    // Accessi gestionali dedicati (titolare / operativo), distinti dal Portale Dipendenti
    staffAccounts: 'app_staff_accounts',
    clients: 'crm_clients',
    quotes: 'crm_quotes',
    appointments: 'crm_appointments',
    inventoryItems: 'crm_inventory_items',
    cashProducts: 'crm_cash_products',
    cashTransactions: 'crm_cash_transactions',
    cashShifts: 'crm_cash_shifts',
    serviceTickets: 'crm_service_tickets',
    cashOperators: 'crm_cash_operators',
    // ===== Portale Dipendenti v1 =====
    warehouseDdts: 'crm_ep_warehouse_ddts',
    pendingServices: 'crm_ep_pending_services',
    warehouseOrders: 'crm_ep_warehouse_orders',
    // ===== Portale Dipendenti v2 =====
    portalCommunications: 'crm_ep_portal_communications',
    // ===== Collezioni "estese" (magazzino di dettaglio, spese, HR, provider) =====
    inventoryLots: 'crm_inventory_lots',
    inventoryMovements: 'crm_inventory_movements',
    inventoryPositions: 'crm_inventory_positions',
    inventoryPurchases: 'crm_inventory_purchases',
    inventoryAdjustments: 'crm_inventory_adjustments',
    inventoryAuditLog: 'crm_inventory_audit_log',
    expenseCategories: 'categorie_spese',
    expenseSuppliers: 'fornitori',
    expensePaymentMethods: 'metodi_pagamento',
    expenseRecords: 'registro_spese',
    expenseInstallments: 'spese_rateali',
    expenseNotifications: 'notifiche',
    expenseAuditLog: 'crm_expense_audit_log',
    paymentProviders: 'crm_payment_providers',
    employeeLeaves: 'crm_employee_leaves',
    employeeAttendance: 'crm_employee_attendance',
    storeExtraOpenings: 'crm_store_extra_openings',
    storeBulkClosures: 'crm_store_bulk_closures',
    serviceCategories: 'crm_service_categories',
  },
  remoteSyncEnabled: {
    // Tutte le tabelle opzionali del portale sono ora presenti su Supabase.
    // La sincronizzazione remota puo quindi restare attiva anche per queste sezioni.
    cashOperators: true,
    warehouseDdts: true,
    pendingServices: true,
    warehouseOrders: true,
    portalCommunications: true,
    // Collezioni "estese": se una tabella non esiste ancora su Supabase basta
    // mettere qui `false` per evitare le chiamate remote (niente errori in console).
    inventoryLots: true,
    inventoryMovements: true,
    inventoryPositions: true,
    inventoryPurchases: true,
    inventoryAdjustments: true,
    inventoryAuditLog: true,
    expenseCategories: true,
    expenseSuppliers: true,
    expensePaymentMethods: true,
    expenseRecords: true,
    expenseInstallments: true,
    expenseNotifications: true,
    expenseAuditLog: true,
    paymentProviders: true,
    employeeLeaves: true,
    employeeAttendance: true,
    storeExtraOpenings: true,
    storeBulkClosures: true,
    serviceCategories: true,
  },
};
