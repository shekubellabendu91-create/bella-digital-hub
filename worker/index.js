const CATALOG = {
  "content-pack": { name: "Social Media Content Pack", amount: 10, kind: "digital" },
  "promo-design": { name: "Promotional Design", amount: 10, kind: "digital" },
  "short-video": { name: "Short-Video Support", amount: 10, kind: "digital" },
  "website-basic": { name: "Simple Website Project Deposit", amount: 25, kind: "custom" },
  "digital-template": { name: "Digital Template Pack", amount: 10, kind: "digital" },
  "starter-pack": { name: "Content Starter", amount: 10, kind: "digital" },
  "creator-pack": { name: "Creator Pack", amount: 25, kind: "digital" },
  "business-pack": { name: "Business Pack", amount: 50, kind: "digital" }
};

function json(data, status = 200, origin = "https://shekubellabendu91-create.github.io") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": origin,
      "vary": "Origin"
    }
  });
}
function sortDeep(value) {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === "object") {
    return Object.keys(value).sort().reduce((out, key) => {
      out[key] = sortDeep(value[key]);
      return out;
    }, {});
  }
  return value;
}
function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function verifyIpn(payload, signature, secret) {
  if (!signature || !secret) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]
  );
  const bytes = new TextEncoder().encode(JSON.stringify(sortDeep(payload)));
  const digest = await crypto.subtle.sign("HMAC", key, bytes);
  const expected = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  return constantTimeEqual(expected.toLowerCase(), signature.toLowerCase());
}
async function createInvoice(request, env) {
  const origin = request.headers.get("origin");
  if (origin && origin !== "https://shekubellabendu91-create.github.io" && origin !== "https://bella-digital-hub.vercel.app" && origin !== "https://bella-digital-hub-shekubellabendu91-4031.vercel.app") {
    return json({ error: "Origin not allowed." }, 403, origin);
  }
  if (!env.NOWPAYMENTS_API_KEY || !env.IPN_SECRET || !env.ORDERS) {
    return json({ error: "Payment backend is not configured yet." }, 503, origin || "https://shekubellabendu91-create.github.io");
  }
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400, origin || "https://shekubellabendu91-create.github.io"); }
  const product = CATALOG[body.product];
  if (!product) return json({ error: "Choose a valid product or service." }, 400, origin || "https://shekubellabendu91-create.github.io");
  const orderId = "BDH-" + crypto.randomUUID();
  const workerOrigin = new URL(request.url).origin;
  const payload = {
    price_amount: product.amount,
    price_currency: "usd",
    order_id: orderId,
    order_description: product.name,
    ipn_callback_url: workerOrigin + "/webhook/nowpayments",
    success_url: "https://bella-digital-hub.vercel.app/?payment=return",
    cancel_url: "https://bella-digital-hub.vercel.app/?payment=cancelled"
  };
  const response = await fetch("https://api.nowpayments.io/v1/invoice", {
    method: "POST",
    headers: { "x-api-key": env.NOWPAYMENTS_API_KEY, "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.invoice_url) {
    // Return only the provider's non-secret diagnostic fields so checkout failures can be fixed.
    const providerMessage = typeof data.message === "string" ? data.message :
      typeof data.error === "string" ? data.error : "No diagnostic message returned.";
    return json({
      error: "NOWPayments invoice creation failed.",
      providerStatus: response.status,
      providerMessage: providerMessage.slice(0, 300),
      providerCode: typeof data.code === "string" || typeof data.code === "number" ? data.code : undefined
    }, 502);
  }
  const record = {
    orderId, product: body.product, productName: product.name, amountUsd: product.amount,
    kind: product.kind, status: "waiting", currency: "USD", invoiceId: data.id || null, createdAt: new Date().toISOString()
  };
  await env.ORDERS.put("order:" + orderId, JSON.stringify(record), { expirationTtl: 60 * 60 * 24 * 90 });
  return json({ orderId, invoiceUrl: data.invoice_url, amountUsd: product.amount }, 200, origin || "https://shekubellabendu91-create.github.io");
}
async function receiveWebhook(request, env) {
  if (!env.IPN_SECRET || !env.ORDERS) return json({ error: "Webhook is not configured." }, 503);
  let payload;
  try { payload = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  const signature = request.headers.get("x-nowpayments-sig") || "";
  if (!(await verifyIpn(payload, signature, env.IPN_SECRET))) {
    return json({ error: "Invalid webhook signature." }, 401);
  }
  const orderId = payload.order_id;
  if (typeof orderId !== "string" || !orderId.startsWith("BDH-")) return json({ ok: true });
  const stored = await env.ORDERS.get("order:" + orderId);
  if (!stored) return json({ ok: true });
  const order = JSON.parse(stored);
  const status = String(payload.payment_status || "").toLowerCase();
  const incomingAmount = Number(payload.price_amount);
  const incomingCurrency = String(payload.price_currency || "").toUpperCase();
  if (!Number.isFinite(incomingAmount) || Math.abs(incomingAmount - Number(order.amountUsd)) > 0.000001 || incomingCurrency !== String(order.currency || "USD").toUpperCase()) {
    return json({ error: "Payment amount or currency mismatch." }, 400);
  }
  if (order.invoiceId && payload.invoice_id && String(order.invoiceId) !== String(payload.invoice_id)) return json({ error: "Invoice mismatch." }, 400);
  // Once paid, never allow subsequent callbacks to downgrade or overwrite paid state.
  if (order.paid === true) return json({ ok: true });
  if (!["waiting", "confirming", "confirmed", "sending", "partially_paid", "failed", "expired", "refunded", "finished"].includes(status)) return json({ error: "Unknown payment status." }, 400);
  order.status = status;
  order.updatedAt = new Date().toISOString();
  order.paymentId = payload.payment_id || null;
  order.paid = status === "finished";
  await env.ORDERS.put("order:" + orderId, JSON.stringify(order), { expirationTtl: 60 * 60 * 24 * 90 });
  return json({ ok: true });
}
function buildTemplatePack(order) {
  return "BELLA DIGITAL HUB — DIGITAL TEMPLATE PACK\n\n" +
    "1. BRAND INTRODUCTION\nWrite a short introduction describing your business, who it serves, and the value it offers.\n\n" +
    "2. SOCIAL CAPTION TEMPLATES\n[Product highlight] Introducing [product/service]. Designed for [audience]. Message us to learn more.\n\n" +
    "[Helpful tip] Here is one practical tip for [audience]: [tip]. Save this post and share it.\n\n" +
    "[Behind the scenes] A little look at how we [process]. We care about [value].\n\n" +
    "[FAQ] Question: [customer question]. Answer: [clear answer based on your actual service].\n\n" +
    "[Call to action] Ready to learn more about [offer]? Contact us today.\n\n" +
    "3. SHORT VIDEO SCRIPT\nHook: Are you looking for [solution]?\nBody: Explain [benefit] and demonstrate [product/service].\nCTA: Follow or contact us for details.\n\n" +
    "4. WEEKLY CONTENT OUTLINE\nMonday: Brand introduction\nTuesday: Feature highlight\nWednesday: Helpful tip\nThursday: Behind-the-scenes\nFriday: Frequently asked question\nSaturday: Demonstration\nSunday: Community/values post\n\n" +
    "5. GRAPHIC DESIGN BRIEF\nHeadline: [clear offer]\nSupporting text: [short benefit]\nVisual: mobile-friendly, readable, uncluttered, with a clear contact CTA.\n\n" +
    "6. HASHTAG IDEAS\n#SmallBusiness #BrandStory #Tips #ProductHighlight #BehindTheScenes #Community #SocialMedia #NewOffer #LearnMore #Connect\n\n" +
    "Edit placeholders to match real information. Never publish invented claims, reviews, or results.";
}
async function getOrder(request, env) {
  const origin = request.headers.get("origin") || "https://shekubellabendu91-create.github.io";
  const allowed = ["https://shekubellabendu91-create.github.io", "https://bella-digital-hub.vercel.app", "https://bella-digital-hub-shekubellabendu91-4031.vercel.app"];
  if (!allowed.includes(origin)) return json({ error: "Origin not allowed." }, 403, origin);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^BDH-[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid order ID." }, 400, origin);
  const stored = await env.ORDERS?.get("order:" + id);
  if (!stored) return json({ error: "Order not found." }, 404, origin);
  const order = JSON.parse(stored);
  const autoReady = order.paid === true && order.kind === "digital";
  return json({
    orderId: order.orderId, productName: order.productName, amountUsd: order.amountUsd,
    status: order.status, paid: order.paid === true,
    deliverableUrl: autoReady ? new URL(request.url).origin + "/api/deliverable?id=" + encodeURIComponent(id) : null,
    delivery: autoReady ? "Payment confirmed. Your template pack is ready to download." : order.paid ? "Payment confirmed. This custom service requires direct fulfillment." : "Delivery is not available until payment is confirmed."
  }, 200, origin);
}
async function getDeliverable(request, env) {
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^BDH-[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid order ID." }, 400);
  const stored = await env.ORDERS?.get("order:" + id);
  if (!stored) return json({ error: "Order not found." }, 404);
  const order = JSON.parse(stored);
  if (order.paid !== true || order.kind !== "digital") return json({ error: "Deliverable not available for this order." }, 403);
  return new Response(buildTemplatePack(order), { status: 200, headers: {
    "content-type": "text/plain; charset=utf-8",
    "content-disposition": 'attachment; filename="bella-digital-template-pack.txt"',
    "cache-control": "no-store"
  }});
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") { const origin=request.headers.get("origin")||"https://shekubellabendu91-create.github.io"; if(origin!=="https://shekubellabendu91-create.github.io"&&origin!=="https://bella-digital-hub.vercel.app"&&origin!=="https://bella-digital-hub-shekubellabendu91-4031.vercel.app") return new Response(null,{status:403}); return new Response(null,{headers:{"access-control-allow-origin":origin,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"86400","vary":"Origin"}});}
    if (url.pathname === "/api/create-invoice" && request.method === "POST") return createInvoice(request, env);
    if (url.pathname === "/webhook/nowpayments" && request.method === "POST") return receiveWebhook(request, env);
    if (url.pathname === "/api/order-status" && request.method === "GET") return getOrder(request, env);\n    if (url.pathname === "/api/deliverable" && request.method === "GET") return getDeliverable(request, env);
    if (url.pathname === "/health" && request.method === "GET") return json({ ok: true, service: "Bella Digital Hub payment backend" });
    return json({ error: "Not found." }, 404);
  }
};
