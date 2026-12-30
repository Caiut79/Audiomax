-- ============================================================================
-- AudioMax26 — Portale Dipendenti via RPC SECURITY DEFINER
-- ----------------------------------------------------------------------------
-- SCOPO
--   Eliminare l'accesso anon non filtrato del Portale Dipendenti: oggi chi apre
--   /portale-dipendenti scarica TUTTE le aziende. Questo script introduce un
--   livello RPC che:
--     1) verifica le credenziali lato server (mai l'hash nel client),
--     2) crea una sessione server-side (token) legata all'operatore e al tenant,
--     3) restituisce SOLO i dati dell'azienda dell'operatore (bootstrap),
--     4) esegue le scritture validate lato server.
--
-- DIPENDENZA DALLA "FASE B"
--   La FASE B (revoca dell'accesso diretto alle tabelle crm_* per anon) è
--   descritta in supabase/audiomax_auth_rls.sql (sezione 4 + "revoke ... anon").
--   NON viene applicata da questo script. Finché la FASE B non è attiva, il
--   vecchio client continua a funzionare e queste RPC sono additive.
--
-- ORDINE DI APPLICAZIONE
--   1. Eseguire QUESTO script (additivo, non blocca nulla).
--   2. Deployare il client con `portalRpcEnabled = true` in
--      src/app/supabase.config.ts.
--   3. SOLO DOPO, eseguire la FASE B per rimuovere l'accesso anon alle tabelle.
--
-- Lo script è idempotente: può essere rieseguito senza danni.
-- È ADDITIVO e SICURO: non modifica né cancella dati esistenti.
-- ============================================================================


-- 0) Estensione per digest SHA-256 (pgcrypto) usata per l'hash password.
create extension if not exists pgcrypto;


-- ============================================================================
-- 1) TABELLA SESSIONI PORTAIE
-- ============================================================================
-- RLS attiva e NESSUNA policy: la tabella è accessibile SOLO dalle funzioni
-- SECURITY DEFINER qui sotto, mai direttamente dalla chiave anon.
--
-- Nota su operator_id: gli id degli operatori nel database sono TESTUALI
-- (generati dal client come 'cash-op-<uuid>'), quindi la colonna è text e non
-- uuid; tenant_id resta uuid (coincide con app_accounts.id / tenant delle crm_*).
create table if not exists public.crm_ep_portal_sessions (
  token       uuid primary key default gen_random_uuid(),
  operator_id text not null,
  tenant_id   uuid not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create index if not exists crm_ep_portal_sessions_operator_idx
  on public.crm_ep_portal_sessions (operator_id);

alter table public.crm_ep_portal_sessions enable row level security;


-- ============================================================================
-- 1bis) TABELLA TENTATIVI DI LOGIN (rate limiting)
-- ============================================================================
-- Contatore dei tentativi di login falliti per username, per limitare gli
-- attacchi brute-force. Come per le sessioni: RLS attiva e NESSUNA policy,
-- quindi accessibile SOLO dalle funzioni SECURITY DEFINER di questo script.
create table if not exists public.crm_ep_portal_login_attempts (
  username        text primary key,
  failed_count    integer not null default 0,
  first_failed_at timestamptz not null default now(),
  locked_until    timestamptz,
  updated_at      timestamptz not null default now()
);

alter table public.crm_ep_portal_login_attempts enable row level security;


-- ============================================================================
-- 2) HELPER: sessione valida per token
-- ============================================================================
-- Restituisce la riga di sessione se esiste, non è scaduta E l'operatore è
-- ancora abilitato al portale. Il controllo sull'operatore rende la REVOCA
-- IMMEDIATA: appena ep_portal_access_revoked_at viene valorizzato (o l'operatore
-- viene disabilitato/cambiato ruolo), ogni RPC del portale smette di funzionare
-- senza attendere la scadenza del token.
create or replace function public.ep_portal_session(p_token uuid)
returns public.crm_ep_portal_sessions
language sql
stable
security definer
set search_path = public
as $$
  select s.*
  from public.crm_ep_portal_sessions s
  join public.crm_cash_operators o
    on o.id = s.operator_id
   and o.tenant_id = s.tenant_id
  where s.token = p_token
    and s.expires_at > now()
    and o.active = true
    and o.role = 'tecnico'
    and o.ep_portal_enabled = true
    and o.ep_portal_access_revoked_at is null
  limit 1;
$$;


-- ============================================================================
-- 3) LOGIN PORTAIE
-- ============================================================================
-- Verifica username + hash password lato server. In caso di successo crea la
-- sessione e ritorna il token + l'operatore (SENZA hash password).
-- Anti-enumerazione: in caso di fallimento ritorna {'ok': false} senza dettagli
-- su quale campo sia errato (il campo 'locked' segnala solo il blocco temporaneo).
--
-- RATE LIMITING: dopo c_max_attempts tentativi falliti consecutivi per lo stesso
-- username, il login viene bloccato per c_lock (blocco temporaneo). Il contatore
-- si azzera al primo login riuscito o dopo c_window dall'ultimo fallimento.
create or replace function public.ep_portal_login(
  p_username text,
  p_password text,
  p_ttl_ms   bigint default 7200000
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  -- Schema hash allineato al client: base64( SHA-256( salt + password ) )
  c_salt         constant text := 'AUDIOMAX_EP_V2_SALT_2026';
  -- Rate limiting: max tentativi falliti, finestra di conteggio e durata blocco.
  c_max_attempts constant integer  := 5;
  c_window       constant interval := interval '15 minutes';
  c_lock         constant interval := interval '15 minutes';
  v_username     text;
  v_attempt      public.crm_ep_portal_login_attempts%rowtype;
  v_had_attempt  boolean;
  v_count        integer;
  v_first        timestamptz;
  v_hash         text;
  v_op           public.crm_cash_operators%rowtype;
  v_token        uuid;
  v_expires      timestamptz;
  v_operator     jsonb;
begin
  v_username := lower(trim(coalesce(p_username, '')));

  -- Igiene: rimuove le sessioni scadute (evita l'accumulo nella tabella).
  delete from public.crm_ep_portal_sessions where expires_at < now();
  -- Igiene: rimuove i contatori di tentativi vecchi e non più in blocco.
  delete from public.crm_ep_portal_login_attempts
   where locked_until is null
     and updated_at < now() - interval '1 day';

  -- Rate limiting: se esiste un blocco ancora attivo per questo username, nega.
  select *
    into v_attempt
  from public.crm_ep_portal_login_attempts a
  where a.username = v_username;
  v_had_attempt := found;

  if v_had_attempt and v_attempt.locked_until is not null and v_attempt.locked_until > now() then
    return jsonb_build_object(
      'ok', false,
      'locked', true,
      'retry_after_secs', ceil(extract(epoch from (v_attempt.locked_until - now())))::int
    );
  end if;

  v_hash := encode(digest(c_salt || coalesce(p_password, ''), 'sha256'), 'base64');

  select *
    into v_op
  from public.crm_cash_operators o
  where lower(o.ep_portal_username) = v_username
    and o.ep_portal_password_hash = v_hash
    and o.active = true
    and o.role = 'tecnico'
    and o.ep_portal_enabled = true
    and o.ep_portal_access_revoked_at is null
  limit 1;

  if not found then
    -- Tentativo fallito: aggiorna il contatore e valuta il blocco temporaneo.
    if not v_had_attempt then
      insert into public.crm_ep_portal_login_attempts
        (username, failed_count, first_failed_at, locked_until, updated_at)
      values (v_username, 1, now(), null, now());
      -- Nessun dettaglio: evita l'enumerazione degli username.
      return jsonb_build_object('ok', false);
    end if;

    v_count := v_attempt.failed_count + 1;
    v_first := v_attempt.first_failed_at;
    -- Finestra scaduta: il conteggio riparte da capo.
    if v_first < now() - c_window then
      v_count := 1;
      v_first := now();
    end if;

    if v_count >= c_max_attempts then
      update public.crm_ep_portal_login_attempts
         set failed_count = v_count,
             first_failed_at = v_first,
             locked_until = now() + c_lock,
             updated_at = now()
       where username = v_username;
      return jsonb_build_object(
        'ok', false,
        'locked', true,
        'retry_after_secs', ceil(extract(epoch from c_lock))::int
      );
    end if;

    update public.crm_ep_portal_login_attempts
       set failed_count = v_count,
           first_failed_at = v_first,
           updated_at = now()
     where username = v_username;
    return jsonb_build_object('ok', false);
  end if;

  -- Login riuscito: azzera i tentativi falliti per questo username.
  if v_had_attempt then
    delete from public.crm_ep_portal_login_attempts where username = v_username;
  end if;

  -- Scadenza sessione = now() + TTL (in millisecondi).
  v_expires := now() + make_interval(secs => coalesce(p_ttl_ms, 7200000)::double precision / 1000.0);

  insert into public.crm_ep_portal_sessions (operator_id, tenant_id, expires_at)
  values (v_op.id, v_op.tenant_id, v_expires)
  returning token into v_token;

  -- Audit: marca l'ultimo login riuscito.
  update public.crm_cash_operators
    set ep_portal_last_login_at = now()
    where id = v_op.id;

  -- Operatore SENZA hash password (mai esporre l'hash al client).
  select to_jsonb(o) - 'ep_portal_password_hash'
    into v_operator
  from public.crm_cash_operators o
  where o.id = v_op.id;

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'expires_at', v_expires,
    'tenant_id', v_op.tenant_id,
    'operator', v_operator
  );
end;
$$;


-- ============================================================================
-- 4) LOGOUT PORTAIE
-- ============================================================================
-- Cancella la sessione associata al token.
create or replace function public.ep_portal_logout(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.crm_ep_portal_sessions where token = p_token;
  return jsonb_build_object('ok', true);
end;
$$;


-- ============================================================================
-- 5) BOOTSTRAP PORTAIE
-- ============================================================================
-- Restituisce UN SOLO jsonb con i soli dati dell'azienda (tenant_id) dell'operatore
-- della sessione. Ogni chiave è un array JSON (eventualmente vuoto).
create or replace function public.ep_portal_bootstrap(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session   public.crm_ep_portal_sessions;
  v_op_id     text;
  v_tenant    uuid;
  v_operator  jsonb;
begin
  v_session := public.ep_portal_session(p_token);
  if v_session.token is null then
    return jsonb_build_object('ok', false);
  end if;

  v_op_id  := v_session.operator_id;
  v_tenant := v_session.tenant_id;

  -- Operatore corrente (SENZA hash password).
  select to_jsonb(o) - 'ep_portal_password_hash'
    into v_operator
  from public.crm_cash_operators o
  where o.id = v_op_id
    and o.tenant_id = v_tenant;

  if v_operator is null then
    return jsonb_build_object('ok', false);
  end if;

  return jsonb_build_object(
    'ok', true,
    'operator', v_operator,

    -- Tutti gli operatori dell'azienda (servono per la lista tecnici), senza hash.
    'cash_operators', (
      select coalesce(
        jsonb_agg((to_jsonb(o) - 'ep_portal_password_hash') order by o.name),
        '[]'::jsonb)
      from public.crm_cash_operators o
      where o.tenant_id = v_tenant
    ),

    -- Clienti dell'azienda: stesse colonne selezionate dal client.
    'clients', (
      select coalesce(
        jsonb_agg(jsonb_build_object(
          'id', c.id,
          'name', c.name,
          'phone', c.phone,
          'email', c.email,
          'city', c.city,
          'address', c.address,
          'segment', c.segment,
          'preferred_contact', c.preferred_contact,
          'notes', c.notes,
          'favorite_brands', c.favorite_brands,
          'last_contact', c.last_contact,
          'status', c.status,
          'privacy_profile', c.privacy_profile
        ) order by c.last_contact desc),
        '[]'::jsonb)
      from public.crm_clients c
      where c.tenant_id = v_tenant
    ),

    -- Preventivi dell'azienda.
    'quotes', (
      select coalesce(
        jsonb_agg(to_jsonb(q) order by q.due_date asc),
        '[]'::jsonb)
      from public.crm_quotes q
      where q.tenant_id = v_tenant
    ),

    -- Appuntamenti dell'azienda: stesse colonne selezionate dal client.
    'appointments', (
      select coalesce(
        jsonb_agg(jsonb_build_object(
          'id', a.id,
          'title', a.title,
          'customer_name', a.customer_name,
          'appointment_type', a.appointment_type,
          'location_type', a.location_type,
          'scheduled_at', a.scheduled_at,
          'duration_minutes', a.duration_minutes,
          'technician', a.technician,
          'linked_quote_id', a.linked_quote_id,
          'status', a.status
        ) order by a.scheduled_at asc),
        '[]'::jsonb)
      from public.crm_appointments a
      where a.tenant_id = v_tenant
    ),

    -- Articoli di magazzino dell'azienda.
    'inventory_items', (
      select coalesce(
        jsonb_agg(jsonb_build_object(
          'id', i.id,
          'sku', i.sku,
          'name', i.name,
          'category', i.category,
          'stock', i.stock,
          'min_stock', i.min_stock,
          'unit_cost', i.unit_cost,
          'supplier', i.supplier,
          'location', i.location,
          'status', i.status
        ) order by i.name asc),
        '[]'::jsonb)
      from public.crm_inventory_items i
      where i.tenant_id = v_tenant
    ),

    -- Prodotti cassa dell'azienda.
    'cash_products', (
      select coalesce(
        jsonb_agg(jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'category', p.category,
          'price', p.price,
          'shortcut', p.shortcut,
          'pricing_mode', p.pricing_mode,
          'linked_inventory_item_id', p.linked_inventory_item_id
        ) order by p.name asc),
        '[]'::jsonb)
      from public.crm_cash_products p
      where p.tenant_id = v_tenant
    ),

    -- DDT: solo quelli creati dall'operatore (o dal sistema 'crm-ddt').
    'warehouse_ddts', (
      select coalesce(
        jsonb_agg(to_jsonb(d) order by d.created_at desc),
        '[]'::jsonb)
      from public.crm_ep_warehouse_ddts d
      where d.tenant_id = v_tenant
        and (d.created_by_operator_id = v_op_id or d.created_by_operator_id = 'crm-ddt')
    ),

    -- Servizi sospesi: solo quelli creati dall'operatore.
    'pending_services', (
      select coalesce(
        jsonb_agg(to_jsonb(s) order by s.created_at desc),
        '[]'::jsonb)
      from public.crm_ep_pending_services s
      where s.tenant_id = v_tenant
        and s.created_by_operator_id = v_op_id
    ),

    -- Ordini magazzino: solo quelli creati dall'operatore.
    'warehouse_orders', (
      select coalesce(
        jsonb_agg(to_jsonb(o) order by o.created_at desc),
        '[]'::jsonb)
      from public.crm_ep_warehouse_orders o
      where o.tenant_id = v_tenant
        and o.created_by_operator_id = v_op_id
    ),

    -- Comunicazioni portale: solo quelle che hanno l'operatore tra i destinatari.
    'portal_communications', (
      select coalesce(
        jsonb_agg(to_jsonb(pc) order by pc.created_at desc),
        '[]'::jsonb)
      from public.crm_ep_portal_communications pc
      where pc.tenant_id = v_tenant
        and (pc.target_technician_ids ? v_op_id)
    )
  );
end;
$$;


-- ============================================================================
-- 6) SCRITTURE PORTAIE (upsert/delete validati lato server)
-- ============================================================================
-- Entità consentite (whitelist): inventory_item, ddt, pending_service,
-- warehouse_order, portal_communication, quote, appointment.
-- Forza sempre tenant_id della sessione; per le entità "proprie" (ddt,
-- pending_service, warehouse_order) impone created_by_operator_id dell'operatore.
create or replace function public.ep_portal_write(
  p_token  uuid,
  p_entity text,
  p_op     text,
  p_row    jsonb,
  p_id     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session       public.crm_ep_portal_sessions;
  v_op_id         text;
  v_tenant        uuid;
  v_table         text;
  v_owns          boolean;
  v_id            text;
  v_existing      jsonb;
  v_defaults      jsonb;
  v_defaults_list text;
  v_merged        jsonb;
  v_set_list      text;
begin
  v_session := public.ep_portal_session(p_token);
  if v_session.token is null then
    return jsonb_build_object('ok', false, 'error', 'sessione non valida');
  end if;

  v_op_id  := v_session.operator_id;
  v_tenant := v_session.tenant_id;

  -- Whitelist entità → tabella (v_owns = true per le entità "proprie").
  case p_entity
    when 'inventory_item'       then v_table := 'crm_inventory_items';        v_owns := false;
    when 'ddt'                  then v_table := 'crm_ep_warehouse_ddts';      v_owns := true;
    when 'pending_service'      then v_table := 'crm_ep_pending_services';    v_owns := true;
    when 'warehouse_order'      then v_table := 'crm_ep_warehouse_orders';    v_owns := true;
    when 'portal_communication' then v_table := 'crm_ep_portal_communications'; v_owns := false;
    when 'quote'                then v_table := 'crm_quotes';                 v_owns := false;
    when 'appointment'          then v_table := 'crm_appointments';           v_owns := false;
    else
      return jsonb_build_object('ok', false, 'error', 'entita non consentita');
  end case;

  if p_op not in ('upsert', 'delete') then
    return jsonb_build_object('ok', false, 'error', 'operazione non consentita');
  end if;

  v_id := coalesce(nullif(trim(coalesce(p_row ->> 'id', '')), ''), p_id);
  if v_id is null then
    return jsonb_build_object('ok', false, 'error', 'id mancante');
  end if;

  -- ===== DELETE =====
  if p_op = 'delete' then
    execute format('select to_jsonb(t) from public.%I t where t.id = $1 and t.tenant_id = $2', v_table)
      into v_existing using v_id, v_tenant;

    if v_existing is null then
      return jsonb_build_object('ok', false, 'error', 'riga non trovata');
    end if;

    -- Entità proprie: solo il creatore (o il sistema) può cancellare.
    if v_owns and v_existing ->> 'created_by_operator_id' <> v_op_id
       and v_existing ->> 'created_by_operator_id' <> 'crm-ddt' then
      return jsonb_build_object('ok', false, 'error', 'non autorizzato');
    end if;

    execute format('delete from public.%I where id = $1 and tenant_id = $2', v_table)
      using v_id, v_tenant;

    return jsonb_build_object('ok', true);
  end if;

  -- ===== UPSERT =====
  -- Riga esistente (serve per il merge e per la verifica di proprietà).
  execute format('select to_jsonb(t) from public.%I t where t.id = $1', v_table)
    into v_existing using v_id;

  if v_owns and v_existing is not null
     and v_existing ->> 'created_by_operator_id' <> v_op_id
     and v_existing ->> 'created_by_operator_id' <> 'crm-ddt' then
    return jsonb_build_object('ok', false, 'error', 'non autorizzato');
  end if;

  -- Template dei valori di DEFAULT della tabella, per NON azzerare le colonne
  -- NOT NULL non inviate dal client (es. created_at).
  select string_agg(
           coalesce(c.column_default, 'null') || format(' as %I', c.column_name),
           ', ' order by c.ordinal_position)
    into v_defaults_list
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = v_table;

  execute format('select to_jsonb(x) from (select %s) x', v_defaults_list) into v_defaults;

  -- Fusione: base (riga esistente o default) + payload. I campi non inviati restano.
  v_merged := coalesce(v_existing, v_defaults, '{}'::jsonb) || coalesce(p_row, '{}'::jsonb);
  -- Forza id e tenant della sessione (sovrascrivendo il payload).
  v_merged := jsonb_set(v_merged, '{id}', to_jsonb(v_id), true);
  v_merged := jsonb_set(v_merged, '{tenant_id}', to_jsonb(v_tenant), true);
  -- Entità proprie: forza l'operatore creatore.
  if v_owns then
    v_merged := jsonb_set(v_merged, '{created_by_operator_id}', to_jsonb(v_op_id), true);
  end if;

  -- Elenco colonne per la clausola DO UPDATE (tutte tranne id).
  select string_agg(format('%I = excluded.%I', c.column_name, c.column_name), ', ' order by c.ordinal_position)
    into v_set_list
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = v_table
    and c.column_name <> 'id';

  execute format(
    'insert into public.%I select (jsonb_populate_record(null::public.%I, $1::jsonb)).* '
    || 'on conflict (id) do update set %s',
    v_table, v_table, v_set_list
  ) using v_merged;

  return jsonb_build_object('ok', true);
exception
  when others then
    return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;


-- ============================================================================
-- 7) CAMBIO STATO DDT (con assegnazione numero)
-- ============================================================================
-- Verifica sessione + proprietà del DDT. Se lo stato diventa 'emesso' e il
-- numero è vuoto, assegna il numero progressivo con la funzione esistente.
create or replace function public.ep_portal_ddt_status(
  p_token  uuid,
  p_id     text,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session public.crm_ep_portal_sessions;
  v_op_id   text;
  v_tenant  uuid;
  v_ddt     public.crm_ep_warehouse_ddts%rowtype;
  v_number  text;
begin
  v_session := public.ep_portal_session(p_token);
  if v_session.token is null then
    return jsonb_build_object('ok', false, 'error', 'sessione non valida');
  end if;

  v_op_id  := v_session.operator_id;
  v_tenant := v_session.tenant_id;

  select *
    into v_ddt
  from public.crm_ep_warehouse_ddts d
  where d.id = p_id
    and d.tenant_id = v_tenant;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'DDT non trovato');
  end if;

  -- Solo il creatore del DDT può cambiarne lo stato.
  if v_ddt.created_by_operator_id <> v_op_id then
    return jsonb_build_object('ok', false, 'error', 'non autorizzato');
  end if;

  v_number := v_ddt.number;

  -- Assegna il numero al momento dell'emissione se ancora vuoto.
  if p_status = 'emesso' and (v_number is null or trim(v_number) = '') then
    v_number := public.crm_next_ddt_number(
      extract(year from current_date)::int,
      coalesce(v_ddt.series, 'A')
    );
  end if;

  update public.crm_ep_warehouse_ddts d
    set number       = v_number,
        status       = p_status,
        emitted_at   = case when p_status = 'emesso'     and d.emitted_at   is null then now() else d.emitted_at   end,
        delivered_at = case when p_status = 'consegnato' and d.delivered_at is null then now() else d.delivered_at end,
        annulled_at  = case when p_status = 'annullato'  and d.annulled_at  is null then now() else d.annulled_at  end
  where d.id = p_id
    and d.tenant_id = v_tenant;

  return jsonb_build_object('ok', true, 'number', v_number);
end;
$$;


-- ============================================================================
-- 8) GRANTS
-- ============================================================================
-- Il portale usa la chiave anon: queste RPC pubbliche devono essere eseguibili
-- da anon e authenticated. Le tabelle sessioni e tentativi di login restano
-- NON accessibili direttamente (RLS senza policy).
-- NOTA: la revoca dell'accesso diretto alle tabelle crm_* è la FASE B
-- (supabase/audiomax_auth_rls.sql) e NON viene eseguita qui.
grant execute on function public.ep_portal_login(text, text, bigint) to anon, authenticated;
grant execute on function public.ep_portal_logout(uuid) to anon, authenticated;
grant execute on function public.ep_portal_bootstrap(uuid) to anon, authenticated;
grant execute on function public.ep_portal_write(uuid, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.ep_portal_ddt_status(uuid, text, text) to anon, authenticated;


-- ============================================================================
-- 9) VERIFICA
-- ============================================================================
-- Elenca le funzioni RPC del portale create da questo script.
select p.proname as funzione,
       pg_get_function_arguments(p.oid) as argomenti
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in (
    'ep_portal_session', 'ep_portal_login', 'ep_portal_logout',
    'ep_portal_bootstrap', 'ep_portal_write', 'ep_portal_ddt_status'
  )
order by p.proname;
