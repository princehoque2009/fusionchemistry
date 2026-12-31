import { onAuthStateChanged, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { doc, getDoc, setDoc, getDocs, collection, query, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

// [key, label, type or options, maxlength]
const FIELDS=[
 ["name","পূর্ণ নাম","text",100],["phone","মোবাইল","tel",20],
 ["dob","জন্মতারিখ","date",10],["blood","রক্তের গ্রুপ",["A+","A-","B+","B-","AB+","AB-","O+","O-"]],
 ["school","স্কুল","text",120],["college","কলেজ","text",120],
 ["className","বর্তমান শ্রেণি",["নবম","দশম","একাদশ","দ্বাদশ","অন্যান্য"]],["group","বিভাগ",["বিজ্ঞান","মানবিক","ব্যবসায় শিক্ষা"]],
 ["board","শিক্ষা বোর্ড",["ঢাকা","রাজশাহী","কুমিল্লা","যশোর","চট্টগ্রাম","বরিশাল","সিলেট","দিনাজপুর","ময়মনসিংহ","মাদ্রাসা","কারিগরি"]],["examYear","পরীক্ষার সাল",["2027","2028","2029","2030","2031"]],
 ["guardianPhone","অভিভাবকের মোবাইল","tel",20],["address","ঠিকানা","text",250],
 ["goal","আমার লক্ষ্য","text",150],["bio","আমার সম্পর্কে","area",300]
];
const CSS=`.pf input[hidden]{display:none}
#profileView{position:fixed;inset:0;z-index:15;background:#f3f6fa;overflow-y:auto}
.pf{max-width:820px;margin:auto;padding:16px}.pf-card{background:#fff;border:1px solid #e5edf4;border-radius:16px;padding:20px;margin-bottom:14px}
.pf-cover{height:110px;margin:-20px -20px 0;border-radius:16px 16px 0 0;background:linear-gradient(120deg,#087fbd,#5cc6ee)}
.pf-avatar{width:112px;height:112px;margin-top:-56px;border-radius:50%;border:4px solid #fff;background:#e7f5ff;display:grid;place-items:center;font-size:42px;font-weight:700;color:#087fbd;overflow:hidden}
.pf-avatar img{width:100%;height:100%;object-fit:cover}.pf-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.pf progress{width:100%}.pf dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:0}
.pf dt{font-size:12px;color:#7b899e}.pf dd{margin:0;overflow-wrap:anywhere}
.pf form{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.pf label{font-size:14px;font-weight:600}.pf input,.pf select,.pf textarea{display:block;width:100%;margin-top:4px;padding:10px;border:1px solid #dfe7ef;border-radius:8px;font:inherit;background:#fff;color:#17243b}`;

export function initProfile({auth,db,compressImage}){
 const style=document.createElement("style");style.textContent=CSS;document.head.append(style);
 const view=document.createElement("div");view.id="profileView";view.className="hidden";
 view.innerHTML=`<div class="pf">
 <div class="pf-row" style="margin-bottom:12px"><button class="btn outline" data-act="close">← হোমে ফিরুন</button><button class="btn outline" data-act="portal">বেতন ও পেমেন্ট</button></div>
 <div class="pf-card"><div class="pf-cover"></div><div class="pf-avatar" data-id="avatar"></div>
  <h2 data-id="title"></h2><p class="muted" data-id="sub"></p>
  <div class="pf-row"><label class="btn light">ছবি বদলান<input type="file" accept="image/jpeg,image/png,image/webp" data-id="file" hidden></label><button class="btn outline" data-act="removePhoto">ছবি সরান</button></div>
  <p class="muted" data-id="pct"></p><progress max="100" data-id="bar"></progress></div>
 <p class="message" data-id="msg" role="status"></p>
 <div class="pf-row" style="margin-bottom:12px"><button class="btn" data-tab="about">ওভারভিউ</button><button class="btn outline" data-tab="edit">প্রোফাইল সম্পাদনা</button><button class="btn outline" data-tab="account">অ্যাকাউন্ট</button></div>
 <div class="pf-card" data-panel="about"><dl data-id="about"></dl></div>
 <div class="pf-card hidden" data-panel="edit"><form></form></div>
 <div class="pf-card hidden" data-panel="account"><p data-id="account"></p><div class="pf-row"><button class="btn light" data-act="copy">UID কপি করুন</button><button class="btn light" data-act="reset">পাসওয়ার্ড বদলান</button><button class="btn" data-act="logout">লগআউট</button></div></div>
 </div>`;
 document.body.append(view);
 const el=id=>view.querySelector(`[data-id="${id}"]`), form=view.querySelector("form");
 for(const [key,label,type,max] of FIELDS){
  const wrap=document.createElement("label");wrap.textContent=label;
  const input=document.createElement(Array.isArray(type)?"select":type==="area"?"textarea":"input");
  input.name=key;
  if(Array.isArray(type))input.add(new Option("নির্বাচন করুন",""));
  if(Array.isArray(type))type.forEach(o=>input.add(new Option(o)));
  else{input.maxLength=max;if(type!=="area")input.type=type;}
  if(key==="name")input.required=true;
  wrap.append(input);form.append(wrap);
 }
 const save=document.createElement("button");save.className="btn";save.textContent="সংরক্ষণ করুন";form.append(save);

 let user=null,data={},ready=false,dirty=false,busy=false;
 const say=(text,error)=>{const m=el("msg");m.textContent=text;m.style.color=error?"#b42318":"#087c59";};
 const fill=()=>{FIELDS.forEach(([k])=>form.elements[k].value=data[k]||"");dirty=false;};
 function render(){
  const name=data.name||user.email;
  el("title").textContent=name;
  el("sub").textContent=[data.className,data.college||data.school].filter(Boolean).join(" • ")||user.email;
  const av=el("avatar");av.textContent=[...name][0].toUpperCase();
  if(/^data:image\/jpeg;base64,/.test(data.photo||"")){const i=new Image();i.src=data.photo;i.alt="প্রোফাইল ছবি";av.replaceChildren(i);}
  const done=FIELDS.filter(([k])=>data[k]).length+(data.photo?1:0), pct=Math.round(done/(FIELDS.length+1)*100);
  el("bar").value=pct;el("pct").textContent=`প্রোফাইল ${pct}% সম্পূর্ণ`;
  el("about").replaceChildren(...FIELDS.map(([k,label])=>{const d=document.createElement("div"),t=document.createElement("dt"),v=document.createElement("dd");t.textContent=label;v.textContent=data[k]||"—";d.append(t,v);return d;}));
  el("account").textContent=`ইমেইল: ${user.email} | UID: ${user.uid}`;
 }
 async function load(){
  const u=user;ready=false;say("লোড হচ্ছে...");
  try{
   const [p,s]=await Promise.all([getDoc(doc(db,"profiles",u.uid)),getDoc(doc(db,"students",u.uid))]);
   if(user!==u)return;
   const base=s.exists()?{name:s.data().name,phone:s.data().phone}:{};
   data={...base,...(p.exists()?p.data():{})};ready=true;say("");fill();render();
  }catch(err){console.error(err);if(user===u)say("প্রোফাইল লোড করা যায়নি। আবার খুলে চেষ্টা করুন।",true);}
 }
 // Writes the whole profile; only runs after a successful load, so saved data is never blanked.
 async function write(changes,done){
  if(!ready||busy){say("একটু অপেক্ষা করুন।",true);return false;}
  const u=user,next={photo:data.photo||""};
  FIELDS.forEach(([k])=>next[k]=data[k]||"");Object.assign(next,changes);
  busy=true;say("সংরক্ষণ হচ্ছে...");
  try{
   await setDoc(doc(db,"profiles",u.uid),{...next,uid:u.uid,updatedAt:serverTimestamp()});
   if(user!==u)return false;
   data=next;render();say(done);return true;
  }catch(err){console.error(err);say("সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",true);return false;}
  finally{busy=false;}
 }
 const tab=name=>{
  view.querySelectorAll("[data-panel]").forEach(p=>p.classList.toggle("hidden",p.dataset.panel!==name));
  view.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("outline",b.dataset.tab!==name));
 };
 const close=()=>{view.classList.add("hidden");document.body.style.overflow="";};
 const leaveOk=()=>!dirty||confirm("সংরক্ষণ না করা পরিবর্তন বাদ যাবে। চালিয়ে যাবেন?");

 form.oninput=()=>dirty=true;
 form.onsubmit=async e=>{
  e.preventDefault();
  const changes=Object.fromEntries(FIELDS.map(([k])=>[k,form.elements[k].value.trim()]));
  if(!changes.name){say("নাম লিখুন।",true);return;}
  if(await write(changes,"প্রোফাইল সংরক্ষণ হয়েছে।")){dirty=false;tab("about");}
 };
 el("file").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";
  if(!file)return;
  if(file.size>8*1024*1024){say("ছবি সর্বোচ্চ 8 MB হতে পারবে।",true);return;}
  const u=user;
  try{const photo=await compressImage(file,400,100000);if(user===u)await write({photo},"ছবি পরিবর্তন হয়েছে।");}
  catch(err){console.error(err);say("ছবিটি ব্যবহার করা যায়নি।",true);}
 };
 view.onclick=async e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.tab)tab(b.dataset.tab);
  const act=b.dataset.act;
  if(act==="close"||act==="portal"){close();if(act==="portal")document.getElementById("portal").scrollIntoView();}
  if(act==="removePhoto")await write({photo:""},"ছবি সরানো হয়েছে।");
  if(act==="copy")navigator.clipboard.writeText(user.uid).then(()=>say("UID কপি হয়েছে।"),()=>say("কপি করা যায়নি।",true));
  if(act==="reset")sendPasswordResetEmail(auth,user.email).then(()=>say("পাসওয়ার্ড বদলানোর লিংক ইমেইলে পাঠানো হয়েছে।"),()=>say("লিংক পাঠানো যায়নি।",true));
  if(act==="logout"&&leaveOk()){dirty=false;await signOut(auth);}
 };
 onAuthStateChanged(auth,u=>{user=u;data={};ready=false;dirty=false;form.reset();close();});

 return ()=>{
  if(!user)return;
  view.classList.remove("hidden");document.body.style.overflow="hidden";view.scrollTop=0;tab("about");
  // Keep unsaved edits if the panel was only closed for a moment.
  if(ready){if(!dirty)fill();return;}
  data={name:""};render();load();
 };
}
