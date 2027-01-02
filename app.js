import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, getDocFromServer, addDoc, collection, query, where, getDocs, getDocsFromServer, updateDoc, serverTimestamp, runTransaction, orderBy, startAfter, limit, onSnapshot, deleteDoc } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

import { initProfile } from "./profile.js";
import { initAdminDashboard } from "./admin.js";
import { initContentEditor, isContentCollection } from "./content-editor.js";
import { invoiceAvailable, invoiceButton, confirmedReceipt, openInvoice, closeInvoice } from "./invoice.js";
import { validateSignupForm, validateAdmissionForm } from "./site-ui.js";
import { acknowledgementAvailable, acknowledgementButton, confirmedApplication, downloadApplicationAcknowledgement } from "./admission-acknowledgement.js";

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
const studentFeeState=new Map();
let admissionFeature={available:false,enabled:false,loading:true},studentLatest=null;
let monthlyPaymentGuard={available:false,enabled:false,legacy:false,loading:true},stopMonthlyGuardWatch=()=>{};
const monthlyPaymentsReady=()=>monthlyPaymentGuard.enabled||monthlyPaymentGuard.legacy;
function setMonthlyPaymentGuard(next){
 monthlyPaymentGuard=next;adminUI.setMonthlyPaymentGuard(next);
 if(studentLatest&&currentUser&&!isAdmin)renderStudent(studentLatest);
}
function watchMonthlyPaymentGuard(owner){
 stopMonthlyGuardWatch();
 setMonthlyPaymentGuard({available:false,enabled:false,legacy:false,loading:true});
 stopMonthlyGuardWatch=onSnapshot(doc(db,"settings","monthlyPaymentSafety"),{includeMetadataChanges:true},snap=>{
  if(currentUser===owner&&!snap.metadata.fromCache)setMonthlyPaymentGuard({available:true,enabled:snap.exists()&&snap.data().enabled===true,legacy:false,loading:false});
 },err=>{
  if(currentUser===owner)setMonthlyPaymentGuard({available:false,enabled:false,legacy:err.code==="permission-denied",loading:false});
 });
 return ()=>{stopMonthlyGuardWatch();stopMonthlyGuardWatch=()=>{};};
}
async function enableMonthlyPaymentGuard(){
 try{
  adminOnly();const owner=currentUser;
  if(!monthlyPaymentGuard.available)throw new Error("প্রথমে নতুন Firebase নিয়ম প্রকাশ করুন।");
  // New rules prohibit new monthly requests until activation, so this server read
  // can safely drain the old random-ID pending queue without a concurrent new request.
  const pending=await getDocsFromServer(query(collection(db,"paymentSubmissions"),where("status","==","pending")));
  if(pending.docs.some(d=>d.data().month!=="admission"))throw new Error("আগের মাসিক পেমেন্ট আবেদনগুলো আগে যাচাই করুন।");
  if(currentUser!==owner||!isAdmin)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
  await setDoc(doc(db,"settings","monthlyPaymentSafety"),{enabled:true,updatedAt:serverTimestamp(),updatedBy:owner.uid});
  toast("মাসিক পেমেন্ট নিরাপত্তা সক্রিয় হয়েছে।");return true;
 }catch(err){toast(friendly(err));return false;}
}
function setAdmissionFeature(next){
 admissionFeature=next;adminUI.setAdmissionFeature(next);
 if(studentLatest&&currentUser&&!isAdmin)renderStudent(studentLatest);
}
function watchAdmissionFeature(owner){
 setAdmissionFeature({available:false,enabled:false,loading:true});
 return onSnapshot(doc(db,"settings","admissionPayments"),{includeMetadataChanges:true},snap=>{
  if(currentUser===owner&&!snap.metadata.fromCache)setAdmissionFeature({available:true,enabled:snap.exists()&&snap.data().enabled===true,loading:false});
 },()=>{if(currentUser===owner)setAdmissionFeature({available:false,enabled:false,loading:false});});
}
async function enableAdmissionFeature(){
 try{
  adminOnly();if(!admissionFeature.available)throw new Error("প্রথমে নতুন Firebase নিয়ম প্রকাশ করুন।");
  await setDoc(doc(db,"settings","admissionPayments"),{enabled:true,updatedAt:serverTimestamp(),updatedBy:currentUser.uid});
  toast("ভর্তি ফি ব্যবস্থা চালু হয়েছে।");return true;
 }catch(err){toast(friendly(err));return false;}
}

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

$("openLogin").onclick=()=>{ if(auth.currentUser){if(isAdmin)$("portal").scrollIntoView();else openProfile();return;} openAuth("login"); };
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
 e.preventDefault(); if(authBusy||!validateSignupForm(form))return;const f=new FormData(form);setAuthBusy(true);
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
 if(!validateAdmissionForm(e.currentTarget))return;
 if(!auth.currentUser){message("admissionMessage","আবেদন করতে আগে লগইন করুন।",true);openAuth("login");return;}
 const form=e.currentTarget, f=new FormData(form), photo=f.get("photo"), submitBtn=form.querySelector('button[type="submit"]');
 const owner=auth.currentUser;
 clearAdmissionAck();
 if(!photo || !photo.size){message("admissionMessage","শিক্ষার্থীর ছবি নির্বাচন করুন।",true);return;}
 if(!["image/jpeg","image/png","image/webp"].includes(photo.type)){message("admissionMessage","শুধু JPG, PNG অথবা WEBP ছবি আপলোড করুন।",true);return;}
 if(photo.size>8*1024*1024){message("admissionMessage","ছবির আকার 8 MB-এর বেশি হতে পারবে না।",true);return;}
 try{
  submitBtn.disabled=true;submitBtn.textContent="আবেদন জমা হচ্ছে...";
  const uid=owner.uid;
  const photoData=await compressImage(photo,700,150000);
  if(auth.currentUser!==owner)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
  const applicationRef=doc(collection(db,"admissions"));
  const applicationNo=`FCC-${Date.now().toString(36).toUpperCase()}-${applicationRef.id.slice(0,10)}`;
  await setDoc(applicationRef,{
   uid,applicationNo,fullName:f.get("fullName").trim(),photoData,
   dateOfBirth:f.get("dateOfBirth"),phone:f.get("phone").trim(),
   fatherName:f.get("fatherName").trim(),motherName:f.get("motherName").trim(),
   guardian:f.get("guardian").trim(),guardianPhone:f.get("guardianPhone").trim(),
   course:f.get("course"),academicYear:f.get("academicYear"),
   institution:f.get("institution").trim(),className:f.get("className").trim(),
   previousExam:f.get("previousExam").trim(),previousResult:f.get("previousResult").trim(),
   address:f.get("address").trim(),status:"pending",createdAt:serverTimestamp()
  });
  if(auth.currentUser!==owner || currentUser!==owner)return;
  message("admissionMessage","আপনার ভর্তি আবেদন জমা হয়েছে। আবেদন নম্বর: "+applicationNo+"। অ্যাডমিন যাচাই করে জানাবেন।");
  form.reset();
  if(!isAdmin)showAdmissionAck(applicationRef.id);
 }catch(err){if(auth.currentUser===owner)message("admissionMessage",friendly(err),true);}
 finally{submitBtn.disabled=false;submitBtn.textContent="ভর্তি আবেদন জমা দিন";}
});


// Only a server-confirmed application belonging to the student, or accessed by a verified admin, may be exported.
function clearAdmissionAck(){
 const el=$("admissionAck");el.replaceChildren();el.classList.add("hidden");
}
function showAdmissionAck(applicationId){
 const el=$("admissionAck");
 el.innerHTML='<div><strong>আবেদন প্রাপ্তির স্বীকৃতিপত্র প্রস্তুত</strong><p>PDF ডাউনলোড করে শিক্ষককে দেখান। এটি ভর্তি নিশ্চিতকরণ নয়। পরে শিক্ষার্থী পোর্টাল থেকেও ডাউনলোড করতে পারবেন।</p></div>'+acknowledgementButton(applicationId);
 el.classList.remove("hidden");
}
async function showApplicationAcknowledgement(button, adminRecord=null){
 const owner=currentUser,admin=isAdmin,id=adminRecord?.id||button?.dataset.admissionAck;
 if(!owner||!button||!id||id.includes("/")||admin!==!!adminRecord)return;
 const expectedUid=admin?adminRecord.uid:owner.uid;
 if(!expectedUid)return;
 const validSession=()=>currentUser===owner&&auth.currentUser===owner&&isAdmin===admin;
 await downloadApplicationAcknowledgement({button,validSession,notify:toast,load:async()=>{
  const snap=await getDocFromServer(doc(db,"admissions",id));
  if(!validSession()||!snap.exists())return null;
  // Firestore independently enforces student ownership or admin authorization.
  return confirmedApplication(snap.data(),expectedUid);
 }});
}
for(const containerId of ["admissionAck","myAdmission"]){
 $(containerId).addEventListener("click",event=>{
  const button=event.target.closest("[data-admission-ack]");
  if(button)showApplicationAcknowledgement(button);
 });
}

// Public content is read from Firestore; only verified admins can publish it.
const contentCollections = ["notices","news","galleryPhotos","galleryVideos","liveClasses"];
function safeUrl(value){try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:"";}catch{return "";}}
function youtubeEmbed(url){
 const u=safeUrl(url);if(!u)return "";
 try{
  const x=new URL(u),host=x.hostname.toLowerCase(),parts=x.pathname.split("/").filter(Boolean);
  let id="";
  if(host==="youtu.be")id=parts[0];
  else if(["youtube.com","www.youtube.com","m.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com"].includes(host)){
   id=["embed","shorts","live"].includes(parts[0])?parts[1]:x.searchParams.get("v");
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id||"")?`https://www.youtube-nocookie.com/embed/${id}`:"";
 }catch{return "";}
}
// Public collections paint independently. Keep unchanged cards (including an
// already opened video) in place across unrelated real-time updates.
const publicSnaps=Array(contentCollections.length).fill(null),publicStarted=new Set();
const publicMarkup=new Map(),publicNodes=new Map();
let photoObserver=null;
let olderPhotos=new Map(),olderPhotoCursor=null,olderPhotoEnded=false,olderPhotoLoading=false;
const activeContentAdmin=()=>currentUser&&auth.currentUser===currentUser&&isAdmin?currentUser:null;
function updatePublishedAdmin(){
 if(!activeContentAdmin())return;
 const records=publicSnaps.map(s=>s?s.docs.map(d=>({...d.data(),id:d.id})):[]);
 const photos=new Map(olderPhotos);
 for(const photo of records[2])photos.set(photo.id,photo);
 records[2]=[...photos.values()];
 const more=!olderPhotoEnded&&publicSnaps[2]?.docs.length===24;
 adminUI.setPublished(records,Boolean(more),olderPhotoLoading);
}
async function loadOlderPhotos(){
 const owner=activeContentAdmin();
 if(!owner||olderPhotoLoading||olderPhotoEnded||!publicSnaps[2]?.docs.length)return;
 const cursor=olderPhotoCursor||publicSnaps[2].docs.at(-1);
 olderPhotoLoading=true;updatePublishedAdmin();
 try{
  const page=await getDocsFromServer(query(collection(db,"galleryPhotos"),orderBy("createdAt","desc"),startAfter(cursor),limit(24)));
  if(activeContentAdmin()!==owner)return;
  for(const d of page.docs)olderPhotos.set(d.id,{...d.data(),id:d.id});
  if(page.docs.length)olderPhotoCursor=page.docs.at(-1);
  olderPhotoEnded=page.docs.length<24;
 }catch(err){if(activeContentAdmin()===owner)toast(friendly(err));}
 finally{if(activeContentAdmin()===owner){olderPhotoLoading=false;updatePublishedAdmin();}}
}
function setPublicHTML(id,html){
 const target=$(id);if(!target)return;target.setAttribute("aria-busy","false");
 if(publicMarkup.get(id)===html)return;
 publicNodes.delete(id);publicMarkup.set(id,html);target.innerHTML=html;
}
function setPublicCards(id,docs,empty,build){
 const target=$(id);if(!target)return;target.setAttribute("aria-busy","false");
 if(!docs.length){setPublicHTML(id,empty);return;}
 let previous=publicNodes.get(id);
 if(!previous){target.replaceChildren();previous=new Map();publicMarkup.delete(id);}
 const wanted=new Set(docs.map(d=>d.id));
 for(const [key,entry] of previous)if(!wanted.has(key))entry.node.remove();
 const next=new Map();
 docs.forEach((d,i)=>{
  const {markup,adminMarkup=""}=build(d);
  let entry=previous.get(d.id);
  if(!entry||entry.markup!==markup||entry.node.parentNode!==target){
   const template=document.createElement("template");template.innerHTML=markup;
   const node=template.content.firstElementChild;
   if(!node)return;
   if(entry?.node.parentNode===target)entry.node.replaceWith(node);
   entry={node,markup,adminMarkup:null};
  }
  if(entry.adminMarkup!==adminMarkup){
   const adminSlot=entry.node.querySelector("[data-public-admin]");
   if(adminSlot)adminSlot.innerHTML=adminMarkup;
   entry.adminMarkup=adminMarkup;
  }
  const at=target.children[i]||null;
  if(at!==entry.node)target.insertBefore(entry.node,at);
  next.set(d.id,entry);
 });
 publicNodes.set(id,next);
}
function openGalleryVideo(button){
 const embed=youtubeEmbed(button.dataset.videoEmbed);
 if(!embed)return;
 const frame=document.createElement("iframe");
 frame.src=embed;frame.title=button.dataset.videoTitle||"শিক্ষামূলক ভিডিও";
 frame.allow="encrypted-media; picture-in-picture; fullscreen";
 frame.allowFullscreen=true;frame.referrerPolicy="strict-origin-when-cross-origin";
 button.replaceWith(frame);frame.focus();
}
document.addEventListener("click",e=>{const button=e.target.closest("button[data-video-embed]");if(button)openGalleryVideo(button);});

// Both actions are visible only to the authenticated admin; Firestore enforces permissions.
function delBtn(collectionName,id){return isAdmin?`<span class="fcc-content-actions"><button type="button" class="btn small outline" data-edit="${collectionName}/${esc(id)}">সম্পাদনা</button><button type="button" class="btn small outline" data-del="${collectionName}/${esc(id)}">মুছুন</button></span>`:"";}
document.addEventListener("click",async e=>{
 const edit=e.target.closest("[data-edit]"),b=e.target.closest("[data-del]");
 const owner=activeContentAdmin();if(!owner||(!edit&&!b))return;
 const [name,id]=(edit?.dataset.edit||b?.dataset.del||"").split("/");
 if(!isContentCollection(name)||!id)return;
 if(edit){contentEditor.open(name,id);return;}
 if(!confirm("এটি মুছে ফেলবেন?")||activeContentAdmin()!==owner)return;
 try{await deleteDoc(doc(db,name,id));if(activeContentAdmin()===owner){if(name==="galleryPhotos"){olderPhotos.delete(id);updatePublishedAdmin();}toast("মুছে ফেলা হয়েছে।");}}catch(err){if(activeContentAdmin()===owner)toast(friendly(err));}
});
const contentEditor=initContentEditor({
 activeAdmin:activeContentAdmin,
 read:async(name,id)=>{const snap=await getDocFromServer(doc(db,name,id));return snap.exists()?snap.data():null;},
 save:async(name,id,owner,base,changes)=>{
  if(activeContentAdmin()!==owner||!isContentCollection(name))throw new Error("শুধু অ্যাডমিন এই কাজ করতে পারবেন।");
  // Update the original document, keeping its ID, original author and publication date.
  // Refuse a stale edit if another administrator changed the same record meanwhile.
  const ref=doc(db,name,id);
  await runTransaction(db,async tx=>{
   const latest=await tx.get(ref);
   if(activeContentAdmin()!==owner)throw new Error("আবার লগইন করুন।");
   if(!latest.exists())throw new Error("এই কনটেন্টটি আর নেই।");
   const current=latest.data();
   if(Object.keys(changes).some(k=>String(current[k]??"")!==String(base[k]??"")))throw new Error("কনটেন্টটি ইতিমধ্যে পরিবর্তিত হয়েছে। বন্ধ করে আবার সম্পাদনা করুন।");
   tx.update(ref,{...changes,updatedAt:serverTimestamp(),updatedBy:owner.uid});
  });
 },
 compressImage,imageSrc,safeUrl,youtubeEmbed,friendly,onNotify:toast,
 onSaved:(name,id,data)=>{if(name==="galleryPhotos"&&olderPhotos.has(id)){olderPhotos.set(id,{...data,id});updatePublishedAdmin();}}
});
const mediaStates={"photo":{"title":"এখনো কোনো ছবি নেই","description":"ক্লাস ও শিক্ষার্থী কার্যক্রমের ছবি এখানে প্রকাশ করা হবে।","icon":"<svg aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" width=\"26\" height=\"26\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><circle cx=\"9\" cy=\"9\" r=\"2\"/><path d=\"m21 15-5-5L5 21\"/></svg>"},"video":{"title":"এখনো কোনো ভিডিও নেই","description":"নতুন শিক্ষামূলক ভিডিও প্রকাশ হলে এখানে দেখা যাবে।","icon":"<svg aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" width=\"26\" height=\"26\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"m10 9 5 3-5 3z\"/></svg>"},"live":{"title":"এখন কোনো লাইভ ক্লাস নির্ধারিত নেই","description":"নতুন ক্লাসের সময়সূচি প্রকাশ হলে এখানেই দেখা যাবে।","icon":"<svg aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" width=\"26\" height=\"26\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"3\" y=\"5\" width=\"14\" height=\"14\" rx=\"2\"/><path d=\"m17 10 4-2v8l-4-2\"/><path d=\"M8 9h4m-4 4h4\"/></svg>"},"error":{"title":"তথ্য লোড করা যায়নি","description":"কিছুক্ষণ পর আবার চেষ্টা করুন।","icon":"<svg aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" width=\"26\" height=\"26\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v6m0 4h.01\"/></svg>"}};
function mediaState(kind){const state=mediaStates[kind]||mediaStates.error;return `<div class="media-state${kind==="error"?" media-state-error":""}" role="status"><span class="media-state-icon">${state.icon}</span><strong>${state.title}</strong><p>${state.description}</p></div>`;}
function renderPublic(snaps,changedIndex=null){
 if(isAdmin)updatePublishedAdmin();
 const render=(i,draw)=>{if(snaps[i]&&(changedIndex===null||changedIndex===i))draw(snaps[i].docs);};
 render(0,docs=>setPublicCards("publicNotices",docs,"এখনো কোনো নোটিশ প্রকাশ করা হয়নি।",d=>{
  const x=d.data();return {markup:`<article class="public-item"><b>${esc(x.title)}</b><p>${esc(x.body||"")}</p><small>${x.createdAt?.toDate?.().toLocaleDateString("bn-BD")||""}</small><span data-public-admin></span></article>`,adminMarkup:delBtn("notices",d.id)};
 }));
 render(1,docs=>{
  setPublicCards("publicNews",docs,"এখনো কোনো খবর নেই।",d=>{const x=d.data();return {markup:`<article class="public-item"><b>${esc(x.title)}</b><small>${x.createdAt?.toDate?.().toLocaleDateString("bn-BD")||""}</small><span data-public-admin></span></article>`,adminMarkup:delBtn("news",d.id)};});
  setPublicHTML("newsTicker",docs.length?docs.map(d=>`<span class="fcc-ticker-item"><svg class="fcc-decor-icon" aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg> ${esc(d.data().title)}</span>`).join('<span class="ticker-sep" aria-hidden="true"></span>'):"ওয়েবসাইটের সর্বশেষ খবর ও ঘোষণা এখানে দেখা যাবে।");
  $("newsTicker").classList.toggle("ticker-moving",docs.length>0);
 });
 render(2,docs=>setPublicCards("photoGallery",docs,mediaState("photo"),d=>{const x=d.data(),src=imageSrc(x.url);return {markup:`<figure class="gallery-card">${src?`<img src="${esc(src)}" alt="${esc(x.title)}" loading="lazy" decoding="async" data-view>`:""}<figcaption>${esc(x.title)} <span data-public-admin></span></figcaption></figure>`,adminMarkup:delBtn("galleryPhotos",d.id)};}));
 render(3,docs=>setPublicCards("videoGallery",docs,mediaState("video"),d=>{
  const x=d.data(),embed=youtubeEmbed(x.url),url=safeUrl(x.url),id=embed.split("/").pop();
  const media=embed?`<button type="button" class="video-facade" data-video-embed="${esc(embed)}" data-video-title="${esc(x.title)}" aria-label="ভিডিও খুলুন: ${esc(x.title)}"><img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="" loading="lazy" decoding="async"><span class="video-facade-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M9 5v14l11-7z"/></svg></span></button>`:url?`<video controls preload="none" playsinline src="${esc(url)}"></video>`:"";
  const fallback=embed?`<a class="video-fallback" href="https://www.youtube.com/watch?v=${esc(id)}" target="_blank" rel="noopener noreferrer">YouTube-এ দেখুন ↗</a>`:(url?`<a class="video-fallback" href="${esc(url)}" target="_blank" rel="noopener noreferrer">ভিডিও লিংক খুলুন ↗</a>`:"");
  return {markup:`<article class="gallery-card video-card">${media}<b>${esc(x.title)}</b>${fallback}<span data-public-admin></span></article>`,adminMarkup:delBtn("galleryVideos",d.id)};
 }));
 render(4,docs=>setPublicCards("liveClasses",docs,mediaState("live"),d=>{const x=d.data(),u=safeUrl(x.url);return {markup:`<article class="panel live-card"><span class="tag">অনলাইন ক্লাস</span><h3>${esc(x.title)}</h3><p><b>সময়:</b> ${esc(x.date||"সময় নির্ধারিত নয়")}</p><p>${esc(x.details||"")}</p>${u?`<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">লাইভ ক্লাসে যুক্ত হও</a>`:""}<span data-public-admin></span></article>`,adminMarkup:delBtn("liveClasses",d.id)};}));
}
function startPublicCollection(index){
 if(publicStarted.has(index))return;
 publicStarted.add(index);
 if(index===2&&photoObserver){photoObserver.disconnect();photoObserver=null;}
 const name=contentCollections[index],ref=query(collection(db,name),orderBy("createdAt","desc"),...(name==="galleryPhotos"?[limit(24)]:[]));
 onSnapshot(ref,snap=>{publicSnaps[index]=snap;renderPublic(publicSnaps,index);},err=>{
  console.warn("Public content unavailable",name,err.code||err.message);
  // Do not erase previously loaded public material if one listener fails.
  if(publicSnaps[index])return;
  const ids=["publicNotices","publicNews","photoGallery","videoGallery","liveClasses"];
  setPublicHTML(ids[index],index<2?"তথ্য এই মুহূর্তে দেখানো যাচ্ছে না।":mediaState("error"));
  if(index===1)setPublicHTML("newsTicker","সর্বশেষ খবর এই মুহূর্তে দেখানো যাচ্ছে না।");
 });
}
function watchPublic(){
 [0,1,3,4].forEach(startPublicCollection);
 // Photo documents contain large embedded JPEGs. Don't read them until the
 // gallery is close to the viewport, or an admin needs published content.
 const gallery=$("gallery");
 if(!gallery||!("IntersectionObserver" in window)||location.hash==="#gallery")startPublicCollection(2);
 else{
  photoObserver=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))startPublicCollection(2);},{rootMargin:"850px 0px"});
  photoObserver.observe(gallery);
  window.addEventListener("hashchange",()=>{if(location.hash==="#gallery")startPublicCollection(2);});
 }
 const ticker=$("newsTicker");
 if(ticker&&"IntersectionObserver" in window){
  const observer=new IntersectionObserver(entries=>ticker.classList.toggle("ticker-visible",entries.some(entry=>entry.isIntersecting)));
  observer.observe(ticker.closest(".ticker-section"));
 }else ticker?.classList.add("ticker-visible");
 document.addEventListener("visibilitychange",()=>ticker?.classList.toggle("ticker-paused",document.hidden));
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
const openProfile=initProfile({auth,db,compressImage,onPayFee:openStudentPayment});
const adminUI=initAdminDashboard({root:$("adminArea"),onAdmission:reviewAdmission,onAdmissionFee:assignAdmissionFee,onEnableAdmissionFeature:enableAdmissionFeature,onEnableMonthlyPaymentGuard:enableMonthlyPaymentGuard,onPayment:reviewPayment,onInvoice:showPaymentInvoice,onAcknowledgement:showApplicationAcknowledgement,onProfile:openProfile,onStudentProfile:readAdminStudentProfile,onLoadOlderPhotos:loadOlderPhotos,onNotify:toast});
watchPublic();
window.appReady=true;

// Show sign-in prompts only to visitors who are not signed in.
function showAuthState(user){
 $("openLogin").textContent=user?"আমার অ্যাকাউন্ট":"লগইন / রেজিস্ট্রেশন";
 $("openLogin").classList.remove("hidden");
 document.querySelector('nav a[href="#portal"]').textContent=user?"আমার পোর্টাল":"শিক্ষার্থী লগইন";
 document.querySelector("#admission .section-title p")?.classList.toggle("hidden",!!user);
 document.querySelector("#admission .admission-login-note")?.classList.toggle("hidden",!!user);
 $("portal").classList.toggle("hidden",!user);
 if(user)closeAuth();
}

function finishPortalLoading(owner){
 if(currentUser!==owner)return;
 $("portalLoading")?.classList.add("hidden");
 $("portalLoadError")?.classList.add("hidden");
 $("adminArea").classList.toggle("hidden",!isAdmin);
 $("studentArea").classList.toggle("hidden",isAdmin);
}
function failPortalLoading(owner,err){
 if(currentUser!==owner)return;
 const loading=$("portalLoading"),error=$("portalLoadError"),detail=friendly(err);
 if(loading&&!loading.classList.contains("hidden")){
  loading.classList.add("hidden");
  if(error){error.textContent=detail+" পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।";error.classList.remove("hidden");}
 }else toast(detail);
}
onAuthStateChanged(auth,async user=>{
 showAuthState(user);
 contentEditor.clear();olderPhotos.clear();olderPhotoCursor=null;olderPhotoEnded=false;olderPhotoLoading=false;
 closeInvoice();
 clearAdmissionAck();message("admissionMessage","");
 currentUser=user; isAdmin=false;
 stopUser();stopUser=()=>{};
 $("adminArea").classList.add("hidden");$("studentArea").classList.add("hidden");adminUI.clear();
 const paymentBox=$("paymentFormBox");if(paymentBox?.open)paymentBox.close();else paymentBox?.remove();
 studentLatest=null;studentFeeState.clear();renderAdmissionFeeds([]);setAdmissionFeature({available:false,enabled:false,loading:true});
 setMonthlyPaymentGuard({available:false,enabled:false,legacy:false,loading:true});
 $("verifyBox").classList.add("hidden");
 $("portalLoading")?.classList.toggle("hidden",!user);
 $("portalLoadError")?.classList.add("hidden");
 $("welcomeName").textContent="স্বাগতম";
 ["studentList","admissionQueue","paymentQueue","myAdmission","myFees","myPayments"].forEach(id=>$(id).innerHTML="");
 if(publicSnaps)renderPublic(publicSnaps);
 if(!user){$("authPanel").classList.remove("hidden");$("userPanel").classList.add("hidden");return;}
 $("authPanel").classList.add("hidden");$("userPanel").classList.remove("hidden");$("authMessage").textContent="";
 $("userEmail").textContent=user.email||"";
 try{
  const [s,a]=await Promise.all([getDoc(doc(db,"students",user.uid)),getDoc(doc(db,"admins",user.uid))]);if(currentUser!==user)return;
  $("welcomeName").textContent="স্বাগতম, "+(s.exists()?s.data().name:(user.email||"শিক্ষার্থী"));
  isAdmin=a.exists()&&a.data().active===true;
  if(!isAdmin&&user.email===ADMIN_EMAIL){
   await user.reload();if(currentUser!==user)return;
   if(user.emailVerified){await user.getIdToken(true);if(currentUser!==user)return;isAdmin=true;}
   else{
    $("verifyBox").classList.remove("hidden");
    try{await sendEmailVerification(user);}catch(err){console.error(err);}
   }
  }
  if(currentUser!==user)return;
  $("openLogin").textContent=isAdmin?"অ্যাডমিন প্যানেল":"আমার অ্যাকাউন্ট";
  document.querySelector('nav a[href="#portal"]').textContent=isAdmin?"অ্যাডমিন পোর্টাল":"আমার পোর্টাল";
  if(currentUser!==user)return;
  const stopRecords=isAdmin?watchAdmin():watchStudent(s,a),stopFeature=watchAdmissionFeature(user),stopMonthlyGuard=watchMonthlyPaymentGuard(user);
  stopUser=()=>{stopRecords();stopFeature();stopMonthlyGuard();};
  if(isAdmin)startPublicCollection(2);
  if(publicSnaps)renderPublic(publicSnaps);
  if(location.hash==="#portal")$("portal").scrollIntoView();
 }catch(err){failPortalLoading(user,err);}
});

function watchStudent(registration,role){
 const owner=currentUser;
 let streamFailed=false;
 const mine=name=>query(collection(db,name),where("uid","==",owner.uid));
 const reminderEligible=()=>currentUser===owner&&auth.currentUser===owner&&!isAdmin&&!streamFailed&&owner.email!==ADMIN_EMAIL&&!!role&&!role.metadata?.fromCache;
 return live([mine("admissions"),mine("fees"),mine("paymentSubmissions")],snaps=>{
  if(currentUser===owner&&!isAdmin){
   studentLatest=snaps;renderStudent(snaps);finishPortalLoading(owner);
   if(reminderEligible())openProfile.considerCompletion(owner,registration,reminderEligible);
  }
 },e=>{streamFailed=true;if(currentUser===owner){openProfile.dismissCompletionReminder(owner);failPortalLoading(owner,e);}});
}
const isAdmissionFee=f=>f?.kind==="admission";
function amountDue(f){return Math.max(0,Math.round((Number(f.amount||0)-Number(f.paidAmount||0))*100)/100);}
function feeLabel(f){return isAdmissionFee(f)?"ভর্তি ফি":f.month+" মাসের বেতন";}
function statusBn(s){return s==="approved"?"অনুমোদিত":s==="rejected"?"বাতিল":s==="awaiting_payment"?"ভর্তি ফি পরিশোধ বাকি":"যাচাই অপেক্ষমাণ";}
const payMethodLabel=m=>m==="Office Cash"?"অফিসে নগদ":m==="bKash"?"বিকাশ":m==="Nagad"?"নগদ":m;
const pendingFor=(payments,f)=>payments.find(p=>p.feeId===f.id&&p.status==="pending"&&(!isAdmissionFee(f)||p.id===f.submissionId));
function legacyPaymentCycle(payments,feeId){
 // Hash the complete reviewed ID set rather than a timestamp; every completed
 // approval or rejection advances the cycle, even when review timestamps tie.
 return JSON.stringify(payments.filter(p=>p.feeId===feeId&&["approved","rejected"].includes(p.status)).map(p=>p.id).sort());
}
async function legacyMonthlySubmissionId(feeId,cycle){
 // Existing deployed rules only permit students to CREATE, not overwrite, payment docs.
 // The deterministic ID avoids accidental double-submission before the full rules migration.
 const bytes=new TextEncoder().encode(JSON.stringify([feeId,cycle]));
 const hash=await crypto.subtle.digest("SHA-256",bytes);
 return "monthly-legacy-"+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
async function recheckLegacyMonthlyGuard(owner){
 if(!monthlyPaymentGuard.legacy)return;
 // The old rules denied the listener, so a long-lived tab will not automatically
 // learn about a rules publication. Recheck before prompting for or accepting cash.
 try{
  const snap=await getDocFromServer(doc(db,"settings","monthlyPaymentSafety"));
  if(currentUser!==owner||isAdmin)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
  watchMonthlyPaymentGuard(owner); // restore a live listener under the newly published rules
  setMonthlyPaymentGuard({available:true,enabled:snap.exists()&&snap.data().enabled===true,legacy:false,loading:false});
 }catch(err){
  if(err.code!=="permission-denied")throw err;
  // A denied read under the previous rules is the expected compatibility path.
 }
}
async function submitMonthlyPayment(owner,fee,record,cycle){
 await recheckLegacyMonthlyGuard(owner);
 if(!monthlyPaymentsReady())throw new Error("মাসিক পেমেন্ট সাময়িক বন্ধ আছে। একই টাকা আবার পাঠাবেন না; শিক্ষককে জানান।");
 if(monthlyPaymentGuard.legacy){
  const id=await legacyMonthlySubmissionId(fee.id,cycle);
  if(currentUser!==owner||isAdmin)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
  const ref=doc(db,"paymentSubmissions",id);
  try{return await setDoc(ref,record);}catch(err){
   if(err.code==="permission-denied"){
    let existing=null;try{existing=await getDocFromServer(ref);}catch{}
    if(existing?.exists()&&existing.data().uid===owner.uid&&existing.data().feeId===fee.id)throw new Error("এই পেমেন্ট আবেদনটি ইতিমধ্যে জমা হয়েছে। পেমেন্ট ইতিহাস দেখুন।");
   }
   throw err;
  }
 }
 const feeRef=doc(db,"fees",fee.id),lockRef=doc(db,"monthlyPaymentLocks",fee.id);
 const paymentRef=doc(collection(db,"paymentSubmissions"));
 return runTransaction(db,async tx=>{
  const feeSnap=await tx.get(feeRef),lockSnap=await tx.get(lockRef);
  if(!feeSnap.exists())throw new Error("এই মাসিক বেতনের রেকর্ড পাওয়া যায়নি।");
  const fresh=feeSnap.data();
  if(fresh.uid!==owner.uid||isAdmissionFee(fresh)||fresh.month!==fee.month||amountDue(fresh)!==amountDue(fee)||record.amount>amountDue(fresh))throw new Error("পেমেন্ট তথ্য পরিবর্তিত হয়েছে। আবার ফরম খুলুন।");
  if(lockSnap.exists()){
   const lock=lockSnap.data();
   if(lock.uid!==owner.uid||lock.feeId!==fee.id||typeof lock.submissionId!=="string")throw new Error("পেমেন্ট রেকর্ড যাচাই করা যায়নি।");
   const previous=await tx.get(doc(db,"paymentSubmissions",lock.submissionId));
   if(!previous.exists()||previous.data().uid!==owner.uid||previous.data().feeId!==fee.id||!["approved","rejected"].includes(previous.data().status))throw new Error("এই বেতনের একটি পেমেন্ট ইতিমধ্যে যাচাইয়ের অপেক্ষায় আছে।");
  }
  if(currentUser!==owner||isAdmin)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
  tx.set(paymentRef,record);
  tx.set(lockRef,{uid:owner.uid,feeId:fee.id,submissionId:paymentRef.id,updatedAt:serverTimestamp()});
 });
}
function renderAdmissionFeeds(items){
 for(const id of ["homeAdmissionFeed","portalAdmissionFeed","profileAdmissionFeed"]){
  const el=$(id);if(!el)continue;
  el.classList.toggle("hidden",!items.length);
  el.innerHTML=items.length?`<div class="admission-feed-head"><h3>ভর্তি ফি ও পেমেন্ট</h3><p>আপনার ব্যক্তিগত ভর্তি তথ্য</p></div>`+items.map(({fee:f,admission:a,pending,rejected})=>{
   const due=amountDue(f),confirmed=!due;
   return `<article class="admission-payment-card" data-payment-state="${confirmed?"paid":pending?"pending":"due"}">
    <div><span class="admission-payment-tag">${confirmed?"ভর্তি নিশ্চিত":pending?"যাচাই চলছে":rejected?"পুনরায় জমা দিন":"বকেয়া"}</span><h4>${esc(a?.course||"ভর্তি ফি")}</h4><p>আবেদন নম্বর: ${esc(a?.applicationNo||"")}</p><small>${confirmed?"পেমেন্ট যাচাই হয়েছে। আপনার ভর্তি নিশ্চিত।":pending?"অ্যাডমিন টাকা গ্রহণ যাচাই করার পর ভর্তি নিশ্চিত হবে।":rejected?"পূর্বের পেমেন্ট অনুমোদিত হয়নি। তথ্য যাচাই করে আবার জমা দিন।":"ভর্তি নিশ্চিত করতে নির্ধারিত ফি পরিশোধ করুন।"}</small></div>
    <div class="admission-payment-amount"><strong>${money(confirmed?f.amount:due)}</strong><span>${confirmed?"পরিশোধিত অর্থ":"পরিশোধযোগ্য অর্থ"}</span>${!confirmed&&!pending?`<button type="button" class="btn small" ${id==="profileAdmissionFeed"?'data-act="pay-fee" data-fee-id':'data-pay'}="${esc(f.id)}">পরিশোধ করুন</button>`:""}</div></article>`;
  }).join(""):"";
  if(id!=="profileAdmissionFeed")el.querySelectorAll("[data-pay]").forEach(b=>b.onclick=()=>openStudentPayment(b.dataset.pay));
 }
}
function renderStudent([admissionSnap,feeSnap,paySnap]){
 const myAdmissions=admissionSnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
 const fees=feeSnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.month||"").localeCompare(a.month||""));
 const payments=paySnap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
 studentFeeState.clear();fees.filter(f=>!isAdmissionFee(f)||admissionFeature.enabled).forEach(f=>studentFeeState.set(f.id,{fee:f,pending:pendingFor(payments,f),legacyCycle:legacyPaymentCycle(payments,f.id)}));
 const admissionItems=fees.filter(f=>admissionFeature.enabled&&isAdmissionFee(f)).map(f=>({fee:f,admission:myAdmissions.find(a=>a.id===f.admissionId),pending:pendingFor(payments,f),rejected:payments.some(p=>p.feeId===f.id&&p.status==="rejected")}));
 admissionItems.sort((a,b)=>Number(!amountDue(a.fee))-Number(!amountDue(b.fee)));
 renderAdmissionFeeds(admissionItems);
 $("myAdmission").innerHTML=myAdmissions.length?myAdmissions.map(a=>{const linked=admissionItems.find(i=>i.admission?.id===a.id);const status=linked&&!amountDue(linked.fee)&&a.status==="approved"?"ভর্তি নিশ্চিত":linked?.pending?"পেমেন্ট যাচাই চলছে":statusBn(a.status);return `<div class="queue-item"><b>${esc(a.course||"ভর্তি আবেদন")}</b><br>আবেদন নম্বর: ${esc(a.applicationNo||a.id)}<br>শিক্ষাবর্ষ: ${esc(a.academicYear||"") }<br>অবস্থা: ${esc(status)}${acknowledgementAvailable(a)?`<div class="fcc-ack-history">${acknowledgementButton(a.id)}</div>`:""}</div>`;}).join(""):"এখনো কোনো ভর্তি আবেদন জমা দেওয়া হয়নি।";
 const due=fees.reduce((n,f)=>n+amountDue(f),0),paid=fees.reduce((n,f)=>n+Number(f.paidAmount||0),0);
 const monthly=fees.filter(f=>!isAdmissionFee(f));
 $("myFees").innerHTML=monthly.length?monthly.map(f=>{const d=amountDue(f),pending=pendingFor(payments,f),state=!d?"paid":pending?"pending":"due";return `<article class="monthly-fee-card" data-payment-state="${state}"><div><span class="admission-payment-tag">${!d?"পরিশোধিত":pending?"যাচাই চলছে":monthlyPaymentsReady()?"বকেয়া":monthlyPaymentGuard.loading?"লোড হচ্ছে…":"পেমেন্ট সাময়িক বন্ধ"}</span><h4>${esc(f.month)} মাসের বেতন</h4><p>নির্ধারিত ${money(f.amount)} · পরিশোধ ${money(f.paidAmount)}</p></div><div class="admission-payment-amount"><strong>${money(d||f.paidAmount)}</strong><span>${d?"বকেয়া":"পরিশোধিত"}</span>${d&&!pending&&monthlyPaymentsReady()?`<button type="button" class="btn small" data-pay="${esc(f.id)}">পরিশোধ করুন</button>`:""}</div></article>`;}).join(""):'<p class="payment-empty">এখনো কোনো মাসিক বেতন নির্ধারণ করা হয়নি।</p>';
 $("totalDue").textContent=money(due);$("totalPaid").textContent=money(paid);
 $("myFees").querySelectorAll("[data-pay]").forEach(b=>b.onclick=()=>openStudentPayment(b.dataset.pay));
 $("myPayments").innerHTML=payments.length?payments.map(p=>{const state=p.status==="approved"?"paid":p.status==="rejected"?"rejected":"pending",proof=p.receiptNo||p.trxId||(p.proofData?(p.method==="Office Cash"?"নগদ রসিদ":"স্ক্রিনশট"):p.method==="Office Cash"?(p.status==="pending"?"রসিদ প্রয়োজন":"অফিসে নগদ"):"");return `<article class="payment-history-card" data-payment-state="${state}"><div><div class="payment-history-title"><strong>${esc(p.month==="admission"?"ভর্তি ফি":p.month+" মাসের বেতন")}</strong><span class="admission-payment-tag">${esc(statusBn(p.status))}</span></div><p>${esc(payMethodLabel(p.method))} · ${p.createdAt?.toDate?.().toLocaleDateString("bn-BD")||""}</p>${proof?`<small>${p.receiptNo?"রসিদ: ":p.trxId?"TrxID: ":""}${esc(proof)}</small>`:""}</div><div class="fcc-history-receipt"><strong class="payment-history-amount">${money(p.amount)}</strong>${invoiceAvailable(p)?invoiceButton(p.id):""}</div></article>`;}).join(""):'<p class="payment-empty">কোনো পেমেন্ট আবেদন নেই।</p>';

}
// Only the latest authenticated owner's approved records can produce an invoice.
$("myPayments").addEventListener("click", event => {
 const button=event.target.closest("[data-invoice]");
 if(button&&currentUser&&!isAdmin)showPaymentInvoice(button.dataset.invoice);
});
async function showPaymentInvoice(paymentId){
 const owner=currentUser,admin=isAdmin;
 if(!owner||typeof paymentId!=="string"||!paymentId||paymentId.includes("/"))return;
 const validSession=()=>currentUser===owner&&auth.currentUser===owner&&isAdmin===admin;
 await openInvoice({validSession,notify:toast,load:async()=>{
  const paymentSnap=await getDocFromServer(doc(db,"paymentSubmissions",paymentId));
  const p=paymentSnap.exists()?paymentSnap.data():null;
  if(!validSession()||!invoiceAvailable(p)||(!admin&&p.uid!==owner.uid))return {receipt:null};
  const [receipts,student]=await Promise.all([
   getDocsFromServer(query(collection(db,"receipts"),where("uid","==",p.uid),where("paymentId","==",paymentId))),
   getDocFromServer(doc(db,"students",p.uid))
  ]);
  if(!validSession())return {receipt:null};
  return {receipt:confirmedReceipt(p,paymentId,receipts.docs.map(d=>d.data())),student:student.exists()?student.data():null};
 }});
}
function normalizePhone(v){return String(v||"").replace(/[০-৯]/g,d=>String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[\s()-]/g,"").replace(/^(?:\+?88)(?=01)/,"");}
function validProof(data){return typeof data==="string"&&data.length<=220000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data);}
function validCashReceiptProof(data){return validProof(data)&&data.length>=128&&data.startsWith("data:image/jpeg;base64,/9j/");}
async function openStudentPayment(feeId){
 const owner=currentUser,entry=studentFeeState.get(feeId);
 if(!owner||isAdmin||!entry||entry.pending||!amountDue(entry.fee)||(!isAdmissionFee(entry.fee)&&!monthlyPaymentsReady())){toast("এই মুহূর্তে নতুন পেমেন্ট জমা দেওয়া যাবে না।");return;}
 if(!isAdmissionFee(entry.fee)){
  try{await recheckLegacyMonthlyGuard(owner);}
  catch(err){toast(friendly(err));return;}
  const fresh=studentFeeState.get(feeId);
  if(currentUser!==owner||isAdmin||!fresh||fresh.pending||!amountDue(fresh.fee)||!monthlyPaymentsReady()){toast("মাসিক পেমেন্ট এই মুহূর্তে জমা দেওয়া যাবে না।");return;}
  showPaymentForm(feeId,fresh.fee);return;
 }
 showPaymentForm(feeId,entry.fee);
}
function showPaymentForm(feeId,fee){
 const owner=currentUser,due=amountDue(fee),admission=isAdmissionFee(fee),legacyCycle=studentFeeState.get(feeId)?.legacyCycle||"[]";
 const old=$("paymentFormBox");if(old)old.remove();
 const box=document.createElement("dialog");box.id="paymentFormBox";box.className="payment-dialog";
 box.setAttribute("aria-labelledby","paymentFormTitle");
 box.innerHTML=`<div class="payment-dialog-head"><div><p class="payment-kicker">FUSION CHEMISTRY CARE</p><h3 id="paymentFormTitle">${esc(feeLabel(fee))} পরিশোধ</h3></div><button type="button" class="payment-close" id="paymentClose" aria-label="বন্ধ করুন">×</button></div>
 <div class="payment-amount-summary"><div><span>পরিশোধযোগ্য অর্থ</span><strong>${money(due)}</strong></div><span class="admission-payment-tag">বকেয়া</span></div>
 <form id="payForm">
  <fieldset id="paymentMethod" class="payment-methods"><legend>পেমেন্টের মাধ্যম নির্বাচন করুন</legend>
   <label class="payment-method"><input name="method" type="radio" value="bKash" checked required><span class="payment-method-icon bkash" aria-hidden="true"><img src="payment-bkash.svg" alt="" width="54" height="28"></span><span><strong>bKash</strong><small>বিকাশ</small></span></label>
   <label class="payment-method"><input name="method" type="radio" value="Nagad" required><span class="payment-method-icon nagad" aria-hidden="true"><img src="payment-nagad.svg" alt="" width="54" height="28"></span><span><strong>Nagad</strong><small>নগদ</small></span></label>
   <label class="payment-method"><input name="method" type="radio" value="Office Cash" required><span class="payment-method-icon cash" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h1m10 0h1"/></svg></span><span><strong>Cash</strong><small>হাতে টাকা</small></span></label>
  </fieldset>
  <div class="payment-number-box" id="paymentDestination"><div><span id="paymentInstruction"></span><strong id="paymentDestinationNumber"></strong></div><button type="button" id="copyPaymentNumber" class="btn outline small">নম্বর কপি</button></div>
  <div id="digitalPaymentFields"><h4>পেমেন্টের প্রমাণ</h4><label>যে নম্বর থেকে টাকা পাঠিয়েছেন<input name="senderPhone" id="senderPhone" required inputmode="tel" maxlength="22" placeholder="01XXXXXXXXX" autocomplete="tel"></label><label>Transaction ID<input name="trxId" id="trxId" maxlength="80" placeholder="TrxID লিখুন"></label></div>
  <div class="payment-proof-fields">
   <label><span id="paymentProofLabel">অথবা পেমেন্টের স্ক্রিনশট / রসিদের ছবি</span><input type="file" name="proof" id="paymentProof" accept="image/jpeg,image/png,image/webp" aria-describedby="paymentProofHint cashProofStatus"></label>
   <small class="muted" id="paymentProofHint">Transaction ID অথবা স্ক্রিনশট অন্তত একটি দিন। সর্বোচ্চ 8 MB (JPG, PNG, WEBP)। শুধু লেনদেনের তথ্য দিন, PIN বা OTP কখনো দেবেন না।</small>
   <p id="cashProofStatus" class="cash-proof-status hidden" role="status" aria-live="polite"></p>
   <img id="paymentPreview" class="hidden payment-preview" alt="নির্বাচিত পেমেন্ট স্ক্রিনশট">
  </div>
  <label>টাকার পরিমাণ (৳)<input name="amount" type="number" min="1" max="${due}" value="${due}" step="${admission?"1":"0.01"}" ${admission?"readonly":""} required></label>
  <p class="muted payment-review-note" id="paymentReviewNote"></p>
  <button class="btn" type="submit">পেমেন্টের তথ্য জমা দিন</button>
 </form><p class="message" id="payMessage" role="status" aria-live="polite"></p>`;
 document.body.append(box);box.showModal();
 const form=$("payForm"),submit=form.querySelector('button[type="submit"]'),methodSelect=$("paymentMethod"),digitalFields=$("digitalPaymentFields"),senderInput=$("senderPhone"),trxInput=$("trxId"),proofInput=$("paymentProof"),preview=$("paymentPreview"),proofStatus=$("cashProofStatus");
 let previewUrl="",busy=false,cashReady=false,methodVersion=0,lastMethod=null;
 function cleanup(){if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl="";}
 function clearProof(){cleanup();proofInput.value="";preview.removeAttribute("src");preview.classList.add("hidden");}
 box.addEventListener("close",()=>{cleanup();box.remove();});
 box.addEventListener("cancel",event=>{if(busy)event.preventDefault();});
 $("paymentClose").onclick=()=>{if(!busy)box.close();};
 async function methodUI(){
  const selected=form.elements.method.value,isCash=selected==="Office Cash",version=++methodVersion;
  if(lastMethod!==null&&lastMethod!==selected){clearProof();message("payMessage","");}
  lastMethod=selected;cashReady=false;
  digitalFields.classList.toggle("hidden",isCash);senderInput.required=!isCash;senderInput.disabled=isCash;trxInput.disabled=isCash;
  $("paymentDestination").classList.toggle("hidden",isCash);
  $("paymentDestinationNumber").textContent=selected==="bKash"?PAYMENT.bkash:PAYMENT.nagad;
  $("copyPaymentNumber").textContent="নম্বর কপি";
  $("paymentInstruction").textContent=payMethodLabel(selected)+" · Personal Send Money";
  $("paymentProofLabel").textContent=isCash?"শিক্ষকের দেওয়া নগদ রসিদের ছবি / স্ক্যান (আবশ্যক)":"অথবা পেমেন্টের স্ক্রিনশট / রসিদের ছবি";
  $("paymentProofHint").textContent=isCash?"শিক্ষকের দেওয়া আসল রসিদের পরিষ্কার ছবি দিন। রসিদ নম্বর, তারিখ ও টাকার পরিমাণ যেন পড়া যায়। JPG, PNG বা WEBP, সর্বোচ্চ 8 MB।":"Transaction ID অথবা স্ক্রিনশট অন্তত একটি দিন। সর্বোচ্চ 8 MB (JPG, PNG, WEBP)। শুধু লেনদেনের তথ্য দিন, PIN বা OTP কখনো দেবেন না।";
  preview.alt=isCash?"শিক্ষকের দেওয়া নগদ রসিদের নির্বাচিত ছবি":"নির্বাচিত পেমেন্ট স্ক্রিনশট";
  proofInput.required=isCash;proofInput.disabled=isCash;
  proofStatus.classList.toggle("hidden",!isCash);
  submit.disabled=busy||isCash;
  $("paymentReviewNote").textContent=isCash?"নগদ রসিদ জমার সুবিধা যাচাই হচ্ছে।":"উপরের নম্বরে টাকা পাঠিয়ে প্রমাণ জমা দিন। এটি স্বয়ংক্রিয় পেমেন্ট নয়; শিক্ষক টাকা গ্রহণ যাচাই করার পরই নিশ্চিত হবে।";
  if(!isCash){proofStatus.textContent="";return;}
  proofStatus.textContent="নগদ রসিদ জমার সুবিধা যাচাই হচ্ছে…";
  try{
   // A missing document is readable only with the new rules. Never fall back to
   // a proofless cash request when the older rules still reject receipt uploads.
   await getDocFromServer(doc(db,"settings","cashReceiptProof"));
   if(!box.isConnected||version!==methodVersion||currentUser!==owner||isAdmin)return;
   cashReady=true;proofInput.disabled=false;submit.disabled=busy;
   $("paymentReviewNote").textContent="অফিসে নগদ টাকা দেওয়ার পর শিক্ষকের কাছ থেকে আসল রসিদ নিন। রসিদ আপলোড করলে শিক্ষক নগদ টাকা গ্রহণ ও রসিদ মিলিয়ে যাচাই করবেন; তার আগে পেমেন্ট বা ভর্তি নিশ্চিত হবে না।";
   proofStatus.classList.add("hidden");proofStatus.textContent="";
  }catch(err){
   if(!box.isConnected||version!==methodVersion||currentUser!==owner)return;
   proofStatus.textContent=err.code==="permission-denied"?"নগদ রসিদ জমা চালু করতে শিক্ষককে নতুন Firebase নিয়ম প্রকাশ করতে হবে। আগে টাকা দিয়ে থাকলে রসিদটি রাখুন; একই টাকা আবার দেবেন না।":"নগদ রসিদ জমার সুবিধা যাচাই করা যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।";
   $("paymentReviewNote").textContent="নগদ রসিদ জমা চালু না হওয়া পর্যন্ত আবেদন পাঠানো যাবে না। শিক্ষককে জানান।";
  }
 }
 methodSelect.onchange=methodUI;methodUI();
 $("copyPaymentNumber").onclick=async()=>{try{await navigator.clipboard.writeText($("paymentDestinationNumber").textContent);$("copyPaymentNumber").textContent="কপি হয়েছে";}catch{message("payMessage","নম্বরটি কপি করা যায়নি।",true);}};
 proofInput.onchange=()=>{
  cleanup();const file=proofInput.files?.[0];
  preview.classList.add("hidden");preview.removeAttribute("src");
  if(!file)return;
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||!file.size||file.size>8*1024*1024){proofInput.value="";message("payMessage","সঠিক ছবি দিন (সর্বোচ্চ 8 MB)।",true);return;}
  previewUrl=URL.createObjectURL(file);preview.src=previewUrl;preview.classList.remove("hidden");message("payMessage","");
 };
 form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const f=new FormData(form),amount=Number(f.get("amount")),method=f.get("method"),isCash=method==="Office Cash";
  const senderPhone=isCash?"":normalizePhone(f.get("senderPhone")),trxId=isCash?"":String(f.get("trxId")||"").trim(),file=proofInput.files?.[0];
  busy=true;submit.disabled=true;methodSelect.disabled=true;submit.textContent="জমা হচ্ছে…";$("paymentClose").disabled=true;
  try{
   if(currentUser!==owner||isAdmin)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
   const latest=studentFeeState.get(feeId);
   if(!latest||latest.pending||amountDue(latest.fee)!==due||(admission&&latest.fee.submissionId!==fee.submissionId)||(!admission&&(!monthlyPaymentsReady()||latest.legacyCycle!==legacyCycle)))throw new Error("পেমেন্ট তথ্য পরিবর্তিত হয়েছে। আবার ফরম খুলুন।");
   if(!Number.isFinite(amount)||amount<1||amount>due||(admission&&amount!==due))throw new Error("সঠিক টাকার পরিমাণ লিখুন।");
   if(isCash&&!cashReady)throw new Error("নগদ রসিদ জমার সুবিধা এখনো চালু হয়নি। শিক্ষককে জানান।");
   if(isCash&&!file)throw new Error("শিক্ষকের দেওয়া নগদ রসিদের ছবি আপলোড করুন।");
   if(!isCash&&!/^01[3-9]\d{8}$/.test(senderPhone))throw new Error("সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন।");
   if(!isCash&&!trxId&&!file)throw new Error("Transaction ID অথবা পেমেন্টের স্ক্রিনশট দিন।");
   if(trxId.length>80)throw new Error("সঠিক Transaction ID দিন।");
   let proofData="";
   if(file){if(!["image/jpeg","image/png","image/webp"].includes(file.type)||!file.size||file.size>8*1024*1024)throw new Error("সঠিক ছবি দিন (সর্বোচ্চ 8 MB)।");proofData=await compressImage(file,1280,220000);if(isCash?!validCashReceiptProof(proofData):!validProof(proofData))throw new Error(isCash?"রসিদের ছবিটি পড়া যায়নি।":"স্ক্রিনশটটি পড়া যায়নি।");}
   if(currentUser!==owner||isAdmin)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
   const record={uid:owner.uid,feeId,month:fee.month,amount,method,senderPhone,trxId,proofData,status:"pending",createdAt:serverTimestamp()};
   if(admission){if(!fee.submissionId)throw new Error("ভর্তি ফি তথ্য অসম্পূর্ণ। শিক্ষককে জানান।");await setDoc(doc(db,"paymentSubmissions",fee.submissionId),record);}else await submitMonthlyPayment(owner,fee,record,legacyCycle);
   if(currentUser===owner){toast(isCash?"নগদ রসিদ জমা হয়েছে। শিক্ষক টাকা ও রসিদ যাচাই করবেন।":"পেমেন্টের প্রমাণ জমা হয়েছে। যাচাইয়ের অপেক্ষায় আছে।");box.close();}
  }catch(err){if(box.isConnected)message("payMessage",friendly(err),true);}
  finally{busy=false;methodSelect.disabled=false;submit.disabled=form.elements.method.value==="Office Cash"&&!cashReady;submit.textContent="পেমেন্টের তথ্য জমা দিন";if(box.isConnected)$("paymentClose").disabled=false;}
 };
}

function watchAdmin(){
 const owner=currentUser,adminUids=new Set([owner.uid]);
 let latest=null,stopped=false;
 const show=()=>{
  if(stopped||currentUser!==owner||!isAdmin||!latest)return;
  const records=latest.map(s=>s.docs.map(d=>({...d.data(),id:d.id})));
  records[0]=records[0].filter(s=>!adminUids.has(s.uid||s.id)&&s.email!==ADMIN_EMAIL);
  adminUI.setRecordData(records);finishPortalLoading(owner);
 };
 // An inability to list optional admin-role records must not block the core dashboard.
 const stopRoles=onSnapshot(collection(db,"admins"),snap=>{
  if(stopped)return;adminUids.clear();adminUids.add(owner.uid);
  snap.docs.forEach(d=>{if(d.data().active===true)adminUids.add(d.id);});show();
 },err=>console.warn("Admin list unavailable",err.code||err.message));
 const stopCore=live(["students","admissions","paymentSubmissions","fees"].map(c=>collection(db,c)),snaps=>{latest=snaps;show();},
  err=>{if(!stopped&&currentUser===owner&&isAdmin){if(!$("portalLoading")?.classList.contains("hidden"))failPortalLoading(owner,err);else adminUI.error(friendly(err));}});
 return ()=>{stopped=true;stopRoles();stopCore();};
}
// Read only the student profile explicitly opened by the signed-in administrator.
async function readAdminStudentProfile(uid){
 adminOnly();const owner=currentUser;
 if(!uid||typeof uid!=="string")throw new Error("Invalid student");
 const snap=await getDoc(doc(db,"profiles",uid));
 if(currentUser!==owner||!isAdmin)throw Object.assign(new Error("Admin session ended"),{code:"permission-denied"});
 return snap.exists()?snap.data():null;
}
async function reviewAdmission(id,approve){
 if(approve&&admissionFeature.loading){toast("ভর্তি পেমেন্টের অবস্থা লোড হচ্ছে। একটু অপেক্ষা করুন।");return false;}
 if(approve&&admissionFeature.enabled){toast("ভর্তি অনুমোদনের জন্য আগে ফি নির্ধারণ করুন।");return false;}
 try{
  adminOnly();const reviewer=currentUser.uid;
  await runTransaction(db,async tx=>{
   const ref=doc(db,"admissions",id),snap=await tx.get(ref);
   if(approve&&admissionFeature.available){const flag=await tx.get(doc(db,"settings","admissionPayments"));if(flag.exists()&&flag.data().enabled===true)throw new Error("ভর্তি ফি নির্ধারণ করে পেমেন্ট যাচাই করুন।");}
   if(!snap.exists()||snap.data().status!=="pending")throw new Error("আবেদনটি আগেই যাচাই করা হয়েছে।");
   tx.update(ref,{status:approve?"approved":"rejected",reviewedAt:serverTimestamp(),reviewedBy:reviewer});
  });
  toast(approve?"ভর্তি আবেদন অনুমোদিত হয়েছে।":"ভর্তি আবেদন বাতিল হয়েছে।");return true;
 }catch(err){toast(friendly(err));return false;}
}
async function assignAdmissionFee(id,amount){
 try{
  adminOnly();const owner=currentUser,reviewer=owner.uid;
  if(!admissionFeature.enabled)throw new Error("ভর্তি পেমেন্ট ব্যবস্থা এখনো চালু করা হয়নি।");
  if(!Number.isSafeInteger(amount)||amount<1||amount>10000000)throw new Error("১ থেকে ১,০০,০০,০০০ টাকার মধ্যে পূর্ণ সংখ্যা দিন।");
  await runTransaction(db,async tx=>{
   const ref=doc(db,"admissions",id),feeRef=doc(db,"fees","admission_"+id),snap=await tx.get(ref),old=await tx.get(feeRef),feature=await tx.get(doc(db,"settings","admissionPayments"));
   if(!feature.exists()||feature.data().enabled!==true)throw new Error("ভর্তি পেমেন্ট ব্যবস্থা এখনো চালু করা হয়নি।");
   if(!snap.exists())throw new Error("ভর্তি আবেদন পাওয়া যায়নি।");
   const a=snap.data(),previous=old.exists()?old.data():null;
   if(!["pending","approved","awaiting_payment"].includes(a.status)||a.status==="approved"&&previous)throw new Error("এই ভর্তি আবেদনের ফি পরিবর্তন করা যাবে না।");
   if(previous){
    if(previous.uid!==a.uid||previous.admissionId!==id||previous.kind!=="admission"||Number(previous.paidAmount)>0)throw new Error("এই ভর্তি ফি পরিবর্তন করা যাবে না।");
    if(previous.submissionId){const payment=await tx.get(doc(db,"paymentSubmissions",previous.submissionId));if(payment.exists())throw new Error("পেমেন্ট যাচাই না হওয়া পর্যন্ত ফি পরিবর্তন করা যাবে না।");}
   }
   if(currentUser!==owner||!isAdmin)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
   const submissionId=previous?.submissionId||doc(collection(db,"paymentSubmissions")).id;
   tx.set(feeRef,{uid:a.uid,kind:"admission",admissionId:id,month:"admission",amount,paidAmount:0,submissionId,updatedAt:serverTimestamp(),createdBy:previous?.createdBy||reviewer});
   tx.update(ref,{status:"awaiting_payment",feeId:feeRef.id,reviewedAt:serverTimestamp(),reviewedBy:reviewer});
  });
  toast("ভর্তি ফি নির্ধারণ হয়েছে। শিক্ষার্থী এখন পেমেন্ট জমা দিতে পারবে।");return true;
 }catch(err){toast(friendly(err));return false;}
}
function table(headers,rows){return `<table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;}
async function reviewPayment(paymentId,approve){
 try{
  adminOnly();const owner=currentUser,reviewer=owner.uid;
  await runTransaction(db,async tx=>{
   const pRef=doc(db,"paymentSubmissions",paymentId),pSnap=await tx.get(pRef);
   if(!pSnap.exists()||pSnap.data().status!=="pending")throw new Error("এই পেমেন্টটি আগে থেকেই যাচাই করা হয়েছে।");
   const p=pSnap.data();
   if(approve&&p.method==="Office Cash"&&(!validCashReceiptProof(p.proofData)||p.senderPhone!==""||p.trxId!==""))throw new Error("শিক্ষকের দেওয়া নগদ রসিদের বৈধ ছবি ছাড়া পেমেন্ট অনুমোদন করা যাবে না। আবেদন বাতিল করে রসিদসহ পুনরায় জমা দিতে বলুন।");
   const rejectUnmatchedMonthly=reason=>{
    if(approve||p.month==="admission")throw new Error(reason);
    if(currentUser!==owner||!isAdmin)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
    tx.update(pRef,{status:"rejected",reviewedAt:serverTimestamp(),reviewedBy:reviewer});
   };
   if(typeof p.feeId!=="string"||!p.feeId||p.feeId.includes("/"))return rejectUnmatchedMonthly("সংশ্লিষ্ট ফি রেকর্ড পাওয়া যায়নি।");
   const fRef=doc(db,"fees",p.feeId),fSnap=await tx.get(fRef);
   if(!fSnap.exists())return rejectUnmatchedMonthly("সংশ্লিষ্ট ফি রেকর্ড পাওয়া যায়নি।");
   const f=fSnap.data(),isAdmission=isAdmissionFee(f);
   if(f.uid!==p.uid||f.month!==p.month)return rejectUnmatchedMonthly("পেমেন্ট ও শিক্ষার্থীর ফি রেকর্ড মিলছে না।");
   if(approve&&(!Number.isFinite(Number(p.amount))||!(Number(p.amount)>0)))throw new Error("পেমেন্টের পরিমাণ সঠিক নয়।");
   let admissionRef=null,canonical=false;
   if(isAdmission){
    admissionRef=doc(db,"admissions",f.admissionId);
    const admission=await tx.get(admissionRef);const a=admission.exists()?admission.data():null;
    canonical=f.submissionId===paymentId;
    if(approve&&(!canonical||!a||a.uid!==f.uid||a.feeId!==p.feeId||a.status!=="awaiting_payment"||amountDue(f)<1||Number(p.amount)!==amountDue(f)))throw new Error("ভর্তি ফি ও আবেদন মিলছে না।");
    if(approve&&(!["bKash","Nagad","Office Cash"].includes(p.method)||(p.method!=="Office Cash"&&(!/^01[3-9]\d{8}$/.test(p.senderPhone||"")||(!String(p.trxId||"").trim()&&!validProof(p.proofData))))))throw new Error("পেমেন্ট প্রমাণ অসম্পূর্ণ।");
   }
   if(currentUser!==owner||!isAdmin)throw new Error("লগইন সেশন পরিবর্তন হয়েছে।");
   const receiptRef=approve?doc(collection(db,"receipts")):null;
   const receiptNo=approve?`FCC-${Date.now().toString(36).toUpperCase()}-${receiptRef.id.slice(0,5).toUpperCase()}`:"";
   if(approve){
    const next=Math.round((Number(f.paidAmount||0)+Number(p.amount))*100)/100;
    if(next>Number(f.amount))throw new Error("মোট জমা নির্ধারিত ফি-র বেশি হয়ে যাবে।");
    tx.update(fRef,{paidAmount:next,updatedAt:serverTimestamp()});
    if(isAdmission)tx.update(admissionRef,{status:"approved",confirmedAt:serverTimestamp(),confirmedBy:reviewer,receiptNo});
    tx.set(receiptRef,{paymentId,receiptNo,uid:p.uid,feeId:p.feeId,month:p.month,amount:p.amount,method:p.method,trxId:p.trxId||"",senderPhone:p.senderPhone||"",approvedBy:reviewer,createdAt:serverTimestamp()});
   }else if(isAdmission&&canonical){
    tx.update(fRef,{submissionId:doc(collection(db,"paymentSubmissions")).id,updatedAt:serverTimestamp()});
   }
   tx.update(pRef,{status:approve?"approved":"rejected",reviewedAt:serverTimestamp(),reviewedBy:reviewer,...(approve?{receiptNo}:{})});
  });
  toast(approve?"পেমেন্ট অনুমোদিত; সংশ্লিষ্ট ভর্তি বা বেতন হিসাব আপডেট হয়েছে।":"পেমেন্ট আবেদন বাতিল হয়েছে।");return true;
 }catch(e){toast(friendly(e));return false;}
}
$("feeForm").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget,submit=form.querySelector('button[type="submit"]');
 if(submit.disabled)return;submit.disabled=true;
 try{
  adminOnly();const reviewer=currentUser.uid,f=new FormData(form);
  const uid=String(f.get("uid")||"").trim(),month=String(f.get("month")||""),amount=Number(f.get("amount"));
  if(!uid||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!Number.isFinite(amount)||amount<1)throw new Error("শিক্ষার্থী, মাস ও সঠিক বেতন নির্বাচন করুন।");
  const feeId=uid+"_"+month.replace("-",""),ref=doc(db,"fees",feeId),studentRef=doc(db,"students",uid);
  await runTransaction(db,async tx=>{
   const student=await tx.get(studentRef),old=await tx.get(ref);
   if(!student.exists())throw new Error("এই শিক্ষার্থী পাওয়া যায়নি।");
   const paid=old.exists()?Number(old.data().paidAmount||0):0;
   if(amount<paid)throw new Error("নির্ধারিত বেতন ইতিমধ্যে পরিশোধিত অর্থের চেয়ে কম হতে পারে না।");
   tx.set(ref,{uid,month,amount,paidAmount:paid,updatedAt:serverTimestamp(),createdBy:old.exists()?(old.data().createdBy||reviewer):reviewer});
  });
  toast("শিক্ষার্থীর বেতন নির্ধারণ হয়েছে।");
  form.elements.amount.value="";
 }catch(err){toast(friendly(err));}
 finally{submit.disabled=false;}
});
