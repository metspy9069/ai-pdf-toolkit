# AI PDF Toolkit SaaS

The website lives in `site/`. It has a product homepage, browser workspace, 24 PDF and AI workflows, and a privacy page. The PDF processing engine is browser-side; the separate Cloudflare Worker handles only opt-in AI text requests.

## Local development

```sh
cd site
npm ci
npm run dev
npm test
npm run build
```

`npm test` runs the 24 browser workflows against generated sample files. Set `CHROME_PATH` if Playwright cannot find Chrome. AI requests are mocked in tests. The Worker needs an independent live test after deployment.

## Deployment

1. The public `metspy9069/ai-pdf-toolkit` repository exists. Work is on `saas-launch`; the Pages workflow runs from `main` only after launch checks. The CI workflow checks source history for secrets, dependency advisories, browser workflows and the production build.
2. In the Cloudflare account, set the `GEMINI_API_KEY` and `RATE_HASH_SECRET` secrets. Deploy `worker.js` with `wrangler.jsonc`. Verify the daily per-user and global limits using test requests.
3. Set `VITE_AI_URL` to the Worker URL in the GitHub Actions build environment; this URL is public and contains no secret. Keep the Worker `ALLOWED_ORIGIN` at `https://aipdf.valixis.tech`.
4. Add `aipdf.valixis.tech` in the new repository's Pages settings before setting its DNS CNAME to `metspy9069.github.io`. Wait for DNS and enable Enforce HTTPS. Confirm the certificate, homepage, workspace, downloads and live AI.

Cloudflare and DNS access are deferred by the owner. Do not promote `saas-launch` to `main` until the Worker has its secrets, the custom domain is configured, and a live AI request has been verified. The website uses self-hosted fonts and icon assets; no Google Fonts request is made during ordinary browsing.

The website does not use the mobile app's Syncfusion dependency. The original mobile app still needs its own Syncfusion license eligibility check. The website's third-party notices are in `site/THIRD_PARTY_NOTICES.md`.

## Privacy and limits

The browser file limit is 50 MB. Recent activity consists of names and dates stored in the browser. PDF bytes stay on the device. AI sends at most 30,000 characters of text and a 1,000-character question to the provider, after opt-in. The gateway does not log prompts or answers. Default limits are five AI calls per IP per day and 50 calls globally per day; provider quota errors close AI for the rest of the day. The gateway uses a daily salted hash for quota keys. Use an unbilled provider project or a provider-side hard quota before launch, since an application-side request cap alone cannot guarantee zero paid usage.
