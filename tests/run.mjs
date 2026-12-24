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
let handler,tick=0;
globalThis.Deno={serve:f=>handler=f,env:{get:()=> "https://test.invalid"}};
globalThis.fetch=async (_,opts)=>{
 const {p_id,p_action,p_words}=JSON.parse(opts.body);
 try{return Response.json((await db.query("select blindbox_by_id($1,$2,$3) as data",[p_id,p_action,p_words])).rows[0].data)}
 catch(e){return Response.json({message:e.message,code:e.code},{status:400})}
};
await import("../supabase/functions/blindbox/index.ts");
async function call(i,action,words,ticket=codes[i]){
 Date.now=()=>++tick*60000; const body=JSON.stringify({ticket,participantId:["suzhen","xiner","momo"][i]??"unknown",action,words});
 const r=await handler(new Request("https://test.invalid",{body,method:"POST",headers:{origin:"https://test.invalid","content-type":"application/json","content-length":String(Buffer.byteLength(body))}}));
 const data=await r.json();
 assert.deepEqual(Object.keys(data).sort(),r.ok?action==="owner"?["owner"]:["completed","keyword","me","progress","submitted"]:["error"]);
 return data;
}

assert.equal((await call(9,"status")).error,"INVALID_ID");
for(const w of [["a","b"],[1,2,3,4,5,6].map(String),["a"," A ","b"],["a","b","长".repeat(21)],[" ","b","c"]])assert.ok((await call(0,"submit",w)).error);
for(let i=0;i<3;i++){
 assert.equal((await call(i,"draw")).error,"NOT_READY");
 if(i===1)assert.equal((await call(i,"submit",["0a","x","y"])).error,"CONFLICT");
 for(const k of [2,0,1]){
   const s=await call(k,"status");
   assert.deepEqual(s,{me:names[k],submitted:k<i,completed:i,keyword:null,progress:Object.fromEntries(names.map((n,j)=>[n,j<i]))});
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
assert.equal(new Set([...seen].map(w=>w[0])).size,3);
await db.exec("reset role; truncate participants,keywords,draws;");
for(const [i,n] of names.entries())await db.query("insert into participants(display_name,access_code_hash) values ($1,$2)",[n,createHash("sha256").update(codes[i]).digest("hex")]);
await db.exec("set role service_role; begin; savepoint empty_box");
const orders=["012","021","102","120","201","210"].map(x=>[...x].map(Number));
let cases=0;
for(const submit of orders){
 const cycles=new Set();
 for(let attempt=0;cycles.size<2&&attempt<60;attempt++){
  await db.exec("rollback to empty_box");
  for(const i of submit){
   const r=await call(i,"submit",["a","b","c","d","e"].slice(0,i+3).map(x=>i+x));
   assert.equal(r.keyword,null);
  }
  await db.exec("reset role");
  const sealed=(await db.query("select display_name,word from keywords join participants on drawn_by=participants.id")).rows;
  const expected=names.map(n=>sealed.find(row=>row.display_name===n).word);
  assert.equal(sealed.length,3);
  assert.equal((await db.query("select * from draws")).rows.length,0);
  const cycle=expected.map(x=>x[0]).join("");
  assert.ok(["120","201"].includes(cycle));
  await db.exec("set role service_role; savepoint sealed");
  if(cycles.has(cycle))continue;
  cycles.add(cycle);
  for(const order of orders){
   await db.exec("rollback to sealed");
   const revealed=[null,null,null];
   for(const i of order){
    for(const k of order)assert.equal((await call(k,"status")).keyword,revealed[k]);
    await db.exec("savepoint before_owner");
    assert.equal((await call(i,"owner")).error,"NOT_READY");
    await db.exec("rollback to before_owner");
    revealed[i]=expected[i];
    assert.equal((await call(i,"draw")).keyword,expected[i]);
    await db.exec("savepoint retry"); assert.equal((await call(i,"draw")).error,"ALREADY_DRAWN"); await db.exec("rollback to retry");
    assert.equal((await call(i,"status")).keyword,expected[i]);
   }
   for(const k of order){
     assert.equal((await call(k,"owner")).owner,names[Number(expected[k][0])]);
     for(const j of order.filter(j=>j!==k)){
       for(const action of ["status","owner"]){
         await db.exec("savepoint denied");
         assert.equal((await call(j,action,null,codes[k])).error,"INVALID_ID");
         await db.exec("rollback to denied");
       }
     }
   }
   cases++;
  }
 }
 assert.equal(cycles.size,2);
}
await db.exec("rollback");
await db.close();
console.log("PASS",cases);

