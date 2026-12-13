# OpenReply komplett auf Vercel Pro (Web-App + Worker als Daemon)

Upstream läuft der Worker auf einem separaten Server (Railway, VM …), weil Vercel
früher keine dauerhaft laufenden Prozesse konnte. Mit **Vercel Daemons** (Public
Beta, auch auf Pro) läuft der BullMQ-Worker jetzt im selben Vercel-Projekt.

Diese Anleitung beschreibt den Weg, der im Dezember 2026 tatsächlich
funktioniert hat: eigene Meta-App mit *Unified login*, nur für eigene
Instagram-Konten, ohne App Review.

## Was angepasst wurde

| Datei | Änderung |
| --- | --- |
| `vercel.json` | Neuer `daemons`-Block: Daemon `dm-worker`, 1 Instanz in `fra1`, 1 GiB / 1 vCPU, 60 s Grace-Period. Functions-Region ebenfalls `fra1` (nah an DB/Redis in Frankfurt). |
| `Dockerfile.worker` | Image für den Daemon: `ca-certificates` + `openssl`, `npm ci`, `prisma generate`, Start mit `node --import tsx worker/dm-worker.ts` (Node ist PID 1, SIGTERM kommt direkt an). |
| `prisma.config.ts` | Migrationen nutzen `DATABASE_URL_UNPOOLED`, falls gesetzt (Neon-Integration), sonst `DATABASE_URL`. App und Worker nutzen weiter `DATABASE_URL`. |
| `.dockerignore` | `.vercel`, `.env*`, generierter Prisma-Client und `coverage` bleiben aus dem Image. |
| `scripts/new-vercel-secrets.ps1` | Erzeugt die 4 Zufalls-Secrets und legt sie in die Zwischenablage. |

## Teil A: Vercel

### 1. Code in dein GitHub bringen
Fork von `diwenne/openreply` anlegen und diese Änderungen hineinpushen. Danach
deployt jeder Push auf `main` Web-App **und** Worker.

### 2. Vercel-Projekt anlegen
Vercel → Add New → Project → Fork importieren (oder `vercel link` im Repo).
Next.js wird erkannt. Der Build nutzt automatisch das Script `vercel-build`
(`prisma generate && prisma migrate deploy && next build`).

### 3. Datenbank und Redis über den Vercel Marketplace
Im Projekt → Storage → **Create Storage**:

- **Neon (Postgres)**
  - Region *Frankfurt*, Plan *Free*.
  - *Managed Better Auth* und *Realtime* **aus** (OpenReply hat eigenes Login).
  - Beim Verbinden: *Create database branch for deployment* beide **aus**,
    *Connection Name* **leer** lassen, sonst bekommen die Variablen ein Präfix.
  - Setzt u. a. `DATABASE_URL` und `DATABASE_URL_UNPOOLED`.
- **Redis** (Anbieter „Redis“, nicht Upstash)
  - Region *Frankfurt*, Plan *Free – 30 MB*. Eviction-Policy steht dort
    schon auf `noeviction` (Pflicht für BullMQ, in der Redis-Cloud-Konsole
    prüfbar).
  - Bleibt der Verbinden-Dialog bei „Initializing“ hängen: schließen und über
    Storage → **Connect Database** → Redis-Datenbank → *Connect* verbinden.
  - Setzt `REDIS_URL`. Kein Präfix.
  - Free-Plan hat keine Persistenz: Startet Redis neu, sind wartende Jobs
    (z. B. verzögerte Follow-up-DMs) weg. Kampagnen, Konten und Logs liegen in
    Postgres und sind davon nicht betroffen.

Kein HTTP-only-Redis (z. B. Upstash REST) verwenden: BullMQ braucht eine echte
TCP-Verbindung mit Blocking-Befehlen.

### 4. Domain (optional, aber vor der Meta-App festlegen)
Meta bekommt die Adresse an mehreren Stellen eingetragen. Eigene Subdomain:
`vercel domains add openreply.deine-domain.de openreply`, dann beim
DNS-Anbieter den CNAME setzen, den `vercel domains verify …` anzeigt.

### 5. Environment Variables (Production)

**Zufalls-Secrets** (`NEXTAUTH_SECRET`, `CRON_SECRET`, `ENCRYPTION_KEY`,
`WEBHOOK_VERIFY_TOKEN`) direkt setzen:

```powershell
foreach($n in 'NEXTAUTH_SECRET','CRON_SECRET','ENCRYPTION_KEY'){ $b=New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); npx.cmd vercel env add $n -e production --value (-join($b|%{$_.ToString('x2')})) --sensitive --project openreply }
$b=New-Object byte[] 16; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); npx.cmd vercel env add WEBHOOK_VERIFY_TOKEN -e production --value (-join($b|%{$_.ToString('x2')})) --no-sensitive --project openreply
```

`WEBHOOK_VERIFY_TOKEN` bewusst **nicht** als *sensitive* speichern: Er muss
später bei Meta eingefügt werden, und *sensitive* Werte lassen sich in Vercel
nicht mehr anzeigen. `ENCRYPTION_KEY` danach nie mehr ändern.

**Weitere Variablen:**

| Variable | Wert |
| --- | --- |
| `NEXTAUTH_URL` | `https://openreply.deine-domain.de` (bzw. `*.vercel.app`) |
| `ALLOWED_EMAILS` | **deine E-Mail-Adresse** – sonst kann sich jeder registrieren |
| `EMAIL_FROM` | z. B. `OpenReply <du@gmail.com>` |
| `EMAIL_SERVER` | eigenes SMTP statt Resend, z. B. Gmail mit App-Passwort (siehe unten) |
| `META_APP_ID`, `META_LOGIN_CONFIG_ID`, `FACEBOOK_APP_SECRET`, `META_GRAPH_API_VERSION=v25.0` | aus Teil B |
| `COMMENT_POLL_INTERVAL_MS` | `1200000` (20 min). Der Standard von 5 min hält Neon Free dauerhaft wach (Scale-to-Zero nach 5 min) und verbraucht ca. 180 von 100 CU-Stunden im Monat; danach schaltet Neon die DB bis zum Monatsende ab. Kommentare kommen weiter sofort per Webhook, nur verpasste werden später nachgeholt. |
| `COMMENT_DM_MAX_PER_HOUR` | `90`. Verteilt Kommentar-DMs gleichmäßig über die Stunde. Instagram sperrt neue Unterhaltungen oft weit unter Metas offiziellen 750/h (beobachtet: ab ca. 85–134/h). Überzählige Kommentare warten in der Queue. |

Gmail-SMTP (App-Passwort unter https://myaccount.google.com/apppasswords
anlegen, Zeile **unverändert** ausführen und das Passwort erst bei der Abfrage
einfügen):

```powershell
$pw = Read-Host "Gmail-App-Passwort" -AsSecureString; $p = ([Net.NetworkCredential]::new('', $pw).Password) -replace '\s',''; npx.cmd vercel env add EMAIL_SERVER -e production --value ("smtps://DEIN.NAME%40gmail.com:" + [Uri]::EscapeDataString($p) + "@smtp.gmail.com:465") --sensitive --force --project openreply
```

Hinweise zu `vercel env add`:
- Existiert die Variable schon, braucht es `--force`, sonst gibt es
  `A variable with the name … already exists`.
- `option requires argument: --value` heißt: Der Wert war leer.
- In PowerShell `npx.cmd` statt `npx` verwenden, falls Skripte gesperrt sind.
- Prüfen, ob ein Wert wirklich aktualisiert wurde:
  `vercel env ls production --json` → `updatedAt`.

Daemons bekommen dieselben Production-Variablen wie die Web-App. **Nach jeder
Änderung an Variablen neu deployen** – erst dann sehen App und Worker sie.

### 6. Deployen und prüfen
- Push auf `main` oder `vercel deploy --prod`. Der Build führt die Migrationen
  aus, baut die Web-App **und** das Worker-Image und startet den Daemon.
- `https://<domain>/api/health` → `status: ok` und `worker.healthy: true`.
- Vercel → Logs, Filter `source:daemon` → `[DM Worker] Started`.
- CLI: `vercel daemons ls`, `vercel daemons instances ls dm-worker`.

## Teil B: Meta-App (Unified login)

Meta-Apps, die seit Oktober 2026 angelegt werden, bieten für Instagram nur noch
*Unified login*. Das braucht zwingend ein **Business-Portfolio**.

### 7. App anlegen
developers.facebook.com → Meine Apps → **App erstellen**:
- Anwendungsfall (Filter „Alle“): **Messaging und Content auf Instagram
  verwalten**. Nichts mit Werbung oder „Facebook Login“.
- Business-Portfolio: vorhandenes wählen oder neues anlegen (kostenlos). Ohne
  Portfolio lässt sich *API setup with Unified login* nicht einrichten.

### 8. Rechte im Anwendungsfall freischalten
Anwendungsfälle → Instagram API → **Berechtigungen und Features**:
`business_management` und `instagram_manage_insights` **hinzufügen**. Erst
danach tauchen sie in der Login-Konfiguration auf.

### 9. Login-Konfiguration
Instagram API → **API setup with Unified login** → *Neue Konfiguration
erstellen* (Vorlage, Token läuft nie ab). Danach unter *Facebook Login for
Business → Konfigurationen → Bearbeiten*:
- **Assets:** nur *Instagram-Konten* (erforderlich). *Werbekonten* abwählen,
  sonst will der Login-Dialog ein neues Werbekonto anlegen.
- **Berechtigungen:** genau `instagram_basic`, `instagram_manage_comments`,
  `instagram_manage_messages`, `instagram_manage_insights`,
  `business_management`. Werbe- und Publish-Rechte aus der Vorlage entfernen.
- **Weiterleitungs-URL:** `https://<domain>/api/instagram/callback`.
- Die Konfigurations-ID ist `META_LOGIN_CONFIG_ID`.

### 10. App-Einstellungen → Allgemeines
- App-ID = `META_APP_ID`, App-Geheimcode = `FACEBOOK_APP_SECRET`.
- Datenschutz-URL `https://<domain>/privacy`, Nutzungsbedingungen
  `https://<domain>/terms`, Datenlöschung `https://<domain>/data-deletion`,
  Kategorie wählen, speichern. Ohne diese Angaben lässt sich die App nicht
  veröffentlichen.

Danach die Meta-Variablen in Vercel setzen und **neu deployen**, bevor der
Webhook verifiziert wird.

### 11. Webhook
Unified-Login-Seite → *3. Webhooks konfigurieren*:
- Callback-URL `https://<domain>/api/webhook`, Verifizierungstoken =
  `WEBHOOK_VERIFY_TOKEN` aus Vercel → *Bestätigen und speichern*.
- Felder abonnieren: **`comments`**, **`messages`** und
  **`messaging_postbacks`** (Button-Klicks in DMs, z. B. „Link anzeigen“ und
  die Folgen-Prüfung).

### 12. Veröffentlichen
*Veröffentlichen* → App veröffentlichen. Ohne Live-Modus schickt Meta keine
echten Kommentar-Events. Die App bleibt trotzdem auf Standardzugriff: Verbinden
können nur Konten mit einer Rolle in der App. App Review ist nur nötig, wenn
fremde Leute ihre eigenen Konten verbinden sollen.

### 13. Instagram-Konten vorbereiten (pro Konto)
1. **Tester einladen:** App-Rollen → Rollen → *Personen hinzufügen* →
   *Instagram-Tester* → Benutzername. Auf ähnlich heißende Konten achten.
2. **Einladung annehmen:** Instagram → Einstellungen → *Apps und Websites* →
   *Tester-Einladungen* (Web: instagram.com/accounts/manage_access/).
3. **Ins Business-Portfolio aufnehmen:** Meta Business Suite → Einstellungen →
   Konten → *Instagram-Konten* → *Hinzufügen* → mit dem Instagram-Konto
   anmelden. Persönliche Konten werden dabei in professionelle umgewandelt.
4. **DM-Zugriff erlauben** (nur in der Instagram-App): Einstellungen →
   *Nachrichten und Antworten auf Stories* → *Verbundene Tools* →
   **Zugriff auf Nachrichten erlauben**. Fehlt das, kommt zwar die öffentliche
   Antwort, aber jede DM scheitert mit
   `(#200) The account owner has disabled access to Instagram Direct Messaging Outside of Instagram App`.

### 14. In OpenReply verbinden
OpenReply → Settings → **Connect using your own Meta app** → mit dem
Facebook-Konto fortfahren → Portfolio und Instagram-Konten auswählen (mehrere
gleichzeitig möglich, bereits verbundene mit auswählen) → bestätigen →
*Fertigstellen*. In Settings steht danach „Webhook ready“ und „Token expires
not available“ (Token läuft nie ab).

### 15. Testen
Kampagne auf einem Post des verbundenen Kontos anlegen und von einem
**anderen** Instagram-Konto das Stichwort kommentieren (Kommentare des eigenen
Kontos ignoriert OpenReply absichtlich). Ergebnis unter *Logs* und in den
Daemon-Logs (`source:daemon`).

## Fehlerbilder

| Meldung | Ursache |
| --- | --- |
| `Token exchange failed: Error validating client secret` | `FACEBOOK_APP_SECRET` in Vercel falsch oder leer → neu setzen (`--force`), neu deployen |
| Instagram-Konto taucht im Login-Dialog nicht auf | Konto ist nicht im Business-Portfolio (Schritt 13.3) |
| Login-Dialog will ein Werbekonto anlegen | Werbekonten noch als Asset in der Konfiguration (Schritt 9) |
| Öffentliche Antwort ja, DM nein, `(#200) … disabled access …` | DM-Zugriff im Instagram-Konto aus (Schritt 13.4) |
| Webhook lässt sich nicht verifizieren | Token in Vercel anders als bei Meta, oder nach dem Setzen nicht neu deployt |
| `worker.healthy: false` | Daemon-Logs ansehen; meist fehlt eine Variable oder Redis/Postgres ist nicht erreichbar |

## Kosten (Schätzung, Stand Dez. 2026, Beta-Preise)

- Daemon 1 GiB rund um die Uhr: ca. 744 GB-Std × 0,0212 $ ≈ **16 $/Monat**
  Speicher. Active CPU (0,128 $/Std) fällt nur an, wenn der Worker wirklich
  arbeitet – Warten auf Redis zählt nicht.
- Neon Free und Redis Cloud Free (30 MB) reichen für den Anfang. Redis mit
  Persistenz: 250 MB für 8 $/Monat.
- Meta-App, Business-Portfolio und Gmail-SMTP sind kostenlos.

## Wie viel Volumen trägt das Setup?

| Baustein | Grenze | Wann wird es knapp? |
| --- | --- | --- |
| Instagram | offiziell 750 private Antworten/h pro Konto, praktisch Sperren ab ca. 85–134/h | ab ca. 90 DMs pro Stunde und Konto → `COMMENT_DM_MAX_PER_HOUR` |
| Neon Free | 100 CU-Stunden/Monat, 1 GB Speicher, 5 GB Transfer | Rechenzeit bei zu häufigem Polling (s. o.); Speicher erst nach sehr vielen Kommentaren (OpenReply löscht alte Logs nicht automatisch) |
| Redis Free | 30 MB, 100 ops/s, 30 Verbindungen, 5 GB/Monat | erst bei viralen Spitzen (tausende Kommentare in Minuten) oder >10.000 wartenden Jobs |
| Vercel Pro | Webhooks sind kurze Function-Aufrufe, Worker läuft fest | praktisch nie |

Hunderte Kommentare pro Post sind kein Problem; bei 90/h werden z. B. 500
Kommentare in gut 5 Stunden abgearbeitet. Upgrade-Pfade: Neon „Launch“
(0,106 $/CU-Stunde, kein Mindestbetrag), Redis 250 MB mit Persistenz (8 $/Monat).

## Gut zu wissen

- Daemons laufen **nur in Production**, Preview-Deployments haben keinen
  Worker.
- Kein Autoscaling: Anzahl Instanzen steht in `vercel.json` oder per
  `vercel daemons scale dm-worker fra1=2`. Eine Instanz reicht locker
  (Meta erlaubt ohnehin max. 750 Private Replies pro Stunde und Account).
- Bei jedem Production-Deploy wird der Worker neu gestartet (SIGTERM, sauberes
  Beenden); offene Jobs liegen in Redis und werden danach weiterverarbeitet.
- Die drei Crons in `vercel.json` laufen weiter täglich; „attach-next-reel“
  und der Kommentar-Abgleich laufen zusätzlich im Worker, im Takt von
  `COMMENT_POLL_INTERVAL_MS` (hier 20 Minuten).
