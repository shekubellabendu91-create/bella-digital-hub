const allowed=["captions","promo","video","calendar","bio","starter","creator","business"];
export default async function handler(req,res){
 if(req.method!=="POST"){res.setHeader("Allow","POST");return res.status(405).json({error:"Method not allowed"});}
 const origin=req.headers.origin;
 if(origin&&!origin.includes("bella-digital-hub"))return res.status(403).json({error:"Origin not allowed"});
 const key=process.env.AI_GATEWAY_API_KEY;
 if(!key)return res.status(503).json({error:"AI service is not configured. Add AI_GATEWAY_API_KEY in Vercel project settings."});
 const {type,business,audience,details,tone="Professional"}=req.body||{};
 if(!allowed.includes(type)||typeof business!=="string"||typeof details!=="string"||business.length>160||details.length>3000)return res.status(400).json({error:"Please provide a valid service and concise project details."});
 const system="You are Bella Digital Hub's creative production assistant. Create practical, accurate deliverables for small businesses and creators. Never invent prices, testimonials, guarantees, credentials, contact details or claims. Avoid harmful, deceptive or illegal content. Provide ready-to-use output with clear headings. For starter, include a graphic layout brief suitable for creating a social graphic, three captions, one 20-30 second vertical-video script, ten hashtags and one revision note. For creator and business packages, match the requested deliverables. Keep output polished and concise.";
 const prompt="Task type: "+type+"\nBusiness/topic: "+business+"\nAudience: "+(audience||"not specified")+"\nTone: "+tone+"\nCustomer brief: "+details+"\n\nCreate the deliverable. For starter/creator/business, structure output for easy downloading.";
 try{
 const r=await fetch("https://ai-gateway.vercel.sh/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model:"openai/gpt-4.1-mini",messages:[{role:"system",content:system},{role:"user",content:prompt}],temperature:0.7,max_tokens:2200})});
 const data=await r.json();if(!r.ok)return res.status(502).json({error:"AI generation failed. Try again later."});
 const text=data.choices?.[0]?.message?.content;if(!text)return res.status(502).json({error:"The AI returned no content."});
 return res.status(200).json({text,model:data.model||"AI Gateway",createdAt:new Date().toISOString()});
 }catch(e){return res.status(502).json({error:"Could not reach the AI service."});}
}