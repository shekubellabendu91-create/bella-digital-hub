# Engineering readiness review — Bella Digital Hub

Review branch: datafactor-readiness-review

## Current repository facts
- Repository: shekubellabendu91-create/bella-digital-hub
- Default branch: main
- Visibility at the time of review: public.
- Main application: static HTML/CSS/JavaScript frontend plus a Cloudflare Worker backend.
- Worker entry point: worker/index.js (approximately 50 KB).
- Supporting infrastructure: Cloudflare KV, D1, Workers AI declarations, Supabase SQL, GitHub Actions.
- No root package.json, dependency lockfile, or established JavaScript unit-test runner was present in the inspected root.
- The root repository did not have a README at the time of review; the Worker has a detailed setup README.
- The project documentation describes deployment and provider configuration as still requiring owner action and end-to-end verification.

## Work included in this branch
1. Adds a root README that describes product scope and avoids overstating unverified live features or traction.
2. Adds a security policy covering secrets, customer/payment data, and production release checks.
3. Makes the Supabase order schema safer: customers can read their own orders and create only initial waiting/unfulfilled records; authenticated customers are not granted update/delete rights to payment records.
4. Adds repeatable static checks for the key Supabase RLS invariants.
5. Extends CI to syntax-check the Worker and run the security-contract tests before publishing the Pages artifact.

## Remaining blockers before a licensing submission
- Repository is still public. DataFactor previously said public source code made the earlier CreatorFlow submission not licensable as submitted. This branch does not change repository visibility because doing so can affect public access and deployment workflows. A private-repository review route must be confirmed with DataFactor before changing visibility.
- This branch is a proposed pull request; it has not been merged or deployed.
- No real Cloudflare account configuration or secret values were inspected.
- No live payment-provider sandbox or production transaction was performed.
- No live Supabase RLS test was performed; the included tests are static contract checks.
- No independent third-party dependency/license audit or full Git-history secret scan has been completed.
- The Worker is a large single-file implementation and would benefit from modularization and focused integration tests.
- No revenue, customers, MRR, or production usage is asserted.

## Free public access improvements (2026-12-22)
- Updated the customer-facing homepage to state that the public website and included browser tools are free to access without registration.
- Clarified that AI draft generation is free within the existing limit of eight requests per IP address per hour; unlimited free AI is not promised because inference consumes provider resources.
- Clarified that guest enquiries and guest checkout do not require an account; customer accounts are optional for saved order history where the backend is configured.
- Kept paid custom services and paid digital packs separate from free website access, with scope and final pricing agreed before payment.
- Updated the AI support system prompt to describe guest checkout and optional accounts accurately.
- Added static tests for the public-access claims, guest checkout language, and AI fair-use guard.

These are source-code and static-contract improvements. They do not prove that the live site has been deployed, that every backend integration works, or that DataFactor will accept the repository.

## Honest submission recommendation
Do not submit this repository as production-ready or revenue-generating. First ask DataFactor whether it accepts private repositories and what secure review access it requires. Then complete the remaining secret/history, dependency/license, runtime, and provider integration checks. A passing technical review does not guarantee that DataFactor will license or buy the code.
## Verification update (2026-12-22)
- GitHub Actions quality workflow: passed on the pull-request head commit; both observed validate jobs completed successfully.
- The checks validate Worker JavaScript syntax and six static security-contract assertions.
- A Cloudflare Workers Builds check associated with the same commit reported failure. The exact build log was not accessible through the connected API, so the cause is not asserted. Do not interpret the passing GitHub checks as a successful Cloudflare deployment.
- Cloudflare's read-only architecture inspection confirmed an existing deployed Worker version and its configured AI, D1, and KV bindings. That is evidence of a deployment, not proof that every endpoint, secret, payment provider, or customer flow works.
- A limited current-file scan of index.html, promote.html, worker/index.js, worker/wrangler.toml, and supabase/schema.sql found no matches for the selected common private-key, API-key, or secret-assignment patterns. This is not a full secret scan and does not inspect all historical blobs.
- GitHub's secret-scanning alerts endpoint was not available through the connected repository tool. A complete historical secret scan remains outstanding.
- No dependency manifest or lockfile was found at the repository root; the Worker source has no package imports. This reduces package-manager surface but does not replace a full license/provenance review.

## Cloudflare preview verification (2026-12-22)
- Cloudflare Workers Builds preview deployment succeeded for commit b8a2d67335d4179af814bb3d3ac39fae50305889.
- Preview URL: https://datafactor-readiness-review-bella-digital-hub.shekubellabendu91.workers.dev
- Preview-specific KV namespace and D1 database were created and configured under the Wrangler `previews` block. Production KV and D1 identifiers remain at the top-level production configuration and were not changed.
- The Preview AI binding is declared separately. No production AI, payment, or Supabase credentials were copied into the Preview.
- The Worker syntax check passed and the Cloudflare preview deploy command completed successfully.
- The preview URL was not independently browser-tested in this review. The preview D1 database is newly created and empty; application paths that expect tables still require schema/migration setup and runtime testing.
- This deployment is a branch Preview only. The pull request remains unmerged and the production site was not changed.
