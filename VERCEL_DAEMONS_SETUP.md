# OpenReply komplett auf Vercel Pro (Web-App + Worker als Daemon)

Upstream läuft der Worker auf einem separaten Server (Railway, VM …), weil Vercel
früher keine dauerhaft laufenden Prozesse konnte. Mit **Vercel Daemons** (Public
Beta, auch auf Pro) läuft der BullMQ-Worker jetzt im selben Vercel-Projekt.

## Was angepasst wurde

| Datei | Änderung |
| --- | --- |
| `vercel.json` | Neuer `daemons`-Block: Daemon `dm-worker`, 1 Instanz in `fra1`, 1 GiB / 1 vCPU, 60 s Grace-Period. Functions-Region ebenfalls `fra1` (nah an DB/Redis in Frankfurt). |
| `Dockerfile.worker` | Image für den Daemon: `npm ci`, `prisma generate`, Start mit `node --import tsx worker/dm-worker.ts` (Node ist PID 1, SIGTERM kommt direkt an). |
| `prisma.config.ts` | Migrationen nutzen `DATABASE_URL_UNPOOLED`, falls gesetzt (Neon-Integration), sonst `DATABASE_URL`. App und Worker nutzen weiter `DATABASE_URL`. |
| `.dockerignore` | `.vercel`, `.env*`, generierter Prisma-Client und `coverage` bleiben aus dem Image. |
| `scripts/new-vercel-secrets.ps1` | Erzeugt die 4 Zufalls-Secrets und legt sie in die Zwischenablage. |

## Schritte

### 1. Code in dein GitHub bringen
Fork von `diwenne/openreply` anlegen und diese Änderungen hineinpushen (oder
direkt per `vercel deploy --prod` aus diesem Ordner).

### 2. Vercel-Projekt anlegen
Vercel → Add New → Project → deinen Fork importieren. Next.js wird erkannt.
Noch **nicht** deployen bzw. der erste Build darf scheitern, solange die
Variablen fehlen.

### 3. Datenbank und Redis über den Vercel Marketplace
Im Projekt → Storage:

- **Neon (Postgres)**: Region *AWS Europe Central 1 (Frankfurt)*. Setzt
  `DATABASE_URL` und `DATABASE_URL_UNPOOLED` automatisch.
- **Redis** (Redis Cloud): Region *eu-central-1 / Frankfurt*. Setzt
  `REDIS_URL`. Danach in der Redis-Cloud-Konsole die Eviction-Policy auf
  **`noeviction`** stellen, sonst kann BullMQ Jobs verlieren.

Kein HTTP-only-Redis (z. B. Upstash REST) verwenden: BullMQ braucht eine echte
TCP-Verbindung mit Blocking-Befehlen.

### 4. Environment Variables (Production)
`scripts/new-vercel-secrets.ps1` ausführen und den Block aus der
Zwischenablage unter Settings → Environment Variables einfügen. Dazu:

| Variable | Wert |
| --- | --- |
| `NEXTAUTH_URL` | `https://<dein-projekt>.vercel.app` (bzw. eigene Domain) |
| `RESEND_API_KEY` | aus Resend (oder stattdessen `EMAIL_SERVER` für eigenes SMTP) |
| `EMAIL_FROM` | z. B. `OpenReply <login@deine-domain.de>` – Domain muss in Resend verifiziert sein |
| `ALLOWED_EMAILS` | **deine E-Mail-Adresse** – sonst kann sich jeder registrieren |

Instagram-Anbindung, eine von beiden:

- **Eigene Meta-App** (kostenlos, aber Einrichtung dauert): Meta-Apps, die seit
  Oktober 2026 angelegt werden, bieten nur noch *Unified login*. Dann
  `META_LOGIN_CONFIG_ID`, `META_APP_ID`, `FACEBOOK_APP_SECRET`,
  `META_GRAPH_API_VERSION=v25.0` setzen (`WEBHOOK_VERIFY_TOKEN` kommt aus dem
  Skript). Details: `docs/setup.md`, Abschnitt „The Meta app“.
- **Zernio** (kostenpflichtig, kein eigenes Meta-App-Review): keine
  Meta-Variablen nötig, Zugangsdaten werden später in den Einstellungen der App
  hinterlegt. Siehe `docs/zernio.md`.

Daemons bekommen dieselben Production-Variablen wie die Web-App. Nach jeder
Änderung an Variablen neu deployen – erst dann sieht der Worker sie.

### 5. Deployen
Production-Deploy auslösen (Push auf `main` oder `vercel deploy --prod`). Der
Build führt `prisma migrate deploy` aus, baut die Web-App **und** das
Worker-Image und startet den Daemon.

### 6. Prüfen
- `https://<dein-projekt>.vercel.app/api/health` → `status: ok` und
  `worker.healthy: true` (Heartbeat alle 30 s über Redis).
- Vercel → Logs, Filter `source:daemon` → `[DM Worker] Started`.
- CLI: `vercel daemons ls`, `vercel daemons instances ls dm-worker`.

Wenn `worker.healthy` false bleibt: Daemon-Logs ansehen. Meist fehlt eine
Variable oder Redis/Postgres ist nicht erreichbar.

## Kosten (Schätzung, Stand Dez. 2026, Beta-Preise)

- Daemon 1 GiB rund um die Uhr: ca. 744 GB-Std × 0,0212 $ ≈ **16 $/Monat**
  Speicher. Active CPU (0,128 $/Std) fällt nur an, wenn der Worker wirklich
  arbeitet – Warten auf Redis zählt nicht.
- Neon Free und Redis Cloud Free (30 MB) reichen für den Anfang.
- Das Pro-Guthaben deckt einen Teil davon ab.

## Gut zu wissen

- Daemons laufen **nur in Production**, Preview-Deployments haben keinen
  Worker.
- Kein Autoscaling: Anzahl Instanzen steht in `vercel.json` oder per
  `vercel daemons scale dm-worker fra1=2`. Eine Instanz reicht locker
  (Meta erlaubt ohnehin max. 750 Private Replies pro Stunde und Account).
- Bei jedem Production-Deploy wird der Worker neu gestartet; offene Jobs liegen
  sicher in Redis und werden danach weiterverarbeitet.
- Die drei Crons in `vercel.json` laufen weiter täglich; „attach-next-reel“
  und der Kommentar-Abgleich laufen zusätzlich alle 5 Minuten im Worker.
