# Bella Digital Hub

Bella Digital Hub is a small-business digital services website and backend project created by **Sheku Bendu**.

## Product scope
The website presents digital-content and web-support services. The repository currently contains:
- A static website frontend in index.html and supporting assets.
- A Cloudflare Worker backend in worker/index.js.
- Payment-provider invoice and webhook integration code (NOWPayments and NakoPay).
- Cloudflare KV / D1 / Workers AI bindings declared in worker/wrangler.toml.
- Supabase SQL schema in supabase/schema.sql.
- GitHub Actions workflows for Pages and Worker deployment.

## Important implementation status
This repository is a work in progress. Do not interpret code or deployment configuration as proof that a feature is live. Payment checkout, webhook verification, AI generation, customer accounts, and fulfilment each require the relevant provider account, secrets, deployment, and end-to-end testing.
- Payment-provider credentials and webhook secrets must be configured as Cloudflare Worker secrets.
- The website must be connected to the correct deployed Worker endpoint.
- A successful payment notification is not the same as completed customer fulfilment.
- Custom design, video, and website services may still require manual delivery.
- No revenue, paying-customer count, or recurring revenue is claimed by this repository.

## Local review
Requirements: Node.js 20+ and Python 3.
```bash
node --check worker/index.js
python3 -m unittest discover -s tests -v
```
The Python checks validate important SQL security invariants. They are static checks, not a substitute for testing RLS against a real Supabase project.

## Deployment
- Website: GitHub Pages workflow in .github/workflows/pages.yml.
- Worker: .github/workflows/deploy-worker.yml, requiring CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID GitHub Actions secrets.
- Worker bindings and non-secret resource IDs: worker/wrangler.toml.
- Local secrets: copy worker/.dev.vars.example to worker/.dev.vars; never commit the real file.
See worker/README.md and SECURITY.md.

## Ownership and licensing
Creator: Sheku Bendu. Third-party services, libraries, provider APIs, and platform components remain subject to their respective terms. Any commercial license must define the exact included materials and exclude credentials, customer data, and third-party assets that cannot legally be sublicensed.

## Current commercial status
Pre-revenue project. This repository does not claim paying customers, active subscribers, MRR, or verified commercial traction.