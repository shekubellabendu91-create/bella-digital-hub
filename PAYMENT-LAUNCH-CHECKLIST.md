# Bella Digital Hub payment launch checklist

Use this checklist to finish deployment safely. The payment system is not live until all required steps pass.

## Account access needed from the owner
- [ ] Sign in to Cloudflare.
- [ ] Confirm access to NOWPayments.
- [ ] Generate a fresh IPN secret in NOWPayments if the previous secret may have been exposed. (Important: previously pasted secrets should be treated as compromised.)
- [ ] Store the API key and fresh IPN secret only in Cloudflare Worker Secrets.
- [ ] In GitHub repository Settings → Secrets and variables → Actions, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

## Deploy backend
- [ ] Import GitHub repository: https://github.com/shekubellabendu91-create/bella-digital-hub
- [ ] Worker root directory: `worker`
- [ ] Create a Cloudflare KV namespace if required.
- [ ] Bind the KV namespace as `ORDERS`; put its ID in `worker/wrangler.toml` if Cloudflare requests one.
- [ ] Add Worker secrets `NOWPAYMENTS_API_KEY` and `IPN_SECRET` in Cloudflare dashboard.
- [ ] GitHub Actions deploy workflow `.github/workflows/deploy-worker.yml` deploys on worker-folder changes or manual workflow run, once GitHub deployment secrets are added.
- [ ] Existing KV namespace ID is configured in `worker/wrangler.toml`.
- [ ] Deploy and verify `/health` returns `{"ok":true,...}`.
- [ ] Set NOWPayments IPN callback to `https://YOUR-WORKER-URL/webhook/nowpayments`.

## Before enabling customer checkout
- [ ] Confirm final offer names, prices, and minimum payment amounts.
- [ ] Connect the website frontend to the deployed Worker URL.
- [ ] Add customer contact/order details collection without requesting sensitive information.
- [ ] Paid `digital-template` orders now have a Worker download endpoint and site order-status/download UI (deployment and testing still required).
- [ ] Custom service orders remain manual fulfillment.
- [ ] Verify the updated webhook checks payment amount, currency, invoice identity, signature and paid-state monotonicity (code updated in GitHub; deployment still pending).\n- [ ] Test webhook signature verification and order status updates.
- [ ] Test mobile checkout and failed/cancelled payments.
- [ ] Publish clear terms, privacy, refund, delivery, and support information.
- [ ] Only then announce payments as live.

## Never do these
- Never put private keys or webhook secrets in website HTML or GitHub.
- Never ask a customer to send a wallet recovery phrase or password.
- Never mark an order paid from a browser redirect; use verified provider notifications.
- Never claim automatic delivery until it has been implemented and tested.
