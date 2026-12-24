const origin = Deno.env.get("SITE_ORIGIN");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const endpoint = Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/blindbox_by_id";
const known = ["INVALID_ID","NOT_READY","ALREADY_SUBMITTED","ALREADY_DRAWN","DUPLICATE_WORD"];
let requests = 0, minute = 0;

Deno.serve(async req => {
  if (!origin || req.headers.get("origin") !== origin) return new Response(null,{status:403});
  const headers = {
    "Access-Control-Allow-Origin":origin, "Access-Control-Allow-Headers":"content-type",
    "Access-Control-Allow-Methods":"POST, OPTIONS", "Cache-Control":"no-store",
    "Content-Type":"application/json","Vary":"Origin"
  };
  const fail = (error:string,status=400)=>Response.json({error},{headers,status});
  if(req.method==="OPTIONS") return new Response(null,{headers,status:204});
  if(req.method!=="POST") return fail("BAD_METHOD",405);
  const now = Math.floor(Date.now()/60000);
  if(now!==minute){minute=now;requests=0}
  if(++requests>120) return fail("BUSY",429);
  if(!req.headers.get("content-type")?.startsWith("application/json") ||
    Number(req.headers.get("content-length") ?? Infinity)>4096) return fail("BAD_REQUEST");
  try {
    const {participantId,action,words,ticket}=await req.json().catch(()=>null) ?? {};
    if(!["suzhen","xiner","momo"].includes(participantId)) return fail("INVALID_ID");
    if(typeof ticket!=="string"||!/^[0-9a-f]{32}$/.test(ticket))return fail("INVALID_ID",401);
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ticket));
    const hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
    if(!["submit","draw","status","owner"].includes(action)) return fail("BAD_REQUEST");
    let clean:string[]|null=null;
    if(action==="submit"){
      if(!Array.isArray(words)||words.length<3||words.length>5||words.some(w=>typeof w!=="string")) return fail("INVALID_WORDS");
      clean=words.map(w=>w.normalize("NFKC").trim());
      if(clean.some(w=>!w||[...w].length>20||/[\p{Cc}\p{Cs}]/u.test(w))) return fail("INVALID_WORDS");
      if(new Set(clean.map(w=>w.toLowerCase())).size!==clean.length) return fail("DUPLICATE_WORD");
    }
    const res=await fetch(endpoint,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
      body:JSON.stringify({p_id:participantId+":"+hash,p_action:action,p_words:clean})});
    const data=await res.json();
    if(!res.ok){
      if(data.code==="23505") return fail("CONFLICT",409);
      if(known.includes(data.message)) return fail(data.message,data.message==="INVALID_ID"?401:409);
      return fail("SERVER_ERROR",503);
    }
    if(action==="owner")return Response.json({owner:data.owner},{headers});
    const {me,submitted,completed,keyword,progress}=data;
    return Response.json({me,submitted,completed,keyword,progress},{headers});
  }catch{return fail("SERVER_ERROR",503)}
});
