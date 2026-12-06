# Drift: kør spillet på rpg.hookup.dk

Spillet kører i en Docker-container (**game**): Node-spilserveren (Colyseus), som også leverer selve klienten (HTML, JS og 3D-modeller). Den lytter kun lokalt på `127.0.0.1:2567`.

Foran den skal der være en webserver, der står for HTTPS og videresender både almindelige forespørgsler og WebSocket-forbindelser:

- **rpg.hookup.dk:** værtens egen Caddy, installeret direkte på serveren. Se afsnittet *Med en Caddy der allerede kører på serveren*.
- **Ny server uden webserver:** compose-filen har en medfølgende Caddy-container, som startes med `--profile caddy`.

```
Browser ──https/wss──▶ Caddy/nginx (port 80/443) ──▶ game (port 2567, kun lokalt)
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

Tjek først, om der allerede kører en webserver på port 80/443:

```bash
ss -tlnp | grep -E ':(80|443)\b'
```

Start spillet:

```bash
docker compose up -d --build
```

Første build tager et par minutter. Tjek at spillet svarer lokalt:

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

## Daglig drift

| Opgave | Kommando (fra `~/onlinerpg`) |
|---|---|
| Opdatér til nyeste version | `git pull && docker compose up -d --build` (tilføj `--profile caddy`, hvis du bruger den medfølgende Caddy) |
| Se spillets log | `docker compose logs -f game` |
| Se status | `docker compose ps` |
| Genstart | `docker compose restart` |
| Stop alt | `docker compose down` |
| Rydde gamle images op | `docker image prune -f` |

Containerne starter automatisk igen efter en genstart af serveren.

**Bemærk:** ved en opdatering bliver spillere, der er logget ind, smidt af. Indtil M3 (gem i database) bliver intet gemt, så de skal bare logge ind igen.

## Med en Caddy der allerede kører på serveren

Tilføj spillet nederst i værtens Caddyfile. Kopiér hele blokken ind i terminalen; det er én kommando:

```bash
cat >> /etc/caddy/Caddyfile <<'EOF'

rpg.hookup.dk {
	encode zstd gzip
	reverse_proxy 127.0.0.1:2567
}
EOF
```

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
- **Tjek at spilserveren svarer:** `curl https://rpg.hookup.dk/health` skal give `{"ok":true}`.
