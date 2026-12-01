const CATALOG = {
  "content-pack": { name: "Social Media Content Pack", amount: 10, kind: "digital" },
  "promo-design": { name: "Promotional Design", amount: 10, kind: "digital" },
  "short-video": { name: "Short-Video Support", amount: 10, kind: "digital" },
  "website-basic": { name: "Simple Website Project Deposit", amount: 25, kind: "custom" },
  "digital-template": { name: "Digital Template Pack", amount: 10, kind: "digital" },
  "starter-pack": { name: "Content Starter", amount: 10, kind: "digital" },
  "creator-pack": { name: "Creator Pack", amount: 25, kind: "digital" },
  "business-pack": { name: "Business Pack", amount: 50, kind: "digital" },
  "quick-pack": { name: "Quick Content Pack", amount: 5, kind: "digital" }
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
    kind: product.kind, business: typeof body.business === "string" ? body.business.trim().slice(0,120) : "", audience: typeof body.audience === "string" ? body.audience.trim().slice(0,120) : "", details: typeof body.details === "string" ? body.details.trim().slice(0,1000) : "", status: "waiting", currency: "USD", invoiceId: data.id || null, createdAt: new Date().toISOString()
  };
  await env.ORDERS.put("order:" + orderId, JSON.stringify(record), { expirationTtl: 60 * 60 * 24 * 90 });
  return json({ orderId, invoiceUrl: data.invoice_url, amountUsd: product.amount }, 200, origin || "https://shekubellabendu91-create.github.io");
}

async function createNakoInvoice(request, env) {
  const origin=request.headers.get("origin")||"";
  const allowed=["https://shekubellabendu91-create.github.io","https://bella-digital-hub.vercel.app","https://bella-digital-hub-shekubellabendu91-4031.vercel.app"];
  if(origin&&!allowed.includes(origin)) return json({error:"Origin not allowed."},403,origin);
  if(!env.NAKOPAY_API_KEY||!env.ORDERS) return json({error:"NakoPay is not configured. Merchant API credentials must be added securely in Cloudflare."},503,origin||allowed[0]);
  let body; try{body=await request.json()}catch{return json({error:"Invalid JSON."},400,origin||allowed[0])}
  const product=CATALOG[body.product]; if(!product)return json({error:"Invalid product."},400,origin||allowed[0]);
  const orderId="BDH-"+crypto.randomUUID(), workerOrigin=new URL(request.url).origin;
  const payload={amount:product.amount.toFixed(2),currency:"USD",description:"Bella Digital Hub - "+product.name,metadata:{order_id:orderId,product:body.product}};
  const response=await fetch("https://api.nakopay.com/v1/invoices-create",{method:"POST",headers:{Authorization:"Bearer "+env.NAKOPAY_API_KEY,"Content-Type":"application/json","Idempotency-Key":orderId},body:JSON.stringify(payload)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.checkout_url)return json({error:"NakoPay invoice creation failed.",providerStatus:response.status,providerMessage:String(data.message||data.error||"No diagnostic returned.").slice(0,250)},502,origin||allowed[0]);
  const order={orderId,product:body.product,productName:product.name,amountUsd:product.amount,kind:product.kind,business:typeof body.business==="string"?body.business.trim().slice(0,120):"",audience:typeof body.audience==="string"?body.audience.trim().slice(0,120):"",details:typeof body.details==="string"?body.details.trim().slice(0,1000):"",status:"waiting",currency:"USD",invoiceId:data.id||null,provider:"nakopay",createdAt:new Date().toISOString()};
  await env.ORDERS.put("order:"+orderId,JSON.stringify(order),{expirationTtl:60*60*24*90});
  return json({orderId,invoiceUrl:data.checkout_url,amountUsd:product.amount},200,origin||allowed[0]);
}
async function verifyNakoSignature(raw,header,secret){
  if(!header||!secret)return false;
  const parts=header.split(",").map(x=>x.trim()),t=parts.find(x=>x.startsWith("t="))?.slice(2),values=parts.filter(x=>x.startsWith("v1=")).map(x=>x.slice(3));
  if(!t||!values.length||!/^\d+$/.test(t)||Math.abs(Date.now()/1000-Number(t))>300)return false;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(t+"."+raw));
  const expected=[...new Uint8Array(sig)].map(b=>b.toString(16).padStart(2,"0")).join("");
  return values.some(v=>constantTimeEqual(v.toLowerCase(),expected));
}
async function receiveNakoWebhook(request,env){
  if(!env.NAKOPAY_WEBHOOK_SECRET||!env.ORDERS)return json({error:"Webhook not configured."},503);
  const raw=await request.text(),header=request.headers.get("x-nakopay-signature")||"";
  if(!(await verifyNakoSignature(raw,header,env.NAKOPAY_WEBHOOK_SECRET)))return json({error:"Invalid webhook signature."},401);
  let event;try{event=JSON.parse(raw)}catch{return json({error:"Invalid JSON."},400)}
  if(event.type!=="invoice.paid")return json({ok:true});
  if(event.livemode!==true)return json({ok:true,testEventIgnored:true});
  const invoice=event.data?.object||{},orderId=invoice.metadata?.order_id;
  if(typeof orderId!=="string"||!orderId.startsWith("BDH-"))return json({ok:true});
  const stored=await env.ORDERS.get("order:"+orderId);if(!stored)return json({ok:true});
  const order=JSON.parse(stored);
  if(order.provider!=="nakopay"||order.paid===true)return json({ok:true});
  if(String(invoice.currency||"").toUpperCase()!=="USD"||Math.abs(Number(invoice.amount)-Number(order.amountUsd))>0.000001||invoice.status!=="paid")return json({error:"Invoice amount or currency mismatch."},400);
  if(order.invoiceId&&invoice.id&&String(order.invoiceId)!==String(invoice.id))return json({error:"Invoice ID mismatch."},400);
  order.status="paid";order.paid=true;order.paymentId=invoice.id||null;order.paidVia=invoice.paid_via||"crypto";order.updatedAt=new Date().toISOString();
  await env.ORDERS.put("order:"+orderId,JSON.stringify(order),{expirationTtl:60*60*24*90});
  if(event.id)await env.ORDERS.put("nakopay-event:"+event.id,"1",{expirationTtl:60*60*24*90});
  return json({ok:true});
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
function safeText(value, fallback, max = 500) {
  const text = typeof value === "string" ? value.trim() : "";
  return (text || fallback).replace(/[<>]/g, "").slice(0, max);
}
function buildTemplatePack(order) {
  const business = safeText(order.business, "Your business or project", 120);
  const audience = safeText(order.audience, "your target customers", 120);
  const details = safeText(order.details, "Describe your real offer, value, and next step.", 1000);
  const product = order.product;
  const captions = [
    "Introducing " + business + ": " + details + " Learn more and contact us today.",
    "A helpful tip for " + audience + ": explain one practical tip connected to " + business + ". Save this for later.",
    "Frequently asked: what makes " + business + " useful? Explain the real benefits and how to get started.",
    "Behind the scenes: show how " + business + " works, with a clear and honest explanation.",
    "Ready to explore " + business + "? Tell us what you need and we'll help you take the next step."
  ];
  const scripts = [
    "HOOK: Have you been looking for a practical way to " + details + "?\nBODY: Introduce " + business + ", explain one benefit for " + audience + ", and show a real example.\nCTA: Follow or contact us to learn more.",
    "HOOK: Here is one thing " + audience + " should know.\nBODY: Share one useful fact or tip about " + business + ".\nCTA: Save this video and share it with someone who needs it."
  ];
  let out = "BELLA DIGITAL HUB — " + safeText(order.productName, "CUSTOM DIGITAL PACK", 100).toUpperCase() + "\n\n";
  out += "BUSINESS / PROJECT: " + business + "\nTARGET AUDIENCE: " + audience + "\nBRIEF: " + details + "\n\n";
  if (product === "short-video") {
    out += "VIDEO SCRIPT 1\n" + scripts[0] + "\n\nVIDEO SCRIPT 2\n" + scripts[1] + "\n\nVIDEO CAPTION\n" + captions[0] + "\n\nSHOT IDEAS\n- Opening close-up or bold text hook\n- Demonstrate or explain the offer\n- Add readable captions\n- End with a clear CTA";
  } else if (product === "promo-design") {
    out += "PROMOTIONAL GRAPHIC COPY\nHEADLINE: " + business + "\nSUPPORTING TEXT: " + details + "\nCTA: Contact us today\n\nDESIGN GUIDANCE\n- Strong headline and one key message\n- Readable typography and contrast\n- Simple visual related to the offer\n- Include accurate contact details only\n\nSOCIAL CAPTION\n" + captions[0];
  } else if (product === "digital-template") {
    out += "EDITABLE CONTENT PLANNING TEMPLATE\n\n7-DAY PLAN\nMonday: Brand introduction\nTuesday: Offer or feature\nWednesday: Helpful tip\nThursday: FAQ\nFriday: Behind-the-scenes\nSaturday: Demonstration\nSunday: Community and values\n\nCAPTION TEMPLATE\n" + captions.join("\n\n") + "\n\nCHECKLIST\n- Verify facts and prices\n- Add real contact details\n- Review spelling\n- Confirm permission for any images";
  } else {
    const scale = product === "business-pack" ? 20 : product === "creator-pack" ? 10 : 3;
    out += "CONTENT CAPTIONS\n" + captions.map((c,i)=> (i+1)+". "+c).join("\n\n") + "\n\n";
    out += "VIDEO SCRIPT\n" + scripts[0] + "\n\n";
    out += "CONTENT CALENDAR\nMonday: Brand introduction\nTuesday: Offer highlight\nWednesday: Helpful tip\nThursday: FAQ\nFriday: Demonstration\nSaturday: Behind the scenes\nSunday: Community post\n\n";
    out += "GRAPHIC IDEAS\n" + Array.from({length:Math.min(scale,10)},(_,i)=> (i+1)+". "+["Offer announcement","Customer FAQ","Product feature","Helpful tip","Behind the scenes","Brand story","Call to action","How it works","Common mistake","Weekly recap"][i]).join("\n");
  }
  out += "\n\nHASHTAG IDEAS\n#SmallBusiness #ContentCreator #SocialMedia #BrandStory #Tips #Community #Promotion\n\nReview factual details and avoid publishing invented testimonials, claims, or results.";
  return out;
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
    if (url.pathname === "/api/nakopay/create-invoice" && request.method === "POST") return createNakoInvoice(request, env);
    if (url.pathname === "/webhook/nakopay" && request.method === "POST") return receiveNakoWebhook(request, env);
    if (url.pathname === "/webhook/nowpayments" && request.method === "POST") return receiveWebhook(request, env);
    if (url.pathname === "/api/order-status" && request.method === "GET") return getOrder(request, env);
    if (url.pathname === "/api/deliverable" && request.method === "GET") return getDeliverable(request, env);
    if (url.pathname === "/health" && request.method === "GET") return json({ ok: true, service: "Bella Digital Hub payment backend" });
    return json({ error: "Not found." }, 404);
  }
};
