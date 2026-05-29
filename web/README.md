# JetFill website

A static marketing site served by the same Render service as the API. Lives under `/web` and is served at the root by `express.static`.

## Pages

| Path | Purpose |
|------|---------|
| `/` | Homepage — hero, how it works, features, pricing teaser |
| `/pricing.html` | Two-tier pricing + FAQ |
| `/get-started.html` | Install walkthrough |
| `/profile.html` | Bridge — auto-redirects to extension's profile page if installed |
| `/dashboard.html` | Bridge — auto-redirects to extension's application tracker if installed |
| `/jetfill.zip` | Downloadable extension zip |

The bridge pages work via a content script in the extension (`content/website-bridge.js`) that injects a hidden marker (`<div id="jetfill-extension-installed">`) on JetFill domain pages. The website's `app.js` reads the marker to detect the extension and rewrites profile/dashboard links to `chrome-extension://<extension-id>/...` URLs.

## Updating the extension zip

Whenever the extension changes, repackage it and copy into `web/jetfill.zip`:

```sh
cd /path/to/jetfill && zip -rq /path/to/jetfill-backend/web/jetfill.zip .
git add web/jetfill.zip && git commit -m "Update extension zip" && git push
```

Render auto-deploys on push.

## Custom domain

The match patterns in the extension manifest (`content/website-bridge.js` script's `matches` list) currently include:

- `https://jetfill-backend.onrender.com/*` (current Render URL)
- `https://jetfill.com/*` + `www.` (future custom domain)
- `https://jetfill.app/*` (alt domain)

Once you buy a real domain:

1. In Render dashboard → Settings → Custom Domain → Add the domain.
2. Point your domain's DNS to the value Render gives you.
3. Render auto-provisions a TLS cert.
4. If the domain isn't in the match-patterns list above, edit `manifest.json`, repackage extension, redeploy.
