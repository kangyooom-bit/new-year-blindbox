const endpoint="https://nintikhoqfwcbxqsxrlt.supabase.co/functions/v1/blindbox";
const $=id=>document.getElementById(id);
let state,participantId,busy=false,timer;
const words=[];
const accessKey="blindbox.private.v1";
let ticket="",owner="",restoring=false;
const link=location.hash.slice(1).match(/^(suzhen|xiner|momo).([a-f0-9]{32})$/);
if(link){
 history.replaceState(null,"",location.pathname+location.search);
 try{
   sessionStorage.removeItem("blindbox.identity");
   sessionStorage.setItem(accessKey,link[0]);
 }catch{}
}
let access=link;
try{access??=sessionStorage.getItem(accessKey)?.match(/^(suzhen|xiner|momo).([a-f0-9]{32})$/)}catch{}
if(access){participantId=access[1];ticket=access[2]}

const avatars=[...document.querySelectorAll(".person")];
const sessionKey="blindbox.identity";
const selected=()=>avatars.find(b=>b.dataset.id===participantId);
avatars.forEach(b=>b.onclick=()=>{
 if(!access)return message("请从自己的专属链接进入。"); if(!busy&&!state&&b.dataset.id===access[1]){participantId=b.dataset.id;render()}
});
function message(t){
 clearTimeout(timer);
 $("msg").textContent=t;
 timer=setTimeout(()=>$("msg").textContent="",4500);
}
function render(){
 const n=words.length;
 const person=selected();
 $("hello").textContent=person?person.textContent+"，欢迎来小屋挑一份新年好运！":"三份礼物都拆开后，就能揭晓关键词主人。";
 const enter=$("login").querySelector("button");
 enter.disabled=busy||!person;
 enter.textContent=busy?"正在进入…":person?"确认，我是"+person.textContent:"确认进入";
 avatars.forEach(b=>{
   b.disabled=busy||!!state||!!access&&b.dataset.id!==access[1];
   b.classList.toggle("active",b===person);
   b.setAttribute("aria-pressed",String(b===person));
 });
 if(!state)return;
 const {me,completed,submitted,keyword,progress}=state;
 document.body.classList.add("playing");
 $("game").hidden=false;$("choose").hidden=true;$("exit").hidden=false;$("exit").disabled=busy;
 $("edit").hidden=submitted;
 $("count").textContent=n+" / 5";
 $("slots").replaceChildren(...Array.from({length:5},(_,i)=>{
   const el=document.createElement("span");el.textContent=i<n?"🎁":"·";return el
 }));
 $("chips").replaceChildren(...words.map((w,i)=>{
   const b=document.createElement("button");
   b.className="chip";b.textContent=w+" ×";b.disabled=busy;
   b.onclick=()=>{words.splice(i,1);render()};return b;
 }));
 $("submit").disabled=busy||n<3;
 $("add").disabled=busy||n>=5;
 $("word").disabled=busy||n>=5;
 const ready=completed===3;
 $("title").textContent=keyword?me+"的新年好运":ready?"三份心意集齐啦！":submitted?me+"，礼物已封存":me+"，把心意装进盒子吧";
 $("hint").textContent=keyword?"愿这个词陪你走过闪闪发光的 2027。":ready?"好运已经藏好，轻轻拆开丝带吧。":submitted?"等朋友们系好丝带，就能一起拆礼物了。":"写 3–5 个词，点词可移除。封存后不能修改。";
 $("parcel").hidden=!submitted||!!keyword;
 $("draw").hidden=!ready||!!keyword;$("draw").disabled=busy;
 $("result").hidden=!keyword;
 $("owner").hidden=!!owner;
 $("owner").disabled=busy;
 $("author").textContent=owner?"这个词来自 "+owner+" ♡":"";
 if(keyword)paint(me,keyword);
 $("allStatus").textContent=completed+" / 3 已封存";
 $("friends").replaceChildren(...avatars.map(b=>{
   const el=document.createElement("div"),label=document.createElement("small");
   const done=progress?.[b.textContent];
   label.textContent=done?"✓ 已封存":"等待中";if(done)label.className="done";
   el.append(b.firstChild.cloneNode(),b.textContent,label);return el;
 }));
}
function paint(me,word){
 const c=$("card"),g=c.getContext("2d"),img=$("hero");
 c.setAttribute("aria-label",me+"的关键词："+word);
 g.fillStyle="#fff4df";g.fillRect(0,0,960,1200);
 if(img.naturalWidth)g.drawImage(img,0,0,img.naturalWidth,img.naturalHeight*.65,0,0,960,660);
 g.strokeStyle="#ca8755";g.lineWidth=4;g.strokeRect(23,23,914,1154);
 g.textAlign="center";g.fillStyle="#99412d";
 g.font="bold 42px sans-serif";g.fillText("✧  "+me+" 的新年关键词  ✧",480,751);
 const chars=Array.from(word);
 const lines=chars.length<=10?[word]:[chars.slice(0,10).join(""),chars.slice(10).join("")];
 g.font="bold 82px serif";
 lines.forEach((l,i)=>g.fillText(l,480,(lines.length===1?935:880)+i*105,820));
 g.font="36px sans-serif";g.fillText("2027  ·  新年好运盲盒",480,1110);
}
$("hero").onload=()=>{if(state?.keyword)paint(state.me,state.keyword)};
$("save").onclick=()=>{
 const png=$("card").toDataURL("image/png");
 $("preview").querySelector("img").src=png;
 $("download").href=png;$("download").download=state.me+"-2027.png";
 $("preview").showModal();
};
let refreshing=false;
const errors={INVALID_ID:"请使用本人专属链接。",NOT_READY:"等三个人都拆开盲盒后再来吧。",CONFLICT:"这组词有重复，请换一组再试。",INVALID_WORDS:"请写 3–5 个词，每个最多 20 字。",DUPLICATE_WORD:"请移除重复的词。",BUSY:"小屋有点忙，请稍后再试。"};
async function request(action){
 if(busy||!selected())return; if(refreshing){if(action!=="status")message("正在同步，请稍后再点一次。");return}
 if(endpoint.includes("PROJECT_REF"))return message("小屋尚未连接服务器，暂未开放。");
 const background=action==="status"&&!!state; if(background)refreshing=true;else{busy=true;render()}
 try{
   const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,participantId,ticket,words:action==="submit"?words:undefined}),signal:AbortSignal.timeout(10000)});
   const data=await res.json();
   if(!res.ok){
     if(["ALREADY_DRAWN","ALREADY_SUBMITTED"].includes(data.error))setTimeout(()=>request("status"),50);
     return message(errors[data.error]||"暂时无法确认，正在等待同步。");
   }
   if(action==="owner"){
     if(typeof data.owner!=="string")throw Error("owner");
     owner=data.owner;
     try{sessionStorage.setItem("opened."+participantId,"1")}catch{}
     return;
   }
   if(data.me!==selected().textContent)throw Error("identity");
      if(action==="submit"||action==="draw"){
     const seal=action==="submit";
     if(seal){$("edit").hidden=true;$("draw").hidden=true}
     $("parcel").hidden=false;
     $("parcel").className=seal?"seal":"unwrap";
     $("hint").textContent=seal?"正在系上丝带…":"正在拆开礼物…";
     if(!matchMedia("(prefers-reduced-motion: reduce)").matches)await new Promise(r=>setTimeout(r,820));
     $("parcel").className="";
   }
   state=data;try{sessionStorage.setItem(sessionKey,participantId);
     if(state.keyword&&!owner&&!restoring&&sessionStorage.getItem("opened."+participantId)){
       restoring=true;setTimeout(()=>request("owner"),0)
     }
   }catch{}message("");
   if(state.submitted){words.length=0;$("word").value=""}
 }catch{message("连接中断，请稍后重试。请用专属链接重试。")}
 finally{refreshing=false;busy=false;render()}
}
$("login").onsubmit=e=>{e.preventDefault();request("status")};
$("exit").onclick=()=>{
 if((words.length||$("word").value)&&!confirm("切换身份会清空未封存的草稿，确定切换吗？"))return;
 try{sessionStorage.removeItem(accessKey);sessionStorage.removeItem(sessionKey);sessionStorage.removeItem("opened."+participantId)}catch{}
 $("word").value="";location.reload();
};
$("owner").onclick=()=>request("owner");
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




