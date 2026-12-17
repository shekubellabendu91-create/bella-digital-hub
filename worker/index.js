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
  const customer=await currentCustomer(request,env);
  const order={customerId:customer?.id||null,orderId,product:body.product,productName:product.name,amountUsd:product.amount,kind:product.kind,business:typeof body.business==="string"?body.business.trim().slice(0,120):"",audience:typeof body.audience==="string"?body.audience.trim().slice(0,120):"",details:typeof body.details==="string"?body.details.trim().slice(0,1000):"",status:"waiting",currency:"USD",invoiceId:data.id||null,provider:"nakopay",createdAt:new Date().toISOString()};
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
  order.providerReportedStatus="paid";order.providerPaymentId=invoice.id||null;order.providerPaidVia=invoice.paid_via||"crypto";order.status="awaiting-manual-confirmation";order.paid=false;order.updatedAt=new Date().toISOString();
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
  order.providerReportedStatus = status;
  order.providerPaymentId = payload.payment_id || null;
  order.status = status === "finished" ? "awaiting-manual-confirmation" : status;
  order.paid = false;
  order.updatedAt = new Date().toISOString();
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

const ALLOWED_ORIGINS = ["https://shekubellabendu91-create.github.io","https://bella-digital-hub.vercel.app","https://bella-digital-hub-shekubellabendu91-4031.vercel.app"];
function cleanLeadText(value,max){return typeof value==="string"?value.trim().replace(/[<>\u0000-\u001f]/g," ").replace(/\s+/g," ").slice(0,max):"";}
async function generateAiDraft(request, env) {
  const origin=request.headers.get("origin")||"";
  const allowed=["https://shekubellabendu91-create.github.io","https://bella-digital-hub.vercel.app","https://bella-digital-hub-shekubellabendu91-4031.vercel.app"];
  if(origin&&!allowed.includes(origin)) return json({error:"Origin not allowed."},403,origin);
  if(!env.AI) return json({error:"AI generation is not enabled yet. The business owner must enable the Workers AI binding before customers can generate AI drafts."},503,origin||allowed[1]);
  if(!env.ORDERS) return json({error:"Generation service is temporarily unavailable."},503,origin||allowed[1]);
  let body; try{body=await request.json()}catch{return json({error:"Invalid request."},400,origin||allowed[1]);}
  const services={captions:"five distinct social media captions",promo:"promotional flyer copy with headline, subheading, benefits and call to action",video:"a short vertical-video script with hook, scenes, voiceover and call to action",calendar:"a practical seven-day social media content calendar",bio:"a professional business biography and clear offer"};
  const service=typeof body.service==="string"?body.service:"";
  const tone=typeof body.tone==="string"?body.tone.slice(0,60):"Professional";
  const business=cleanLeadText(body.business,120),audience=cleanLeadText(body.audience,120)||"potential customers";
  const details=cleanLeadText(body.details,1000);
  if(!services[service]||business.length<2||details.length<10) return json({error:"Choose a valid content type, enter a business or topic (at least 2 characters), and add at least 10 characters of useful project details."},400,origin||allowed[1]);
  const ip=request.headers.get("CF-Connecting-IP")||"unknown";
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip));
  const ipHash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,24);
  const rateKey="ai-rate:"+ipHash,prior=Number(await env.ORDERS.get(rateKey)||"0");
  if(prior>=8) return json({error:"You've reached the free generation limit for this hour. Please try again later."},429,origin||allowed[1]);
  await env.ORDERS.put(rateKey,String(prior+1),{expirationTtl:3600});
  const prompt="Create "+services[service]+" for the business "+business+". Target audience: "+audience+". Tone: "+tone+". Client brief: "+details+". Write useful, original, polished copy. Use only facts supplied by the client; do not invent prices, testimonials, statistics, guarantees, addresses, contact details or credentials. If information is missing, use a clear placeholder in square brackets. Format with clear headings and practical next steps. Do not claim this is legally, medically or financially verified.";
  try{
    const result=await env.AI.run("@cf/zai-org/glm-4.7-flash",{messages:[
      {role:"system",content:"You are Bella Digital Hub's professional content creation assistant. Produce accurate, helpful, ready-to-edit marketing drafts. Never fabricate business facts or make deceptive claims."},
      {role:"user",content:prompt}
    ],max_tokens:1800,temperature:0.7,chat_template_kwargs:{enable_thinking:false}});
    const draft=typeof result==="string"?result:(typeof result?.response==="string"?result.response:(typeof result?.choices?.[0]?.message?.content==="string"?result.choices[0].message.content:(typeof result?.result?.response==="string"?result.result.response:(typeof result?.result?.choices?.[0]?.message?.content==="string"?result.result.choices[0].message.content:""))));
    if(typeof draft!=="string"||!draft.trim()) throw new Error("The AI provider returned an empty draft.");
    return json({ok:true,draft:draft.trim(),model:"Cloudflare Workers AI"},200,origin||allowed[1]);
  }catch(error){
    return json({error:"AI generation failed. Please try again shortly.",detail:String(error?.message||"Provider error").slice(0,180)},502,origin||allowed[1]);
  }
}

async function submitEnquiry(request,env){
  const origin=request.headers.get("origin")||"";
  if(origin&&!ALLOWED_ORIGINS.includes(origin))return json({error:"Origin not allowed."},403,origin);
  if(!env.ORDERS)return json({error:"Enquiry storage is temporarily unavailable."},503,origin||ALLOWED_ORIGINS[1]);
  let body;try{body=await request.json()}catch{return json({error:"Invalid form submission."},400,origin||ALLOWED_ORIGINS[1]);}
  if(cleanLeadText(body.companyWebsite,200))return json({ok:true});
  const name=cleanLeadText(body.name,100),contact=cleanLeadText(body.contact,120),service=cleanLeadText(body.service,100),budget=cleanLeadText(body.budget,60),deadline=cleanLeadText(body.deadline,120),details=cleanLeadText(body.details,1500);
  if(name.length<2||contact.length<5||service.length<2||details.length<15)return json({error:"Please provide your name, a contact method, service, and at least 15 characters of project details."},400,origin||ALLOWED_ORIGINS[1]);
  const ip=request.headers.get("CF-Connecting-IP")||"unknown";
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip));
  const ipHash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,24);
  const rateKey="lead-rate:"+ipHash,prior=Number(await env.ORDERS.get(rateKey)||"0");
  if(prior>=4)return json({error:"To protect the enquiry form, please try again in about an hour."},429,origin||ALLOWED_ORIGINS[1]);
  await env.ORDERS.put(rateKey,String(prior+1),{expirationTtl:3600});
  const createdAt=new Date().toISOString(),id="lead:"+Date.now().toString().padStart(13,"0")+":"+crypto.randomUUID();
  const lead={id,name,contact,service,budget:budget||"Not specified",deadline:deadline||"Flexible / to discuss",details,createdAt,status:"new"};
  await env.ORDERS.put(id,JSON.stringify(lead),{expirationTtl:60*60*24*365});
  return json({ok:true,message:"Thank you. Your enquiry has been saved. Bella Digital Hub will contact you using the details you provided."},201,origin||ALLOWED_ORIGINS[1]);
}

async function answerSupport(request,env){
  const origin=request.headers.get("origin")||"";
  if(origin&&!ALLOWED_ORIGINS.includes(origin))return json({error:"Origin not allowed."},403,origin);
  if(!env.AI||!env.ORDERS)return json({error:"AI support is not configured yet."},503,origin||ALLOWED_ORIGINS[1]);
  let body;try{body=await request.json()}catch{return json({error:"Invalid request."},400,origin||ALLOWED_ORIGINS[1]);}
  const name=cleanLeadText(body.name,100),contact=cleanLeadText(body.contact,120),question=cleanLeadText(body.question,1200);
  if(name.length<2||contact.length<5||question.length<10)return json({error:"Please enter your name, a contact method and a question of at least 10 characters."},400,origin||ALLOWED_ORIGINS[1]);
  const ip=request.headers.get("CF-Connecting-IP")||"unknown";
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip));
  const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,24);
  const rateKey="support-rate:"+hash,prior=Number(await env.ORDERS.get(rateKey)||"0");
  if(prior>=5)return json({error:"Support request limit reached. Please try again in an hour."},429,origin||ALLOWED_ORIGINS[1]);
  await env.ORDERS.put(rateKey,String(prior+1),{expirationTtl:3600});
  const prompt="Answer this customer question for Bella Digital Hub. Known facts: digital services include social media content from $5, simple promotional graphics from $5, short-video support from $10 and simple websites from $25. Prices are starting estimates, not automatic checkout prices. Scope, final price, deadline and payment terms must be agreed before payment. AI studio creates editable text drafts; flyer creator exports template-based PNG; video creator exports animated WebM. Customer accounts are not currently active. Payment is only complete when a provider's signed webhook verifies it. Custom projects need direct fulfillment. Never claim unavailable features are live, promise income, invent a payment status, ask for passwords or wallet recovery phrases, or claim an order is paid. If the question needs private order access, a human response, or facts not supplied, say the team will follow up. Be concise, helpful and respectful. Customer name: "+name+". Question: "+question;
  try{
    const result=await env.AI.run("@cf/zai-org/glm-4.7-flash",{messages:[
      {role:"system",content:"You are Bella Digital Hub's customer support assistant. Answer only from the provided business facts. Never invent order information or make commitments."},
      {role:"user",content:prompt}
    ],max_tokens:700,temperature:0.3,chat_template_kwargs:{enable_thinking:false}});
    const reply=typeof result==="string"?result:(typeof result?.response==="string"?result.response:(typeof result?.choices?.[0]?.message?.content==="string"?result.choices[0].message.content:""));
    if(!reply.trim())throw new Error("Empty AI reply");
    const createdAt=new Date().toISOString(),id="ticket:"+Date.now().toString().padStart(13,"0")+":"+crypto.randomUUID();
    const ticket={id,name,contact,question,reply:reply.trim(),createdAt,status:"new"};
    await env.ORDERS.put(id,JSON.stringify(ticket),{expirationTtl:60*60*24*365});
    return json({ok:true,reply:ticket.reply,message:"Your question and AI reply have been saved. The team can follow up if needed."},200,origin||ALLOWED_ORIGINS[1]);
  }catch(error){return json({error:"AI support could not answer just now. Your question can still be sent through the project enquiry form.",detail:String(error?.message||"AI error").slice(0,120)},502,origin||ALLOWED_ORIGINS[1]);}
}

async function verifyCloudflareAccess(request,env){
  const teamDomain=String(env.ACCESS_TEAM_DOMAIN||"").trim().replace("https://","").replace("http://","").replace(/\/$/,"");
  const audience=String(env.ACCESS_AUD||"").trim();
  const token=request.headers.get("Cf-Access-Jwt-Assertion")||"";
  if(!teamDomain||!audience||!token)return false;
  const parts=token.split(".");
  if(parts.length!==3)return false;
  try{
    const decode=(value)=>JSON.parse(atob(value.replace(/-/g,"+").replace(/_/g,"/")));
    const header=decode(parts[0]),claims=decode(parts[1]);
    if(header.alg!=="RS256"||claims.iss!=="https://"+teamDomain||!Array.isArray(claims.aud)||!claims.aud.includes(audience)||!Number.isFinite(claims.exp)||claims.exp<=Date.now()/1000)return false;
    const certResponse=await fetch("https://"+teamDomain+"/cdn-cgi/access/certs",{cf:{cacheTtl:300,cacheEverything:true}});
    if(!certResponse.ok)return false;
    const certs=await certResponse.json();
    const jwk=(certs.keys||[]).find(key=>key.kid===header.kid&&key.kty==="RSA");
    if(!jwk)return false;
    const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    const signature=Uint8Array.from(atob(parts[2].replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
    const data=new TextEncoder().encode(parts[0]+"."+parts[1]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,signature,data);
  }catch{return false;}
}
async function adminLeads(request,env){
  if(!env.ORDERS)return json({error:"Storage unavailable."},503);
  if(request.method==="GET"){
    const listed=await env.ORDERS.list({prefix:"lead:",limit:1000});
    const leads=await Promise.all(listed.keys.map(async item=>{const raw=await env.ORDERS.get(item.name);if(!raw)return null;try{return JSON.parse(raw)}catch{return null;}}));
    leads.sort((a,b)=>(b?.createdAt||"").localeCompare(a?.createdAt||""));
    return json({leads:leads.filter(Boolean)});
  }
  if(request.method==="POST"){
    let body;try{body=await request.json()}catch{return json({error:"Invalid JSON."},400);}
    const id=typeof body.id==="string"?body.id:"",status=typeof body.status==="string"?body.status:"";
    if(!/^lead:\d{13}:[0-9a-f-]{36}$/i.test(id)||!["new","contacted","closed"].includes(status))return json({error:"Invalid lead update."},400);
    const raw=await env.ORDERS.get(id);if(!raw)return json({error:"Enquiry not found."},404);
    const lead=JSON.parse(raw);lead.status=status;lead.updatedAt=new Date().toISOString();
    await env.ORDERS.put(id,JSON.stringify(lead),{expirationTtl:60*60*24*365});
    return json({ok:true,lead});
  }
  return json({error:"Method not allowed."},405);
}

async function d1Rows(env,sql,params=[]){const r=await env.DB.prepare(sql).bind(...params).all();return r.results||[];}
function b64url(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");}
async function digestHex(value){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
async function derivePassword(password,salt){const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:210000,hash:"SHA-256"},material,256);return b64url(bits);}
async function currentCustomer(request,env){if(!env.DB)return null;const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");if(!token)return null;const hash=await digestHex(token);const rows=await d1Rows(env,"SELECT c.id,c.email FROM customer_sessions s JOIN customers c ON c.id=s.customer_id WHERE s.id_hash=? AND s.expires_at>? LIMIT 1",[hash,new Date().toISOString()]);return rows[0]||null;}
async function issueSession(env,customerId){const bytes=crypto.getRandomValues(new Uint8Array(32)),token=b64url(bytes),hash=await digestHex(token),now=new Date(),expires=new Date(now.getTime()+30*86400000).toISOString();await env.DB.prepare("INSERT INTO customer_sessions(id_hash,customer_id,expires_at,created_at) VALUES(?,?,?,?)").bind(hash,customerId,expires,now.toISOString()).run();return token;}
async function customerAuth(request,env,mode){if(!env.DB)return json({error:"Customer accounts are temporarily unavailable."},503);let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400)}const email=typeof b.email==="string"?b.email.trim().toLowerCase():"",password=typeof b.password==="string"?b.password:"";if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10||password.length>128)return json({error:"Enter a valid email and a password of at least 10 characters."},400);if(mode==="register"){if(await d1Rows(env,"SELECT id FROM customers WHERE email=? LIMIT 1",[email]).then(x=>x.length))return json({error:"An account with this email already exists. Sign in instead."},409);const id=crypto.randomUUID(),salt=b64url(crypto.getRandomValues(new Uint8Array(16))),hash=await derivePassword(password,salt);try{await env.DB.prepare("INSERT INTO customers(id,email,password_hash,created_at,email_verified) VALUES(?,?,?,?,0)").bind(id,email,salt+":"+hash,new Date().toISOString()).run()}catch{return json({error:"Could not create account. Please try again."},500)}const token=await issueSession(env,id);return json({ok:true,token,customer:{id,email},notice:"Account created. Email verification is not enabled yet; keep your sign-in email secure."});}const rows=await d1Rows(env,"SELECT id,email,password_hash FROM customers WHERE email=? LIMIT 1",[email]);if(!rows.length)return json({error:"Email or password is incorrect."},401);const [salt,stored]=String(rows[0].password_hash).split(":");const check=await derivePassword(password,salt);if(!constantTimeEqual(check,stored))return json({error:"Email or password is incorrect."},401);const token=await issueSession(env,rows[0].id);return json({ok:true,token,customer:{id:rows[0].id,email:rows[0].email}});}
async function accountOrders(request,env){const customer=await currentCustomer(request,env);if(!customer)return json({error:"Please sign in."},401);const listed=await env.ORDERS.list({prefix:"order:",limit:1000});const orders=await Promise.all(listed.keys.map(async k=>{const raw=await env.ORDERS.get(k.name);if(!raw)return null;try{const o=JSON.parse(raw);return o.customerId===customer.id?{orderId:o.orderId,productName:o.productName,amountUsd:o.amountUsd,status:o.status,paid:o.paid===true,createdAt:o.createdAt,delivery:o.paid&&o.kind==="digital"?new URL(request.url).origin+"/api/deliverable?id="+encodeURIComponent(o.orderId):null}:null}catch{return null}}));return json({customer,orders:orders.filter(Boolean).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});}
async function adminManage(request,env,kind){if(!env.ORDERS)return json({error:"Storage unavailable."},503);if(kind==="orders"){if(request.method==="GET"){const l=await env.ORDERS.list({prefix:"order:",limit:1000});const rows=await Promise.all(l.keys.map(async k=>{try{return JSON.parse(await env.ORDERS.get(k.name))}catch{return null}}));return json({orders:rows.filter(Boolean).sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||""))})}if(request.method==="POST"){let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400)}const id=String(b.orderId||"");if(!/^BDH-[0-9a-f-]{36}$/i.test(id))return json({error:"Invalid order reference."},400);const raw=await env.ORDERS.get("order:"+id);if(!raw)return json({error:"Order not found."},404);const o=JSON.parse(raw);if(b.action==="confirm-payment"){o.paid=true;o.status="paid";o.manuallyConfirmed=true;o.confirmedAt=new Date().toISOString();o.updatedAt=o.confirmedAt;}else if(b.action==="mark-delivered"){if(!o.paid)return json({error:"Confirm payment before marking delivery complete."},409);o.deliveryStatus="delivered";o.deliveredAt=new Date().toISOString();}else if(b.action==="set-status"&&["waiting","paid","in-progress","delivered","cancelled"].includes(b.status)){if(b.status==="paid")return json({error:"Use manual payment confirmation so the audit fields are recorded."},400);o.status=b.status;}else return json({error:"Unsupported order action."},400);await env.ORDERS.put("order:"+id,JSON.stringify(o),{expirationTtl:60*60*24*90});return json({ok:true,order:o})}}
if(kind==="tickets"){if(request.method==="GET"){const l=await env.ORDERS.list({prefix:"ticket:",limit:1000});const tickets=await Promise.all(l.keys.map(async k=>{try{return JSON.parse(await env.ORDERS.get(k.name))}catch{return null}}));return json({tickets:tickets.filter(Boolean).sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||""))})}if(request.method==="POST"){let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400)}if(typeof b.id!=="string"||!["new","in-progress","resolved"].includes(b.status))return json({error:"Invalid ticket update."},400);const raw=await env.ORDERS.get(b.id);if(!raw)return json({error:"Ticket not found."},404);const t=JSON.parse(raw);t.status=b.status;if(typeof b.reply==="string")t.ownerReply=cleanLeadText(b.reply,2000);t.updatedAt=new Date().toISOString();await env.ORDERS.put(b.id,JSON.stringify(t),{expirationTtl:60*60*24*365});return json({ok:true,ticket:t})}}
if(kind==="analytics"){const [orders,tickets,leads,customers]=await Promise.all([env.ORDERS.list({prefix:"order:",limit:1000}),env.ORDERS.list({prefix:"ticket:",limit:1000}),env.ORDERS.list({prefix:"lead:",limit:1000}),env.DB?d1Rows(env,"SELECT COUNT(*) AS count FROM customers"):Promise.resolve([{count:0}])]);let paid=0,revenue=0;for(const k of orders.keys){try{const o=JSON.parse(await env.ORDERS.get(k.name));if(o.paid){paid++;revenue+=Number(o.amountUsd)||0}}catch{}}return json({orders:orders.keys.length,paidOrders:paid,revenueUsd:revenue,tickets:tickets.keys.length,enquiries:leads.keys.length,customers:Number(customers[0]?.count)||0})}return json({error:"Not found."},404)}
function accountPage(){return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Customer account · Bella Digital Hub</title><style>body{font:16px system-ui;background:#f8f6fc;color:#19152b;margin:0;padding:24px}.wrap{max-width:650px;margin:35px auto;background:white;border:1px solid #e8e2f4;border-radius:18px;padding:24px}input,button{font:inherit;padding:12px;border:1px solid #ddd;border-radius:10px;width:100%;margin:7px 0}button{background:#6841d9;color:white;font-weight:800;cursor:pointer}article{padding:14px;border:1px solid #eee;border-radius:12px;margin:12px 0}.muted{color:#6b667a}a{color:#6841d9}</style><div class="wrap"><h1>Bella Digital Hub</h1><p class="muted">Create an account or sign in to view your saved orders.</p><div id="auth"><input id="email" type="email" placeholder="Email address" autocomplete="email"><input id="password" type="password" minlength="10" placeholder="Password (at least 10 characters)" autocomplete="current-password"><button id="login">Sign in</button><button id="register">Create account</button><p id="msg" role="status"></p></div><section id="dashboard" hidden><h2>Your orders</h2><p id="welcome"></p><div id="orders"></div><button id="logout">Sign out</button></section><p><a href="/">← Back to Bella Digital Hub</a></p></div><script>const $=id=>document.getElementById(id),api=location.origin;let token=localStorage.getItem('bdh_session')||'';async function auth(mode){$('msg').textContent='Please wait…';try{const r=await fetch(api+'/api/auth/'+mode,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:$('email').value,password:$('password').value})}),d=await r.json();if(!r.ok)throw Error(d.error||'Could not sign in');token=d.token;localStorage.setItem('bdh_session',token);await load()}catch(e){$('msg').textContent=e.message}}$('login').onclick=()=>auth('login');$('register').onclick=()=>auth('register');$('logout').onclick=()=>{token='';localStorage.removeItem('bdh_session');$('dashboard').hidden=true;$('auth').hidden=false};async function load(){if(!token)return;const r=await fetch(api+'/api/account/orders',{headers:{authorization:'Bearer '+token}});if(!r.ok){token='';localStorage.removeItem('bdh_session');return}const d=await r.json();$('auth').hidden=true;$('dashboard').hidden=false;$('welcome').textContent='Signed in as '+d.customer.email;const box=$('orders');box.replaceChildren();if(!d.orders.length){box.textContent='No saved orders yet. Your orders will appear here when you place them while signed in.'}for(const o of d.orders){const a=document.createElement('article'),h=document.createElement('strong');h.textContent=o.productName+' · 
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Bella Digital Hub · Private Enquiry Inbox</title><style>
  *{box-sizing:border-box}body{margin:0;background:#f7f5fc;color:#19152b;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}.wrap{max-width:1050px;margin:auto;padding:28px 18px}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.brand{font-size:21px;font-weight:900}.sub{color:#6b667a}.btn,select{border:1px solid #ddd5ed;border-radius:10px;padding:9px 12px;background:#fff;color:#19152b;font:inherit}.btn{cursor:pointer;font-weight:750}.btn.primary{background:#6841d9;color:white;border-color:#6841d9}.stats{display:flex;gap:12px;flex-wrap:wrap;margin:20px 0}.stat,.lead{background:white;border:1px solid #e8e2f4;border-radius:15px;padding:16px}.stat strong{font-size:24px;display:block}.list{display:grid;gap:12px}.leadhead{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.lead h2{font-size:18px;margin:0}.meta{color:#6b667a;font-size:13px;margin:5px 0 12px}.details{white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0}.actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.empty{padding:30px;text-align:center;color:#6b667a;background:#fff;border:1px dashed #d9d0e9;border-radius:15px}.error{color:#a32626}.pill{font-size:12px;font-weight:800;padding:3px 9px;border-radius:20px;background:#eee7ff;color:#4d2bb4}@media(max-width:600px){.wrap{padding:18px 12px}.lead{padding:13px}}
  </style></head><body><main class="wrap"><div class="top"><div><div class="brand">Bella Digital Hub · Enquiry Inbox</div><div class="sub">Private admin area · Customer enquiries are stored securely</div></div><button class="btn" id="refresh">Refresh inbox ↻</button></div><div id="status" class="sub" style="margin-top:18px">Loading enquiries…</div><div class="stats"><div class="stat"><strong id="total">0</strong><span class="sub">Total enquiries</span></div><div class="stat"><strong id="new">0</strong><span class="sub">New</span></div><div class="stat"><strong id="contacted">0</strong><span class="sub">Contacted</span></div></div><div id="list" class="list"></div></main><script>
  const statusEl=document.getElementById('status'),listEl=document.getElementById('list');
  function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n}
  async function update(id,status){const r=await fetch('/admin/api/leads',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,status})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not update enquiry');}
  async function load(){statusEl.textContent='Loading enquiries…';statusEl.className='sub';listEl.replaceChildren();try{const r=await fetch('/admin/api/leads',{cache:'no-store'});if(!r.ok)throw new Error(r.status===401?'Please sign in through Cloudflare Access.':'Could not load enquiries ('+r.status+').');const data=await r.json(),leads=data.leads||[];document.getElementById('total').textContent=leads.length;document.getElementById('new').textContent=leads.filter(x=>x.status==='new').length;document.getElementById('contacted').textContent=leads.filter(x=>x.status==='contacted').length;statusEl.textContent=leads.length+' enquiry/enquiries · Updated '+new Date().toLocaleString();if(!leads.length){listEl.append(el('div','empty','No enquiries yet. New customer messages will appear here automatically.'));return;}for(const lead of leads){const card=el('article','lead'),head=el('div','leadhead'),title=el('h2','',lead.name||'Customer'),pill=el('span','pill',(lead.status||'new').toUpperCase());head.append(title,pill);card.append(head);card.append(el('div','meta',(lead.service||'Service not selected')+' · '+(lead.budget||'Budget not specified')+' · '+new Date(lead.createdAt).toLocaleString()));card.append(el('div','', 'Contact: '+(lead.contact||'Not provided')));card.append(el('div','', 'Deadline: '+(lead.deadline||'Flexible')));card.append(el('div','details',lead.details||''));const actions=el('div','actions'),sel=el('select');[['new','New'],['contacted','Contacted'],['closed','Closed']].forEach(([v,t])=>{const o=el('option','',t);o.value=v;if(v===lead.status)o.selected=true;sel.append(o)});const save=el('button','btn primary','Save status');save.addEventListener('click',async()=>{save.disabled=true;try{await update(lead.id,sel.value);await load()}catch(e){statusEl.textContent=e.message;statusEl.className='error';save.disabled=false}});actions.append(sel,save);card.append(actions);listEl.append(card)}}catch(e){statusEl.textContent=e.message;statusEl.className='error';listEl.append(el('div','empty','Sign in with the Cloudflare account that owns this website, then refresh the inbox.'));}}
  document.getElementById('refresh').addEventListener('click',load);load();
  </script></body></html>`;
  return new Response(html,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-robots-tag":"noindex, nofollow"}});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") { const origin=request.headers.get("origin")||"https://shekubellabendu91-create.github.io"; if(origin!=="https://shekubellabendu91-create.github.io"&&origin!=="https://bella-digital-hub.vercel.app"&&origin!=="https://bella-digital-hub-shekubellabendu91-4031.vercel.app") return new Response(null,{status:403}); return new Response(null,{headers:{"access-control-allow-origin":origin,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"86400","vary":"Origin"}});}
    if (url.pathname === "/account" && request.method === "GET") return accountPage();\n    if (url.pathname === "/api/auth/register" && request.method === "POST") return customerAuth(request,env,"register");\n    if (url.pathname === "/api/auth/login" && request.method === "POST") return customerAuth(request,env,"login");\n    if (url.pathname === "/api/account/orders" && request.method === "GET") return accountOrders(request,env);\n    if (url.pathname === "/api/ai-generate" && request.method === "POST") return generateAiDraft(request, env);
    if (url.pathname === "/api/enquiry" && request.method === "POST") return submitEnquiry(request, env);
    if (url.pathname === "/api/support" && request.method === "POST") return answerSupport(request, env);
    if (url.pathname === "/admin" && request.method === "GET") return adminDashboard();
    if (url.pathname === "/admin/" && request.method === "GET") return adminDashboard();
    if (url.pathname.startsWith("/admin/api/") && ["orders","tickets","analytics"].includes(url.pathname.split("/").pop()) && (request.method==="GET"||request.method==="POST")) { if(!(await verifyCloudflareAccess(request,env))) return json({error:"Unauthorized."},401); return adminManage(request,env,url.pathname.split("/").pop()); }\n    if (url.pathname === "/admin/api/leads" && (request.method === "GET" || request.method === "POST")) { if(!(await verifyCloudflareAccess(request,env))) return json({error:"Unauthorized. Configure Cloudflare Access and the ACCESS_TEAM_DOMAIN and ACCESS_AUD Worker secrets."},401); return adminLeads(request, env); }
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
+o.amountUsd;a.append(h);const p=document.createElement('p');p.textContent=o.orderId+' · '+o.status+' · '+(o.paid?'Payment confirmed':'Awaiting manual payment confirmation');a.append(p);if(o.delivery){const link=document.createElement('a');link.href=o.delivery;link.textContent='Download digital delivery';a.append(link)}box.append(a)}}load();</script></html>`,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}});}

function adminDashboard(){
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Bella Digital Hub · Private Enquiry Inbox</title><style>
  *{box-sizing:border-box}body{margin:0;background:#f7f5fc;color:#19152b;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}.wrap{max-width:1050px;margin:auto;padding:28px 18px}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.brand{font-size:21px;font-weight:900}.sub{color:#6b667a}.btn,select{border:1px solid #ddd5ed;border-radius:10px;padding:9px 12px;background:#fff;color:#19152b;font:inherit}.btn{cursor:pointer;font-weight:750}.btn.primary{background:#6841d9;color:white;border-color:#6841d9}.stats{display:flex;gap:12px;flex-wrap:wrap;margin:20px 0}.stat,.lead{background:white;border:1px solid #e8e2f4;border-radius:15px;padding:16px}.stat strong{font-size:24px;display:block}.list{display:grid;gap:12px}.leadhead{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.lead h2{font-size:18px;margin:0}.meta{color:#6b667a;font-size:13px;margin:5px 0 12px}.details{white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0}.actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.empty{padding:30px;text-align:center;color:#6b667a;background:#fff;border:1px dashed #d9d0e9;border-radius:15px}.error{color:#a32626}.pill{font-size:12px;font-weight:800;padding:3px 9px;border-radius:20px;background:#eee7ff;color:#4d2bb4}@media(max-width:600px){.wrap{padding:18px 12px}.lead{padding:13px}}
  </style></head><body><main class="wrap"><div class="top"><div><div class="brand">Bella Digital Hub · Enquiry Inbox</div><div class="sub">Private admin area · Customer enquiries are stored securely</div></div><button class="btn" id="refresh">Refresh inbox ↻</button></div><div id="status" class="sub" style="margin-top:18px">Loading enquiries…</div><div class="stats"><div class="stat"><strong id="total">0</strong><span class="sub">Total enquiries</span></div><div class="stat"><strong id="new">0</strong><span class="sub">New</span></div><div class="stat"><strong id="contacted">0</strong><span class="sub">Contacted</span></div></div><div id="list" class="list"></div></main><script>
  const statusEl=document.getElementById('status'),listEl=document.getElementById('list');
  function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n}
  async function update(id,status){const r=await fetch('/admin/api/leads',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,status})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not update enquiry');}
  async function load(){statusEl.textContent='Loading enquiries…';statusEl.className='sub';listEl.replaceChildren();try{const r=await fetch('/admin/api/leads',{cache:'no-store'});if(!r.ok)throw new Error(r.status===401?'Please sign in through Cloudflare Access.':'Could not load enquiries ('+r.status+').');const data=await r.json(),leads=data.leads||[];document.getElementById('total').textContent=leads.length;document.getElementById('new').textContent=leads.filter(x=>x.status==='new').length;document.getElementById('contacted').textContent=leads.filter(x=>x.status==='contacted').length;statusEl.textContent=leads.length+' enquiry/enquiries · Updated '+new Date().toLocaleString();if(!leads.length){listEl.append(el('div','empty','No enquiries yet. New customer messages will appear here automatically.'));return;}for(const lead of leads){const card=el('article','lead'),head=el('div','leadhead'),title=el('h2','',lead.name||'Customer'),pill=el('span','pill',(lead.status||'new').toUpperCase());head.append(title,pill);card.append(head);card.append(el('div','meta',(lead.service||'Service not selected')+' · '+(lead.budget||'Budget not specified')+' · '+new Date(lead.createdAt).toLocaleString()));card.append(el('div','', 'Contact: '+(lead.contact||'Not provided')));card.append(el('div','', 'Deadline: '+(lead.deadline||'Flexible')));card.append(el('div','details',lead.details||''));const actions=el('div','actions'),sel=el('select');[['new','New'],['contacted','Contacted'],['closed','Closed']].forEach(([v,t])=>{const o=el('option','',t);o.value=v;if(v===lead.status)o.selected=true;sel.append(o)});const save=el('button','btn primary','Save status');save.addEventListener('click',async()=>{save.disabled=true;try{await update(lead.id,sel.value);await load()}catch(e){statusEl.textContent=e.message;statusEl.className='error';save.disabled=false}});actions.append(sel,save);card.append(actions);listEl.append(card)}}catch(e){statusEl.textContent=e.message;statusEl.className='error';listEl.append(el('div','empty','Sign in with the Cloudflare account that owns this website, then refresh the inbox.'));}}
  document.getElementById('refresh').addEventListener('click',load);load();
  </script></body></html>`;
  return new Response(html,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-robots-tag":"noindex, nofollow"}});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") { const origin=request.headers.get("origin")||"https://bella-digital-hub.vercel.app"; if(!ALLOWED_ORIGINS.includes(origin)) return new Response(null,{status:403}); return new Response(null,{headers:{"access-control-allow-origin":origin,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type, authorization","access-control-max-age":"86400","vary":"Origin"}});}
    if (url.pathname === "/account" && request.method === "GET") return accountPage();
    if (url.pathname === "/api/auth/register" && request.method === "POST") return customerAuth(request,env,"register");
    if (url.pathname === "/api/auth/login" && request.method === "POST") return customerAuth(request,env,"login");
    if (url.pathname === "/api/account/orders" && request.method === "GET") return accountOrders(request,env);
    if (url.pathname.startsWith("/admin/api/") && ["orders","tickets","analytics"].includes(url.pathname.split("/").pop()) && (request.method==="GET"||request.method==="POST")) { if(!(await verifyCloudflareAccess(request,env))) return json({error:"Unauthorized."},401); return adminManage(request,env,url.pathname.split("/").pop()); }
    if (url.pathname === "/api/ai-generate" && request.method === "POST") return generateAiDraft(request, env);
    if (url.pathname === "/api/enquiry" && request.method === "POST") return submitEnquiry(request, env);
    if (url.pathname === "/api/support" && request.method === "POST") return answerSupport(request, env);
    if (url.pathname === "/admin" && request.method === "GET") return adminDashboard();
    if (url.pathname === "/admin/" && request.method === "GET") return adminDashboard();
    if (url.pathname === "/admin/api/leads" && (request.method === "GET" || request.method === "POST")) { if(!(await verifyCloudflareAccess(request,env))) return json({error:"Unauthorized. Configure Cloudflare Access and the ACCESS_TEAM_DOMAIN and ACCESS_AUD Worker secrets."},401); return adminLeads(request, env); }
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
