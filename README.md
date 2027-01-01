# Sculpture Myra

Static site for Myra Lehman's sculpture. Every piece has a preview (click any image in a grid) and its own page under `works/`.

## Editing

All sculpture info lives in `data/sculptures.json` (title, category `stone`/`wood`/`other`, material, dimensions, and original photos under `img/`).

```sh
python3 scripts/images.py   # after adding/changing photos: makes web-sized copies in img/web/ (needs Pillow)
python3 scripts/build.py    # regenerates every HTML page and sitemap.xml
python3 -m http.server      # preview at http://localhost:8000
```

Generated pages: `index.html`, `gallery.html`, `gallery/*.html`, `works/*.html`, `resume.html` (About), `contact.html`.
Hand-written assets: `css/site.css`, `js/site.js`. The two web fonts (Marcellus, Hanken Grotesk; SIL OFL, licences beside them) are self-hosted in `fonts/`, which `vercel.json` caches for a year, so a replacement font file needs a new name. Don't edit the generated HTML directly; edit `scripts/build.py`.
Pages link them as `site.css?v=<content hash>`, and `vercel.json` caches those for a year, so re-run `scripts/build.py` after editing either file.

`dist/` is the output of the old gulp build and is no longer generated.

Deploys (Vercel) serve the committed files as-is with no build step, so run `scripts/build.py` and commit the generated HTML before pushing.
`.vercelignore` keeps build tooling, tests, data, CI config and the original photos (`img/stone`, `img/wood`, `img/Other`) out of the upload; if the site starts needing a new top-level file or folder, make sure it isn't listed there.
The **Build check** GitHub Action re-runs `scripts/build.py` on every pull request and push to `master` and fails if the generated files differ from what's committed.

## Contact form

`contact.html` posts to `api/contact.js`, a Vercel function that emails the message through Brevo.
Vercel environment variables: `BREVO_API_KEY` (secret), `EMAIL_FROM` (a sender verified in Brevo),
`CONTACT_TO` (comma-separated recipients), and `TURNSTILE_SECRET_KEY` (Cloudflare Turnstile) to check the bot test server-side.
`TURNSTILE_SECRET_KEY` is required in production: without it the function accepts posts with no bot check
and logs an error on every request. Previews and local runs work without it.

The function only accepts posts whose `Origin` (or `Referer`) is sculpturemyra.com, www.sculpturemyra.com
or the deployment's own `VERCEL_URL`, requires the captcha to have been solved on one of those hosts,
and allows 5 posts per IP per 10 minutes (best-effort, per warm function instance).

The page's script posts JSON. If the form is submitted without the script (JavaScript off, or a click
before `site.js` has loaded), the browser posts it to `/api/contact` as a normal form. The function then
emails nothing and answers `303` to `/contact.html?status=needs-js`, so the visitor's details never land
in a URL. The page explains that the form needs JavaScript.

```sh
npm test   # unit tests for api/contact.js (node:test, no dependencies)
```

## Rights

All rights reserved. The sculptures, photos, text and code in this repository are not open source, and nothing here gives permission to copy, change or sell them.
The exception is the two fonts in `fonts/`, which keep their own SIL Open Font License 1.1 (`fonts/OFL-Marcellus.txt` and `fonts/OFL-HankenGrotesk.txt`).
