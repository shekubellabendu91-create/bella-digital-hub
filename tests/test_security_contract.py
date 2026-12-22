import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMA = (ROOT / 'supabase' / 'schema.sql').read_text(encoding='utf-8').lower()
WORKER = (ROOT / 'worker' / 'index.js').read_text(encoding='utf-8')
HTML = (ROOT / 'index.html').read_text(encoding='utf-8')

class SupabaseSecurityContractTests(unittest.TestCase):
    def test_orders_have_rls_enabled(self):
        self.assertIn('alter table public.bdh_orders enable row level security', SCHEMA)

    def test_customers_can_read_own_orders(self):
        self.assertIn('create policy "customers read own orders"', SCHEMA)
        self.assertIn('(select auth.uid()) = user_id', SCHEMA)

    def test_customer_insert_is_unpaid_and_has_no_deliverable(self):
        self.assertIn("payment_status = 'waiting'", SCHEMA)
        self.assertIn('deliverable is null', SCHEMA)

    def test_customer_update_policy_is_removed(self):
        self.assertIn('drop policy if exists "customers update own orders"', SCHEMA)
        self.assertIn('revoke update, delete on public.bdh_orders from anon, authenticated', SCHEMA)
        self.assertNotIn('create policy "customers update own orders"', SCHEMA)

    def test_support_messages_have_rls(self):
        self.assertIn('alter table public.bdh_support_messages enable row level security', SCHEMA)
        self.assertIn('create policy "customers read own support"', SCHEMA)
        self.assertIn('create policy "customers insert own support"', SCHEMA)

    def test_worker_does_not_embed_provider_secret_assignments(self):
        forbidden = ('NOWPAYMENTS_API_KEY=', 'IPN_SECRET=', 'NAKOPAY_API_KEY=', 'NAKOPAY_WEBHOOK_SECRET=')
        for marker in forbidden:
            self.assertNotIn(marker, WORKER)

class PublicAccessContractTests(unittest.TestCase):
    def test_public_tools_are_advertised_as_free_without_registration(self):
        self.assertIn('A free-to-use digital workspace', HTML)
        self.assertIn('Use the website without an account.', HTML)
        self.assertIn('id="free-access"', HTML)

    def test_customer_account_is_optional_and_guest_checkout_is_supported(self):
        self.assertIn('Guest checkout is available.', HTML)
        self.assertIn('account is optional', HTML.lower())
        self.assertIn('authorization:', HTML)

    def test_ai_generation_is_public_but_has_a_fair_use_limit(self):
        self.assertIn('url.pathname === "/api/ai-generate"', WORKER)
        self.assertIn('prior>=8', WORKER)
        self.assertIn('expirationTtl:3600', WORKER)
        ai_handler = WORKER.split('async function generateAiDraft', 1)[1].split('async function submitEnquiry', 1)[0]
        self.assertNotIn('Authorization', ai_handler)
        self.assertNotIn('currentCustomer(', ai_handler)

if __name__ == '__main__':
    unittest.main()
