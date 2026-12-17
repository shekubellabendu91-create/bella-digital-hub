# Bella Digital Hub — AI self-service foundation

## What this change adds
- A server-side `POST /api/ai-generate` endpoint on the existing Cloudflare Worker.
- Cloudflare Workers AI binding in `worker/wrangler.toml`.
- The website's Content Studio now requests AI-generated captions, flyer copy, short-video scripts, seven-day calendars and business bios from the backend.
- Input validation, allowed-origin checks, a per-IP hourly limit (8 generations), and server-side model execution. No provider key is exposed in browser code.

## Required activation
1. Deploy the updated Worker from the `worker/` directory using the existing Wrangler configuration.
2. In Cloudflare, ensure Workers AI is enabled for the account and the Worker has the `AI` binding. The Wrangler config in this change declares `[ai] binding = "AI"`.
3. Confirm the account's Workers AI usage allowance and any charges before opening generation to the public. The model call is billable according to Cloudflare's current account terms.
4. Test: send a POST request to `https://bella-digital-hub.shekubellabendu91.workers.dev/api/ai-generate` with JSON fields `service`, `tone`, `business`, `audience`, and `details`. Valid service values: `captions`, `promo`, `video`, `calendar`, `bio`.

## Still not fully automated
This foundation automates text-content generation only. Actual graphic/image creation, video rendering, custom website production, customer account dashboards, automated email/SMS notifications, refunds, and custom-service revisions require separate integrations and testing. Do not advertise those as automatic until implemented and verified.

## Payment safety
Existing NakoPay/NOWPayments code remains unchanged. A paid status must come from a valid provider webhook; never unlock a paid deliverable from a browser redirect or customer-supplied claim. Test payment providers in sandbox before live sales.
