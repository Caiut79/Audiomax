-- ============================================================================
--  AUDIOMAX · Schema "extra" (tabelle non ancora sincronizzate dal gestionale)
-- ----------------------------------------------------------------------------
--  Questo script è ADDITIVO e IDEMPOTENTE: può essere eseguito più volte senza
--  effetti collaterali. Serve a predisporre su Supabase le tabelle che nel
--  gestionale vivono (oggi) solo in localStorage, in modo che una successiva
--  estensione del layer di sincronizzazione possa risalire anche questi dati.
--
--  Contenuto:
--   1) Trigger `updated_at` automatico sulle tabelle principali (renderà la
--      colonna affidabile per la risoluzione dei conflitti: oggi resta al
--      valore di creazione perché nessun UPDATE la aggiorna).
--   2) Creazione delle tabelle mancanti (profilo azienda, impostazioni cassa,
--      portale, chiusure negozio, ferie/presenze, provider pagamento, ecc.)
--      con colonna `tenant_id`, `updated_at` e RLS "publishable".
--   3) Allineamento delle tabelle spese storiche (nomi italiani): aggiunta di
--      `tenant_id`/`updated_at` + RLS, così non restano fuori dall'isolamento
--      multi-azienda.
--
--  Esecuzione: incollare l'intero file nell'SQL Editor di Supabase e premere Run.
-- ============================================================================

-- ============================================================================
-- 1) TRIGGER `updated_at` AUTOMATICO
-- ----------------------------------------------------------------------------
--  Aggiorna `updated_at` a `now()` ad ogni UPDATE. Necessario perché gli upsert
--  lato client non inviano la colonna: senza trigger resterebbe il timestamp di
--  creazione e la risoluzione conflitti basata su `updated_at` sarebbe errata.
-- ============================================================================
create or replace function public.crm_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t text;
  tabelle text[] := array[
    'crm_clients',
    'crm_quotes',
    'crm_appointments',
    'crm_inventory_items',
    'crm_inventory_lots',
    'crm_inventory_movements',
    'crm_inventory_positions',
    'crm_inventory_purchases',
    'crm_inventory_adjustments',
    'crm_inventory_audit_log',
    'crm_cash_products',
    'crm_cash_transactions',
    'crm_cash_shifts',
    'crm_service_tickets',
    'crm_ep_warehouse_ddts'
  ];
begin
  foreach t in array tabelle loop
    -- La colonna è aggiunta in modo idempotente (potrebbe già esistere).
    execute format('alter table public.%I add column if not exists updated_at timestamptz not null default now()', t);
    execute format('drop trigger if exists %I on public.%I', 'trg_' || t || '_touch', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.crm_touch_updated_at()',
      'trg_' || t || '_touch', t
    );
  end loop;
end $$;

-- ============================================================================
-- 2) TABELLE MANCANTI
-- ============================================================================

-- ─── Profilo azienda (singleton per azienda) ───
create table if not exists public.crm_company_profile (
  tenant_id uuid primary key references public.app_accounts(id) on delete cascade,
  legal_name text not null default '',
  vat_number text not null default '',
  tax_code text not null default '',
  address text not null default '',
  postal_code text not null default '',
  city text not null default '',
  province text not null default '',
  country text not null default 'IT',
  sdi_code text not null default '',
  pec text not null default '',
  phone text not null default '',
  email text not null default '',
  website text not null default '',
  public_base_url text not null default '',
  iban text not null default '',
  invoice_footer_note text not null default '',
  fiscal_regime text not null default 'ordinario' check (fiscal_regime in ('ordinario', 'forfettario')),
  default_vat_rate numeric(5, 2) not null default 22,
  logo_url text,
  letterhead_font text,
  letterhead_color text,
  -- Sotto-oggetti mantenuti come jsonb (trasmissione fatture + invio email)
  invoice_transmission jsonb not null default '{}'::jsonb,
  email_delivery jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Impostazioni fiscali di cassa (singleton per azienda) ───
create table if not exists public.crm_cash_fiscal_settings (
  tenant_id uuid primary key references public.app_accounts(id) on delete cascade,
  next_receipt_number integer not null default 1,
  next_invoice_number integer not null default 1,
  next_closure_number integer not null default 1,
  register_type text not null default '',
  register_serial text not null default '',
  pos_debit_fee_percent numeric(5, 2) not null default 0,
  pos_credit_fee_percent numeric(5, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Impostazioni Portale Dipendenti (singleton per azienda) ───
create table if not exists public.crm_portal_settings (
  tenant_id uuid primary key references public.app_accounts(id) on delete cascade,
  inventory_write_mode text not null default 'solo-lettura'
    check (inventory_write_mode in ('solo-lettura', 'aggiorna', 'aggiungi')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Chiusure settimanali negozio (singleton per azienda, mappa giorno→bool) ───
create table if not exists public.crm_store_closing_days (
  tenant_id uuid primary key references public.app_accounts(id) on delete cascade,
  weekly jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Aperture straordinarie ───
create table if not exists public.crm_store_extra_openings (
  id text primary key,
  tenant_id uuid references public.app_accounts(id) on delete cascade,
  opening_date date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Chiusure collettive (periodi) ───
create table if not exists public.crm_store_bulk_closures (
  id text primary key,
  tenant_id uuid references public.app_accounts(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Categorie di servizio ───
create table if not exists public.crm_service_categories (
  id text primary key,
  tenant_id uuid references public.app_accounts(id) on delete cascade,
  label text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Ferie / permessi dipendenti ───
create table if not exists public.crm_employee_leaves (
  id text primary key,
  tenant_id uuid references public.app_accounts(id) on delete cascade,
  employee_id text not null,
  employee_name text not null default '',
  leave_type text not null check (leave_type in ('ferie', 'permesso', 'malattia')),
  start_date date not null,
  end_date date not null,
  note text not null default '',
  status text not null default 'programmata' check (status in ('programmata', 'approvata')),
  return_shift_pattern_index integer,
  start_time_minutes integer,
  end_time_minutes integer,
  hours numeric(8, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Presenze dipendenti ───
create table if not exists public.crm_employee_attendance (
  id text primary key,
  tenant_id uuid references public.app_accounts(id) on delete cascade,
  employee_id text not null,
  employee_name text not null default '',
  attendance_date date not null,
  status text not null check (status in ('lavorato', 'riposo', 'assenza')),
  planned_shift text not null default '',
  planned_minutes integer not null default 0,
  actual_start_time text not null default '',
  actual_end_time text not null default '',
  break_minutes integer not null default 0,
  worked_minutes integer not null default 0,
  overtime_minutes integer not null default 0,
  note text not null default '',
  manual_override boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Provider di pagamento integrati (Stripe, Satispay, Adyen, ...) ───
create table if not exists public.crm_payment_providers (
  id text primary key,
  tenant_id uuid references public.app_accounts(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('esterno', 'integrato')),
  code text not null default '',
  description text not null default '',
  api_publishable_key text not null default '',
  connected_bank_account_iban text not null default '',
  connected_bank_account_label text not null default '',
  auto_supported boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Audit log spese ───
create table if not exists public.crm_expense_audit_log (
  id text primary key,
  tenant_id uuid references public.app_accounts(id) on delete cascade,
  entity_type text not null check (entity_type in ('expense', 'installment', 'notification', 'supplier', 'category')),
  entity_id text not null,
  action text not null check (action in ('create', 'update', 'delete', 'status-change', 'payment')),
  detail text not null default '',
  actor text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- 3) TABELLE SPESE STORICHE — allineamento multi-tenant
-- ----------------------------------------------------------------------------
--  Le tabelle con nomi italiani non iniziano con `crm_` e quindi NON sono state
--  toccate da audiomax_multi_tenant.sql: senza `tenant_id` non sarebbero
--  isolabili per azienda. Aggiungiamo la colonna + RLS.
-- ============================================================================
do $$
declare
  t text;
  tabelle text[] := array[
    'categorie_spese',
    'fornitori',
    'metodi_pagamento',
    'registro_spese',
    'spese_rateali',
    'notifiche'
  ];
begin
  foreach t in array tabelle loop
    -- Solo se la tabella esiste già (creata da audiomax_state.sql).
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I add column if not exists tenant_id uuid', t);
      execute format('alter table public.%I add column if not exists updated_at timestamptz not null default now()', t);
      execute format('create index if not exists %I on public.%I (tenant_id)', t || '_tenant_id_idx', t);
      execute format('drop trigger if exists %I on public.%I', 'trg_' || t || '_touch', t);
      execute format(
        'create trigger %I before update on public.%I for each row execute function public.crm_touch_updated_at()',
        'trg_' || t || '_touch', t
      );
    end if;
  end loop;
end $$;

-- ============================================================================
-- 4) ROW LEVEL SECURITY — policy "publishable" (anon) su tutte le tabelle
-- ----------------------------------------------------------------------------
--  Stesso pattern delle tabelle principali: la chiave pubblica (anon) può
--  leggere/scrivere. L'isolamento per azienda è garantito dal filtro
--  `tenant_id` applicato lato client e (quando attivo) dall'auth Supabase.
-- ============================================================================
do $$
declare
  t text;
  tabelle text[] := array[
    'crm_company_profile',
    'crm_cash_fiscal_settings',
    'crm_portal_settings',
    'crm_store_closing_days',
    'crm_store_extra_openings',
    'crm_store_bulk_closures',
    'crm_service_categories',
    'crm_employee_leaves',
    'crm_employee_attendance',
    'crm_payment_providers',
    'crm_expense_audit_log',
    'categorie_spese',
    'fornitori',
    'metodi_pagamento',
    'registro_spese',
    'spese_rateali',
    'notifiche'
  ];
begin
  foreach t in array tabelle loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists %I on public.%I', 'publishable_read_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'publishable_insert_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'publishable_update_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'publishable_delete_' || t, t);

    execute format('create policy %I on public.%I for select to anon using (true)', 'publishable_read_' || t, t);
    execute format('create policy %I on public.%I for insert to anon with check (true)', 'publishable_insert_' || t, t);
    execute format('create policy %I on public.%I for update to anon using (true) with check (true)', 'publishable_update_' || t, t);
    execute format('create policy %I on public.%I for delete to anon using (true)', 'publishable_delete_' || t, t);
  end loop;
end $$;

-- ============================================================================
-- 5) TRIGGER updated_at anche sulle nuove tabelle (dove la colonna esiste)
-- ============================================================================
do $$
declare
  t text;
  tabelle text[] := array[
    'crm_company_profile',
    'crm_cash_fiscal_settings',
    'crm_portal_settings',
    'crm_store_closing_days',
    'crm_store_extra_openings',
    'crm_store_bulk_closures',
    'crm_service_categories',
    'crm_employee_leaves',
    'crm_employee_attendance',
    'crm_payment_providers',
    'crm_expense_audit_log'
  ];
begin
  foreach t in array tabelle loop
    execute format('drop trigger if exists %I on public.%I', 'trg_' || t || '_touch', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.crm_touch_updated_at()',
      'trg_' || t || '_touch', t
    );
  end loop;
end $$;

-- ============================================================================
-- 6) INDICI utili per il filtro per azienda sulle nuove tabelle
-- ============================================================================
create index if not exists crm_store_extra_openings_tenant_idx on public.crm_store_extra_openings (tenant_id);
create index if not exists crm_store_bulk_closures_tenant_idx on public.crm_store_bulk_closures (tenant_id);
create index if not exists crm_service_categories_tenant_idx on public.crm_service_categories (tenant_id);
create index if not exists crm_employee_leaves_tenant_idx on public.crm_employee_leaves (tenant_id);
create index if not exists crm_employee_attendance_tenant_idx on public.crm_employee_attendance (tenant_id);
create index if not exists crm_payment_providers_tenant_idx on public.crm_payment_providers (tenant_id);
create index if not exists crm_expense_audit_log_tenant_idx on public.crm_expense_audit_log (tenant_id);

-- ============================================================================
-- 7) COLONNE AGGIUNTIVE — allineamento al modello dati del client
-- ----------------------------------------------------------------------------
--  I record del gestionale includono campi non previsti dalle tabelle storiche
--  (es. barcode/prezzo di vendita sui lotti, reperibilità del provider di
--  pagamento sulle spese, dettagli di calcolo IVA). Senza queste colonne
--  l'upsert della riga fallirebbe con "column not found" (PGRST204/42703).
--  Tutte `if not exists`: rieseguire lo script non ha effetti collaterali.
-- ============================================================================
alter table if exists public.crm_inventory_lots
  add column if not exists barcode text not null default '';
alter table if exists public.crm_inventory_lots
  add column if not exists sale_price numeric(12, 2) not null default 0;

alter table if exists public.metodi_pagamento
  add column if not exists payment_provider_id text;

alter table if exists public.registro_spese
  add column if not exists amount_already_ivato boolean not null default true;
alter table if exists public.registro_spese
  add column if not exists amount_split_vat boolean not null default true;
alter table if exists public.registro_spese
  add column if not exists amount_is_reverse_charge boolean not null default false;
alter table if exists public.registro_spese
  add column if not exists payment_provider_id text;
alter table if exists public.registro_spese
  add column if not exists payment_execution text;
alter table if exists public.registro_spese
  add column if not exists payment_auto_start_date date;
alter table if exists public.registro_spese
  add column if not exists payment_notes text;
alter table if exists public.registro_spese
  add column if not exists payment_modified_at timestamptz;
