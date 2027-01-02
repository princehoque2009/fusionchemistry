import { invoiceAvailable, invoiceButton } from "./invoice.js";
import { acknowledgementAvailable, acknowledgementButton } from "./admission-acknowledgement.js";
// The admin dashboard is a presentation layer. All writes remain in app.js and Firestore rules.
const escapeHtml = (v="") => String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const e=escapeHtml;
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const amount=v=>"৳"+num(v).toLocaleString("en-US",{maximumFractionDigits:2});
const statusLabel=s=>s==="approved"?"অনুমোদিত":s==="rejected"?"বাতিল":s==="pending"?"অপেক্ষমাণ":s==="awaiting_payment"?"ফি বাকি":s==="paid"?"পরিশোধিত":s==="due"?"বকেয়া":"অজানা";
const badge=s=>`<span class="adm-badge ${s==="awaiting_payment"?"due":["approved","rejected","pending","paid","due"].includes(s)?s:""}">${statusLabel(s)}</span>`;
const method=p=>p==="Office Cash"?"অফিসে নগদ":p==="bKash"?"বিকাশ":p==="Nagad"?"নগদ":p||"—";
const ms=v=>v?.toMillis?.()??(v?.seconds!=null?v.seconds*1000:typeof v==="string"?Date.parse(v)||0:0);
const date=v=>ms(v)?new Date(ms(v)).toLocaleString("bn-BD",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Dhaka"}):"—";
const recent=(a,b)=>ms(b.createdAt)-ms(a.createdAt);
const due=f=>Math.max(0,num(f.amount)-num(f.paidAmount));
const monthBD=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit"}).formatToParts(new Date()).filter(x=>x.type==="year"||x.type==="month").sort((a,b)=>a.type==="year"?-1:1).map(x=>x.value).join("-");
const matches=(term,values)=>String(term||"").trim().toLocaleLowerCase().split(/\s+/).filter(Boolean).every(q=>values.some(v=>String(v??"").toLocaleLowerCase().includes(q)));
const empty=(label="কোনো তথ্য পাওয়া যায়নি।")=>`<p class="adm-empty">${e(label)}</p>`;
const table=(headers,rows)=>rows.length?`<div class="adm-table-scroll" role="region" aria-label="তথ্যের তালিকা" tabindex="0"><table role="table"><thead role="rowgroup"><tr role="row">${headers.map(h=>`<th scope="col" role="columnheader">${e(h)}</th>`).join("")}</tr></thead><tbody role="rowgroup">${rows.map(r=>`<tr role="row">${r.map((c,i)=>`<td role="cell"${["অ্যাকশন","বিস্তারিত"].includes(headers[i])?' class="adm-cell-actions"':""}><span class="adm-cell-label" aria-hidden="true">${e(headers[i]||"")}</span><div class="adm-cell-value">${c}</div></td>`).join("")}</tr>`).join("")}</tbody></table></div>`:empty();
const shown=(n,total)=>`${n.toLocaleString("bn-BD")} / ${total.toLocaleString("bn-BD")}`;
const photoSrc=v=>typeof v==="string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)?v:typeof v==="string"&&/^https:\/\//i.test(v)?v:"";
const btn=(label,act,id,kind="ghost",extra="")=>`<button type="button" class="adm-btn ${kind}" data-admin-action="${act}" data-record="${e(id)}" ${extra}>${label}</button>`;
const facts=items=>`<dl>${items.map(([label,value])=>`<div><dt>${e(label)}</dt><dd>${e(value||"—")}</dd></div>`).join("")}</dl>`;

export function initAdminDashboard({root,onAdmission,onAdmissionFee,onEnableAdmissionFeature,onEnableMonthlyPaymentGuard,onPayment,onInvoice,onAcknowledgement,onProfile,onStudentProfile,onLoadOlderPhotos,onNotify}) {
  const $=id=>root.querySelector("#"+id);
  const todayMonth=monthBD();
  let data={students:[],admissions:[],payments:[],fees:[]},published=[],morePhotos=false,loadingPhotos=false,publishedLimit=40,ready=false,active="overview",loadingRecords=new Set(),authVersion=0,detailVersion=0,admissionFeature={available:false,enabled:false,loading:true},monthlyPaymentGuard={available:false,enabled:false,legacy:false,loading:true};
  const studentId=s=>s.uid||s.id;
  const studentFor=uid=>data.students.find(s=>studentId(s)===uid);
  const studentName=uid=>studentFor(uid)?.name||"নাম পাওয়া যায়নি";
  const studentSearch=uid=>{const s=studentFor(uid)||{};return [uid,s.name,s.email,s.phone];};
  const feeFor=uid=>data.fees.filter(f=>f.uid===uid);
  const statusMsg=(text="",error=false)=>{$("adminStatus").textContent=text;$("adminStatus").classList.toggle("error",error);};
  function tab(name,scroll=true){
    if(!["overview","admissions","students","fees","payments","content"].includes(name))return;
    const changed=active!==name;
    active=name;
    root.querySelectorAll("[data-admin-panel]").forEach(p=>p.classList.toggle("hidden",p.dataset.adminPanel!==name));
    root.querySelectorAll(".adm-nav [data-admin-tab]").forEach(b=>{if(b.dataset.adminTab===name)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
    if(changed||scroll)renderTab(name);
    const nav=root.querySelector(".adm-nav"), selected=nav?.querySelector('[aria-current="page"]');
    if(nav&&selected&&nav.scrollWidth>nav.clientWidth){
      const edge=nav.getBoundingClientRect(),item=selected.getBoundingClientRect();
      if(item.left<edge.left+8)nav.scrollLeft+=item.left-edge.left-8;
      else if(item.right>edge.right-8)nav.scrollLeft+=item.right-edge.right+8;
    }
    if(scroll)root.querySelector(`[data-admin-panel="${name}"]`).scrollIntoView({block:"start"});
  }
  const admissionFeeFor=a=>data.fees.find(f=>f.kind==="admission"&&f.admissionId===a.id);
  const feeTitle=f=>f.kind==="admission"?"ভর্তি ফি":f.month;
  const admissionFeePending=f=>f&&data.payments.some(p=>p.feeId===f.id&&p.id===f.submissionId&&p.status==="pending");
  const feeFormFor=a=>{
    if(!admissionFeature.enabled)return "";
    const f=admissionFeeFor(a);
    if(a.status==="rejected"||(a.status==="approved"&&f))return "";
    if(f&&admissionFeePending(f))return '<p class="adm-warning">পেমেন্ট যাচাই শেষ না হওয়া পর্যন্ত ভর্তি ফি পরিবর্তন করা যাবে না।</p>';
    const instruction=f?"ভর্তি ফি পরিবর্তন করুন":"শিক্ষার্থীর ভর্তি নিশ্চিত করতে নির্ধারিত ফি লিখুন";
    return `<form class="adm-admission-fee-form" data-admission-fee-form data-record="${e(a.id)}"><h4>ভর্তি ফি</h4><p class="adm-muted">${instruction}। পেমেন্ট যাচাইয়ের পর ভর্তি নিশ্চিত হবে।</p><label>নির্ধারিত ভর্তি ফি (৳)<input name="amount" type="number" min="1" max="10000000" step="1" required inputmode="numeric" value="${f?e(f.amount):""}" placeholder="যেমন: 1500"></label><button class="adm-btn primary" type="submit">${f?"ফি আপডেট করুন":"ফি নির্ধারণ ও পেমেন্ট অনুরোধ"}</button></form>`;
  };
  const admissionButtons=a=>!admissionFeature.enabled?actButtons("admission",a):a.status==="pending"?`<div class="adm-actions">${btn("ভর্তি ফি নির্ধারণ","admission-detail",a.id,"primary")}${btn("বাতিল","admission-reject",a.id,"danger")}</div>`:a.status==="awaiting_payment"?btn("ফি দেখুন","admission-detail",a.id):a.status==="approved"&&!admissionFeeFor(a)?btn("ভর্তি ফি নির্ধারণ","admission-detail",a.id):"";
  const actButtons=(type,record)=>record.status==="pending"?`<div class="adm-actions">${btn("অনুমোদন",type+"-approve",record.id,"primary",loadingRecords.has(type+record.id)||(type==="payment"&&missingCashReceipt(record))?"disabled":"")}${btn("বাতিল",type+"-reject",record.id,"danger",loadingRecords.has(type+record.id)?"disabled":"")}</div>`:"—";
  function renderOverview(){
    const pendingAds=data.admissions.filter(a=>a.status==="pending");
    const awaitingAds=data.admissions.filter(a=>a.status==="awaiting_payment"),awaitingTotal=awaitingAds.reduce((n,a)=>n+due(admissionFeeFor(a)||{}),0);
    const pendingPays=data.payments.filter(p=>p.status==="pending");
    const fees=data.fees.filter(f=>f.month===todayMonth),assigned=fees.reduce((s,f)=>s+num(f.amount),0),paid=fees.reduce((s,f)=>s+num(f.paidAmount),0),outstanding=fees.reduce((s,f)=>s+due(f),0),percent=assigned?Math.min(100,Math.round(paid/assigned*100)):0;
    $("adminAdmissionBadge").textContent=pendingAds.length;$("adminPaymentBadge").textContent=pendingPays.length;
    $("adminMetrics").innerHTML=[
      ["মোট নিবন্ধিত শিক্ষার্থী",data.students.length,"শিক্ষার্থী তালিকা","students",""],
      ["ভর্তি অপেক্ষমাণ",pendingAds.length,`মোট ${data.admissions.length} আবেদন`,"admissions","amber"],
      ["পেমেন্ট অপেক্ষমাণ",pendingPays.length,amount(pendingPays.reduce((s,p)=>s+num(p.amount),0))+" যাচাই বাকি","payments","amber"],
      ["এই মাসে বেতন সংগ্রহ",amount(paid),amount(outstanding)+" বকেয়া","fees","green"]
    ].map(([label,value,note,to,accent])=>`<button type="button" class="adm-metric" data-admin-tab="${to}" data-accent="${accent}"><span>${label}</span><strong>${e(value)}</strong><small>${e(note)}</small></button>`).join("");
    $("adminTasks").innerHTML=`<div class="adm-list-pair"><div><strong>ভর্তি আবেদন</strong><p class="adm-muted">${pendingAds.length}টি নতুন আবেদন</p></div><button class="adm-btn ghost" type="button" data-admin-action="pending-admissions">যাচাই করুন</button></div>${admissionFeature.enabled?`<div class="adm-list-pair"><div><strong>ভর্তি ফি বাকি</strong><p class="adm-muted">${awaitingAds.length}টি ভর্তি · ${amount(awaitingTotal)}</p></div><button class="adm-btn ghost" type="button" data-admin-action="awaiting-admissions">দেখুন</button></div>`:""}<div class="adm-list-pair"><div><strong>পেমেন্ট যাচাই</strong><p class="adm-muted">${pendingPays.length}টি আবেদন · ${amount(pendingPays.reduce((s,p)=>s+num(p.amount),0))}</p></div><button class="adm-btn ghost" type="button" data-admin-action="pending-payments">যাচাই করুন</button></div><div class="adm-list-pair"><div><strong>নতুন নোটিশ / ক্লাস</strong><p class="adm-muted">ওয়েবসাইটে ঘোষণা প্রকাশ</p></div><button class="adm-btn ghost" type="button" data-admin-tab="content">প্রকাশ করুন</button></div>`;
    $("adminMonthLabel").textContent=todayMonth+" · নির্ধারিত বেতনের ভিত্তিতে";
    $("adminMonthSummary").innerHTML=`<div class="adm-list-pair"><span>মোট নির্ধারিত</span><strong>${amount(assigned)}</strong></div><div class="adm-list-pair"><span>পরিশোধিত</span><strong>${amount(paid)}</strong></div><div class="adm-list-pair"><span>বকেয়া</span><strong>${amount(outstanding)}</strong></div><div class="adm-progress" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${percent}%"></i></div><p class="adm-muted">${percent}% সংগ্রহ হয়েছে · ${fees.length}টি বেতন রেকর্ড</p>`;
    const updates=[...data.admissions.map(a=>({type:"admission",...a})),...data.payments.map(p=>({type:"payment",...p}))].sort(recent).slice(0,6);
    $("adminActivityList").innerHTML=updates.length?updates.map(x=>`<div class="adm-list-pair"><div><strong>${e(x.type==="admission"?(x.fullName||studentName(x.uid)):studentName(x.uid))}</strong><p class="adm-muted">${x.type==="admission"?"ভর্তি আবেদন":amount(x.amount)+" পেমেন্ট"} · ${date(x.createdAt)}</p></div><div class="adm-actions">${badge(x.status)}${btn("বিস্তারিত",x.type+"-detail",x.id)}</div></div>`).join(""):empty("এখনো কোনো কার্যক্রম নেই।");
  }
  function renderAdmissionFeature(){
    const el=$("admissionFeatureStatus");
    el.innerHTML=admissionFeature.enabled?'<strong>ভর্তি ফি ও পেমেন্ট চালু আছে</strong><p class="adm-muted">ব্যক্তিগত ফি নির্ধারণ ও পেমেন্ট যাচাই করার পর ভর্তি নিশ্চিত করুন।</p>':admissionFeature.loading?'<p class="adm-muted">ভর্তি পেমেন্ট সুবিধার অবস্থা লোড হচ্ছে…</p>':admissionFeature.available?'<strong>নতুন ভর্তি ফি ব্যবস্থা প্রস্তুত</strong><p class="adm-muted">নতুন Firebase নিয়ম সক্রিয় আছে। চালু করলে শিক্ষার্থীদের ব্যক্তিগত ভর্তি ফি নির্ধারণ করতে পারবেন।</p><button type="button" class="adm-btn primary" data-admin-action="enable-admission-feature">ভর্তি পেমেন্ট চালু করুন</button>':'<strong>ভর্তি ফি ব্যবস্থা এখনো বন্ধ</strong><p class="adm-muted">নতুন Firebase Firestore Rules প্রকাশ করতে হবে। প্রকাশের পর এই পৃষ্ঠা রিলোড করে ভর্তি পেমেন্ট চালু করুন। ততক্ষণ আগের ভর্তি ব্যবস্থা চলবে।</p>';
  }
  function setAdmissionFeature(next){admissionFeature=next;renderAdmissionFeature();if(ready){if(active==="admissions")renderAdmissions();renderOverview();}}
  function renderAdmissions(){
    const term=$("adminAdmissionSearch").value,filter=$("adminAdmissionFilter").value;
    const list=data.admissions.filter(a=>(filter==="all"||a.status===filter)&&matches(term,[a.fullName,a.phone,a.applicationNo,a.uid,a.course,a.academicYear])).sort(recent);
    $("adminAdmissionCount").textContent=shown(list.length,data.admissions.length);
    $("admissionQueue").innerHTML=table(["শিক্ষার্থী","কোর্স / শিক্ষাবর্ষ","আবেদন নম্বর","তারিখ","অবস্থা","অ্যাকশন"],list.map(a=>{
      const photo=photoSrc(a.photoData||a.photoUrl);
      return [`<div class="adm-actions">${photo?`<img class="adm-photo" src="${e(photo)}" data-view alt="শিক্ষার্থীর ছবি">`:""}<div><strong>${e(a.fullName||studentName(a.uid))}</strong><small>${e(a.phone||"—")}</small></div></div>`,`<strong>${e(a.course||"—")}</strong><small>${e(a.academicYear||"—")}</small>`,e(a.applicationNo||a.id),e(date(a.createdAt)),`${badge(a.status)}${admissionFeeFor(a)?`<small>ভর্তি ফি: ${amount(admissionFeeFor(a).amount)}</small>`:""}`,`<div class="adm-actions">${a.status==="pending"&&admissionFeature.enabled?"":btn("বিস্তারিত","admission-detail",a.id)}${admissionButtons(a)}${acknowledgementAvailable(a)?acknowledgementButton(a.id,true):""}</div>`];
    }));
  }
  function renderStudents(){
    const term=$("adminStudentSearch").value;
    const list=data.students.filter(s=>matches(term,[s.name,s.email,s.phone,studentId(s)])).sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"bn"));
    $("adminStudentCount").textContent=shown(list.length,data.students.length);
    $("studentList").innerHTML=table(["শিক্ষার্থী","মোবাইল","ভর্তি আবেদন","মোট বকেয়া","অ্যাকশন"],list.map(s=>{
      const uid=studentId(s),fees=feeFor(uid),ads=data.admissions.filter(a=>a.uid===uid),outstanding=fees.reduce((n,f)=>n+due(f),0);
      return [`<strong>${e(s.name||"নাম নেই")}</strong><small>${e(s.email||"—")}</small>`,e(s.phone||"—"),`${ads.length}টি`,amount(outstanding),`<div class="adm-actions">${btn("বিস্তারিত","student-detail",uid)}${btn("বেতন নির্ধারণ","fee-student",uid,"primary")}</div>`];
    }));
  }
  function renderFeeStudentOptions(){
    const select=$("adminFeeStudent"),old=select.value;
    select.replaceChildren(new Option("শিক্ষার্থী নির্বাচন করুন",""));
    [...data.students].sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""),"bn")).forEach(s=>select.add(new Option([s.name||"নাম নেই",s.email||s.phone||studentId(s)].join(" · "),studentId(s))));
    if([...select.options].some(o=>o.value===old))select.value=old;
  }
  function renderFees(){
    const term=$("adminFeeSearch").value,month=$("adminFeeFilterMonth").value,status=$("adminFeeFilterStatus").value;
    const list=data.fees.filter(f=>f.kind!=="admission"&&(!month||f.month===month)&&(status==="all"||(status==="due"?due(f)>0:due(f)===0))&&matches(term,studentSearch(f.uid))).sort((a,b)=>String(b.month||"").localeCompare(String(a.month||""))||studentName(a.uid).localeCompare(studentName(b.uid),"bn"));
    $("adminFeeCount").textContent=shown(list.length,data.fees.filter(f=>f.kind!=="admission").length);
    $("adminFeeTotals").innerHTML=`<span>নির্ধারিত: <strong>${amount(list.reduce((s,f)=>s+num(f.amount),0))}</strong></span><span>পরিশোধিত: <strong>${amount(list.reduce((s,f)=>s+num(f.paidAmount),0))}</strong></span><span>বকেয়া: <strong>${amount(list.reduce((s,f)=>s+due(f),0))}</strong></span>`;
    $("adminFeeTable").innerHTML=table(["শিক্ষার্থী","মাস","নির্ধারিত","পরিশোধিত","বকেয়া","অবস্থা","অ্যাকশন"],list.map(f=>[`<strong>${e(studentName(f.uid))}</strong><small>${e(studentFor(f.uid)?.email||f.uid)}</small>`,e(f.month),amount(f.amount),amount(f.paidAmount),amount(due(f)),badge(due(f)>0?"due":"paid"),btn("সম্পাদনা","fee-record",f.id)]));
    updateFeeHint(false);
  }
  const trxKey=p=>String(p.trxId||"").trim().toUpperCase();
  const repeat=p=>p.method!=="Office Cash"&&trxKey(p)&&data.payments.some(o=>o.id!==p.id&&o.status!=="rejected"&&trxKey(o)===trxKey(p));
  const paymentProof=p=>typeof p.proofData==="string"&&p.proofData.length<=220000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.proofData)?p.proofData:"";
  const cashReceiptProof=p=>{const src=paymentProof(p);return src.length>=128&&src.startsWith("data:image/jpeg;base64,/9j/")&&p.senderPhone===""&&p.trxId===""?src:"";};
  const missingCashReceipt=p=>p.method==="Office Cash"&&!cashReceiptProof(p);
  const visiblePaymentProof=p=>p.method==="Office Cash"?cashReceiptProof(p):paymentProof(p);
  const paymentTitle=p=>p.month==="admission"?"ভর্তি ফি":p.month;
  function renderMonthlyPaymentGuard(){
    let el=$("monthlyPaymentGuardStatus");
    if(!el){el=document.createElement("div");el.id="monthlyPaymentGuardStatus";el.className="adm-admission-feature";el.setAttribute("role","status");el.setAttribute("aria-live","polite");$("paymentQueue").before(el);}
    const outstanding=data.payments.filter(p=>p.status==="pending"&&p.month!=="admission").length;
    el.innerHTML=monthlyPaymentGuard.enabled?'<strong>মাসিক পেমেন্ট নিরাপত্তা সক্রিয়</strong><p class="adm-muted">একই মাসের বেতনে একসঙ্গে একটির বেশি পেমেন্ট যাচাইয়ের জন্য জমা দেওয়া যাবে না।</p>':monthlyPaymentGuard.loading?'<p class="adm-muted">মাসিক পেমেন্ট নিরাপত্তা লোড হচ্ছে…</p>':monthlyPaymentGuard.available?`<strong>মাসিক পেমেন্টের নতুন নিরাপত্তা চালু করুন</strong><p class="adm-muted">${outstanding?e(outstanding)+"টি আগের মাসিক পেমেন্ট যাচাই বাকি। আগে সেগুলো যাচাই করুন।":"আগের মাসিক আবেদন যাচাই করা হয়ে গেলে চালু করুন। ততক্ষণ নতুন মাসিক আবেদন বন্ধ থাকবে।"}</p><button type="button" class="adm-btn primary" data-admin-action="enable-monthly-payment-guard" ${!ready||outstanding?"disabled":""}>মাসিক পেমেন্ট নিরাপত্তা চালু করুন</button>`:monthlyPaymentGuard.legacy?'<strong>মাসিক পেমেন্টের পুরোনো নিয়ম চলছে</strong><p class="adm-muted">নতুন নিরাপত্তা পেতে Firebase Firestore Rules প্রকাশ করে পৃষ্ঠা রিলোড করুন।</p>':'<p class="adm-muted">মাসিক পেমেন্ট নিরাপত্তা লোড করা যায়নি। সংযোগ যাচাই করে পৃষ্ঠা রিলোড করুন।</p>';
  }
  function setMonthlyPaymentGuard(next){monthlyPaymentGuard=next;renderMonthlyPaymentGuard();}
  function renderPayments(){
    renderMonthlyPaymentGuard();
    const term=$("adminPaymentSearch").value,status=$("adminPaymentFilter").value,channel=$("adminPaymentMethod").value;
    const list=data.payments.filter(p=>(status==="all"||p.status===status)&&(channel==="all"||p.method===channel)&&matches(term,[...studentSearch(p.uid),p.senderPhone,p.trxId,p.receiptNo,p.month])).sort(recent);
    $("adminPaymentCount").textContent=shown(list.length,data.payments.length);
    $("paymentQueue").innerHTML=table(["শিক্ষার্থী","মাস / পরিমাণ","মাধ্যম / লেনদেন","তারিখ","অবস্থা","অ্যাকশন"],list.map(p=>[`<strong>${e(studentName(p.uid))}</strong><small>${e(studentFor(p.uid)?.email||p.uid)}</small>`,`<strong>${amount(p.amount)}</strong><small>${e(paymentTitle(p))}</small>`,`<strong>${e(method(p.method))}</strong><small>${p.method==="Office Cash"?"অফিসে সরাসরি নগদ":`TrxID: ${e(p.trxId||"—")} · ${e(p.senderPhone||"—")}`}</small>${visiblePaymentProof(p)?(p.method==="Office Cash"?'<small>নগদ রসিদ যুক্ত আছে</small>':'<small>স্ক্রিনশট যুক্ত আছে</small>'):p.status==="pending"&&missingCashReceipt(p)?'<span class="adm-badge pending">রসিদ প্রয়োজন</span>':""}${repeat(p)?'<span class="adm-badge pending fcc-duplicate-warning"><svg class="fcc-decor-icon" aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg> একই TrxID আবার জমা</span>':""}${p.receiptNo?`<small>রসিদ: ${e(p.receiptNo)}</small>`:""}`,e(date(p.createdAt)),badge(p.status),`<div class="adm-actions">${btn(p.status==="pending"?"প্রমাণ দেখুন ও যাচাই করুন":"বিস্তারিত","payment-detail",p.id,p.status==="pending"?"primary":"ghost")}${invoiceAvailable(p)?invoiceButton(p.id,true):""}</div>`]));
  }
  function renderPublished(){
    const categories=[["notices","নোটিশ"],["news","খবর"],["galleryPhotos","ছবি"],["galleryVideos","ভিডিও"],["liveClasses","লাইভ ক্লাস"]];
    $("adminContentCounts").innerHTML=categories.map(([key,label],i)=>`<div><strong>${published[i]?.length||0}</strong>${label}</div>`).join("");
    const all=categories.flatMap(([key,label],i)=>(published[i]||[]).map(x=>({...x,category:key,label}))).sort(recent);
    const list=all.slice(0,publishedLimit);
    $("adminPublishedList").innerHTML=list.length?list.map(x=>`<div class="adm-list-pair"><div><strong>${e(x.title||"শিরোনাম নেই")}</strong><p class="adm-muted">${e(x.label)} · ${date(x.createdAt)}</p></div><div class="adm-actions"><button type="button" class="adm-btn ghost" data-edit="${e(x.category)}/${e(x.id)}">সম্পাদনা</button><button type="button" class="adm-btn danger" data-del="${e(x.category)}/${e(x.id)}">মুছুন</button></div></div>`).join(""):empty("এখনো কোনো কনটেন্ট প্রকাশিত হয়নি।");
    if(all.length>list.length) $("adminPublishedList").insertAdjacentHTML("beforeend",'<button type="button" class="adm-btn ghost fcc-more-content" data-admin-action="more-published">আরও কনটেন্ট দেখুন</button>');
    if(morePhotos) $("adminPublishedList").insertAdjacentHTML("beforeend",'<button type="button" class="adm-btn ghost fcc-more-content" data-admin-action="older-photos"'+(loadingPhotos?' disabled>ছবি লোড হচ্ছে…':'>পুরোনো ছবি দেখুন')+'</button>');
  }
  function renderTab(name){
    if(name==="overview")renderOverview();
    else if(name==="admissions")renderAdmissions();
    else if(name==="students")renderStudents();
    else if(name==="fees"){renderFeeStudentOptions();renderFees();}
    else if(name==="payments")renderPayments();
    else if(name==="content")renderPublished();
  }
  // Update the visible view and overview counts only; hidden tables materialize on demand.
  // Clearing the dashboard still wipes every tab so old student records never remain in the DOM.
  function renderAll(){renderOverview();renderAdmissions();renderStudents();renderFeeStudentOptions();renderFees();renderPayments();renderPublished();}
  function setRecordData(snapshots){
    data={students:snapshots[0],admissions:snapshots[1],payments:snapshots[2],fees:snapshots[3]};ready=true;statusMsg();
    renderOverview();if(active!=="overview"&&active!=="content")renderTab(active);
  }
  function setPublished(items,more=false,loading=false){published=items;morePhotos=more;loadingPhotos=loading;if(active==="content")renderPublished();}
  function showDetail(title,subtitle,html){
    detailVersion++;
    $("adminDetailTitle").textContent=title;$("adminDetailSubtitle").textContent=subtitle;$("adminDetailBody").innerHTML=html;
    if(!$("adminDetailDialog").open)$("adminDetailDialog").showModal();
    $("adminDetailDialog").scrollTop=0;
    return detailVersion;
  }
  async function loadStudentProfile(id,version){
    const panel=$("adminStudentProfileDetails"),token=authVersion;
    if(!panel||detailVersion!==version)return;
    panel.innerHTML='<p class="adm-muted" role="status">শিক্ষার্থীর সংরক্ষিত প্রোফাইল লোড হচ্ছে…</p>';
    try{
      const profile=await onStudentProfile(id);
      if(authVersion!==token||detailVersion!==version||!$("adminDetailDialog").open)return;
      const current=$("adminStudentProfileDetails"),registration=studentFor(id)||{};
      if(!current)return;
      if(!profile){
        current.innerHTML='<div class="adm-profile-empty"><strong>আলাদা প্রোফাইল এখনো সংরক্ষিত হয়নি।</strong><p class="adm-muted">নিবন্ধনের তথ্য ও ভর্তি আবেদন নিচে দেখুন।</p></div>';
        return;
      }
      // Only the student-uploaded JPEG stored by the profile uploader is shown as the PFP.
      const photo=typeof profile.photo==="string"&&profile.photo.length<=100000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(profile.photo)?profile.photo:"";
      const initial=Array.from(String(profile.name||registration.name||"শিক্ষার্থী"))[0]||"শ";
      const picture=photo?`<img class="adm-student-pfp" src="${e(photo)}" alt="${e(profile.name||registration.name||"শিক্ষার্থী")} এর প্রোফাইল ছবি">`:`<div class="adm-student-pfp adm-pfp-initial" aria-hidden="true">${e(initial)}</div>`;
      const groups=[
        ["ব্যক্তিগত ও যোগাযোগের তথ্য", [["পূর্ণ নাম",profile.name||registration.name],["মোবাইল",profile.phone||registration.phone],["জন্মতারিখ",profile.dob],["রক্তের গ্রুপ",profile.blood],["অভিভাবকের মোবাইল",profile.guardianPhone],["ঠিকানা",profile.address]]],
        ["শিক্ষাগত তথ্য", [["স্কুল",profile.school],["কলেজ",profile.college],["বর্তমান শ্রেণি",profile.className],["বিভাগ",profile.group],["শিক্ষা বোর্ড",profile.board],["পরীক্ষার সাল",profile.examYear]]],
        ["আমার সম্পর্কে", [["আমার লক্ষ্য",profile.goal],["বায়ো",profile.bio]]]
      ];
      const known=["name","phone","dob","blood","guardianPhone","address","school","college","className","group","board","examYear","goal","bio"];
      const complete=Math.round((known.filter(k=>String(profile[k]||"").trim()).length+(photo?1:0))/(known.length+1)*100);
      current.innerHTML=`<div class="adm-student-profile-head"><div class="adm-pfp-wrap">${picture}${photo?`<button type="button" class="adm-btn ghost adm-pfp-zoom" data-admin-action="zoom-pfp" data-record="${e(id)}" aria-expanded="false">বড় করে দেখুন</button>`:'<small class="adm-muted">প্রোফাইল ছবি নেই</small>'}</div><div class="adm-student-profile-meta"><span class="adm-badge approved">সংরক্ষিত প্রোফাইল</span><h3>${e(profile.name||registration.name||"শিক্ষার্থী")}</h3><p class="adm-muted">${e([profile.className,profile.college||profile.school].filter(Boolean).join(" · ")||"শিক্ষার্থী")}</p><p class="adm-muted">শেষ পরিবর্তন: ${e(date(profile.updatedAt))}</p><div class="adm-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${complete}"><i style="width:${complete}%"></i></div><p class="adm-muted">প্রোফাইল ${complete}% সম্পূর্ণ</p></div></div>${groups.map(([heading,items])=>`<section class="adm-student-profile-section"><h4>${e(heading)}</h4>${facts(items)}</section>`).join("")}`;
    }catch(err){
      if(authVersion!==token||detailVersion!==version||!$("adminDetailDialog").open)return;
      const current=$("adminStudentProfileDetails");if(!current)return;
      const msg=err?.code==="permission-denied"?"প্রোফাইল পড়ার অনুমতি পাওয়া যায়নি। Firebase-এ বর্তমান প্রোফাইল নিয়ম প্রকাশ করা আছে কি না যাচাই করুন।":"এই মুহূর্তে প্রোফাইল লোড করা যায়নি।";
      current.innerHTML=`<div class="adm-profile-empty" role="status"><strong>${e(msg)}</strong><div class="adm-actions">${btn("আবার চেষ্টা করুন","retry-profile",id)}</div></div>`;
    }
  }
  function detail(type,id){
    if(type==="admission"){
      const a=data.admissions.find(x=>x.id===id);if(!a)return;
      const photo=photoSrc(a.photoData||a.photoUrl),f=admissionFeeFor(a);
      showDetail(a.fullName||"ভর্তি আবেদন",a.applicationNo||a.id,`${photo?`<img class="adm-photo" src="${e(photo)}" alt="আবেদনকারীর ছবি">`:""}${facts([["অবস্থা",a.status==="approved"&&f?"ভর্তি নিশ্চিত":statusLabel(a.status)],["ভর্তি ফি",f?amount(f.amount):"নির্ধারিত নয়"],["বকেয়া",f?amount(due(f)):""],["রসিদ নম্বর",a.receiptNo],["কোর্স",a.course],["শিক্ষাবর্ষ",a.academicYear],["মোবাইল",a.phone],["জন্মতারিখ",a.dateOfBirth||a.dob],["পিতার নাম",a.fatherName],["মাতার নাম",a.motherName],["অভিভাবক",a.guardian||a.guardianName],["অভিভাবকের মোবাইল",a.guardianPhone],["প্রতিষ্ঠান",a.institution],["বর্তমান শ্রেণি",a.currentClass||a.className],["পূর্ববর্তী পরীক্ষা",a.previousExam],["ফলাফল",a.previousResult],["ঠিকানা",a.address],["আবেদনের তারিখ",date(a.createdAt)],["Student UID",a.uid]])}${acknowledgementAvailable(a)?`<div class="adm-actions">${acknowledgementButton(a.id,true)}</div>`:""}${feeFormFor(a)}${admissionFeature.enabled?(a.status==="pending"?btn("আবেদন বাতিল","admission-reject",a.id,"danger"):""):actButtons("admission",a)}${studentFor(a.uid)?`<div class="adm-actions">${btn("শিক্ষার্থীর প্রোফাইল","student-detail",a.uid)}</div>`:""}`);
    }else if(type==="payment"){
      const p=data.payments.find(x=>x.id===id);if(!p)return;
      showDetail(studentName(p.uid),amount(p.amount)+" · "+method(p.method),`${facts([["অবস্থা",statusLabel(p.status)],["ফি",paymentTitle(p)],["মাধ্যম",method(p.method)],["পরিমাণ",amount(p.amount)],["প্রেরক",p.senderPhone],["Transaction ID",p.trxId],["রসিদ নম্বর",p.receiptNo],["আবেদন সময়",date(p.createdAt)],["যাচাই সময়",date(p.reviewedAt)],["Student UID",p.uid],["Fee ID",p.feeId]])}${visiblePaymentProof(p)?`<section class="adm-payment-proof"><h4>${p.method==="Office Cash"?"শিক্ষকের দেওয়া নগদ রসিদ":"পেমেন্ট প্রমাণ"}</h4>${p.method==="Office Cash"?'<p class="adm-muted">আসল রসিদের নম্বর, তারিখ, পরিমাণ ও শিক্ষার্থীর তথ্য মিলিয়ে টাকা গ্রহণ নিশ্চিত করুন।</p>':""}<img src="${e(visiblePaymentProof(p))}" alt="${p.method==="Office Cash"?"শিক্ষার্থীর জমা দেওয়া নগদ রসিদের ছবি":"শিক্ষার্থীর জমা দেওয়া পেমেন্ট স্ক্রিনশট"}"></section>`:p.status==="pending"&&missingCashReceipt(p)?'<p class="adm-warning">নগদ রসিদের বৈধ ছবি নেই; অনুমোদন করা যাবে না। আবেদন বাতিল করে শিক্ষার্থীকে আসল রসিদ আপলোড করে আবার জমা দিতে বলুন।</p>':""}${repeat(p)?'<p class="adm-warning">একই TrxID একাধিকবার জমা হয়েছে। যাচাই করুন।</p>':""}${actButtons("payment",p)}${invoiceAvailable(p)?`<div class="adm-actions">${invoiceButton(p.id,true)}</div>`:""}${studentFor(p.uid)?`<div class="adm-actions">${btn("শিক্ষার্থীর প্রোফাইল","student-detail",p.uid)}</div>`:""}`);
    }else{
      const s=studentFor(id);if(!s)return;const fees=feeFor(id),ads=data.admissions.filter(x=>x.uid===id),payments=data.payments.filter(x=>x.uid===id);
      const version=showDetail(s.name||"শিক্ষার্থী",s.email||"",`<div id="adminStudentProfileDetails" class="adm-saved-profile" aria-live="polite"><p class="adm-muted">প্রোফাইল লোড হচ্ছে…</p></div><h4>নিবন্ধন ও অ্যাকাউন্টের তথ্য</h4>${facts([["নিবন্ধিত নাম",s.name],["ইমেইল",s.email],["নিবন্ধিত মোবাইল",s.phone],["UID",id],["নিবন্ধনের তারিখ",date(s.createdAt)],["অ্যাকাউন্টের অবস্থা",s.status==="active"?"সক্রিয়":s.status||"—"],["মোট পরিশোধ",amount(fees.reduce((sum,f)=>sum+num(f.paidAmount),0))],["মোট বকেয়া",amount(fees.reduce((sum,f)=>sum+due(f),0))]])}<div class="adm-actions">${btn("বেতন নির্ধারণ","fee-student",id,"primary")}${btn("UID কপি","copy-uid",id)}</div><h4>ভর্তি আবেদন</h4><div class="adm-table">${table(["কোর্স","শিক্ষাবর্ষ / নম্বর","অবস্থা","বিস্তারিত"],ads.sort(recent).map(a=>[e(a.course),`<strong>${e(a.academicYear||"—")}</strong><small>${e(a.applicationNo||a.id)}</small>`,badge(a.status),`<div class="adm-actions">${btn("দেখুন","admission-detail",a.id)}${acknowledgementAvailable(a)?acknowledgementButton(a.id,true):""}</div>`]))}</div><h4>ভর্তি ফি ও মাসিক বেতন</h4><div class="adm-table">${table(["ফি","নির্ধারিত","পরিশোধ","বকেয়া"],fees.sort((a,b)=>String(b.month).localeCompare(String(a.month))).map(f=>[e(feeTitle(f)),amount(f.amount),amount(f.paidAmount),amount(due(f))]))}</div><h4>পেমেন্ট ইতিহাস</h4><div class="adm-table">${table(["মাস","পরিমাণ","মাধ্যম","অবস্থা","বিস্তারিত"],payments.sort(recent).map(p=>[e(paymentTitle(p)),amount(p.amount),e(method(p.method)),badge(p.status),`<div class="adm-actions">${btn("দেখুন","payment-detail",p.id)}${invoiceAvailable(p)?invoiceButton(p.id,true):""}</div>`]))}</div>`);
      loadStudentProfile(id,version);

    }
  }
  function updateFeeHint(fillAmount){
    const uid=$("adminFeeStudent").value,month=$("adminFeeMonth").value, existing=data.fees.find(f=>f.uid===uid&&f.month===month);
    $("adminFeeHint").textContent=existing?`বর্তমান বেতন: ${amount(existing.amount)} · পরিশোধ হয়েছে: ${amount(existing.paidAmount)} · বকেয়া: ${amount(due(existing))}`:"নতুন রেকর্ড হলে পরিশোধিত অর্থ ০ থেকে শুরু হবে।";
    if(fillAmount)root.querySelector('#feeForm input[name="amount"]').value=existing?existing.amount:"";
  }
  function selectFee(uid,fee){
    $("adminDetailDialog").close();tab("fees");$("adminFeeStudent").value=uid;if(fee)$("adminFeeMonth").value=fee.month;else if(!$("adminFeeMonth").value)$("adminFeeMonth").value=todayMonth;
    updateFeeHint(true);$("adminFeeStudent").focus({preventScroll:true});
  }
  root.addEventListener("submit",async ev=>{
    const form=ev.target.closest('form[data-admission-fee-form]');
    if(!form)return;ev.preventDefault();
    const button=form.querySelector('button[type="submit"]'),id=form.dataset.record,fee=Number(new FormData(form).get("amount"));
    if(!ready||button.disabled||!form.reportValidity()||!Number.isSafeInteger(fee)||fee<1||fee>10000000)return;
    if(!confirm(amount(fee)+" টাকা ভর্তি ফি নির্ধারণ করে শিক্ষার্থীকে পেমেন্টের জন্য জানাবেন?"))return;
    const token=authVersion;button.disabled=true;
    try{if(await onAdmissionFee(id,fee)&&token===authVersion&&$("adminDetailDialog").open)$("adminDetailDialog").close();}
    finally{if(token===authVersion)button.disabled=false;}
  });
  root.addEventListener("click",async ev=>{
    const tabBtn=ev.target.closest("[data-admin-tab]");if(tabBtn){tab(tabBtn.dataset.adminTab);return;}
    const b=ev.target.closest("[data-admin-action]");if(!b||b.disabled||(!ready&&b.dataset.adminAction!=="enable-admission-feature"))return;
    const act=b.dataset.adminAction,id=b.dataset.record;
    if(act==="more-published"){publishedLimit+=40;renderPublished();return;}
    if(act==="older-photos"){publishedLimit+=24;await onLoadOlderPhotos?.();return;}
    if(act==="enable-admission-feature"){
      if(!admissionFeature.available||admissionFeature.enabled||!confirm("ভর্তি ফি ও পেমেন্ট ব্যবস্থা চালু করবেন?"))return;
      b.disabled=true;try{await onEnableAdmissionFeature();}finally{b.disabled=false;}return;
    }
    if(act==="enable-monthly-payment-guard"){
      if(!monthlyPaymentGuard.available||monthlyPaymentGuard.enabled||!confirm("আগের মাসিক পেমেন্ট যাচাই করা হয়েছে? নতুন নিরাপত্তা সক্রিয় করবেন?"))return;
      b.disabled=true;try{await onEnableMonthlyPaymentGuard();}finally{b.disabled=false;}return;
    }
    if(act==="pending-admissions"){$("adminAdmissionFilter").value="pending";tab("admissions");return;}
    if(act==="awaiting-admissions"){$("adminAdmissionFilter").value="awaiting_payment";tab("admissions");return;}
    if(act==="pending-payments"){$("adminPaymentFilter").value="pending";tab("payments");return;}
    if(act==="retry-profile"){loadStudentProfile(id,detailVersion);return;}
    if(act==="zoom-pfp"){const card=b.closest(".adm-student-profile-head"),expanded=card.classList.toggle("adm-pfp-expanded");b.setAttribute("aria-expanded",String(expanded));b.textContent=expanded?"ছোট করে দেখুন":"বড় করে দেখুন";return;}
    if(act==="fee-student"){selectFee(id);return;}
    if(act==="fee-record"){const f=data.fees.find(x=>x.id===id);if(f)selectFee(f.uid,f);return;}
    if(act==="copy-uid"){try{await navigator.clipboard.writeText(id);onNotify("UID কপি হয়েছে।");}catch{onNotify("UID কপি করা যায়নি।");}return;}
    if(act==="admission-acknowledgement"){const a=data.admissions.find(x=>x.id===id);if(acknowledgementAvailable(a))await onAcknowledgement(b,a);return;}
    if(act==="payment-invoice"){const p=data.payments.find(x=>x.id===id);if(invoiceAvailable(p))await onInvoice(id);return;}
    if(act.endsWith("-detail")){detail(act.split("-")[0],id);return;}
    if(act.endsWith("-approve")||act.endsWith("-reject")){
      const type=act.split("-")[0],approve=act.endsWith("-approve"),record=(type==="admission"?data.admissions:data.payments).find(r=>r.id===id);
      if(!record||record.status!=="pending"||loadingRecords.has(type+id))return;
      if(type==="payment"&&approve&&missingCashReceipt(record)){onNotify("নগদ রসিদের বৈধ ছবি ছাড়া পেমেন্ট অনুমোদন করা যাবে না।");return;}
      const warning=type==="payment"&&approve?`${repeat(record)?"সতর্কতা: একই TrxID আগেও জমা হয়েছে। ":""}${record.method==="Office Cash"?"শিক্ষকের আসল রসিদের তথ্য ও নগদ টাকা গ্রহণ যাচাই করা হয়েছে? ":""}${amount(record.amount)} টাকা গ্রহণ নিশ্চিত করে পেমেন্ট অনুমোদন করবেন?`:type==="admission"&&approve?"এই ভর্তি আবেদন অনুমোদন করবেন?":"এই আবেদন বাতিল করবেন?";
      if(!confirm(warning))return;
      const token=authVersion;loadingRecords.add(type+id);b.disabled=true;
      try{const ok=await (type==="admission"?onAdmission(id,approve):onPayment(id,approve));if(ok&&token===authVersion&&$("adminDetailDialog").open)$("adminDetailDialog").close();}
      finally{if(token===authVersion){loadingRecords.delete(type+id);if(active==="admissions")renderAdmissions();if(active==="payments")renderPayments();}}
    }
  });
  for(const id of ["adminAdmissionSearch","adminAdmissionFilter"])$(id).addEventListener("input",renderAdmissions);
  $("adminStudentSearch").addEventListener("input",renderStudents);
  for(const id of ["adminFeeSearch","adminFeeFilterMonth","adminFeeFilterStatus"])$(id).addEventListener("input",renderFees);
  for(const id of ["adminPaymentSearch","adminPaymentFilter","adminPaymentMethod"])$(id).addEventListener("input",renderPayments);
  $("adminClearFeeMonth").onclick=()=>{$("adminFeeFilterMonth").value="";renderFees();};
  $("adminFeeStudent").onchange=()=>updateFeeHint(true);$("adminFeeMonth").onchange=()=>updateFeeHint(true);
  $("adminProfileBtn").onclick=onProfile;$("adminCloseDetail").onclick=()=>$("adminDetailDialog").close();
  $("adminDetailDialog").addEventListener("close",()=>{detailVersion++;$("adminDetailBody").replaceChildren();});
  function clear(){
    authVersion++;detailVersion++;ready=false;admissionFeature={available:false,enabled:false,loading:true};monthlyPaymentGuard={available:false,enabled:false,legacy:false,loading:true};renderAdmissionFeature();data={students:[],admissions:[],payments:[],fees:[]};published=[];morePhotos=false;loadingPhotos=false;publishedLimit=40;loadingRecords.clear();
    for(const id of ["adminAdmissionSearch","adminStudentSearch","adminFeeSearch","adminPaymentSearch"])$(id).value="";
    $("adminAdmissionFilter").value="pending";$("adminPaymentFilter").value="pending";$("adminPaymentMethod").value="all";$("adminFeeFilterStatus").value="all";
    $("adminFeeFilterMonth").value=todayMonth;$("feeForm").reset();$("adminFeeMonth").value=todayMonth;root.querySelectorAll(".admin-content-grid form").forEach(f=>f.reset());$("contentMessage").textContent="";
    if($("adminDetailDialog").open)$("adminDetailDialog").close();$("adminDetailBody").replaceChildren();$("adminFeeStudent").replaceChildren(new Option("শিক্ষার্থী নির্বাচন করুন",""));
    renderAll();statusMsg("ডেটা লোড হচ্ছে…");tab("overview",false);
  }
  clear();
  return {setRecordData,setPublished,setAdmissionFeature,setMonthlyPaymentGuard,clear,error:msg=>statusMsg(msg,true)};
}
