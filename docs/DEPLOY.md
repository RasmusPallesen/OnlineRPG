# Drift: kør spillet på rpg.hookup.dk

## Sådan kører udvikling, test og udrulning

**Udvikling**
1. Start med `git pull` på arbejdsgrenen `claude/eloquent-euler-bobqzm`. Der arbejdes også fra skysessioner.
2. Alt arbejde sker på arbejdsgrenen. Der pushes aldrig til `main` (en rettighed afviser det).
3. Brug skills i `.claude/skills/`: `ny-evne`, `nyt-monster`, `balance`, `afslut-arbejde`, `udrul`.
4. Migrationer tilføjes kun sidst og ændres aldrig. Hooks og migrationslåsen stopper rettelser af udgivne migrationer, af `.env` og af filer, et script har skrevet.
5. Blender-arbejde sker på udviklerens Windows-maskine, og kun CC0-kilder bruges.

**Lokal database (så konti overlever genstart af `pnpm dev`)**
Uden `DATABASE_URL` ligger alt kun i hukommelsen. Start en lokal Postgres (kræver Docker) og peg serveren på den:
```
docker compose -f docker-compose.dev.yml up -d
```
PowerShell (sættes i det vindue, hvor `pnpm.cmd dev` køres):
```
$env:DATABASE_URL = "postgres://rpg:rpg@localhost:5432/rpg"
pnpm.cmd dev
```
Bash: `DATABASE_URL=postgres://rpg:rpg@localhost:5432/rpg pnpm dev`. Migrationerne kører ved start. `docker compose -f docker-compose.dev.yml down -v` sletter dataene.

**Spilmesteren lokalt:** `GM_DEBUG=1` (PowerShell: `$env:GM_DEBUG = "1"`) skriver i serverloggen, hvordan `claude` startes og hvad den skriver på stderr; et kald, der hænger, giver efter 300 s (`GM_TIMEOUT_SECONDS`) en fejl med det, CLI'en nåede at skrive. `pnpm gm:eval --scenario ingen-spillere --timeout 30` prøver kaldet uden spillet.

**Simulerede spillere lokalt:** log ind som administrator (`GM_ADMINS`, normalt `raspal`) og skriv `/bots start` i chatten; `/bots` viser overblik og serverens belastning, `/bots stop` stopper dem. Virker kun med `pnpm dev` og en lokal database, aldrig på VPS'en (se DESIGN 6.173).

**Test**
- Før hver aflevering: `pnpm typecheck` og `pnpm test`, så en note i `docs/design/` og en linje i `docs/DESIGN.md`, og så commit og push.
- CI kører ved hver push: typecheck, test (med en rigtig Postgres) og build. Den skal være grøn, før noget kan til `main`.
- Spilmesteren: CI bruger faste svar uden AI-kald. Før og efter en ændring af `packages/server/gm/*.md` eller prompten køres `pnpm --filter @onlinerpg/server gm:eval --runs 3` manuelt (bruger abonnementet) og sammenlignes med `--compare` (se DESIGN 6.64).
- Kendt støj: testen `crowdControl` ("skræk … eliter modstår") kan fejle tilfældigt; kør den igen.

**Udrulning** (`main` er produktion)
1. Push til arbejdsgrenen og vent på grøn CI.
2. Kør workflowet "Promote til main" i GitHub (Actions). Det tjekker, at CI er grøn på commit'en, og flytter `main` frem.
3. På VPS'en: `git pull && docker compose up -d --build`.
4. Tryk Ctrl+F5 i browseren (startsiden kan ligge i cache i op til en time).
5. Efter en udrulning med nye migrationer: `pnpm --filter @onlinerpg/server lock-migrations`, og commit låsen.

Claude kører aldrig noget på serveren eller i produktionsdatabasen; `udrul`-skillen er en tjekliste til brugeren. Hemmeligheder (`.env`, tokens som `CLAUDE_CODE_OAUTH_TOKEN`) ligger kun på VPS'en, aldrig i git. Ingen betalte ressourcer uden udtrykkelig godkendelse. Se også afsnittet *Grene: `main` er produktion* nedenfor.

---

Spillet kører i to Docker-containere:

- **game:** Node-spilserveren (Colyseus), som også leverer selve klienten (HTML, JS og 3D-modeller) og login-API'et. Den lytter kun lokalt på `127.0.0.1:2567`.
- **db:** Postgres med konti og figurer. Den kan kun nås fra game-containeren, ikke udefra. Data ligger i Docker-volumet `db_data`.

Foran den skal der være en webserver, der står for HTTPS og videresender både almindelige forespørgsler og WebSocket-forbindelser:

- **rpg.hookup.dk:** værtens egen Caddy, installeret direkte på serveren. Se afsnittet *Med en Caddy der allerede kører på serveren*.
- **Ny server uden webserver:** compose-filen har en medfølgende Caddy-container, som startes med `--profile caddy`.

```
Browser ──https/wss──▶ Caddy/nginx (port 80/443) ──▶ game (port 2567, kun lokalt) ──▶ db (Postgres)
```

Guiden går ud fra en Linux-server med Ubuntu eller Debian. Andre distributioner virker også, men installationen af Docker ser lidt anderledes ud.

## 1. Tjek DNS

A-recorden for `rpg.hookup.dk` skal pege på serverens offentlige IP-adresse. Kør på din egen maskine eller på serveren:

```bash
dig +short rpg.hookup.dk
```

Svaret skal være serverens IP. Er det tomt, er DNS ikke slået igennem endnu. Vent lidt, for Caddy kan først få et certifikat, når navnet peger det rigtige sted hen.

## 2. Installer Docker (én gang)

Log ind på serveren med SSH og kør:

```bash
curl -fsSL https://get.docker.com | sh
```

```bash
sudo usermod -aG docker $USER
```

Log ud og ind igen, så du kan bruge `docker` uden `sudo`. Tjek, at det virker:

```bash
docker compose version
```

## 3. Åbn port 80 og 443

Bruger serveren `ufw` som firewall:

```bash
sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp
```

Har din udbyder (fx Hetzner eller DigitalOcean) en firewall i sit kontrolpanel, skal de samme porte også åbnes dér. Port 2567 skal **ikke** åbnes udadtil.

## 4. Hent koden

```bash
git clone -b main https://github.com/RasmusPallesen/OnlineRPG.git ~/onlinerpg
```

```bash
cd ~/onlinerpg
```

Er repoet privat, beder git om login. Brug dit GitHub-brugernavn og et *personal access token* (GitHub → Settings → Developer settings → Fine-grained tokens, med læseadgang til repoet) som adgangskode.

Når koden er merget til `main`, kan du droppe `-b ...` og bare følge `main`.

## 5. Sæt domæne og databasekodeord

```bash
cp .env.example .env
```

Lav et tilfældigt kodeord til databasen og skriv det ind i `.env`:

```bash
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
```

Tjek filen med `cat .env`. Den skal indeholde `DOMAIN=rpg.hookup.dk` og en lang `POSTGRES_PASSWORD`. Kodeordet skal du ikke selv bruge til noget; spilserveren læser det herfra. Mist det ikke: databasen er oprettet med det, og `.env` er ikke med i git.

## 6. Start spillet

Tjek først, om der allerede kører en webserver på port 80/443:

```bash
ss -tlnp | grep -E ':(80|443)\b'
```

Start spillet:

```bash
docker compose up -d --build
```

Første build tager et par minutter. Første gang opretter Postgres også sin database, og spilserveren laver tabellerne. Tjek at spillet svarer lokalt:

```bash
curl http://127.0.0.1:2567/health
```

Svaret skal være `{"ok":true}`. Sæt derefter webserveren op foran spillet:

- **`ss` viste caddy:** følg *Med en Caddy der allerede kører på serveren* nedenfor.
- **`ss` viste nginx eller apache2:** følg *Med nginx* nedenfor.
- **`ss` viste ingenting:** start også den medfølgende Caddy-container. Den henter selv et certifikat:

  ```bash
  docker compose --profile caddy up -d --build
  ```

  ```bash
  docker compose logs -f caddy
  ```

  Vent på `certificate obtained successfully`, og tryk `Ctrl+C`.

Åbn **https://rpg.hookup.dk**, og spil.

## AI-spilmesteren

Spilmesteren kalder Claude Code CLI'en med dit abonnement (se `docs/design/08-spilmester.md`, afsnit 6.41). CLI'en er installeret i spillets image, og loginnet gemmes i volumen `claude_home` (mappen `/home/node` i containeren), så det overlever `docker compose up -d --build`.

**1. Byg billedet igen** (CLI'en kommer med i billedet):

```bash
git pull && docker compose up -d --build
```

**2. Log ind, én gang.** Vælg én af to måder:

- *Interaktivt:* kør `claude` i containeren, skriv `/login`, følg linket i en browser, og afslut med `/exit`:

  ```bash
  docker compose exec -it game claude
  ```

- *Med token (ingen browser på serveren):* kør `claude setup-token` på en maskine, hvor du allerede er logget ind, og læg tokenet i `.env` på serveren som `CLAUDE_CODE_OAUTH_TOKEN=...`. Kør derefter `docker compose up -d`. Tokenet må aldrig i git (`.env` er ikke med).

**3. Tjek, at det virker.** Log ind i spillet som en konto med navnet `raspal` og skriv `/ai` i chatten. Svaret kommer som linjer fra `[spilmester]`. Loggen viser det samme:

```bash
docker compose logs -f game
```

**Indstillinger i `.env`** (alle valgfrie, se `.env.example`):

| Variabel | Standard | Betydning |
|---|---|---|
| `GM_INTERVAL_MINUTES` | `30` | Korteste tid mellem to kald (minutter). Er spillerne på ét eller to niveautrin, kaldes der sjældnere, og aldrig uden spillere (6.171). |
| `GM_ENABLED` | `true` | `false` slår timeren fra; `/ai` virker stadig. |
| `GM_TIMEOUT_SECONDS` | `300` | Sekunder, et kald må vare, før det afbrydes. Loggen viser "kaldet tog … s" for hvert kald. |
| `GM_ADMINS` | `raspal` | Konti, der kan skrive `/ai` (kommasepareret). |
| `WORLD_SESSION` | `continue` | Verdensessionen ved start: `continue` fortsætter den seneste, `new` begynder en ny, et tal åbner en ældre. Figurer og husomdømme berøres ikke. |
| `SERVER_NAME` | `Gairim` | Serverens navn i karaktervælgerens serverliste. |
| `CLAUDE_CODE_OAUTH_TOKEN` | tom | Login uden at gå ind i containeren. |

For at begynde en ny verden: sæt `WORLD_SESSION=new` i `.env`, kør `docker compose up -d`, og sæt den tilbage til `continue` (eller fjern linjen) før næste genstart, ellers begynder hver genstart en ny session.

**Fejlfinding:**
- *"kommandoen findes ikke"* i loggen: billedet er ikke bygget om. Kør `docker compose up -d --build`.
- *"CLI'en afsluttede med kode 1"* eller en meddelelse om login: loginnet mangler eller er udløbet. Gentag trin 2.
- *Intet sker, selvom der er spillere:* tjek `GM_ENABLED`, og at loggen viser "Spilmester: kalder AI'en højst hvert 30. minut".
- Kaldene bruger abonnementets kvote. Hold intervallet langt, eller slå timeren fra, og brug kun `/ai`, hvis du vil spare.

## Daglig drift

| Opgave | Kommando (fra `~/onlinerpg`) |
|---|---|
| Opdatér til nyeste version | `git pull && docker compose up -d --build` (tilføj `--profile caddy`, hvis du bruger den medfølgende Caddy) |
| Se spillets log | `docker compose logs -f game` |
| Tag en backup nu | `./deploy/backup.sh` |
| Kig i databasen | `docker compose exec db psql -U rpg rpg` (fx `select name, model, last_played_at from characters;`, afslut med `\q`) |
| Ret monstre, NPC'er, quests, bytte og spawns | Ret rækkerne i tabellerne `monsters`, `npcs`, `quests`, `loot_tables`, `monster_gear` og `spawns` (fx i pgAdmin; se `docs/CONTENT.md`), og kør derefter `docker compose restart game`. Se `docs/DESIGN.md` afsnit 6.9. Fejl i en række står som `[indhold]` i loggen. |
| Se status | `docker compose ps` |
| Genstart | `docker compose restart` |
| Stop alt | `docker compose down` (data bevares; `down -v` ville slette databasen!) |
| Rydde gamle images op | `docker image prune -f` |

Containerne starter automatisk igen efter en genstart af serveren.

Ved en opdatering bliver spillere, der er logget ind, smidt af. Deres figurer gemmes først, så de kan bare logge ind igen og står samme sted.

## Grene: `main` er produktion

- **Arbejdsgren:** `claude/eloquent-euler-bobqzm`. Her pusher alle sessioner (cloud og Windows) til; CI kører på hvert push.
- **`main`:** det, VPS'en kører. Den flyttes kun fremad, af workflowet **Promote til main** (GitHub → Actions → Promote til main → Run workflow, med arbejdsgrenen valgt). Workflowet tjekker, at CI er grøn på commit'en, og afviser, hvis `main` har commits, arbejdsgrenen mangler.
- **Engangsskift af en eksisterende VPS** fra den gamle arbejdsgren til `main`:

```bash
cd ~/onlinerpg && git fetch && git checkout main && git pull && docker compose up -d --build
```

Derefter er en udrulning altid: promote i GitHub, så `git pull && docker compose up -d --build` på VPS'en.
- Anbefalet i GitHub (Settings → Branches): beskyt `main`, så kun workflowet (og administratorer) kan pushe til den, og kræv grøn CI (`check`).

## Opdatering fra en version uden database

Kører spillet allerede fra før M3 (uden login), skal du én gang tilføje databasekodeordet, før du opdaterer:

```bash
cd ~/onlinerpg && git pull
```

```bash
grep -q '^POSTGRES_PASSWORD=.' .env || echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" >> .env
```

```bash
docker compose up -d --build
```

Tjek at begge containere kører og er `healthy`:

```bash
docker compose ps
```

I loggen (`docker compose logs game`) skal der stå `[db] Migration 1 kørt` og `Database: Postgres`. Nu skal alle oprette en konto første gang, de åbner spillet.

## Backup

Databasen ligger i Docker-volumet `db_data`. Tag først én backup i hånden; det opretter også mappen `~/backups`:

```bash
./deploy/backup.sh
```

Sæt derefter en natlig backup op med cron. Kør `crontab -e` og tilføj linjen (ret stien, hvis koden ligger et andet sted):

```
17 4 * * * $HOME/onlinerpg/deploy/backup.sh >> $HOME/backups/onlinerpg.log 2>&1
```

Scriptet gemmer en komprimeret `pg_dump` i `~/backups/onlinerpg/` og sletter backups, der er ældre end 14 dage. Kopiér dem gerne væk fra serveren af og til (fx med `scp` eller Hetzners Storage Box), for en backup på samme disk hjælper ikke, hvis serveren forsvinder.

Gendan en backup (overskriver den nuværende database). Stop spillet imens:

```bash
docker compose stop game
```

```bash
gunzip -c ~/backups/onlinerpg/rpg-ÅÅÅÅ-MM-DD_TTMM.sql.gz | docker compose exec -T db psql -U rpg rpg
```

```bash
docker compose start game
```

## Med en Caddy der allerede kører på serveren

Tilføj spillet nederst i værtens Caddyfile. Kopiér hele blokken ind i terminalen; det er én kommando:

```bash
cat >> /etc/caddy/Caddyfile <<'EOF'

rpg.hookup.dk {
	encode zstd gzip
	reverse_proxy 127.0.0.1:2567 {
		stream_close_delay 5m
	}
}
EOF
```

`stream_close_delay` holder spillernes WebSocket-forbindelser åbne i op til 5 minutter, når Caddy genindlæses. Uden den mister alle forbindelsen, hver gang Caddyfilen ændres. Har du allerede tilføjet spillet uden den linje, så ret blokken i `/etc/caddy/Caddyfile`, så den ser ud som ovenfor, og genindlæs.

Tjek filen og genindlæs Caddy:

```bash
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

Caddy henter selv HTTPS-certifikatet. Følg med med `journalctl -u caddy -f`, og tryk `Ctrl+C`, når der står `certificate obtained successfully`.

## Med nginx

Opret sitet med én kommando (kopiér hele blokken):

```bash
cat > /etc/nginx/sites-available/rpg.hookup.dk <<'EOF'
server {
    server_name rpg.hookup.dk;
    listen 80;

    location / {
        proxy_pass http://127.0.0.1:2567;
        proxy_http_version 1.1;
        # Nødvendigt for WebSockets:
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 1h;
    }
}
EOF
```

Aktivér det og genindlæs nginx:

```bash
ln -s /etc/nginx/sites-available/rpg.hookup.dk /etc/nginx/sites-enabled/ && nginx -t && systemctl reload nginx
```

Hent HTTPS-certifikat (installer først med `apt install certbot python3-certbot-nginx`, hvis du ikke har det):

```bash
certbot --nginx -d rpg.hookup.dk
```

## Fejlfinding

- **`failed to bind host port 0.0.0.0:80: address already in use`:** der kører allerede en webserver på serveren. Brug den (se trin 6), og fjern containeren med `docker compose rm -sf caddy`.
- **Siden kan ikke åbnes:** tjek `docker compose ps`; game skal være `running` og `healthy`. Tjek DNS (trin 1) og firewall (trin 3).
- **Certifikatfejl:** se `journalctl -u caddy` (værtens Caddy) eller `docker compose logs caddy` (medfølgende Caddy). Typisk peger DNS endnu ikke på serveren, eller port 80 er lukket (Let's Encrypt bruger den til at bekræfte domænet).
- **"Kunne ikke forbinde til serveren" i spillet:** se `docker compose logs game`. Bruger du nginx, så tjek at `Upgrade`- og `Connection`-linjerne er med.
- **Lag eller afbrydelser:** mål netværket som en rigtig klient med `pnpm --filter @onlinerpg/client netprobe https://rpg.hookup.dk 60`. Den viser ping, hvor jævnt serveren sender (patch-afstand, ideelt 50 ms), input→ack, korrektioner af egen figur og hvor hurtigt en tabt forbindelse genoprettes. Den bruger en testkonto (gemt i `.netprobe.json`) og en midlertidig figur, som slettes bagefter.
- **Tjek at spilserveren svarer:** `curl https://rpg.hookup.dk/health` skal give `{"ok":true}`.
- **`required variable POSTGRES_PASSWORD is missing a value`:** `.env` mangler kodeordet. Se trin 5 eller *Opdatering fra en version uden database*.
- **game genstarter igen og igen, og loggen siger `password authentication failed`:** kodeordet i `.env` er ændret, efter databasen blev oprettet. Sæt det gamle kodeord tilbage i `.env`.

Spilmesterskærmen (tasten **G** i spillet) viser dagbog, kald, huse og et kort over de skabte monstre. Den kan kun åbnes af konti i `GM_ADMINS`.

**Spilmesterens bibel** ligger i `packages/server/gm/*.md` (monteret i containeren). Ret filerne, kør `git pull` på VPS'en, og næste kald bruger dem; ingen ny build. Ændringer i `docker-compose.yml` kræver `docker compose up -d` én gang.

