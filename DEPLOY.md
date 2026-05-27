# Deploying the JetFill backend

The backend holds your Anthropic API key and does the tailoring. It must run
somewhere always-on so the extension can reach it. This guide uses a managed
host — no servers to manage. Any Node-friendly host works (Render, Railway,
Fly.io, a VPS); steps below use **Render** as the example because it's the
simplest, with **Railway** notes alongside.

> Pricing and free tiers change often — check the host's current pricing page
> yourself before relying on a free plan. A small always-on instance is usually
> a few dollars a month.

---

## 1. Put the code in a Git repo

Create a new GitHub repo and push the contents of this `jetfill-backend`
folder to it (don't include `.env` — `.gitignore` already excludes it).

## 2. Generate an access token

This is the shared secret the extension sends so randoms can't use your
backend. Generate one:

```
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

Copy the output — you'll paste it into the host (step 3) and the extension
(step 5).

## 3. Create the service on the host

**Render**
1. New → Web Service → connect your repo.
2. Runtime: Node. Build command: `npm install`. Start command: `npm start`.
   (Or choose "Docker" — the included `Dockerfile` is detected automatically.)
3. Add environment variables (Settings → Environment):
   - `ANTHROPIC_API_KEY` = your key from console.anthropic.com
   - `JETFILL_APP_TOKEN` = the token from step 2
   - `RATE_LIMIT_PER_MIN` = `20` (optional)
   - leave `PORT` unset — the host sets it; the server reads it.
4. Deploy. You'll get a URL like `https://jetfill-backend.onrender.com`.

**Railway** is the same idea: New Project → Deploy from repo → add the same
variables → it gives you a public URL.

## 4. Confirm it's live

Open `https://YOUR-URL/health` in a browser. You should see `{"ok":true}`.

## 5. Point the extension at it

In the extension's **profile page → AI backend**:
- **Backend URL**: your deployed URL (no trailing slash)
- **Access token**: the token from step 2

Save. The status should flip to **"AI backend connected."** Now resume parsing
and tailored answers work for anyone using the extension, with no local server.

## 6. (Recommended) Lock CORS to your extension

1. Get your extension id at `chrome://extensions` (Developer mode on).
2. On the host, set `ALLOWED_ORIGIN` = `chrome-extension://YOUR_EXTENSION_ID`
   and redeploy.
3. If you ever hit CORS errors, remove `ALLOWED_ORIGIN` — the access token and
   rate limit still protect the backend.

---

## What this protects against (and what it doesn't)

- **Token + rate limit**: stops random sites/bots from draining your API budget.
- **CORS lock**: stops other websites' pages from calling your backend.
- **Not** per-user accounts. The token is shared and is visible to anyone who
  unpacks the extension, so treat it as "good enough for a small launch," and
  move to real per-user auth (each user gets their own key/login) before scaling
  or charging broadly. Rotate the token anytime by changing it on the host and
  in the extension.

## Cost note

Every parse / tailor / answer is a paid model call. With a flat subscription,
add usage caps or use a cheaper model for the heavy calls (set `JETFILL_MODEL`)
so a few power users can't cost more than they pay.
