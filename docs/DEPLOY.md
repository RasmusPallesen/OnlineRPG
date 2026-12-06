# Drift: kør spillet på rpg.hookup.dk

Spillet kører som to Docker-containere på din server:

- **game**: Node-spilserveren (Colyseus). Den leverer også selve klienten (HTML, JS og 3D-modeller).
- **caddy**: webserver foran spillet. Den henter og fornyer automatisk et gratis HTTPS-certifikat fra Let's Encrypt og videresender både almindelige forespørgsler og WebSocket-forbindelser til spillet.

```
Browser ──https/wss──▶ Caddy (port 80/443) ──▶ game (port 2567, kun lokalt)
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
git clone -b claude/eloquent-euler-bobqzm https://github.com/RasmusPallesen/OnlineRPG.git ~/onlinerpg
```

```bash
cd ~/onlinerpg
```

Er repoet privat, beder git om login. Brug dit GitHub-brugernavn og et *personal access token* (GitHub → Settings → Developer settings → Fine-grained tokens, med læseadgang til repoet) som adgangskode.

Når koden er merget til `main`, kan du droppe `-b ...` og bare følge `main`.

## 5. Sæt domænet

```bash
cp .env.example .env
```

Filen indeholder `DOMAIN=rpg.hookup.dk`. Ret den, hvis du vil bruge et andet domæne.

## 6. Start spillet

```bash
docker compose up -d --build
```

Første build tager et par minutter. Følg med i, om Caddy får sit certifikat:

```bash
docker compose logs -f caddy
```

Der skal stå noget i stil med `certificate obtained successfully`. Tryk `Ctrl+C` for at stoppe visningen; spillet kører videre.

Åbn **https://rpg.hookup.dk**, og spil.

## Daglig drift

| Opgave | Kommando (fra `~/onlinerpg`) |
|---|---|
| Opdatér til nyeste version | `git pull && docker compose up -d --build` |
| Se spillets log | `docker compose logs -f game` |
| Se status | `docker compose ps` |
| Genstart | `docker compose restart` |
| Stop alt | `docker compose down` |
| Rydde gamle images op | `docker image prune -f` |

Containerne starter automatisk igen efter en genstart af serveren.

**Bemærk:** ved en opdatering bliver spillere, der er logget ind, smidt af. Indtil M3 (gem i database) bliver intet gemt, så de skal bare logge ind igen.

## Hvis serveren allerede har en webserver på port 80/443

Kører der allerede nginx eller Apache på serveren (fx til `hookup.dk`), kan Caddy ikke få port 80 og 443. Start så kun spillet:

```bash
docker compose up -d --build game
```

Spillet lytter nu på `127.0.0.1:2567`. Tilføj et site i din eksisterende webserver. For **nginx** ser det sådan ud (HTTPS-certifikatet ordner du som for dine andre sites, fx med `certbot --nginx`):

```nginx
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
```

## Fejlfinding

- **Siden kan ikke åbnes:** tjek `docker compose ps`; begge containere skal være `running` og game skal være `healthy`. Tjek DNS (trin 1) og firewall (trin 3).
- **Certifikatfejl:** se `docker compose logs caddy`. Typisk peger DNS endnu ikke på serveren, eller port 80 er lukket (Let's Encrypt bruger den til at bekræfte domænet).
- **"Kunne ikke forbinde til serveren" i spillet:** se `docker compose logs game`. Bruger du nginx, så tjek at `Upgrade`- og `Connection`-linjerne er med.
- **Tjek at spilserveren svarer:** `curl https://rpg.hookup.dk/health` skal give `{"ok":true}`.
