(function(){
 const $ = id => document.getElementById(id);
 const input=$("videoUrl"), message=$("message"), goBtn=$("goBtn"), pasteBtn=$("pasteBtn");
 const progress=$("progress"), bar=$("bar"), result=$("result"), player=$("player");
 const meta=$("meta"), saveBtn=$("saveBtn"), clearBtn=$("clearBtn");
 const historyBox=$("history"), historyList=$("historyList");
 const HKEY="smpinsaver_history_v1";
 let currentBlobUrl=null, currentName="smpinsaver-video.mp4";

 /* ---------- Safe storage helpers ---------- */
 const store={
  get(k){try{return localStorage.getItem(k)}catch(e){return null}},
  set(k,v){try{localStorage.setItem(k,v)}catch(e){}},
  del(k){try{localStorage.removeItem(k)}catch(e){}}
 };

 /* ---------- Theme ---------- */
 const root=document.documentElement, themeBtn=$("themeBtn");
 function applyTheme(t){
  root.setAttribute("data-theme",t);
  themeBtn.textContent=t==="dark"?"☀️":"🌙";
 }
 applyTheme(store.get("smpinsaver_theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"));
 themeBtn.addEventListener("click",()=>{
  const t=root.getAttribute("data-theme")==="dark"?"light":"dark";
  applyTheme(t);store.set("smpinsaver_theme",t);
 });

 if(!input)return; /* content pages: theme only */
 /* ---------- UI helpers ---------- */
 function say(text,type){
  message.textContent=text;
  message.className=type||"";
 }
 function setProgress(p){
  progress.classList.toggle("show",p!==null);
  if(p!==null){
   bar.style.width=p+"%";
   progress.setAttribute("aria-valuenow",Math.round(p));
  }
 }
 function setBusy(b){goBtn.disabled=b;goBtn.textContent=b?"Working…":"Continue →"}
 function formatBytes(n){
  if(!n)return "0 B";
  const u=["B","KB","MB","GB"];const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),3);
  return (n/Math.pow(1024,i)).toFixed(i?1:0)+" "+u[i];
 }
 function resetResult(){
  if(currentBlobUrl){URL.revokeObjectURL(currentBlobUrl);currentBlobUrl=null}
  player.removeAttribute("src");player.load();
  result.classList.remove("show");meta.textContent="";
 }
 function filenameFrom(parsed){
  const last=decodeURIComponent(parsed.pathname.split("/").pop()||"");
  const clean=last.replace(/[^\w.\-]+/g,"_");
  return /\.mp4$/i.test(clean)&&clean?clean:"smpinsaver-video.mp4";
 }

 /* ---------- History (local only) ---------- */
 function loadHistory(){
  try{return JSON.parse(store.get(HKEY)||"[]")}catch(e){return []}
 }
 function addHistory(url){
  let h=loadHistory().filter(x=>x!==url);
  h.unshift(url);h=h.slice(0,5);
  store.set(HKEY,JSON.stringify(h));renderHistory();
 }
 function renderHistory(){
  const h=loadHistory();
  historyList.innerHTML="";
  historyBox.classList.toggle("show",h.length>0);
  h.forEach(u=>{
   const li=document.createElement("li");
   const s=document.createElement("span");s.textContent=u;s.title=u;
   const a=document.createElement("a");a.href="#home";a.textContent="Reuse";
   a.addEventListener("click",e=>{e.preventDefault();input.value=u;input.focus()});
   li.append(s,a);historyList.appendChild(li);
  });
 }
 $("clearHistory").addEventListener("click",()=>{store.del(HKEY);renderHistory()});
 renderHistory();

 /* ---------- Paste button ---------- */
 pasteBtn.addEventListener("click",async()=>{
  try{
   const t=await navigator.clipboard.readText();
   if(t){input.value=t.trim();input.focus();say("Link pasted. Press Continue.")}
  }catch(e){
   say("Clipboard access was blocked. Paste the link manually (Ctrl+V).","error");
   input.focus();
  }
 });

 /* ---------- Main logic ---------- */
 async function processVideo(){
  resetResult();setProgress(null);
  const url=input.value.trim();

  if(!url){say("Please paste a video URL first.","error");return}

  let parsed;
  try{
   parsed=new URL(url);
   if(parsed.protocol!=="https:")throw new Error("HTTPS required");
  }catch(e){
   say("Please enter a valid HTTPS URL.","error");return;
  }

  const host=parsed.hostname.toLowerCase();
  const isPinterest=host==="pinterest.com"||host.endsWith(".pinterest.com")||host==="pin.it";

  if(isPinterest){
   say("Pinterest link detected. This site cannot download Pinterest videos directly. You can open the Pin and use Pinterest's own save option where it is available.");
   const openPin=document.createElement("button");
   openPin.type="button";openPin.className="ghost";openPin.style.marginTop="12px";
   openPin.textContent="Open Pin on Pinterest";
   openPin.addEventListener("click",()=>window.open(url,"_blank","noopener,noreferrer"));
   message.appendChild(document.createElement("br"));
   message.appendChild(openPin);
   addHistory(url);
   return;
  }

  if(!/\.mp4$/i.test(parsed.pathname)){
   say("Please use a direct MP4 video URL that you own or are authorized to download.","error");
   return;
  }

  setBusy(true);say("Preparing your authorized video…");setProgress(0);

  const ctrl=new AbortController();
  const timer=setTimeout(()=>ctrl.abort(),60000);
  try{
   const response=await fetch(url,{signal:ctrl.signal,referrerPolicy:"no-referrer",credentials:"omit"});
   if(!response.ok)throw new Error("Download unavailable ("+response.status+")");

   const total=parseInt(response.headers.get("content-length")||"0",10);
   let blob;

   if(response.body&&response.body.getReader){
    const reader=response.body.getReader();
    const chunks=[];let received=0;
    while(true){
     const {done,value}=await reader.read();
     if(done)break;
     chunks.push(value);received+=value.length;
     if(total){
      const p=Math.min(100,received/total*100);
      setProgress(p);
      say("Downloading… "+formatBytes(received)+" / "+formatBytes(total));
     }else{
      setProgress(null);progress.classList.add("show");bar.style.width="60%";
      say("Downloading… "+formatBytes(received));
     }
    }
    blob=new Blob(chunks,{type:response.headers.get("content-type")||"video/mp4"});
   }else{
    blob=await response.blob();
   }

   if(!blob.type.startsWith("video/"))throw new Error("Not a video file");

   currentBlobUrl=URL.createObjectURL(blob);
   currentName=filenameFrom(parsed);
   player.src=currentBlobUrl;
   meta.textContent=currentName+" · "+formatBytes(blob.size);
   result.classList.add("show");
   setProgress(100);
   say("Video is ready. Preview it, then press Save video.","success");
   addHistory(url);
   result.scrollIntoView({behavior:"smooth",block:"nearest"});
  }catch(error){
   setProgress(null);
   if(error.name==="AbortError"){
    say("The request timed out. Please try again.","error");
   }else{
    say("Could not access this video. The server may not allow browser downloads (CORS). You can try opening the link directly.","error");
    const open=document.createElement("button");
    open.type="button";open.className="ghost";open.style.marginTop="12px";
    open.textContent="Open in new tab";
    open.addEventListener("click",()=>window.open(url,"_blank","noopener,noreferrer"));
    message.appendChild(document.createElement("br"));message.appendChild(open);
   }
  }finally{
   clearTimeout(timer);setBusy(false);
  }
 }

 saveBtn.addEventListener("click",()=>{
  if(!currentBlobUrl)return;
  const a=document.createElement("a");
  a.href=currentBlobUrl;a.download=currentName;
  document.body.appendChild(a);a.click();a.remove();
  say("Your video download has started.","success");
 });
 clearBtn.addEventListener("click",()=>{resetResult();setProgress(null);input.value="";say("Cleared. Paste a new link to continue.")});
 goBtn.addEventListener("click",processVideo);
 input.addEventListener("keydown",e=>{if(e.key==="Enter")processVideo()});
 window.addEventListener("beforeunload",()=>{if(currentBlobUrl)URL.revokeObjectURL(currentBlobUrl)});
})();
