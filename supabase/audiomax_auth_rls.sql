-- ============================================================================
-- AudioMax26 — RLS multi-tenant basata su Supabase Auth
-- ----------------------------------------------------------------------------
-- SCOPO
--   Sostituire l'isolamento "solo lato client" (filtro tenant_id applicato
--   dall'app con la chiave anon) con policy Row Level Security reali, che il
--   database applica a prescindere da ciò che fa il browser.
--
-- PERCHÉ SERVE SUPABASE AUTH
--   Le policy RLS possono filtrare per azienda solo se il database conosce
--   l'identità di chi sta chiamando (auth.uid() / claim nel JWT). Finché il
--   client usa la sola chiave anon, ogni riga risulta anonima e nessuna policy
--   può distinguere un tenant dall'altro.
--
-- ⚠️  ORDINE DI APPLICAZIONE (IMPORTANTE — evitare di bloccare l'app)
--   1. Abilitare il provider "Email" in Supabase → Authentication → Providers.
--   2. Deployare la versione del client che effettua il login con
--      supabase.auth.signInWithPassword (vedi nota "Parte client" in fondo).
--   3. SOLO DOPO, eseguire questo script dall'SQL Editor di Supabase.
--   Se lo esegui prima, le tabelle diventano illeggibili per il vecchio client
--   basato su anon e il gestionale non riesce più a leggere i dati.
--
-- Lo script è idempotente: può essere rieseguito senza danni.
-- ============================================================================


-- ============================================================================
-- 1) MAPPATURA AUTH USER → TENANT / RUOLO
-- ============================================================================
-- Per gli accessi del titolare il tenant coincide con l'id dell'account
-- (app_accounts.id = auth.users.id). Per gli accessi STAFF serve una mappa
-- esplicita, perché un dipendente appartiene all'azienda del titolare.
create table if not exists public.app_auth_links (
  auth_user_id uuid primary key references auth.users (id) on delete cascade,
  tenant_id     uuid not null references public.app_accounts (id) on delete cascade,
  staff_id      uuid references public.app_staff_accounts (id) on delete cascade,
  app_role      text not null default 'azienda'
                check (app_role in ('azienda', 'super-admin')),
  staff_role    text not null default 'titolare'
                check (staff_role in ('titolare', 'operativo')),
  created_at    timestamptz not null default now()
);

create index if not exists app_auth_links_tenant_idx
  on public.app_auth_links (tenant_id);

-- RLS anche su questa tabella: ognuno vede solo il proprio collegamento.
alter table public.app_auth_links enable row level security;

drop policy if exists "auth can read own link" on public.app_auth_links;
create policy "auth can read own link"
  on public.app_auth_links for select to authenticated
  using (auth_user_id = auth.uid());


-- ============================================================================
-- 2) HELPER: tenant e ruolo dell'utente collegato
-- ============================================================================
-- Legge il tenant dal claim del JWT (app_metadata.tenant_id) e, in mancanza,
-- dal collegamento in app_auth_links. È STABLE: calcolata una volta per query.
create or replace function public.app_current_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    nullif(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')::uuid,
    (select l.tenant_id from public.app_auth_links l where l.auth_user_id = auth.uid())
  );
$$;

-- True se il chiamante è super admin (claim dedicato) o usa la service_role.
create or replace function public.app_is_super_admin()
returns boolean
language sql
stable
as $$
  select
    coalesce(auth.role(), '') = 'service_role'
    or coalesce(auth.jwt() -> 'app_metadata' ->> 'app_role', '') = 'super-admin';
$$;

-- True se il chiamante è il titolare (o super admin): vede tutto il tenant.
create or replace function public.app_is_owner()
returns boolean
language sql
stable
as $$
  select public.app_is_super_admin()
    or coalesce(auth.jwt() -> 'app_metadata' ->> 'staff_role', 'titolare') = 'titolare';
$$;

grant execute on function public.app_current_tenant_id() to authenticated;
grant execute on function public.app_is_super_admin() to authenticated;
grant execute on function public.app_is_owner() to authenticated;


-- ============================================================================
-- 3) ACCESS TOKEN HOOK — inietta tenant, ruoli e dati azienda nei claim
-- ============================================================================
-- Da abilitare in Supabase → Authentication → Hooks → "Customize Access Token".
-- In questo modo ogni JWT emesso contiene app_metadata con tenant_id, ruoli e
-- anche i dati mostrati nella topbar (nome azienda, stato, licenza). Così il
-- client non deve leggere app_accounts, che in RLS è visibile solo alla propria
-- riga (uno staff non potrebbe leggerla).
create or replace function public.app_custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid        uuid := nullif(event ->> 'user_id', '')::uuid;
  v_tenant     uuid;
  v_app_role   text;
  v_staff_role text;
  v_staff_id   uuid;
  v_company    text;
  v_status     text;
  v_license    text;
  v_display    text;
  v_claims     jsonb;
begin
  -- Titolare: la riga in app_accounts ha lo stesso id dell'utente auth.
  select a.id, a.role, a.company_name, a.status, a.license_expires_at::text
    into v_tenant, v_app_role, v_company, v_status, v_license
  from public.app_accounts a
  where a.id = v_uid;

  if v_tenant is not null then
    v_staff_role := 'titolare';
  else
    -- Staff: risaliamo al tenant tramite il collegamento.
    select l.tenant_id, l.app_role, l.staff_role, l.staff_id
      into v_tenant, v_app_role, v_staff_role, v_staff_id
    from public.app_auth_links l
    where l.auth_user_id = v_uid;

    if v_tenant is not null then
      -- Nome azienda, stato e licenza vengono dall'account titolare.
      select a.company_name, a.status, a.license_expires_at::text
        into v_company, v_status, v_license
      from public.app_accounts a
      where a.id = v_tenant;

      -- Lo stato dell'accesso staff prevale (sospensione decisa dal titolare).
      select s.display_name, s.status
        into v_display, v_status
      from public.app_staff_accounts s
      where s.id = v_staff_id;
    end if;
  end if;

  if v_tenant is null then
    return event; -- utente non collegato ad alcuna azienda
  end if;

  v_claims := coalesce(event -> 'claims', '{}'::jsonb);
  v_claims := jsonb_set(
    v_claims,
    '{app_metadata}',
    coalesce(v_claims -> 'app_metadata', '{}'::jsonb)
      || jsonb_strip_nulls(jsonb_build_object(
           'tenant_id', v_tenant,
           'app_role', coalesce(v_app_role, 'azienda'),
           'staff_role', coalesce(v_staff_role, 'titolare'),
           'staff_id', v_staff_id,
           'company_name', v_company,
           'status', v_status,
           'license_expires_at', v_license,
           'display_name', v_display
         ))
  );

  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

-- Il hook viene eseguito nel ruolo supabase_auth_admin.
grant execute on function public.app_custom_access_token_hook(jsonb) to supabase_auth_admin;
grant select on public.app_accounts to supabase_auth_admin;
grant select on public.app_auth_links to supabase_auth_admin;
grant select on public.app_staff_accounts to supabase_auth_admin;


-- ============================================================================
-- 4) RLS SULLE TABELLE DATI (isolamento per tenant) — in DUE TEMPI
-- ============================================================================
-- ⚠️ Perché è divisa in 4A e 4B:
--   Le policy attuali valgono SOLO per il ruolo "anon" (accesso con la sola
--   chiave pubblica). Il client nuovo usa una sessione Supabase Auth, cioè il
--   ruolo "authenticated", per il quale oggi NON esiste alcuna policy: finché
--   non ne viene creata una il client autenticato non leggerebbe NULLA.
--   Per non lasciare mai il gestionale vuoto:
--     • 4A è ADDITIVA e SICURA: aggiunge la policy per "authenticated" senza
--       toccare le policy "anon". Vecchio e nuovo client funzionano entrambi →
--       si può eseguire in anticipo, insieme alla FASE A.
--     • 4B è la FASE B: rimuove le policy "anon" e revoca l'accesso anonimo.
--       Va eseguita SOLO dopo aver distribuito il client con
--       `supabaseAuthEnabled = true`, altrimenti il vecchio client si blocca.
-- ============================================================================

-- ----------------------------------------------------------------
-- 4A) Policy per-tenant per gli utenti AUTENTICATI  (ADDITIVA · SICURA)
-- ----------------------------------------------------------------
-- Ciclo dinamico: copre OGNI tabella pubblica che possiede il campo `tenant_id`.
-- Incluse le tabelle con nomi italiani (registro_spese, fornitori, ...) che NON
-- iniziano con `crm_`. Vengono invece ignorate:
--   • le tabelle senza tenant_id (es. i contatori DDT);
--   • le tabelle di servizio già protette dalle policy delle sezioni 1,2,3,5:
--       app_*                        (account, staff, collegamenti auth)
--       crm_ep_portal_sessions       (token di sessione del portale)
--       crm_ep_portal_login_attempts (tentativi di login del portale)
do $$
declare
  v_tabella text;
begin
  for v_tabella in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and left(c.relname, 4) <> 'app_'
      and c.relname not in ('crm_ep_portal_sessions', 'crm_ep_portal_login_attempts')
      and exists (
        select 1
        from information_schema.columns col
        where col.table_schema = 'public'
          and col.table_name   = c.relname
          and col.column_name  = 'tenant_id'
      )
    order by c.relname
  loop
    -- RLS attiva (idempotente)
    execute format('alter table public.%I enable row level security', v_tabella);

    -- Policy unica per-tenant: lettura e scrittura confinate all'azienda.
    execute format('drop policy if exists "tenant isolation" on public.%I', v_tabella);
    execute format($f$
      create policy "tenant isolation" on public.%I
        for all to authenticated
        using (
          public.app_is_super_admin()
          or tenant_id = public.app_current_tenant_id()
        )
        with check (
          public.app_is_super_admin()
          or tenant_id = public.app_current_tenant_id()
        )
    $f$, v_tabella);
  end loop;
end $$;


-- ----------------------------------------------------------------
-- 4B) FASE B — RIMOZIONE DELL'ACCESSO ANONIMO  (SOLO DOPO IL DEPLOY)
-- ----------------------------------------------------------------
-- Da eseguire solo quando il client con `supabaseAuthEnabled = true` è già in
-- uso. Rimuove le vecchie policy "anon" (tutte e due le convenzioni di nome:
-- "publishable can ..." e "publishable_*_<tabella>") e revoca ogni privilegio
-- ad anon sulle tabelle pubbliche.
do $$
declare
  v_tabella text;
begin
  for v_tabella in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and left(c.relname, 4) <> 'app_'
      and c.relname not in ('crm_ep_portal_sessions', 'crm_ep_portal_login_attempts')
      and exists (
        select 1
        from information_schema.columns col
        where col.table_schema = 'public'
          and col.table_name   = c.relname
          and col.column_name  = 'tenant_id'
      )
    order by c.relname
  loop
    execute format('drop policy if exists "publishable can read"   on public.%I', v_tabella);
    execute format('drop policy if exists "publishable can insert" on public.%I', v_tabella);
    execute format('drop policy if exists "publishable can update" on public.%I', v_tabella);
    execute format('drop policy if exists "publishable can delete" on public.%I', v_tabella);
    execute format('drop policy if exists %I on public.%I', 'publishable_read_'   || v_tabella, v_tabella);
    execute format('drop policy if exists %I on public.%I', 'publishable_insert_' || v_tabella, v_tabella);
    execute format('drop policy if exists %I on public.%I', 'publishable_update_' || v_tabella, v_tabella);
    execute format('drop policy if exists %I on public.%I', 'publishable_delete_' || v_tabella, v_tabella);
  end loop;
end $$;

-- Nessun accesso anonimo ai dati aziendali: la chiave anon può solo
-- autenticarsi (Supabase Auth), non leggere le tabelle dati.
revoke all on all tables in schema public from anon;


-- ============================================================================
-- 5) POLICY SU app_accounts e app_staff_accounts  (FASE B)
-- ============================================================================
alter table public.app_accounts enable row level security;
alter table public.app_staff_accounts enable row level security;

-- Rimuove le policy "aperte" attuali.
drop policy if exists "publishable can read accounts"          on public.app_accounts;
drop policy if exists "publishable can insert accounts"        on public.app_accounts;
drop policy if exists "publishable can update accounts"        on public.app_accounts;
drop policy if exists "publishable can delete accounts"        on public.app_accounts;
drop policy if exists "publishable can read staff accounts"    on public.app_staff_accounts;
drop policy if exists "publishable can insert staff accounts"  on public.app_staff_accounts;
drop policy if exists "publishable can update staff accounts"  on public.app_staff_accounts;
drop policy if exists "publishable can delete staff accounts"  on public.app_staff_accounts;

-- app_accounts: ogni utente vede/aggiorna solo la propria riga; il super admin
-- vede tutto. In fase di registrazione l'utente crea la propria riga (id = uid).
drop policy if exists "account self read"   on public.app_accounts;
create policy "account self read"
  on public.app_accounts for select to authenticated
  using (public.app_is_super_admin() or id = auth.uid());

drop policy if exists "account self insert" on public.app_accounts;
create policy "account self insert"
  on public.app_accounts for insert to authenticated
  with check (id = auth.uid());

drop policy if exists "account self update" on public.app_accounts;
create policy "account self update"
  on public.app_accounts for update to authenticated
  using (public.app_is_super_admin() or id = auth.uid())
  with check (public.app_is_super_admin() or id = auth.uid());

drop policy if exists "account super admin delete" on public.app_accounts;
create policy "account super admin delete"
  on public.app_accounts for delete to authenticated
  using (public.app_is_super_admin());

-- app_staff_accounts: il titolare gestisce gli accessi della propria azienda;
-- un membro staff vede solo la propria riga.
drop policy if exists "staff tenant manage" on public.app_staff_accounts;
create policy "staff tenant manage"
  on public.app_staff_accounts for all to authenticated
  using (
    public.app_is_super_admin()
    or (public.app_is_owner() and tenant_id = public.app_current_tenant_id())
    or id = auth.uid()
  )
  with check (
    public.app_is_super_admin()
    or (public.app_is_owner() and tenant_id = public.app_current_tenant_id())
  );


-- ============================================================================
-- 5-bis) FUNZIONI PER GLI ACCESSI STAFF (modalità Supabase Auth)
-- ============================================================================
-- Creare un utente auth richiede privilegi elevati (service_role): il client,
-- che usa la chiave anon, non può farlo. Queste funzioni SECURITY DEFINER
-- eseguono l'operazione lato database, verificando che il chiamante sia il
-- titolare dell'azienda. La password dell'accesso staff è gestita da Supabase
-- Auth (email sintetica "<username>@staff.local"), non più come hash PBKDF2.

-- Crea l'utente auth + la riga in app_staff_accounts + il collegamento.
create or replace function public.app_create_staff_account(
  p_username     text,
  p_password     text,
  p_display_name text default null,
  p_role         text default 'operativo'
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_tenant  uuid;
  v_email   text;
  v_name    text;
  v_uid     uuid;
  v_staff   uuid;
begin
  if not public.app_is_owner() then
    raise exception 'Operazione consentita solo al titolare.' using errcode = '42501';
  end if;

  v_tenant := public.app_current_tenant_id();
  if v_tenant is null then
    raise exception 'Azienda non determinata.' using errcode = '42501';
  end if;

  v_name  := lower(trim(p_username));
  v_email := v_name || '@staff.local';

  -- Utente tecnico in auth.users (email sintetica già confermata).
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data
  ) values (
    gen_random_uuid(),
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', v_email,
    crypt(p_password, gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb
  )
  returning id into v_uid;

  insert into auth.identities (
    id, user_id, provider_id, provider, identity_data,
    last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_uid, v_uid::text, 'email',
    jsonb_build_object('sub', v_uid::text, 'email', v_email),
    now(), now(), now()
  );

  insert into public.app_staff_accounts
    (tenant_id, username, display_name, password_hash, password_salt, role, status)
  values
    (v_tenant, v_name,
     coalesce(nullif(trim(p_display_name), ''), v_name),
     '', '',
     case when p_role = 'titolare' then 'titolare' else 'operativo' end,
     'attiva')
  returning id into v_staff;

  insert into public.app_auth_links (auth_user_id, tenant_id, staff_id, app_role, staff_role)
  values (v_uid, v_tenant, v_staff, 'azienda',
          case when p_role = 'titolare' then 'titolare' else 'operativo' end);

  return v_staff;
end;
$$;

-- Reimposta la password dell'utente auth collegato a un accesso staff.
create or replace function public.app_set_staff_password(
  p_staff_id uuid,
  p_password text
)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_uid uuid;
begin
  if not public.app_is_owner() then
    raise exception 'Operazione consentita solo al titolare.' using errcode = '42501';
  end if;

  select l.auth_user_id into v_uid
  from public.app_auth_links l
  where l.staff_id = p_staff_id
    and l.tenant_id = public.app_current_tenant_id();

  if v_uid is null then
    raise exception 'Accesso staff non trovato.' using errcode = '42501';
  end if;

  update auth.users
  set encrypted_password = crypt(p_password, gen_salt('bf')),
      updated_at = now()
  where id = v_uid;
end;
$$;

grant execute on function public.app_create_staff_account(text, text, text, text) to authenticated;
grant execute on function public.app_set_staff_password(uuid, text) to authenticated;


-- ============================================================================
-- 6) VERIFICA
-- ============================================================================
-- Elenca lo stato RLS di tutte le tabelle con il campo tenant_id e il numero di
-- policy applicate. Devono risultare TUTTE con rls_attiva = true e almeno 1 policy.
select
  c.relname                       as tabella,
  c.relrowsecurity                as rls_attiva,
  count(p.polname)                as policy
from pg_class c
left join pg_policy p on p.polrelid = c.oid
where c.relnamespace = 'public'::regnamespace
  and c.relkind = 'r'
  and exists (
    select 1
    from information_schema.columns col
    where col.table_schema = 'public'
      and col.table_name   = c.relname
      and col.column_name  = 'tenant_id'
  )
group by c.relname, c.relrowsecurity
order by c.relname;


-- ============================================================================
-- PARTE CLIENT (stato al momento della scrittura)
-- ----------------------------------------------------------------------------
-- Il client è già pronto a lavorare in "doppia modalità": il flag
-- `supabaseAuthEnabled` in src/app/supabase.config.ts (default: false) sceglie
-- tra il login custom PBKDF2 e Supabase Auth. Con il flag a true:
--   1. Login: supabase.auth.signInWithPassword (titolare = email, staff =
--      email sintetica "<username>@staff.local").
--   2. Registrazione: supabase.auth.signUp + insert in app_accounts con
--      id = utente auth (diventa il tenant_id), poi refresh del token.
--   3. Staff: creazione e reset password passano dalle RPC di questa sezione
--      (app_create_staff_account / app_set_staff_password).
--   4. tenantId del client = app_metadata.tenant_id letto dal JWT.
--
-- ORDINE DI ATTIVAZIONE: vedere supabase/GUIDA-SUPABASE-AUTH.md.
-- ⚠️ Non attivare il flag e non eseguire questo script prima di aver creato gli
--    utenti auth per gli account esistenti: altrimenti nessuno accede più.
--
-- PORTALE DIPENDENTI: il login a codice non ha un utente auth, quindi con la RLS
-- attiva non può leggere le tabelle direttamente. Il codice è già pronto: va
-- eseguito lo script supabase/audiomax_portale_rpc.sql e va attivato
-- `portalRpcEnabled = true` nella stessa distribuzione (il portale usa le RPC
-- ep_portal_* SECURITY DEFINER).
-- ============================================================================
