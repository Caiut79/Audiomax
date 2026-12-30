# Guida alla migrazione a Supabase Auth (RLS multi-tenant)

Questa guida spiega come portare Audiomax CRM dall'attuale login personalizzato
(PBKDF2 verificato nel browser) a **Supabase Auth**, condizione necessaria per
attivare l'isolamento multi-tenant reale tramite **Row Level Security (RLS)**.

> Il codice del client è già pronto a lavorare in **doppia modalità**: il flag
> `supabaseAuthEnabled` in `src/app/supabase.config.ts` (valore attuale: `false`)
> sceglie tra il login classico e Supabase Auth. Fino a che il flag resta a
> `false` **non cambia assolutamente nulla** per i clienti già attivi.

---

## 1. Perché serve

Le policy RLS possono filtrare le righe per azienda **solo se il database
conosce l'identità di chi chiama** (`auth.uid()`). Finché il gestionale usa solo
la chiave anon, ogni richiesta risulta anonima e nessuna policy può distinguere
un tenant dall'altro. Con Supabase Auth ogni utente riceve un JWT con il proprio
`tenant_id`, e le policy dello script `audiomax_auth_rls.sql` fanno il resto.

## 2. Cosa cambia per l'utente finale

- L'accesso resta identico (email + password per il titolare, username +
  password per gli accessi staff). Cambia solo *chi* verifica le credenziali:
  prima il browser, ora Supabase.
- **Gli account esistenti devono essere ricreati in Supabase Auth** con una
  nuova password (vedi §5): le password attuali sono salvate come hash PBKDF2 e
  non sono importabili nel formato di Supabase, quindi il testo in chiaro non
  esiste. Va concordata una password temporanea con ogni cliente.

---

## 3. Prerequisiti

- Accesso al progetto Supabase `xcwzjjxzazoummpezrdx` (dashboard → SQL Editor).
- Il file `supabase/audiomax_auth_rls.sql` di questo repository.
- La possibilità di distribuire l'app con `supabaseAuthEnabled = true`.

---

## 4. FASE A — Infrastruttura Supabase (non blocca nulla, si può fare subito)

### 4.1 Abilitare il provider Email

1. Dashboard Supabase → **Authentication → Providers → Email**.
2. Attivare **Enable Email provider**.
3. **Disattivare** "Confirm email": è un gestionale interno, il client inserisce
   la riga anagrafica subito dopo la registrazione e serve una sessione attiva.

### 4.2 Eseguire la parte "FASE A" dello script SQL

Apri `supabase/FASE-A-sicura.sql` (contiene già unite le sezioni sicure dello
script principale `audiomax_auth_rls.sql`) e **incolla tutto nell'SQL Editor**:
sono le sezioni 1, 2, 3, **4A** e 5-bis — tabella `app_auth_links`, funzioni
helper, funzione dell'Access Token Hook, policy per gli utenti autenticati e RPC
per gli accessi staff. Sono additive: NON toccano le policy del client attuale,
che continua a funzionare identico.

⚠️ **NON eseguire le sezioni 4B e 5** dello script principale: sono la FASE B
(§6). La 4B revoca l'accesso anonimo; la 5 cambia le policy su
`app_accounts`/`app_staff_accounts`. Eseguite adesso bloccherebbero il client
attuale.

Perché: il gestionale attuale (con `supabaseAuthEnabled = false`) accede ancora
con la sola chiave anon e legge **proprio** `app_accounts` e
`app_staff_accounts` per verificare le credenziali all'accesso. La sezione 5
abilita la RLS su quelle tabelle e sostituisce le policy aperte con policy solo
per `authenticated`: eseguita adesso, l'app non riuscirebbe più a leggere gli
account e **nessun utente potrebbe più entrare**. La sezione 5 va quindi
eseguita nella FASE B (§6), insieme alla sezione 4B, dopo aver distribuito la
versione con `supabaseAuthEnabled = true`.

### 4.3 Attivare l'Access Token Hook

1. Dashboard Supabase → **Authentication → Hooks (Auth Hooks)**.
2. Apri **"Customize Access Token (JWT) Claims"** e abilita il hook.
3. Seleziona la funzione `public.app_custom_access_token_hook`.

Da questo momento ogni token emesso contiene, in `app_metadata`:
`tenant_id`, `app_role`, `staff_role`, `staff_id`, `company_name`, `status`,
`license_expires_at`, `display_name`.

---

## 5. Migrare gli account esistenti

Ogni account esistente in `app_accounts` deve avere un corrispondente utente in
`auth.users` **con lo stesso `id`** (così il `tenant_id` dei dati già presenti
resta valido) e una password scelta dall'utente.

### 5.1 Creare l'utente auth per un account esistente

Esegui questo blocco nell'SQL Editor per ogni titolare, sostituendo email e
password temporanea:

```sql
-- Sostituisci i due valori qui sotto.
-- E-mail del titolare già presente in app_accounts e password temporanea.
do $$
declare
  v_email    text := 'titolare@azienda.it';
  v_password text := 'PasswordTemporanea123';
  v_acc      public.app_accounts%rowtype;
  v_uid      uuid;
begin
  select * into v_acc from public.app_accounts where lower(email) = lower(v_email);
  if v_acc.id is null then
    raise exception 'Account non trovato per %', v_email;
  end if;

  -- 1) Utente auth con lo stesso id dell'account (il tenant resta invariato).
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data
  ) values (
    v_acc.id, '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', lower(v_email),
    crypt(v_password, gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb
  )
  on conflict (id) do update
    set encrypted_password = excluded.encrypted_password,
        email              = excluded.email,
        updated_at         = now()
  returning id into v_uid;

  -- 2) Identità provider email (necessaria a Supabase Auth).
  insert into auth.identities (
    id, user_id, provider_id, provider, identity_data,
    last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_uid, v_uid::text, 'email',
    jsonb_build_object('sub', v_uid::text, 'email', lower(v_email)),
    now(), now(), now()
  )
  on conflict do nothing;
end $$;
```

### 5.2 Accessi staff

Gli accessi staff **non** vanno migrati a mano: una volta attivato il flag, le
nuove creazioni e i reset password passano dalle RPC
`app_create_staff_account` / `app_set_staff_password`. Per gli accessi staff
esistenti crea di nuovo l'accesso dal gestionale (Impostazioni → accessi
dipendenti) dopo l'attivazione, oppure usa lo snippet di §5.1 adattando
`email = '<username>@staff.local'` ed inserendo la riga in `app_auth_links`.

> Consiglio: comunica a ciascun cliente la password temporanea e chiedi di
> cambiarla al primo accesso.

---

## 6. FASE B — Attivare il flag e poi la RLS (in quest'ordine!)

### 6.1 Attivare i flag nel client e distribuire

1. In `src/app/supabase.config.ts` imposta `supabaseAuthEnabled = true`.
2. **Solo se il Portale Dipendenti è in uso**, imposta anche
   `portalRpcEnabled = true`: senza questo, con la RLS attiva il portale non
   riuscirebbe più a leggere i dati. I due flag vanno attivati insieme.
3. Ricompila e distribuisci (`npm run build` → deploy su Vercel, o nuovo DMG/EXE).
4. Verifica che l'accesso funzioni: login titolare, login staff, lettura dati.

Solo dopo il deploy puoi procedere al passo successivo.

### 6.2 Eseguire le sezioni 4B e 5 dello script (RLS)

Apri `supabase/audiomax_auth_rls.sql` ed esegui, in quest'ordine:
1. **sezione 4B** ("FASE B — rimozione dell'accesso anonimo") più il `revoke all on all tables in schema public from anon` che la segue;
2. **sezione 5** ("policy su `app_accounts`/`app_staff_accounts`).

Da questo momento il database filtra da solo: ogni azienda vede unicamente le
proprie righe, anche se qualcuno tentasse di chiamare Supabase fuori
dall'applicazione.

⚠️ Esegui queste sezioni **solo dopo** aver distribuito la versione con
`supabaseAuthEnabled = true` (§6.1). La sezione **4A** è già stata eseguita
nella FASE A (§4.2).

---

## 7. Verifica finale

Nell'SQL Editor:

```sql
-- Tutte le tabelle con tenant_id devono risultare con RLS attiva e >= 1 policy.
select c.relname, c.relrowsecurity as rls_attiva, count(p.polname) as policy
from pg_class c
left join pg_policy p on p.polrelid = c.oid
where c.relnamespace = 'public'::regnamespace
  and c.relkind = 'r'
  and exists (
    select 1 from information_schema.columns col
    where col.table_schema = 'public'
      and col.table_name = c.relname
      and col.column_name = 'tenant_id'
  )
group by c.relname, c.relrowsecurity order by c.relname;
```

Test dal gestionale:

- Accedi come Azienda A → vedi solo i tuoi dati.
- Accedi come Azienda B → vedi solo i tuoi dati (nessuna riga di A).
- Accedi come super admin → continui a vedere tutti gli account.
- Crea un accesso staff dal titolare e accedi con lo username: deve funzionare.

---

## 8. Limiti noti

- **Portale Dipendenti**: l'accesso a codice non ha un utente Supabase, quindi
  con la RLS attiva non può leggere le tabelle direttamente. Il codice è già
  pronto: esegui `supabase/audiomax_portale_rpc.sql` e attiva
  `portalRpcEnabled = true` **insieme** a `supabaseAuthEnabled = true` (§6.1).
  Se il portale è in uso e non attivi `portalRpcEnabled`, **non eseguire la
  FASE B**.
- **Eliminazione accesso staff**: rimuove la riga in `app_staff_accounts` e il
  collegamento, ma non l'utente in `auth.users`. Va eliminato a mano dalla
  dashboard Supabase (Authentication → Users) dopo aver disattivato l'accesso.
- **Sospensione/licenza**: con Supabase Auth hanno effetto al refresh del token
  (all'avvio dell'app o dopo la scadenza oraria del token), non istantaneamente.

---

## 9. Rollback

- Riporta `supabaseAuthEnabled = false` e ridistribuisci: il gestionale torna al
  login classico.
- Per riaprire le tabelle al client vecchio, ripristina le vecchie policy o
  esegui:

```sql
grant all on all tables in schema public to anon;
```
