import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, addDoc, collection, query, where, getDocs, updateDoc, serverTimestamp, runTransaction, orderBy, limit, onSnapshot, deleteDoc } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

import { initProfile } from "./profile.js";

// Firebase Web configuration supplied for Fusion Chemistry Care.
const firebaseConfig = {
  apiKey: "AIzaSyAGXyC_NdP86qpYci_ckZVMYVOBPqlYK4Y",
  authDomain: "fusionchemistrycare-d5793.firebaseapp.com",
  projectId: "fusionchemistrycare-d5793",
  storageBucket: "fusionchemistrycare-d5793.firebasestorage.app",
  messagingSenderId: "637380498132",
  appId: "1:637380498132:web:4bb9ca8984b10a2cbd2141",
  measurementId: "G-GT09G222X8"
};

// Payment display numbers can be changed here.
const PAYMENT = Object.freeze({ bkash: "01921774438", nagad: "01921774438" });
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = id => document.getElementById(id);
$("year").textContent = new Date().getFullYear();
$("bkashDisplay").textContent = PAYMENT.bkash;
$("nagadDisplay").textContent = PAYMENT.nagad;

function message(id, text, error=false) { const el=$(id); if(el){el.textContent=text;el.style.color=error?"#b42318":"#087c59";} }
function toast(text){const el=$("toast");el.textContent=text;el.style.display="block";setTimeout(()=>el.style.display="none",3500);}
function esc(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function money(v){return "৳"+Number(v||0).toLocaleString("en-US");}
function monthNow(){return new Date().toISOString().slice(0,7);}
let currentUser=null, isAdmin=false;
// This account becomes admin once its email address is verified. Keep in sync with firestore.rules.
const ADMIN_EMAIL="fusionchemistrycare@gmail.com";
// Live updates: render again whenever any of the watched queries changes.
function live(queries,render,onError){
 const snaps=[];
 const stops=queries.map((q,i)=>onSnapshot(q,snap=>{snaps[i]=snap;if(snaps.filter(Boolean).length===queries.length)render(snaps);},onError));
 return ()=>stops.forEach(stop=>stop());
}
let stopUser=()=>{};

// Free-plan photo handling: shrink the image in the browser and save it as text inside Firestore.
// (A Firestore document can hold at most 1 MiB.)
async function compressImage(file,maxSide,maxChars){
 const src=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=src;await img.decode().catch(()=>{throw new Error("ছবিটি পড়া যায়নি। অন্য একটি ছবি দিন।");});
  let scale=Math.min(1,maxSide/Math.max(img.width,img.height));
  for(let i=0;i<8;i++,scale*=0.8){
   const c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
   const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
   for(const q of [0.82,0.7,0.55]){const out=c.toDataURL("image/jpeg",q);if(out.length<=maxChars)return out;}
  }
  throw new Error("ছবিটি ছোট করা যায়নি। অন্য একটি ছবি দিন।");
 }finally{URL.revokeObjectURL(src);}
}
function imageSrc(v){return /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v||"")?v:safeUrl(v);}
function viewImage(src){
 const o=document.createElement("div");o.className="modal";o.onclick=()=>o.remove();
 const i=document.createElement("img");i.src=src;i.alt="";i.style.cssText="max-width:92vw;max-height:90vh;border-radius:8px";
 o.append(i);document.body.append(o);
}
document.addEventListener("click",e=>{const i=e.target.closest("img[data-view]");if(i)viewImage(i.src);});

$("openLogin").onclick=()=>{ if(auth.currentUser){openProfile();return;} openAuth("login"); };
let authOpener=null, authOldOverflow="", authBusy=false;
function resetAuthPasswords(){
 document.querySelectorAll("[data-toggle-password]").forEach(b=>{const input=$(b.dataset.togglePassword);input.type="password";b.textContent="দেখুন";b.setAttribute("aria-pressed","false");b.setAttribute("aria-label","পাসওয়ার্ড দেখুন");});
}
function closeAuth(){
 if($("loginModal").classList.contains("hidden"))return;
 $("loginModal").classList.add("hidden");document.body.style.overflow=authOldOverflow;resetAuthPasswords();
 if(authOpener?.isConnected)authOpener.focus();authOpener=null;
}
function setAuthBusy(busy){
 authBusy=busy;
 $("authPanel").querySelectorAll('button[type="submit"],[data-auth],#forgotBtn').forEach(b=>b.disabled=busy);
 $("authPanel").setAttribute("aria-busy",String(busy));
 for(const form of [$("loginForm"),$("signupForm")]){
  const submit=form.querySelector('button[type="submit"]');
  if(busy&&!submit.dataset.label){submit.dataset.label=submit.innerHTML;submit.textContent="একটু অপেক্ষা করুন…";}
  if(!busy&&submit.dataset.label){submit.innerHTML=submit.dataset.label;delete submit.dataset.label;}
 }
}
$("closeModal").onclick=()=>{if(!authBusy)closeAuth();};
function openAuth(mode){
 if(authBusy)return;
 const modal=$("loginModal"), opening=modal.classList.contains("hidden");resetAuthPasswords();
 if(opening){authOpener=document.activeElement;authOldOverflow=document.body.style.overflow;document.body.style.overflow="hidden";}
 $("loginForm").classList.toggle("hidden",mode!=="login");
 $("signupForm").classList.toggle("hidden",mode!=="signup");
 document.querySelectorAll(".auth-tabs [data-auth]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.auth===mode)));
 $("authTitle").textContent=mode==="login"?"স্বাগতম!":"নতুন অ্যাকাউন্ট";
 $("authSubtitle").textContent=mode==="login"?"আপনার অ্যাকাউন্টে প্রবেশ করুন।":"Fusion Chemistry Care-এ আপনার শিক্ষাযাত্রা শুরু করুন।";
 $("authMessage").textContent="";
 modal.classList.remove("hidden");
 $(mode+"Form").elements[0].focus({preventScroll:true});
}
document.querySelectorAll("[data-auth]").forEach(b=>b.onclick=()=>openAuth(b.dataset.auth));
document.querySelectorAll("[data-toggle-password]").forEach(b=>b.onclick=()=>{
 const input=$(b.dataset.togglePassword),show=input.type==="password";
 input.type=show?"text":"password";b.textContent=show?"লুকান":"দেখুন";b.setAttribute("aria-pressed",String(show));b.setAttribute("aria-label",show?"পাসওয়ার্ড লুকান":"পাসওয়ার্ড দেখুন");
});
$("loginModal").addEventListener("click",e=>{if(e.target===$("loginModal")&&!authBusy)closeAuth();});
document.addEventListener("keydown",e=>{
 if($("loginModal").classList.contains("hidden"))return;
 if(e.key==="Escape"&&!authBusy){closeAuth();return;}
 if(e.key==="Tab"){
  const focusable=[...$("loginModal").querySelectorAll("button:not(:disabled),input:not(:disabled)")].filter(x=>x.getClientRects().length);
  if(!focusable.length)return;
  if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable.at(-1).focus();}
  if(!e.shiftKey&&document.activeElement===focusable.at(-1)){e.preventDefault();focusable[0].focus();}
 }
});
// The portal section is hidden from visitors, so its links open the login popup instead.
document.addEventListener("click",e=>{if(!auth.currentUser&&e.target.closest('a[href="#portal"]')){e.preventDefault();openAuth("login");}});

$("signupForm").addEventListener("submit",async e=>{const form=e.currentTarget;
 e.preventDefault(); if(authBusy)return;const f=new FormData(e.currentTarget);setAuthBusy(true);
 try{
  const email=String(f.get("email")).trim().toLowerCase();
  const cred=await createUserWithEmailAndPassword(auth,email,f.get("password"));
  await setDoc(doc(db,"students",cred.user.uid),{uid:cred.user.uid,name:f.get("name").trim(),email,phone:f.get("phone").trim(),createdAt:serverTimestamp(),status:"active"});
  message("authMessage","অ্যাকাউন্ট তৈরি হয়েছে। এখন ভর্তি আবেদন জমা দিতে পারবেন।");
  form.reset();
 }catch(err){const msg=friendly(err);message("authMessage",msg,true);if($("loginModal").classList.contains("hidden"))toast(msg);}
 finally{setAuthBusy(false);}
});
$("loginForm").addEventListener("submit",async e=>{const form=e.currentTarget;
 e.preventDefault();if(authBusy)return;const f=new FormData(e.currentTarget);setAuthBusy(true);
 try{await signInWithEmailAndPassword(auth,String(f.get("email")).trim().toLowerCase(),f.get("password"));message("authMessage","লগইন সফল হয়েছে।");}
 catch(err){message("authMessage",friendly(err),true);}
 finally{setAuthBusy(false);}
});
$("logoutBtn").onclick=()=>signOut(auth);
// Visitors only ever see plain Bangla messages; technical details go to the browser console.
function friendly(err){
 console.error(err);
 const wrong="ইমেইল বা পাসওয়ার্ড সঠিক নয়। অ্যাকাউন্ট না থাকলে আগে অ্যাকাউন্ট তৈরি করুন।";
 const map={"auth/email-already-in-use":"এই ইমেইলে অ্যাকাউন্ট আছে। লগইন করুন।","auth/invalid-credential":wrong,"auth/user-not-found":wrong,"auth/wrong-password":wrong,"auth/weak-password":"কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।","auth/invalid-email":"সঠিক ইমেইল দিন।","auth/too-many-requests":"অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।","auth/network-request-failed":"ইন্টারনেট সংযোগ পরীক্ষা করুন।","auth/user-disabled":"এই অ্যাকাউন্টটি বন্ধ আছে।","permission-denied":"এই কাজের অনুমতি নেই।","unavailable":"ইন্টারনেট সংযোগ পরীক্ষা করুন।"};
 if(err?.code)return map[err.code]||"এই মুহূর্তে কাজটি করা যাচ্ছে না। পরে আবার চেষ্টা করুন।";
 return /[\u0980-\u09FF]/.test(err?.message||"")?err.message:"কাজটি সম্পন্ন হয়নি। আবার চেষ্টা করুন।";
}
$("forgotBtn").onclick=async()=>{
 const email=$("loginForm").elements.email.value.trim().toLowerCase();
 if(!email){message("authMessage","আগে ইমেইল ঘরে আপনার ইমেইল লিখুন।",true);return;}
 try{await sendPasswordResetEmail(auth,email);message("authMessage","অ্যাকাউন্ট থাকলে পাসওয়ার্ড বদলানোর লিংক ইমেইলে যাবে (Spam ফোল্ডারও দেখুন)।");}
 catch(err){message("authMessage",friendly(err),true);}
};

$("admissionForm").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!auth.currentUser){message("admissionMessage","আবেদন করতে আগে লগইন করুন।",true);openAuth("login");return;}
 const form=e.currentTarget, f=new FormData(form), photo=f.get("photo"), submitBtn=form.querySelector('button[type="submit"]');
 if(!photo || !photo.size){message("admissionMessage","শিক্ষার্থীর ছবি নির্বাচন করুন।",true);return;}
 if(!["image/jpeg","image/png","image/webp"].includes(photo.type)){message("admissionMessage","শুধু JPG, PNG অথবা WEBP ছবি আপলোড করুন।",true);return;}
 if(photo.size>8*1024*1024){message("admissionMessage","ছবির আকার 8 MB-এর বেশি হতে পারবে না।",true);return;}
 try{
  submitBtn.disabled=true;submitBtn.textContent="আবেদন জমা হচ্ছে...";
  const uid=auth.currentUser.uid;
  const photoData=await compressImage(photo,700,150000);
  const applicationNo=`FCC-${Date.now().toString(36).toUpperCase()}`;
  await addDoc(collection(db,"admissions"),{
   uid,applicationNo,fullName:f.get("fullName").trim(),photoData,
   dateOfBirth:f.get("dateOfBirth"),phone:f.get("phone").trim(),
   fatherName:f.get("fatherName").trim(),motherName:f.get("motherName").trim(),
   guardian:f.get("guardian").trim(),guardianPhone:f.get("guardianPhone").trim(),
   course:f.get("course"),academicYear:f.get("academicYear"),
   institution:f.get("institution").trim(),className:f.get("className").trim(),
   previousExam:f.get("previousExam").trim(),previousResult:f.get("previousResult").trim(),
   address:f.get("address").trim(),status:"pending",createdAt:serverTimestamp()
  });
  message("admissionMessage","আপনার ভর্তি আবেদন জমা হয়েছে। আবেদন নম্বর: "+applicationNo+"। অ্যাডমিন যাচাই করে জানাবেন।");form.reset();
 }catch(err){message("admissionMessage",friendly(err),true);}
 finally{submitBtn.disabled=false;submitBtn.textContent="ভর্তি আবেদন জমা দিন";}
});


// Public content is read from Firestore; only verified admins can publish it.
const contentCollections = ["notices","news","galleryPhotos","galleryVideos","liveClasses"];
function safeUrl(value){try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch{return "";}}
function youtubeEmbed(url){
 const u=safeUrl(url); if(!u)return "";
 try{const x=new URL(u);let id=x.hostname.includes("youtu.be")?x.pathname.slice(1):x.searchParams.get("v");if(x.pathname.startsWith("/embed/"))id=x.pathname.split("/")[2];return id&&/^[\w-]{6,}$/.test(id)?`https://www.youtube-nocookie.com/embed/${id}`:"";}catch{return "";}
}
let publicSnaps=null;
// Delete button, shown only to the admin, on everything the admin can publish.
function delBtn(collectionName,id){return isAdmin?`<button type="button" class="btn small outline" data-del="${collectionName}/${esc(id)}">মুছুন</button>`:"";}
document.addEventListener("click",async e=>{
 const b=e.target.closest("[data-del]");if(!b||!isAdmin||!confirm("এটি মুছে ফেলবেন?"))return;
 const [name,id]=b.dataset.del.split("/");
 try{await deleteDoc(doc(db,name,id));toast("মুছে ফেলা হয়েছে।");}catch(err){toast(friendly(err));}
});
function renderPublic(snaps){
 publicSnaps=snaps;const [ns,news,photos,videos,lives]=snaps;
  const n=ns.docs.map(d=>({id:d.id,...d.data()}));
  $("publicNotices").innerHTML=n.length?n.map(x=>`<article class="public-item"><b>${esc(x.title)}</b><p>${esc(x.body||"")}</p><small>${x.createdAt?.toDate?.().toLocaleDateString("bn-BD")||""}</small>${delBtn("notices",x.id)}</article>`).join(""):"এখনো কোনো নোটিশ প্রকাশ করা হয়নি।";
  const items=news.docs.map(d=>({id:d.id,...d.data()}));
  $("publicNews").innerHTML=items.length?items.map(x=>`<article class="public-item"><b>${esc(x.title)}</b><small>${x.createdAt?.toDate?.().toLocaleDateString("bn-BD")||""}</small>${delBtn("news",x.id)}</article>`).join(""):"এখনো কোনো খবর নেই।";
  $("newsTicker").innerHTML=items.length?items.map(x=>`<span>📌 ${esc(x.title)}</span>`).join('<span class="ticker-sep">◆</span>'):"ওয়েবসাইটের সর্বশেষ খবর ও ঘোষণা এখানে দেখা যাবে।";
  $("photoGallery").innerHTML=photos.docs.length?photos.docs.map(d=>{const x=d.data();return `<figure class="gallery-card"><img src="${esc(imageSrc(x.url))}" alt="${esc(x.title)}" loading="lazy" data-view><figcaption>${esc(x.title)} ${delBtn("galleryPhotos",d.id)}</figcaption></figure>`}).join(""):"এখনো কোনো ছবি আপলোড করা হয়নি।";
  $("videoGallery").innerHTML=videos.docs.length?videos.docs.map(d=>{const x=d.data(),embed=youtubeEmbed(x.url);return `<article class="gallery-card video-card">${embed?`<iframe src="${esc(embed)}" title="${esc(x.title)}" loading="lazy" allowfullscreen></iframe>`:`<video controls preload="metadata" src="${esc(safeUrl(x.url))}"></video>`}<b>${esc(x.title)}</b>${delBtn("galleryVideos",d.id)}</article>`}).join(""):"এখনো কোনো ভিডিও যুক্ত করা হয়নি।";
  $("liveClasses").innerHTML=lives.docs.length?lives.docs.map(d=>{const x=d.data(),u=safeUrl(x.url);return `<article class="panel live-card"><span class="tag">অনলাইন ক্লাস</span><h3>${esc(x.title)}</h3><p><b>সময়:</b> ${esc(x.date||"সময় নির্ধারিত নয়")}</p><p>${esc(x.details||"")}</p>${u?`<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">লাইভ ক্লাসে যুক্ত হও</a>`:""}${delBtn("liveClasses",d.id)}</article>`}).join(""):"এখনো কোনো লাইভ ক্লাসের সময়সূচি প্রকাশ করা হয়নি।";
}
function watchPublic(){
 live(contentCollections.map(c=>query(collection(db,c),orderBy("createdAt","desc"),...(c==="galleryPhotos"?[limit(24)]:[]))),renderPublic,
  e=>{console.error(e);["publicNotices","publicNews","photoGallery","videoGallery","liveClasses"].forEach(id=>{if($(id))$(id).textContent="তথ্য এই মুহূর্তে দেখানো যাচ্ছে না।";});});
}
function adminOnly(){if(!currentUser||!isAdmin)throw new Error("শুধু অ্যাডমিন এই কাজ করতে পারবেন।");}
function bindPublish(formId,collectionName,fields){
 $(formId).addEventListener("submit",async e=>{const form=e.currentTarget;e.preventDefault();try{adminOnly();const f=new FormData(e.currentTarget),data={createdAt:serverTimestamp(),createdBy:currentUser.uid};fields.forEach(k=>data[k]=String(f.get(k)||"").trim());await addDoc(collection(db,collectionName),data);form.reset();message("contentMessage","সফলভাবে প্রকাশ করা হয়েছে।");}catch(err){message("contentMessage",friendly(err),true);}});
}
bindPublish("noticeForm","notices",["title","body"]);
bindPublish("newsForm","news",["title"]);
$("photoForm").addEventListener("submit",async e=>{const form=e.currentTarget;
 e.preventDefault();try{adminOnly();const f=new FormData(e.currentTarget),file=f.get("file");if(!file||file.size>8*1024*1024)throw new Error("ছবি নির্বাচন করুন (সর্বোচ্চ 8 MB)।");if(!file.type.startsWith("image/"))throw new Error("সঠিক ছবি নির্বাচন করুন।");const url=await compressImage(file,1280,300000);await addDoc(collection(db,"galleryPhotos"),{title:String(f.get("title")).trim(),url,createdAt:serverTimestamp(),createdBy:currentUser.uid});form.reset();message("contentMessage","ছবি গ্যালারিতে যুক্ত হয়েছে।");}catch(err){message("contentMessage",friendly(err),true);}
});
$("videoForm").addEventListener("submit",async e=>{const form=e.currentTarget;
 e.preventDefault();try{adminOnly();const f=new FormData(e.currentTarget),url=safeUrl(f.get("url"));if(!youtubeEmbed(url))throw new Error("সঠিক YouTube ভিডিও লিংক দিন।");await addDoc(collection(db,"galleryVideos"),{title:String(f.get("title")).trim(),url,createdAt:serverTimestamp(),createdBy:currentUser.uid});form.reset();message("contentMessage","ভিডিও গ্যালারিতে যুক্ত হয়েছে।");}catch(err){message("contentMessage",friendly(err),true);}
});
$("liveForm").addEventListener("submit",async e=>{const form=e.currentTarget;
 e.preventDefault();try{adminOnly();const f=new FormData(e.currentTarget),url=safeUrl(f.get("url"));if(!url)throw new Error("সঠিক https ক্লাস লিংক দিন।");await addDoc(collection(db,"liveClasses"),{title:String(f.get("title")).trim(),date:String(f.get("date")),url,details:String(f.get("details")||"").trim(),createdAt:serverTimestamp(),createdBy:currentUser.uid});form.reset();message("contentMessage","লাইভ ক্লাস প্রকাশ হয়েছে।");}catch(err){message("contentMessage",friendly(err),true);}
});
watchPublic();
window.appReady=true;

const openProfile=initProfile({auth,db,compressImage});

// Show sign-in prompts only to visitors who are not signed in.
function showAuthState(user){
 $("openLogin").textContent=user?"আমার অ্যাকাউন্ট":"লগইন / রেজিস্ট্রেশন";
 $("openLogin").classList.remove("hidden");
 document.querySelector('nav a[href="#portal"]').textContent=user?"আমার পোর্টাল":"শিক্ষার্থী লগইন";
 document.querySelector("#admission .section-title p").classList.toggle("hidden",!!user);
 document.querySelector("#admission .notice").classList.toggle("hidden",!!user);
 $("portal").classList.toggle("hidden",!user);
 if(user)closeAuth();
}

onAuthStateChanged(auth,async user=>{
 showAuthState(user);
 currentUser=user; isAdmin=false;
 stopUser();stopUser=()=>{};
 $("paymentFormBox")?.remove();
 $("verifyBox").classList.add("hidden");
 ["studentList","admissionQueue","paymentQueue","myAdmission","myFees","myPayments"].forEach(id=>$(id).innerHTML="");
 if(publicSnaps)renderPublic(publicSnaps);
 if(!user){$("authPanel").classList.remove("hidden");$("userPanel").classList.add("hidden");return;}
 $("authPanel").classList.add("hidden");$("userPanel").classList.remove("hidden");$("authMessage").textContent="";
 $("userEmail").textContent=user.email||"";
 try{
  const s=await getDoc(doc(db,"students",user.uid));
  $("welcomeName").textContent="স্বাগতম, "+(s.exists()?s.data().name:(user.email||"শিক্ষার্থী"));
  const a=await getDoc(doc(db,"admins",user.uid));isAdmin=a.exists()&&a.data().active===true;
  if(!isAdmin&&user.email===ADMIN_EMAIL){
   await user.reload();
   if(user.emailVerified){await user.getIdToken(true);isAdmin=true;}
   else{
    $("verifyBox").classList.remove("hidden");
    try{await sendEmailVerification(user);}catch(err){console.error(err);}
   }
  }
  $("adminArea").classList.toggle("hidden",!isAdmin);
  $("studentArea").classList.toggle("hidden",isAdmin);
  if(currentUser!==user)return;
  stopUser=isAdmin?watchAdmin():watchStudent();
  if(publicSnaps)renderPublic(publicSnaps);
  if(location.hash==="#portal")$("portal").scrollIntoView();
 }catch(err){toast(friendly(err));}
});

function watchStudent(){
 const mine=name=>query(collection(db,name),where("uid","==",currentUser.uid));
 return live([mine("admissions"),mine("fees"),mine("paymentSubmissions")],renderStudent,e=>toast(friendly(e)));
}
function renderStudent([admissionSnap,feeSnap,paySnap]){
 const myAdmissions=admissionSnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
 $("myAdmission").innerHTML=myAdmissions.length?myAdmissions.map(a=>`<div class="queue-item"><b>${esc(a.course||"ভর্তি আবেদন")}</b><br>আবেদন নম্বর: ${esc(a.applicationNo||a.id)}<br>শিক্ষাবর্ষ: ${esc(a.academicYear||"—")}<br>অবস্থা: ${esc(statusBn(a.status))}</div>`).join(""):"এখনো কোনো ভর্তি আবেদন জমা দেওয়া হয়নি।";
 const fees=feeSnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.month||"").localeCompare(a.month||""));
 let due=0,paid=0;
 $("myFees").innerHTML=fees.length?`<table><thead><tr><th>মাস</th><th>নির্ধারিত</th><th>পরিশোধ</th><th>বকেয়া</th><th>পেমেন্ট</th></tr></thead><tbody>${fees.map(f=>{const p=Number(f.paidAmount||0),a=Number(f.amount||0),d=Math.max(0,a-p);due+=d;paid+=p;return `<tr><td>${esc(f.month)}</td><td>${money(a)}</td><td>${money(p)}</td><td>${money(d)}</td><td>${d?`<button class="btn small" data-pay="${esc(f.id)}">পেমেন্ট দিন</button>`:"পরিশোধিত"}</td></tr>`}).join("")}</tbody></table>`:"এখনো কোনো বেতন নির্ধারণ করা হয়নি।";
 $("totalDue").textContent=money(due);$("totalPaid").textContent=money(paid);
 $("myFees").querySelectorAll("[data-pay]").forEach(b=>b.onclick=()=>showPaymentForm(b.dataset.pay,fees.find(f=>f.id===b.dataset.pay)));
 const payments=paySnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
 $("myPayments").innerHTML=payments.length?`<table><thead><tr><th>তারিখ</th><th>পরিমাণ</th><th>মাধ্যম</th><th>TrxID</th><th>অবস্থা</th></tr></thead><tbody>${payments.map(p=>`<tr><td>${p.createdAt?.toDate?.().toLocaleDateString("bn-BD")||"—"}</td><td>${money(p.amount)}</td><td>${esc(p.method)}</td><td>${esc(p.trxId||p.receiptNo||"অফিসে নগদ")}</td><td>${esc(statusBn(p.status))}</td></tr>`).join("")}</tbody></table>`:"কোনো পেমেন্ট আবেদন নেই।";
}
function statusBn(s){return s==="approved"?"অনুমোদিত":s==="rejected"?"বাতিল":"যাচাই অপেক্ষমাণ";}
function showPaymentForm(feeId,fee){
 const due=Math.max(0,Number(fee.amount||0)-Number(fee.paidAmount||0));
 const old=document.getElementById("paymentFormBox");if(old)old.remove();
 const box=document.createElement("div");box.id="paymentFormBox";box.className="paybox";
 box.innerHTML=`<h4>${esc(fee.month)} মাসের বেতন পরিশোধ</h4>
 <p>বকেয়া: <b>${money(due)}</b></p>
 <div class="payment-number-box"><p><b>বিকাশ (Personal Send Money):</b> <strong>${PAYMENT.bkash}</strong></p><p><b>নগদ (Personal Send Money):</b> <strong>${PAYMENT.nagad}</strong></p></div>
 <p class="muted">বিকাশ/নগদে টাকা পাঠালে Transaction ID দিন। অফিসে সরাসরি নগদ টাকা দিলে “অফিসে নগদ” নির্বাচন করে আবেদন জমা দিন; অফিস থেকে টাকা গ্রহণ নিশ্চিত করার পর অ্যাডমিন হিসাব আপডেট করবেন।</p>
 <form id="payForm">
  <label>পেমেন্টের মাধ্যম<select name="method" id="paymentMethod" required><option value="bKash">বিকাশ</option><option value="Nagad">নগদ</option><option value="Office Cash">অফিসে নগদ টাকা</option></select></label>
  <div id="digitalPaymentFields"><label>যে নম্বর থেকে পাঠিয়েছেন<input name="senderPhone" id="senderPhone" required inputmode="tel" placeholder="01XXXXXXXXX"></label><label>Transaction ID<input name="trxId" id="trxId" required maxlength="80" placeholder="TrxID লিখুন"></label></div>
  <label>টাকার পরিমাণ<input name="amount" type="number" min="1" max="${due}" value="${due}" required></label>
  <button class="btn">পেমেন্ট আবেদন জমা দিন</button>
 </form><p class="message" id="payMessage"></p>`;
 $("myFees").after(box);
 const methodSelect=$("paymentMethod"),digitalFields=$("digitalPaymentFields"),senderInput=$("senderPhone"),trxInput=$("trxId");
 methodSelect.addEventListener("change",()=>{
  const isCash=methodSelect.value==="Office Cash";
  digitalFields.classList.toggle("hidden",isCash);
  senderInput.required=!isCash;trxInput.required=!isCash;
 });
 $("payForm").onsubmit=async e=>{const form=e.currentTarget;e.preventDefault();const f=new FormData(e.currentTarget);try{
  const amount=Number(f.get("amount")),method=f.get("method"),isCash=method==="Office Cash";
  if(amount<=0||amount>due)throw new Error("বকেয়ার মধ্যে সঠিক টাকার পরিমাণ লিখুন।");
  const trxId=isCash?"":String(f.get("trxId")||"").trim();
  if(!isCash&&!trxId)throw new Error("বিকাশ/নগদ পেমেন্টের Transaction ID দিতে হবে।");
  await addDoc(collection(db,"paymentSubmissions"),{uid:currentUser.uid,feeId,month:fee.month,amount,method,senderPhone:isCash?"":String(f.get("senderPhone")||"").trim(),trxId,status:"pending",createdAt:serverTimestamp()});
  message("payMessage",isCash?"অফিসে নগদ জমার আবেদন জমা হয়েছে। অফিস থেকে টাকা গ্রহণ নিশ্চিত হলে হিসাব আপডেট হবে।":"পেমেন্ট আবেদন জমা হয়েছে। Transaction ID যাচাই শেষে হিসাব আপডেট হবে।");form.reset();
  digitalFields.classList.remove("hidden");senderInput.required=true;trxInput.required=true;
 }catch(err){message("payMessage",friendly(err),true);}};
}

function watchAdmin(){
 return live(["students","admissions","paymentSubmissions"].map(c=>collection(db,c)),renderAdmin,e=>toast(friendly(e)));
}
function renderAdmin([studentsSnap,adSnap,paySnap]){
 const students=studentsSnap.docs.map(d=>({id:d.id,...d.data()}));
 $("studentList").innerHTML=students.length?table(["নাম","ইমেইল","মোবাইল","Student UID"],students.map(s=>[s.name,s.email,s.phone,s.uid])):"কোনো শিক্ষার্থী নেই।";
 const ads=adSnap.docs.map(d=>({id:d.id,...d.data()}));
 $("admissionQueue").innerHTML=ads.length?`<table><thead><tr><th>ছবি</th><th>নাম</th><th>কোর্স</th><th>শিক্ষাবর্ষ</th><th>আবেদন নম্বর</th><th>মোবাইল</th><th>অবস্থা</th><th>অ্যাকশন</th></tr></thead><tbody>${ads.map(a=>`<tr><td>${a.photoData||a.photoUrl?`<img src="${esc(imageSrc(a.photoData||a.photoUrl))}" alt="" data-view style="width:48px;height:48px;object-fit:cover;cursor:pointer">`:"—"}</td><td>${esc(a.fullName)}</td><td>${esc(a.course)}</td><td>${esc(a.academicYear||"—")}</td><td>${esc(a.applicationNo||a.id)}</td><td>${esc(a.phone)}</td><td>${esc(statusBn(a.status))}</td><td>${a.status==="pending"?`<button class="btn small" data-admit="${a.id}">অনুমোদন</button> <button class="btn small outline" data-reject-admission="${a.id}">বাতিল</button>`:"—"}</td></tr>`).join("")}</tbody></table>`:"কোনো ভর্তি আবেদন নেই।";
 $("admissionQueue").querySelectorAll("[data-admit]").forEach(b=>b.onclick=async()=>{try{await updateDoc(doc(db,"admissions",b.dataset.admit),{status:"approved",reviewedAt:serverTimestamp(),reviewedBy:currentUser.uid});toast("ভর্তি আবেদন অনুমোদিত হয়েছে।");}catch(e){toast(friendly(e));}});
 $("admissionQueue").querySelectorAll("[data-reject-admission]").forEach(b=>b.onclick=async()=>{if(!confirm("এই ভর্তি আবেদনটি বাতিল করবেন?"))return;try{await updateDoc(doc(db,"admissions",b.dataset.rejectAdmission),{status:"rejected",reviewedAt:serverTimestamp(),reviewedBy:currentUser.uid});toast("ভর্তি আবেদন বাতিল হয়েছে।");}catch(e){toast(friendly(e));}});
 const allPays=paySnap.docs.map(d=>({id:d.id,...d.data()}));
 const trxKey=p=>String(p.trxId||"").trim().toUpperCase();
 const isRepeat=p=>trxKey(p)&&allPays.some(o=>o.id!==p.id&&o.status!=="rejected"&&trxKey(o)===trxKey(p));
 const pays=allPays.filter(p=>p.status==="pending");
 $("paymentQueue").innerHTML=pays.length?pays.map(p=>`<div class="queue-item"><b>${money(p.amount)} • ${esc(p.method==="Office Cash"?"অফিসে নগদ":p.method)}</b><br>মাস: ${esc(p.month)}<br>${p.method==="Office Cash"?"জমার ধরন: অফিসে সরাসরি নগদ":"প্রেরক: "+esc(p.senderPhone)+"<br>TrxID: <b>"+esc(p.trxId)+"</b>"}<br>Student UID: ${esc(p.uid)}<br>${isRepeat(p)?`<b style="color:#b42318">⚠️ এই TrxID আগেও জমা হয়েছে। ভালোভাবে যাচাই করুন।</b><br>`:""}<button class="btn small" data-approve="${p.id}">অনুমোদন</button><button class="btn small outline" data-reject="${p.id}">বাতিল</button></div>`).join(""):"যাচাইয়ের অপেক্ষায় কোনো পেমেন্ট নেই।";
 $("paymentQueue").querySelectorAll("[data-approve]").forEach(b=>b.onclick=()=>reviewPayment(b.dataset.approve,true));
 $("paymentQueue").querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>reviewPayment(b.dataset.reject,false));
}
function table(headers,rows){return `<table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;}
async function reviewPayment(paymentId,approve){
 try{
  await runTransaction(db,async tx=>{
   const pRef=doc(db,"paymentSubmissions",paymentId),pSnap=await tx.get(pRef);
   if(!pSnap.exists()||pSnap.data().status!=="pending")throw new Error("এই পেমেন্টটি আগে থেকেই যাচাই করা হয়েছে।");
   const p=pSnap.data(),fRef=doc(db,"fees",p.feeId),fSnap=await tx.get(fRef);
   if(!fSnap.exists())throw new Error("সংশ্লিষ্ট বেতন রেকর্ড পাওয়া যায়নি।");
   const f=fSnap.data();
   // Never credit a different student's fee record, even if a forged request is submitted.
   if(f.uid!==p.uid || f.month!==p.month)throw new Error("পেমেন্ট ও শিক্ষার্থীর বেতন রেকর্ড মিলছে না।");
   if(!(Number(p.amount)>0))throw new Error("পেমেন্টের পরিমাণ সঠিক নয়।");
   if(approve){const next=Number(f.paidAmount||0)+Number(p.amount);if(next>Number(f.amount))throw new Error("মোট জমা নির্ধারিত বেতনের বেশি হয়ে যাবে।");tx.update(fRef,{paidAmount:next,updatedAt:serverTimestamp()});}
   const receiptNo=approve?`FCC-${Date.now().toString(36).toUpperCase()}`:"";
   tx.update(pRef,{status:approve?"approved":"rejected",reviewedAt:serverTimestamp(),reviewedBy:currentUser.uid,...(approve?{receiptNo}:{})});
   if(approve){const receiptRef=doc(collection(db,"receipts"));tx.set(receiptRef,{paymentId,receiptNo,uid:p.uid,feeId:p.feeId,month:p.month,amount:p.amount,method:p.method,trxId:p.trxId||"",senderPhone:p.senderPhone||"",approvedBy:currentUser.uid,createdAt:serverTimestamp()});}
  });
  toast(approve?"পেমেন্ট অনুমোদিত; বেতন হিসাব আপডেট হয়েছে।":"পেমেন্ট আবেদন বাতিল হয়েছে।");
 }catch(e){toast(friendly(e));}
}
$("feeForm").addEventListener("submit",async e=>{const form=e.currentTarget;
 e.preventDefault();const f=new FormData(e.currentTarget);try{
  const uid=f.get("uid").trim(),month=f.get("month"),amount=Number(f.get("amount"));
  const student=await getDoc(doc(db,"students",uid));if(!student.exists())throw new Error("এই UID-এর শিক্ষার্থী পাওয়া যায়নি।");
  const feeId=uid+"_"+month.replace("-","");const ref=doc(db,"fees",feeId);const old=await getDoc(ref);
  await setDoc(ref,{uid,month,amount,paidAmount:old.exists()?Number(old.data().paidAmount||0):0,updatedAt:serverTimestamp(),createdBy:currentUser.uid});
  toast("শিক্ষার্থীর বেতন নির্ধারণ হয়েছে।");form.reset();
 }catch(err){toast(friendly(err));}
});
