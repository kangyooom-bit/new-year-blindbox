const endpoint="https://nintikhoqfwcbxqsxrlt.supabase.co/functions/v1/blindbox";
const $=id=>document.getElementById(id);
let state,participantId,busy=false,timer;
const words=[];
const avatars=[...document.querySelectorAll(".person")];
const sessionKey="blindbox.identity";
const selected=()=>avatars.find(b=>b.dataset.id===participantId);
avatars.forEach(b=>b.onclick=()=>{
 if(!busy&&!state){participantId=b.dataset.id;render()}
});
function message(t){
 clearTimeout(timer);
 $("msg").textContent=t;
 timer=setTimeout(()=>$("msg").textContent="",4500);
}
function render(){
 const n=words.length;
 $("count").textContent=n+" / 5 个关键词 · 至少 3 个";
 $("bar").style.width=n*20+"%";
 $("chips").replaceChildren(...words.map((w,i)=>{
   const b=document.createElement("button");
   b.className="chip"; b.textContent=w+" ×"; b.disabled=busy;
   b.onclick=()=>{words.splice(i,1);render()};return b;
 }));
 $("submit").disabled=busy||n<3;
 $("add").disabled=busy||n>=5;
 $("word").disabled=busy||n>=5;
 const enter=$("login").querySelector("button");
 enter.disabled=busy||!selected();
 enter.textContent=busy?"正在进入…":selected()?"确认，我是"+selected().textContent:"确认进入";
 avatars.forEach(b=>{
   b.disabled=busy||!!state;
   b.classList.toggle("active",b===selected());
   b.setAttribute("aria-pressed",String(b===selected()));
 });
 if(!state)return;
 const {me,completed,submitted,keyword}=state;
 $("login").hidden=true;$("exit").hidden=false;$("edit").hidden=submitted;
 document.querySelector("main").classList.remove("choosing");
 document.querySelector(".panel p").textContent=me+"，写下 3–5 个关键词，封存后就不能改啦。";
 $("sealed").textContent=submitted?me+"，你的心意已封存 ♡":"";
 $("allStatus").textContent="已封存 "+completed+" / 3 份心意";
 $("allBar").style.width=completed/3*100+"%";
 $("draw").disabled=busy||completed!==3||!!keyword;
 $("draw").textContent=keyword?"盲盒已拆开":"拆开我的盲盒";
 if(completed===3){
   const box=$("result");
   box.querySelector("strong").textContent=keyword||"三份心意集齐啦！";
   box.querySelector(".status").textContent=keyword?"愿这份好运陪你一整年。":"轮到你拆礼物啦。";
   box.classList.toggle("open",!!keyword);
 }
}
const errors={INVALID_ID:"请重新选择头像。",NOT_READY:"再等等，还有心意在路上。",CONFLICT:"这组词有重复，请换一组再试。",INVALID_WORDS:"请写 3–5 个词，每个最多 20 字。",DUPLICATE_WORD:"请移除重复的词。",BUSY:"小屋有点忙，请稍后再试。"};
async function request(action){
 if(busy||!selected())return;
 if(endpoint.includes("PROJECT_REF"))return message("小屋尚未连接服务器，暂未开放。");
 busy=true;render();
 try{
   const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,participantId,words:action==="submit"?words:undefined}),signal:AbortSignal.timeout(10000)});
   const data=await res.json();
   if(!res.ok){
     if(["ALREADY_DRAWN","ALREADY_SUBMITTED"].includes(data.error))setTimeout(()=>request("status"),50);
     return message(errors[data.error]||"暂时无法确认，正在等待同步。");
   }
   if(data.me!==selected().textContent)throw Error("identity");
   state=data;try{sessionStorage.setItem(sessionKey,participantId)}catch{}message("");
   if(state.submitted){words.length=0;$("word").value=""}
 }catch{message("连接中断，请稍后重试。重新选择头像可以找回结果。")}
 finally{busy=false;render()}
}
$("login").onsubmit=e=>{e.preventDefault();request("status")};
$("exit").onclick=()=>{
 if((words.length||$("word").value)&&!confirm("切换身份会清空未封存的草稿，确定切换吗？"))return;
 try{sessionStorage.removeItem(sessionKey)}catch{}
 $("word").value="";location.reload();
};
try{participantId=sessionStorage.getItem(sessionKey)}catch{}
if(selected())request("status");
$("add").onclick=()=>{
 const w=$("word").value.normalize("NFKC").trim();
 if(!w||[...w].length>20)return message("请写 1–20 个字。");
 if(words.some(x=>x.toLowerCase()===w.toLowerCase()))return message("这个词已经放进盒子啦。");
 words.push(w);$("word").value="";render();$("word").focus();
};
$("word").onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)$("add").click()};
$("submit").onclick=()=>{
 if($("word").value.trim())return message("还有一个词没放进盒子，请先添加或清空。");
 if(confirm("封存后不能修改，确定提交这 "+words.length+" 个词吗？"))request("submit");
};
$("draw").onclick=()=>request("draw");
setInterval(()=>{if(state&&!state.keyword&&!document.hidden)request("status")},10000);
render();

