# Moving KAD Marketplace to your own server (Hetzner VPS)

KAD goes on the same server as DASA (`main-vps`, 62.238.62.136) and uses its `stack` command,
web server (Caddy, free HTTPS) and the shared MySQL with daily backups. Pictures stay on
Cloudflare R2 (`cdn.kadmarket.com`, unchanged). The site updates itself from GitHub `main`
within 3 minutes of every merge. Railway keeps running until you switch the domain over.

**The Play Store app keeps working**: it uses `https://api.kadmarket.com`, so once that name points
to this server the app follows by itself. No app update is needed.

## 1. Paste the one command

Log in with `ssh root@62.238.62.136` in PowerShell, then paste this whole line and press Enter:

```
mkdir -p /opt/apps ~/.ssh; k=~/.ssh/kad_deploy; [ -f $k ] || ssh-keygen -q -t ed25519 -N "" -C main-vps -f $k; export GIT_SSH_COMMAND="ssh -i $k -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"; r=git@github.com:starlifeofficial2000-byte/kad-marketplace.git; printf '\n\033[1;33mAdd this key at https://github.com/starlifeofficial2000-byte/kad-marketplace/settings/keys/new\033[0m\n\n'; cat $k.pub; printf '\nWaiting for the key to be added...\n'; until git ls-remote $r >/dev/null 2>&1; do sleep 5; done; [ -d /opt/apps/kad/.git ] || git clone -q $r /opt/apps/kad; bash /opt/apps/kad/deploy/vps/install.sh
```

It prints a key starting with `ssh-ed25519`. Open the yellow link, Title `main-vps`, paste the key,
leave "Allow write access" unticked, click **Add key**. The server continues by itself.

## 2. Paste the API's Railway settings when asked

Railway → KAD project → the **API (backend)** service → **Variables** → **Raw Editor** → **JSON** tab →
Ctrl+A, Ctrl+C → right-click in PowerShell → Enter on the empty line.

## 3. Paste the website's Railway settings when asked

Same, but the **website (frontend)** service. If it has no variables, just press Enter.

## 4. Copy the database when asked

Type `y`. Railway → the **MySQL** service → **Variables** → copy **MYSQL_PUBLIC_URL** → paste → Enter.

It finishes with an address like `https://kad.62-238-62-136.sslip.io`. Open it and check the shop,
a product page, login and chat.

## 5. Move the domain (when you are ready)

First take a fresh copy of the data: `stack db-copy kad`

Then in Cloudflare → kadmarket.com → **DNS**: make the `@`, `www` and `api` records **A** records
pointing to `62.238.62.136` with the cloud **grey** (DNS only). Leave `cdn`, MX and TXT records alone.
Then on the server:

```
stack domain kad api.kadmarket.com
stack domain kad www.kadmarket.com
stack domain kad kadmarket.com
```

## Everyday commands

```
stack status          every site at a glance
stack logs kad        the API's log (Ctrl+C to stop)
stack restart kad     restart the API
stack update kad      get the newest code now (otherwise automatic)
stack env kad         edit the API settings (same names as on Railway)
stack db-copy kad     copy the database from Railway again (replaces the copy here)
bash /opt/apps/kad/deploy/vps/install.sh web-env    paste the website's VITE_ settings again
```

## Security settings

Add these with `stack env kad`, then `stack restart kad`:

```
SUPER_ADMIN_EMAIL=you@example.com     the main super admin's login email (only this account keeps Super Admin)
PROXYCHECK_API_KEY=...                optional: free key from proxycheck.io for better VPN/scam detection
```

The main super admin's first admin access code is **2001**. Change it on Admin > Access Codes and give every
staff member their own code there.

If you are locked out (your own address got blocked, or you forgot your access code):

```
docker exec kad-api node scripts/security-tool.js list-blocked
docker exec kad-api node scripts/security-tool.js unblock 1.2.3.4
docker exec kad-api node scripts/security-tool.js reset-owner-code      code goes back to 2001
```
