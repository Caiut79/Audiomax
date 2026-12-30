-- ============================================================================
-- AudioMax26 — Consenso privacy dal link pubblico via RPC SECURITY DEFINER
-- ----------------------------------------------------------------------------
-- SCOPO
--   Il link pubblico dei consensi (/privacy-consent/<id>/<token>) è l'UNICA
--   parte dell'app che prima leggeva e scriveva direttamente la tabella
--   `crm_clients` con la chiave pubblica (anon). Dopo la FASE B (revoca
--   dell'accesso anonimo ai dati, vedi audiomax_auth_rls.sql) quella chiave
--   non ha più alcun permesso: la conferma del cliente non arrivava più al
--   gestionale (e l'errore restava nascosto).
--
--   Questo script introduce due funzioni server-side che:
--     1) verificano il token segreto del link e la sua scadenza LATO SERVER,
--     2) restituiscono SOLO il contatto giusto (mai tutta la tabella),
--     3) registrano la conferma modificando ESCLUSIVAMENTE il campo
--        `privacy_profile` (nome, telefono e ogni altro dato restano intatti).
--
--   È lo stesso approccio già usato dal Portale Dipendenti (ep_portal_*):
--   il database resta chiuso ad anon, ma il link pubblico continua a funzionare
--   da qualsiasi dispositivo (telefono del cliente, PC diverso, ecc.).
--
-- ORDINE DI APPLICAZIONE
--   Eseguire questo script nell'SQL Editor di Supabase. È idempotente
--   (può essere rieseguito senza danni) e ADDITIVO: non modifica né cancella
--   dati esistenti, non tocca le policy di sicurezza già attive.
-- ============================================================================


-- ============================================================================
-- 1) LETTURA del contatto dal link pubblico
-- ============================================================================
-- Restituisce il contatto solo se il token segreto coincide con quello salvato
-- nel profilo privacy e il link non è scaduto. In tutti gli altri casi risponde
-- { ok: false, error: ... } senza esporre alcun dato.
create or replace function public.app_public_consent_get(
  p_client_id text,
  p_secret    text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row     public.crm_clients;
  v_secret  text;
  v_expires timestamptz;
begin
  if coalesce(trim(p_client_id), '') = '' or coalesce(trim(p_secret), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'parametri mancanti');
  end if;

  select * into v_row from public.crm_clients where id = p_client_id;
  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'contatto non trovato');
  end if;

  -- Token del link (capability URL). Senza token corretto nessun accesso.
  v_secret := coalesce(v_row.privacy_profile ->> 'remoteConsentSecret', '');
  if v_secret = '' or v_secret <> p_secret then
    return jsonb_build_object('ok', false, 'error', 'link non valido');
  end if;

  -- Scadenza del link, se prevista.
  v_expires := nullif(v_row.privacy_profile ->> 'remoteConsentExpiresAt', '')::timestamptz;
  if v_expires is not null and v_expires < now() then
    return jsonb_build_object('ok', false, 'error', 'link scaduto');
  end if;

  return jsonb_build_object(
    'ok', true,
    'client', jsonb_build_object(
      'id',                v_row.id,
      'name',              v_row.name,
      'phone',             v_row.phone,
      'email',             v_row.email,
      'city',              v_row.city,
      'address',           v_row.address,
      'segment',           v_row.segment,
      'preferred_contact', v_row.preferred_contact,
      'notes',             v_row.notes,
      'favorite_brands',   v_row.favorite_brands,
      'last_contact',      v_row.last_contact,
      'status',            v_row.status,
      'privacy_profile',   v_row.privacy_profile
    )
  );
end;
$$;


-- ============================================================================
-- 2) SCRITTURA della conferma (o revoca) dal link pubblico
-- ============================================================================
-- Aggiorna SOLO il campo privacy_profile del contatto individuato dal token.
-- Nessun altro campo (nome, telefono, note, ecc.) viene toccato: un eventuale
-- uso improprio del token non può alterare i dati anagrafici del cliente.
create or replace function public.app_public_consent_submit(
  p_client_id text,
  p_secret    text,
  p_profile   jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row     public.crm_clients;
  v_secret  text;
  v_expires timestamptz;
begin
  if coalesce(trim(p_client_id), '') = '' or coalesce(trim(p_secret), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'parametri mancanti');
  end if;

  if p_profile is null or jsonb_typeof(p_profile) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'dati non validi');
  end if;

  select * into v_row from public.crm_clients where id = p_client_id;
  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'contatto non trovato');
  end if;

  v_secret := coalesce(v_row.privacy_profile ->> 'remoteConsentSecret', '');
  if v_secret = '' or v_secret <> p_secret then
    return jsonb_build_object('ok', false, 'error', 'link non valido');
  end if;

  v_expires := nullif(v_row.privacy_profile ->> 'remoteConsentExpiresAt', '')::timestamptz;
  if v_expires is not null and v_expires < now() then
    return jsonb_build_object('ok', false, 'error', 'link scaduto');
  end if;

  update public.crm_clients
     set privacy_profile = p_profile,
         updated_at      = now()
   where id = p_client_id;

  return jsonb_build_object('ok', true);
end;
$$;


-- ============================================================================
-- 3) PERMESSI DI ESECUZIONE
-- ============================================================================
-- Le funzioni sono chiamabili sia dal link pubblico (anon) sia dal gestionale
-- autenticato (authenticated). L'accesso ai DATI resta comunque chiuso: le
-- funzioni girano con i privilegi del proprietario (SECURITY DEFINER).
grant execute on function public.app_public_consent_get(text, text)          to anon, authenticated;
grant execute on function public.app_public_consent_submit(text, text, jsonb) to anon, authenticated;
