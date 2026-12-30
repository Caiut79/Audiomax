// Server di sincronizzazione stato per la LAN
// Gestisce l'endpoint /api/state per condividere i dati tra PC e telefono.
// Avviato automaticamente insieme ad Angular tramite npm run start:lan
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as http from 'node:http';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const stateFile = path.join(__dirname, '.audiomax-state.json');
const PORT = 4202;

// Token condiviso OPZIONALE (spento di default).
// Impostandolo all'avvio (es. AUDIOMAX_LAN_TOKEN=una-chiave-lunga npm run start:lan)
// il server accetta solo richieste che presentano l'header "x-audiomax-token".
// Se non è impostato, il comportamento resta identico a prima.
const LAN_TOKEN = String(process.env.AUDIOMAX_LAN_TOKEN || '').trim();

/**
 * True se l'origine della richiesta è un dispositivo della rete locale
 * (PC del negozio o telefono). Serve a NON aprire il CORS a "qualsiasi sito":
 * un sito web malevolo aperto sul PC non deve poter leggere o riscrivere i dati.
 */
function isAllowedOrigin(origin) {
    if (!origin) return false;
    try {
        const hostname = new URL(origin).hostname;
        return (
            hostname === 'localhost' ||
            hostname === '127.0.0.1' ||
            hostname.startsWith('192.168.') ||
            hostname.startsWith('10.') ||
            /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname)
        );
    } catch {
        return false;
    }
}

/**
 * Applica gli header CORS SOLO quando la richiesta arriva da un indirizzo locale.
 * In tutti gli altri casi (siti web esterni) non vengono inviati header CORS,
 * quindi il browser blocca la lettura della risposta.
 */
function applyCors(req, res) {
    const origin = req.headers.origin;
    if (isAllowedOrigin(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-audiomax-token');
}

/** True se la richiesta è autorizzata (token corretto oppure protezione non attiva). */
function isAuthorized(req) {
    if (!LAN_TOKEN) return true;
    const provided = String(req.headers['x-audiomax-token'] || '');
    return provided === LAN_TOKEN;
}

function sendJson(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
}

/**
 * Merge degli operatori di cassa: preserva i campi epPortal* (credenziali/revoche)
 * dallo stato esistente se lo stato in arrivo non li contiene.
 * Questo evita che un dispositivo senza credenziali (es. telefono con stato seed)
 * sovrascriva le credenziali impostate dal titolare sul PC.
 */
function mergeCashOperators(existingOps, incomingOps) {
    if (!Array.isArray(incomingOps)) return existingOps;
    if (!Array.isArray(existingOps) || existingOps.length === 0) return incomingOps;

    const existingById = new Map(existingOps.map((o) => [o.id, o]));

    return incomingOps.map((incomingOp) => {
        const existingOp = existingById.get(incomingOp.id);
        if (!existingOp) return incomingOp;

        const existingHasPortal =
            existingOp.epPortalEnabled === true || !!existingOp.epPortalAccessRevokedAt;
        const incomingHasPortal =
            incomingOp.epPortalEnabled === true || !!incomingOp.epPortalAccessRevokedAt;

        // Se lo stato esistente ha credenziali/revoche e quello in arrivo no,
        // preserva i campi epPortal* esistenti.
        if (existingHasPortal && !incomingHasPortal) {
            return {
                ...incomingOp,
                epPortalEnabled: existingOp.epPortalEnabled,
                epPortalUsername: existingOp.epPortalUsername,
                epPortalPasswordHash: existingOp.epPortalPasswordHash,
                epPortalAccessRevokedAt: existingOp.epPortalAccessRevokedAt,
                epPortalLastLoginAt: existingOp.epPortalLastLoginAt,
            };
        }
        return incomingOp;
    });
}

/**
 * Converte un testo semplice in HTML mantenendo gli a-capo, così l'email
 * risulta leggibile anche nei client di posta che interpretano l'HTML.
 */
function testoAHtml(testo) {
    const esc = String(testo || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;white-space:pre-wrap;">${esc}</div>`;
}

/**
 * Invia un'email reale tramite SMTP usando la configurazione salvata nel
 * gestionale (Impostazioni → Email). Il frontend chiama questo endpoint su
 * POST /api/send-email quando "Abilita email dal gestionale" è attivo.
 */
async function handleSendEmail(req, res) {
    if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Metodo non consentito' });
        return;
    }

    let body = '';
    req.on('data', (chunk) => {
        body += chunk;
    });
    req.on('end', async () => {
        let payload;
        try {
            payload = JSON.parse(body || '{}');
        } catch {
            sendJson(res, 400, { ok: false, error: 'JSON non valido' });
            return;
        }

        // Estrae e valida la configurazione SMTP ricevuta dal gestionale
        const smtp = payload.smtp || {};
        const host = String(smtp.host || '').trim();
        const port = Number(smtp.port) || 0;
        const username = String(smtp.username || '').trim();
        const password = String(smtp.password || '');

        if (!host || !port || !username || !password) {
            sendJson(res, 400, {
                ok: false,
                error: 'Configurazione SMTP incompleta: host, porta, utente e password sono obbligatori.',
            });
            return;
        }

        const to = String(payload.to || '').trim();
        if (!to) {
            sendJson(res, 400, { ok: false, error: 'Destinatario mancante.' });
            return;
        }

        const fromEmail = String(payload.fromEmail || '').trim() || username;
        const fromName = String(payload.fromName || '').trim();
        const replyTo = String(payload.replyTo || '').trim();
        const testo = String(payload.body || '');

        try {
            const transporter = nodemailer.createTransport({
                host,
                port,
                secure: smtp.secure === true || port === 465,
                auth: { user: username, pass: password },
                connectionTimeout: 15000,
                greetingTimeout: 10000,
                socketTimeout: 20000,
            });

            const info = await transporter.sendMail({
                from: fromName ? `"${fromName}" <${fromEmail}>` : fromEmail,
                to,
                replyTo: replyTo || undefined,
                subject: String(payload.subject || '').trim() || '(senza oggetto)',
                text: testo,
                html: payload.html ? String(payload.html) : testoAHtml(testo),
            });

            console.log(`Email inviata a ${to} (messageId: ${info.messageId})`);
            sendJson(res, 200, { ok: true, messageId: info.messageId });
        } catch (error) {
            const messaggio = error && error.message ? error.message : 'Invio non riuscito.';
            console.error('Errore invio email:', messaggio);
            sendJson(res, 502, { ok: false, error: messaggio });
        }
    });
}

const server = http.createServer((req, res) => {
    const url = req.url || '';

    // CORS: header inviati solo ai dispositivi della rete locale (mai a "*").
    applyCors(req, res);

    // Preflight CORS comune a tutti gli endpoint /api
    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    // Protezione opzionale con token condiviso: se attiva, ogni /api la richiede.
    if (!isAuthorized(req)) {
        sendJson(res, 401, { ok: false, error: 'Non autorizzato' });
        return;
    }

    // Invio email reale via SMTP
    if (url.startsWith('/api/send-email')) {
        void handleSendEmail(req, res);
        return;
    }

    // Gestisce solo /api/state
    if (!url.startsWith('/api/state')) {
        sendJson(res, 404, { error: 'Not found' });
        return;
    }

    if (req.method === 'GET') {
        if (fs.existsSync(stateFile)) {
            const content = fs.readFileSync(stateFile, 'utf-8');
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(content);
        } else {
            sendJson(res, 404, {});
        }
        return;
    }

    if (req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => {
            body += chunk;
        });
        req.on('end', () => {
            try {
                const incomingState = JSON.parse(body); // Valida JSON

                // Merge cashOperators per preservare le credenziali del portale
                if (fs.existsSync(stateFile)) {
                    try {
                        const existingRaw = fs.readFileSync(stateFile, 'utf-8');
                        const existingState = JSON.parse(existingRaw);
                        if (existingState.cashOperators && incomingState.cashOperators) {
                            incomingState.cashOperators = mergeCashOperators(
                                existingState.cashOperators,
                                incomingState.cashOperators,
                            );
                        }
                    } catch {
                        // Se il file esistente è corrotto, ignora il merge e usa lo stato in arrivo
                    }
                }

                fs.writeFileSync(stateFile, JSON.stringify(incomingState), 'utf-8');
                sendJson(res, 200, { ok: true });
            } catch {
                sendJson(res, 400, { error: 'JSON non valido' });
            }
        });
        return;
    }

    sendJson(res, 405, { error: 'Metodo non consentito' });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`State sync server in ascolto su http://0.0.0.0:${PORT}/api/state`);
    console.log(`Invio email SMTP disponibile su http://0.0.0.0:${PORT}/api/send-email`);
    // Stato della protezione: chiaro a colpo d'occhio se il token è richiesto.
    console.log(
        LAN_TOKEN
            ? 'Protezione token ATTIVA: le richieste devono includere l\'header x-audiomax-token.'
            : 'Protezione token non attiva (uso solo rete locale). Imposta AUDIOMAX_LAN_TOKEN per abilitarla.',
    );
});
