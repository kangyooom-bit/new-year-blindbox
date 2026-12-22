import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
const db=new PGlite();
await db.exec("create role anon;create role authenticated;create role service_role;");
await db.exec(readFileSync("supabase_schema.sql","utf8"));
const names=["素珍","欣儿","沫沫"], codes=names.map(()=>randomBytes(16).toString("hex"));
for(const [i,n] of names.entries())await db.query("insert into participants(display_name,access_code_hash) values ($1,$2)",[n,createHash("sha256").update(codes[i]).digest("hex")]);
await db.exec("set role anon");
await assert.rejects(db.query("select * from keywords"),/permission denied/);
await assert.rejects(db.query("select blindbox_by_id('','status',null)"),/permission denied/);
await db.exec("set role service_role");
let handler;
globalThis.Deno={serve:f=>handler=f,env:{get:()=> "https://test.invalid"}};
globalThis.fetch=async (_,opts)=>{
 const {p_id,p_action,p_words}=JSON.parse(opts.body);
 try{return Response.json((await db.query("select blindbox_by_id($1,$2,$3) as data",[p_id,p_action,p_words])).rows[0].data)}
 catch(e){return Response.json({message:e.message,code:e.code},{status:400})}
};
await import("../supabase/functions/blindbox/index.ts");
async function call(i,action,words){
 const body=JSON.stringify({participantId:["suzhen","xiner","momo"][i]??"unknown",action,words});
 const r=await handler(new Request("https://test.invalid",{body,method:"POST",headers:{origin:"https://test.invalid","content-type":"application/json","content-length":String(Buffer.byteLength(body))}}));
 const data=await r.json();
 assert.deepEqual(Object.keys(data).sort(),r.ok?["completed","keyword","me","submitted"]:["error"]);
 return data;
}
assert.equal((await call(9,"status")).error,"INVALID_ID");
for(const w of [["a","b"],[1,2,3,4,5,6].map(String),["a"," A ","b"],["a","b","长".repeat(21)],[" ","b","c"]])assert.ok((await call(0,"submit",w)).error);
for(let i=0;i<3;i++){
 assert.equal((await call(i,"draw")).error,"NOT_READY");
 if(i===1)assert.equal((await call(i,"submit",["0a","x","y"])).error,"CONFLICT");
 for(const k of [2,0,1]){
   const s=await call(k,"status");
   assert.deepEqual(s,{me:names[k],submitted:k<i,completed:i,keyword:null});
 }
 const w=["a","b","c"].map(x=>i+x);
 assert.equal((await call(i,"submit",w)).completed,i+1);
 assert.equal((await call(i,"submit",w)).error,"ALREADY_SUBMITTED");
}
const results=await Promise.all(Array.from({length:15},(_,i)=>call(i%3,"draw")));
assert.equal(results.filter(d=>d.error==="ALREADY_DRAWN").length,12);
const seen=new Set();
for(let i=0;i<3;i++){
 const d=await call(i,"status");
 assert.ok(d.keyword&&!d.keyword.startsWith(String(i)));
 assert.equal(d.keyword,results.find(r=>r.me===names[i]).keyword);
 seen.add(d.keyword);
}
assert.equal(seen.size,3);
await db.close();
console.log("PASS");
