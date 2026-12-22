# Security policy

## Reporting
Do not publish credentials, customer information, payment identifiers, or exploitable vulnerabilities in public issues. Contact the repository owner privately through the GitHub account that owns this repository.

## Secret handling
- Never commit API keys, webhook secrets, access tokens, private keys, service-role keys, or customer credentials.
- Use Cloudflare Worker Secrets for production provider credentials.
- Use GitHub Actions Secrets for deployment credentials.
- Treat any credential previously pasted into chat, an issue, a commit, or a public file as compromised and rotate it.
- Example environment files must contain placeholders only.

## Customer and payment data
- Browser code must never contain provider secrets or a Supabase service-role key.
- Payment state must be verified server-side using provider signatures and order amount/currency/invoice checks.
- Customers must not be able to update their own payment status or deliverable fields.
- Protect administrative customer records with Cloudflare Access and verify both unauthenticated denial and owner access after deployment.
- Do not treat an order ID as proof of identity.

## Before a production release
1. Scan the full Git history for secrets, not just the current working tree.
2. Rotate any credential that may have been exposed.
3. Confirm Cloudflare Access, Worker secrets, KV/D1 bindings, and Supabase RLS in the live accounts.
4. Run provider sandbox tests for invoice creation, webhook signatures, amount mismatch, duplicate callbacks, refunds, and cancelled payments.
5. Confirm no customer-facing payment or automatic-delivery claims exceed the tested implementation.
6. Review third-party dependencies and licenses.