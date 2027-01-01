import { onAuthStateChanged, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

const GROUPS = [
  ["ব্যক্তিগত তথ্য", "নিজের পরিচয় ও যোগাযোগ", [
    ["name","পূর্ণ নাম","text",100], ["phone","মোবাইল নম্বর","tel",20],
    ["dob","জন্মতারিখ","date"], ["blood","রক্তের গ্রুপ",["A+","A-","B+","B-","AB+","AB-","O+","O-"]],
    ["guardianPhone","অভিভাবকের মোবাইল","tel",20], ["address","ঠিকানা","area",250]
  ]],
  ["শিক্ষাগত তথ্য", "প্রতিষ্ঠান, শ্রেণি ও পরীক্ষা", [
    ["school","স্কুল","text",120], ["college","কলেজ","text",120],
    ["className","বর্তমান শ্রেণি",["নবম","দশম","একাদশ","দ্বাদশ","অন্যান্য"]],
    ["group","বিভাগ",["বিজ্ঞান","মানবিক","ব্যবসায় শিক্ষা"]],
    ["board","শিক্ষা বোর্ড",["ঢাকা","রাজশাহী","কুমিল্লা","যশোর","চট্টগ্রাম","বরিশাল","সিলেট","দিনাজপুর","ময়মনসিংহ","মাদ্রাসা","কারিগরি"]],
    ["examYear","পরীক্ষার সাল",["2027","2028","2029","2030","2031"]]
  ]],
  ["আমার সম্পর্কে", "লক্ষ্য ও ছোট পরিচিতি", [
    ["goal","আমার লক্ষ্য","text",150], ["bio","আমার সম্পর্কে","area",300]
  ]]
];
const FIELDS = GROUPS.flatMap(g => g[2]);
const PHOTO_MAX_BYTES = 8 * 1024 * 1024;
const PHOTO_MAX_CHARS = 100000;
const PHOTO_TYPES = ["image/jpeg","image/png","image/webp"];
const photoOK = value => typeof value === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value) && value.length <= PHOTO_MAX_CHARS;

const CSS = `
#profileView{position:fixed;inset:0;z-index:15;overflow:auto;background:#f4f7fb;color:#182d48;overscroll-behavior:contain}
.pf{max-width:1120px;margin:auto;padding:28px 26px 60px;font-family:inherit}
.pf *{box-sizing:border-box}.pf h2,.pf h3,.pf p{margin:0}.pf button,.pf input,.pf select,.pf textarea{font:inherit}.pf button{cursor:pointer}.pf button:disabled{opacity:.52;cursor:not-allowed}
.pf button:focus-visible,.pf input:focus-visible,.pf select:focus-visible,.pf textarea:focus-visible{outline:3px solid #55b8ed;outline-offset:2px}
.pf-header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px}.pf-header h2{font-size:26px;line-height:1.2}.pf-header-actions{display:flex;gap:8px;flex-shrink:0;align-items:center}.pf-header-actions button{white-space:nowrap}.pf-home-short{display:none}.pf-kicker{color:#087fbd;font-size:11px;font-weight:800;letter-spacing:1.8px;text-transform:uppercase}
.pf-back,.pf-action,.pf-secondary,.pf-danger{border:1px solid #d8e4ef;border-radius:11px;padding:10px 15px;background:white;color:#315471;font-weight:700;min-height:44px;display:inline-flex;align-items:center;justify-content:center;gap:7px;text-align:center}
.pf-action{background:#087fbd;color:white;border-color:#087fbd}.pf-action:hover:not(:disabled){background:#096ca2}.pf-danger{color:#b42318;border-color:#f4c9c5;background:#fff}.pf-secondary:hover:not(:disabled),.pf-back:hover:not(:disabled){background:#eaf7ff}
.pf-layout{display:grid;grid-template-columns:minmax(260px,320px) minmax(0,1fr);gap:22px;align-items:start}.pf-side{display:grid;gap:16px;position:sticky;top:16px}
.pf-card{background:#fff;border:1px solid #e0e9f2;border-radius:20px;box-shadow:0 6px 24px #173b6410;overflow:hidden}
.pf-identity{text-align:center;padding:0 20px 20px}.pf-cover{height:86px;margin:0 -20px;background:linear-gradient(110deg,#075d9b,#0e92cd 65%,#77d4e9);position:relative}.pf-cover:after{content:"";position:absolute;width:170px;height:170px;border:1px solid #ffffff45;border-radius:50%;right:-65px;top:-80px;box-shadow:0 0 0 24px #ffffff13,0 0 0 48px #ffffff0b}
.pf-avatar{position:relative;isolation:isolate;width:102px;height:102px;margin:-52px auto 8px;border:5px solid white;border-radius:50%;background:#dceffa;color:#087fbd;display:grid;place-items:center;font-size:38px;font-weight:800;overflow:hidden;box-shadow:0 5px 15px #11405d22}.pf-avatar img{width:100%;height:100%;object-fit:cover}
.pf-identity h3{font-size:23px;overflow-wrap:anywhere}.pf-muted{font-size:13px;color:#64748b;overflow-wrap:anywhere;line-height:1.55}
.pf-email{margin-top:4px!important}.pf-photo-actions{display:flex;gap:7px;justify-content:center;flex-wrap:wrap;margin-top:16px}.pf-photo-actions button{font-size:13px}.pf-completion{border-top:1px solid #edf1f6;margin-top:18px;padding-top:15px;text-align:left}.pf-progress-label{display:flex;align-items:center;justify-content:space-between;font-weight:700;font-size:13px;gap:8px}.pf-progress-label strong{color:#087fbd}.pf progress{display:block;width:100%;height:9px;margin:10px 0 5px;border:0;border-radius:10px;background:#e9f1f6;accent-color:#087fbd;overflow:hidden}
.pf progress::-webkit-progress-bar{background:#e9f1f6;border-radius:10px}.pf progress::-webkit-progress-value{background:#087fbd;border-radius:10px}
.pf-nav{padding:8px;display:grid;gap:4px}.pf-nav button{border:0;background:none;border-radius:10px;text-align:left;padding:13px 12px;color:#496078;font-weight:700;min-height:44px;display:flex;justify-content:space-between;gap:8px}.pf-nav button[aria-current="page"]{background:#eaf6ff;color:#076caa}.pf-nav button:hover{background:#f1f7fc}
.pf-main{display:grid;gap:16px;min-width:0}.pf-panel{display:grid;gap:16px}.pf-heading{padding:21px 23px;display:flex;justify-content:space-between;gap:16px;align-items:center}.pf-heading h3{font-size:22px;line-height:1.35}.pf-heading p{margin-top:4px}.pf-content{border-top:1px solid #edf1f6;padding:20px 23px}
.pf-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 24px;margin:0}.pf-fact{padding:2px 0 10px;border-bottom:1px solid #eef3f7;min-width:0}.pf-fact dt{font-size:12px;font-weight:600;color:#6b8097;margin-bottom:4px}.pf-fact dd{margin:0;font-weight:600;overflow-wrap:anywhere;white-space:pre-wrap}.pf-fact dd.pf-empty{color:#8b9bae;font-weight:400}
.pf-form{display:grid;gap:16px}.pf-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}.pf-fields label{display:block;font-weight:700;font-size:14px;min-width:0}.pf-fields input,.pf-fields select,.pf-fields textarea{display:block;width:100%;margin-top:6px;border:1px solid #d7e3ed;border-radius:10px;background:#fbfdff;color:#152f4b;padding:11px 12px;min-height:45px;line-height:1.45}.pf-fields textarea{resize:vertical;min-height:85px}.pf-fields .pf-wide{grid-column:1/-1}.pf-form-footer{position:sticky;bottom:12px;z-index:2;display:flex;align-items:center;gap:12px;justify-content:flex-end;background:#fffffff5;border:1px solid #dbe7f0;border-radius:14px;padding:12px;backdrop-filter:blur(6px);box-shadow:0 6px 24px #18345115}.pf-form-footer p{margin-right:auto}
.pf-status{border:1px solid #c7e7d9;color:#126b49;background:#effbf5;border-radius:12px;padding:12px 16px;font-size:14px;line-height:1.5}.pf-status[data-tone="error"]{border-color:#f2c9c5;color:#a62620;background:#fff2f1}.pf-status[data-tone="info"]{border-color:#cbe1f3;color:#215a7c;background:#edf7ff}
.pf-photo-review{margin-top:14px;padding:12px;border:1px solid #cfe5f5;border-radius:13px;background:#f0f8fd;text-align:left}.pf-photo-review img{display:block;width:78px;height:78px;object-fit:cover;border-radius:11px;margin:0 auto 9px}.pf-photo-review p{text-align:center;margin-bottom:9px}.pf-review-actions{display:flex;gap:6px;justify-content:center}.pf-review-actions button{font-size:12px;flex:1}
.pf-setting{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:15px 0;border-bottom:1px solid #edf1f6}.pf-setting:last-child{border:0;padding-bottom:0}.pf-setting strong{display:block}.pf-setting p{overflow-wrap:anywhere}.pf-setting>div{min-width:0}.pf-setting button{flex-shrink:0}.pf-uid{font-family:monospace;font-size:12px}.pf-tag{display:inline-flex;align-items:center;border-radius:100px;padding:3px 9px;background:#eaf7ff;color:#087fbd;font-size:12px;font-weight:700}
.pf [hidden],.pf .hidden{display:none!important}
@media(max-width:760px){.pf{padding:16px 14px 104px}.pf-header{position:sticky;top:0;z-index:4;background:#f4f7fb;padding:10px 0;margin-top:-10px}.pf-main{scroll-margin-top:84px}.pf-layout{grid-template-columns:1fr;gap:14px}.pf-side{position:static;gap:12px}.pf-nav{display:flex;overflow-x:auto;gap:3px;position:fixed;bottom:10px;left:12px;right:12px;z-index:5;box-shadow:0 6px 30px #173b6430}.pf-nav button{flex:1;white-space:nowrap;justify-content:center;padding:11px 8px;font-size:13px}.pf-nav button span{display:none}.pf-header h2{font-size:22px}.pf-header .pf-back{font-size:12px;padding:9px 11px}.pf-heading{padding:17px 16px}.pf-content{padding:15px 16px}.pf-identity{padding-bottom:16px}.pf-heading h3{font-size:20px}.pf-form-footer{bottom:79px}.pf-main{gap:12px}}
.pf-logout{font-weight:800;background:#fff3f2;border-color:#f1c5c0}.pf-logout:hover:not(:disabled){background:#ffe6e3}\n@media(max-width:760px){.pf-header-actions{gap:6px}.pf-header-actions button{padding:8px 10px;font-size:12px;min-height:40px}.pf-home-long{display:none}.pf-home-short{display:inline}.pf-header .pf-kicker{font-size:9px;letter-spacing:.5px}}\n@media(max-width:420px){.pf-header h2{font-size:19px}.pf-header{gap:6px}.pf-header-actions{gap:4px}.pf-header-actions button{padding:7px 8px}.pf-fields,.pf-facts{grid-template-columns:1fr;gap:12px}.pf-setting{align-items:flex-start}.pf-heading{align-items:flex-start}.pf-form-footer{flex-wrap:wrap}.pf-form-footer p{flex-basis:100%}.pf-form-footer button{flex:1}.pf-photo-actions{gap:6px}}
`;

function card(title, subtitle, content, actions = "") {
  return `<section class="pf-card"><div class="pf-heading"><div><h3>${title}</h3><p class="pf-muted">${subtitle}</p></div>${actions}</div><div class="pf-content">${content}</div></section>`;
}

export function initProfile({auth, db, compressImage, onPayFee}) {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);
  const view = document.createElement("div");
  view.id = "profileView"; view.className = "hidden";
  view.setAttribute("role","dialog"); view.setAttribute("aria-modal","true");
  view.setAttribute("aria-labelledby","pfPageTitle"); view.tabIndex = -1;
  view.innerHTML = `<div class="pf">
    <header class="pf-header"><div><p class="pf-kicker">FUSION CHEMISTRY CARE · STUDENT PORTAL</p><h2 id="pfPageTitle">আমার অ্যাকাউন্ট</h2></div><div class="pf-header-actions"><button type="button" class="pf-back" data-act="close" aria-label="হোমে ফিরুন">← <span class="pf-home-long">হোমে ফিরুন</span><span class="pf-home-short">হোম</span></button><button type="button" class="pf-danger pf-logout" data-act="logout">লগআউট</button></div></header>
    <div class="pf-layout">
      <aside class="pf-side">
        <section class="pf-card pf-identity">
          <div class="pf-cover"></div><div class="pf-avatar" data-id="avatar"></div>
          <h3 data-id="title">শিক্ষার্থী</h3><p class="pf-muted" data-id="sub"></p><p class="pf-muted pf-email" data-id="email"></p>
          <div class="pf-photo-actions"><button type="button" class="pf-action" data-act="choosePhoto" aria-label="প্রোফাইল ছবি নির্বাচন করুন">＋ ছবি বদলান</button><button type="button" class="pf-secondary" data-act="removePhoto">ছবি সরান</button></div>
          <input type="file" accept="image/jpeg,image/png,image/webp" data-id="file" hidden>
          <p class="pf-muted" style="margin-top:9px">JPG, PNG বা WEBP · সর্বোচ্চ 8 MB</p>
          <div class="pf-photo-review hidden" data-id="photoReview"><img data-id="preview" alt="নতুন ছবির প্রিভিউ"><p class="pf-muted">প্রিভিউ · ছবিটি ঠিক থাকলে সংরক্ষণ করুন</p><div class="pf-review-actions"><button class="pf-action" type="button" data-act="savePhoto">ছবি সংরক্ষণ</button><button class="pf-secondary" type="button" data-act="cancelPhoto">বাতিল</button></div></div>
          <div class="pf-completion"><div class="pf-progress-label"><span>প্রোফাইল সম্পূর্ণতা</span><strong data-id="pct">0%</strong></div><progress max="100" aria-label="প্রোফাইল সম্পূর্ণতা" data-id="bar"></progress><p class="pf-muted" data-id="completionHint">প্রয়োজনীয় তথ্য পূরণ করুন</p></div>
        </section>
        <nav class="pf-card pf-nav" aria-label="অ্যাকাউন্ট নেভিগেশন">
          <button type="button" data-tab="about" aria-current="page">ওভারভিউ <span>›</span></button>
          <button type="button" data-tab="edit">তথ্য সম্পাদনা <span>›</span></button>
          <button type="button" data-tab="account">সেটিংস <span>›</span></button>
          <button type="button" data-act="portal">বেতন ও পোর্টাল <span>↗</span></button>
        </nav>
      </aside>
      <main class="pf-main">
        <div class="pf-status hidden" data-id="msg" data-tone="info" role="status" aria-live="polite"></div>
        <div class="pf-panel" data-panel="about">
          <section class="pf-card pf-heading"><div><span class="pf-tag">প্রোফাইল</span><h3 style="margin-top:8px">আপনার তথ্য এক নজরে</h3><p class="pf-muted">ব্যক্তিগত ও শিক্ষাগত তথ্য সহজে দেখুন ও পরিবর্তন করুন।</p></div><button type="button" class="pf-action" data-tab="edit">তথ্য সম্পাদনা</button></section>
          <div id="profileAdmissionFeed" class="admission-feed hidden" aria-label="আমার ভর্তি ফি"></div>
          <div class="pf-panel" data-id="about"></div>
          <section class="pf-card pf-heading"><div><h3>বেতন ও ভর্তি</h3><p class="pf-muted">ভর্তি আবেদন, মাসিক বেতন ও পেমেন্ট দেখুন।</p></div><button class="pf-secondary" type="button" data-act="portal">পোর্টালে যান ↗</button></section>
        </div>
        <div class="pf-panel hidden" data-panel="edit">
          <section class="pf-card pf-heading"><div><h3>প্রোফাইল সম্পাদনা</h3><p class="pf-muted">নাম আবশ্যক। বাকি তথ্য চাইলে যোগ করুন।</p></div></section>
          <form class="pf-form" novalidate></form>
        </div>
        <div class="pf-panel hidden" data-panel="account">
          ${card("অ্যাকাউন্ট সেটিংস","আপনার লগইন ও নিরাপত্তা পরিচালনা করুন",`
            <div class="pf-setting"><div><strong>ইমেইল ঠিকানা</strong><p class="pf-muted" data-id="accountEmail"></p></div><span class="pf-tag" data-id="verification"></span></div>
            <div class="pf-setting"><div><strong>পাসওয়ার্ড</strong><p class="pf-muted">ইমেইলে পাসওয়ার্ড পরিবর্তনের লিংক পাঠানো হবে।</p></div><button class="pf-secondary" type="button" data-act="reset">পাসওয়ার্ড বদলান</button></div>
            <div class="pf-setting"><div><strong>অ্যাকাউন্ট আইডি</strong><p class="pf-muted pf-uid" data-id="uid"></p></div><button class="pf-secondary" type="button" data-act="copy">কপি</button></div>
            <div class="pf-setting"><div><strong>লগআউট</strong><p class="pf-muted">এই ডিভাইস থেকে বের হয়ে যান।</p></div><button class="pf-danger" type="button" data-act="logout">লগআউট</button></div>`)}
        </div>
      </main>
    </div>
  </div>`;
  document.body.append(view);
  const el = id => view.querySelector(`[data-id="${id}"]`);
  const form = view.querySelector("form");
  for (const [title, subtitle, fields] of GROUPS) {
    const part = document.createElement("section");
    part.className = "pf-card";
    part.innerHTML = `<div class="pf-heading"><div><h3>${title}</h3><p class="pf-muted">${subtitle}</p></div></div><div class="pf-content pf-fields"></div>`;
    for (const [key,label,type,max] of fields) {
      const wrap = document.createElement("label");
      wrap.textContent = label + (key === "name" ? " *" : "");
      if(type === "area" || key === "goal") wrap.className = "pf-wide";
      const input = document.createElement(Array.isArray(type)?"select":type==="area"?"textarea":"input");
      input.name=key;
      if(Array.isArray(type)) {
        input.add(new Option("নির্বাচন করুন",""));
        type.forEach(o=>input.add(new Option(o)));
      } else {
        if(type !== "area") input.type=type;
        if(max) input.maxLength=max;
      }
      if(key==="name"){input.required=true;input.autocomplete="name";}
      if(key==="phone"||key==="guardianPhone"){input.inputMode="tel";input.autocomplete=key==="phone"?"tel":"off";}
      wrap.append(input); part.querySelector(".pf-fields").append(wrap);
    }
    form.append(part);
  }
  const footer=document.createElement("div");footer.className="pf-form-footer";
  footer.innerHTML='<p class="pf-muted" data-id="formState">পরিবর্তন না করলে সংরক্ষণের প্রয়োজন নেই।</p><button class="pf-secondary" type="button" data-act="cancelEdit">বাতিল</button><button class="pf-action" type="submit" data-id="save">সংরক্ষণ করুন</button>';
  form.append(footer);

  let user=null, data={}, ready=false, dirty=false, busy=false, photoBusy=false, loading=false, pendingPhoto="", currentTab="about", generation=0, oldOverflow="", opener=null;
  const visible=()=>!view.classList.contains("hidden");
  const say=(text,tone="info")=>{const msg=el("msg");msg.textContent=text;msg.dataset.tone=tone;msg.classList.toggle("hidden",!text);};
  const alertError=(text)=>{say(text,"error");el("msg").scrollIntoView({block:"nearest"});};
  function fill(){
    for(const [k] of FIELDS) {
      const input=form.elements[k], val=data[k]||"";
      // Preserve values stored by an earlier profile version even if not in today's menu.
      if(input.tagName==="SELECT"){
        [...input.options].filter(o=>o.dataset.extra).forEach(o=>o.remove());
        if(val&&![...input.options].some(o=>o.value===val)){const o=new Option(val,val);o.dataset.extra="true";input.add(o);}
      }
      input.value=val;
    }
    dirty=false;syncControls();
  }
  function syncControls(){
    const locked=!ready||busy||photoBusy;
    for(const input of form.querySelectorAll("input,select,textarea")) input.disabled=!ready||busy;
    el("save").disabled=locked||!dirty;
    el("save").textContent=busy?"সংরক্ষণ হচ্ছে…":"সংরক্ষণ করুন";
    el("formState").textContent=dirty?"সংরক্ষণ না করা পরিবর্তন রয়েছে।":"সব পরিবর্তন সংরক্ষিত।";
    for(const b of view.querySelectorAll('[data-act="choosePhoto"],[data-act="removePhoto"],[data-act="savePhoto"],[data-act="cancelPhoto"]')) {
      b.disabled=locked || (b.dataset.act==="removePhoto"&&!data.photo) || (b.dataset.act==="savePhoto"&&!pendingPhoto);
    }
    view.querySelector('[data-act="choosePhoto"]').textContent=data.photo?"ছবি বদলান":"＋ ছবি যোগ করুন";
    el("file").disabled=locked; view.setAttribute("aria-busy",String(busy||photoBusy||loading));
  }
  function render(){
    if(!user)return;
    const name=String(data.name||user.email||"শিক্ষার্থী");
    el("title").textContent=name; el("email").textContent=user.email||"";
    el("sub").textContent=[data.className,data.college||data.school].filter(Boolean).join(" · ")||"শিক্ষার্থী প্রোফাইল";
    const avatar=el("avatar"); avatar.textContent=[...name][0].toUpperCase();
    if(photoOK(data.photo)){
      const img=new Image();img.src=data.photo;img.alt="প্রোফাইল ছবি";avatar.replaceChildren(img);
    }
    const count=FIELDS.filter(([k])=>String(data[k]||"").trim()).length+(photoOK(data.photo)?1:0);
    const pct=Math.round(count/(FIELDS.length+1)*100);
    el("bar").value=pct;el("pct").textContent=pct+"%";
    el("completionHint").textContent=pct===100?"আপনার প্রোফাইল সম্পূর্ণ!":"চাইলে বাকি তথ্য পূরণ করুন।";
    const about=el("about");about.replaceChildren();
    for(const [title,subtitle,fields] of GROUPS){
      const section=document.createElement("section");section.className="pf-card";
      section.innerHTML=`<div class="pf-heading"><div><h3>${title}</h3><p class="pf-muted">${subtitle}</p></div></div><div class="pf-content"><dl class="pf-facts"></dl></div>`;
      const dl=section.querySelector("dl");
      for(const [k,label] of fields){
        const item=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
        item.className="pf-fact";dt.textContent=label;dd.textContent=data[k]||"যোগ করা হয়নি";
        if(!data[k])dd.className="pf-empty";
        item.append(dt,dd);dl.append(item);
      }
      about.append(section);
    }
    el("accountEmail").textContent=user.email||"—";el("uid").textContent=user.uid;
    el("verification").textContent=user.emailVerified?"যাচাইকৃত":"যাচাই হয়নি";
    syncControls();
  }
  function clearPreview(){
    pendingPhoto="";el("preview").removeAttribute("src");el("photoReview").classList.add("hidden");syncControls();
  }
  async function load(){
    if(!user||loading)return;
    const u=user, token=generation; loading=true; ready=false;syncControls();say("প্রোফাইল লোড হচ্ছে…");
    try{
      const [p,s]=await Promise.all([getDoc(doc(db,"profiles",u.uid)),getDoc(doc(db,"students",u.uid))]);
      if(token!==generation)return;
      const base=s.exists()?{name:s.data().name,phone:s.data().phone}:{};
      data={...base,...(p.exists()?p.data():{})};ready=true;fill();render();say("");
    } catch(err) {
      console.error(err);if(token!==generation)return;
      alertError(err.code==="permission-denied"?"প্রোফাইল পড়ার অনুমতি নেই। Firebase-এর প্রোফাইল নিয়ম প্রকাশ করা আছে কি না দেখুন।":"প্রোফাইল লোড করা যায়নি। আবার খুলে চেষ্টা করুন।");
    } finally {if(token===generation){loading=false;syncControls();}}
  }
  async function write(changes,message){
    if(!ready||busy||!user)return false;
    const u=user, token=generation; const next={photo:data.photo||""};
    for(const [k] of FIELDS)next[k]=data[k]||"";
    Object.assign(next,changes);
    if(!next.name)next.name=u.email||"শিক্ষার্থী";
    busy=true;syncControls();say("সংরক্ষণ হচ্ছে…");
    try{
      await setDoc(doc(db,"profiles",u.uid),{...next,uid:u.uid,updatedAt:serverTimestamp()});
      if(token!==generation)return false;
      data=next;render();say(message,"success");return true;
    }catch(err){
      console.error(err); if(token===generation)alertError(err.code==="permission-denied"?"সংরক্ষণের অনুমতি পাওয়া যায়নি। Firebase-এর প্রোফাইল নিয়ম পরীক্ষা করুন।":"সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।");
      return false;
    }finally{if(token===generation){busy=false;syncControls();}}
  }
  function showTab(name,{scroll=true}={}){
    currentTab=name;
    view.querySelectorAll("[data-panel]").forEach(p=>p.classList.toggle("hidden",p.dataset.panel!==name));
    view.querySelectorAll(".pf-nav [data-tab]").forEach(b=>{if(b.dataset.tab===name)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
    if(scroll)view.querySelector(".pf-main").scrollIntoView({block:"start"});
  }
  function mayLeave(){
    if(busy||photoBusy){say("একটু অপেক্ষা করুন, কাজ হচ্ছে…");return false;}
    if((dirty||pendingPhoto)&&!confirm("সংরক্ষণ না করা পরিবর্তন বাদ যাবে। চালিয়ে যাবেন?"))return false;
    if(dirty)fill(); if(pendingPhoto)clearPreview();return true;
  }
  function close(){
    if(!visible())return;
    view.classList.add("hidden");document.body.style.overflow=oldOverflow;
    if(opener?.isConnected)opener.focus();
  }
  function selectTab(name){
    if(name===currentTab)return;
    if(currentTab==="edit"&&dirty){
      if(!confirm("সংরক্ষণ না করা তথ্য বাদ যাবে। চালিয়ে যাবেন?"))return;
      fill();
    }
    showTab(name);
  }
  form.oninput=()=>{dirty=FIELDS.some(([k])=>form.elements[k].value!==(data[k]||""));syncControls();};
  form.onsubmit=async e=>{
    e.preventDefault();if(!dirty||busy||photoBusy)return;
    if(!form.reportValidity()){alertError("প্রয়োজনীয় তথ্য সঠিকভাবে লিখুন।");return;}
    const changes=Object.fromEntries(FIELDS.map(([k])=>[k,form.elements[k].value.trim()]));
    if(!changes.name){alertError("পূর্ণ নাম লিখুন।");form.elements.name.focus();return;}
    if(await write(changes,"প্রোফাইল সংরক্ষণ হয়েছে।")){fill();showTab("about");}
  };
  el("file").onchange=async e=>{
    const file=e.target.files?.[0];e.target.value="";
    if(!file||!ready||busy||photoBusy)return;
    if(!PHOTO_TYPES.includes(file.type)){alertError("শুধু JPG, PNG অথবা WEBP ছবি নির্বাচন করুন।");return;}
    if(!file.size||file.size>PHOTO_MAX_BYTES){alertError("ছবির আকার 8 MB-এর বেশি হতে পারবে না।");return;}
    const token=generation;photoBusy=true;clearPreview();syncControls();say("ছবি প্রস্তুত হচ্ছে…");
    try {
      const photo=await compressImage(file,400,PHOTO_MAX_CHARS);
      if(token!==generation)return;
      if(!photoOK(photo))throw new Error("Invalid compressed photo");
      pendingPhoto=photo;el("preview").src=photo;el("photoReview").classList.remove("hidden");
      say("ছবির প্রিভিউ প্রস্তুত। সংরক্ষণ করতে ‘ছবি সংরক্ষণ’ চাপুন।");
    }catch(err){console.error(err);if(token===generation)alertError("ছবিটি পড়া যায়নি। অন্য ছবি দিয়ে চেষ্টা করুন।");}
    finally{if(token===generation){photoBusy=false;syncControls();}}
  };
  view.onclick=async e=>{
    const b=e.target.closest("button");if(!b||b.disabled)return;
    if(b.dataset.tab){if(!busy&&!photoBusy)selectTab(b.dataset.tab);return;}
    switch(b.dataset.act){
      case "close": case "portal":
        if(mayLeave()){close();if(b.dataset.act==="portal")document.getElementById("portal")?.scrollIntoView();}
        break;
      case "pay-fee":
        if(mayLeave()){close();onPayFee?.(b.dataset.feeId);}
        break;
      case "choosePhoto":el("file").click();break;
      case "cancelPhoto":clearPreview();say("ছবি পরিবর্তন বাতিল হয়েছে।");break;
      case "savePhoto":if(pendingPhoto&&!photoBusy&&await write({photo:pendingPhoto},"প্রোফাইল ছবি সংরক্ষণ হয়েছে।"))clearPreview();break;
      case "removePhoto":
        if(confirm("প্রোফাইল ছবিটি সরিয়ে ফেলবেন?")&&await write({photo:""},"ছবি সরানো হয়েছে।"))clearPreview();
        break;
      case "cancelEdit":if(!dirty||confirm("পরিবর্তনগুলো বাদ দেবেন?")){fill();showTab("about");}break;
      case "copy":
        if(user)try{await navigator.clipboard.writeText(user.uid);say("অ্যাকাউন্ট আইডি কপি হয়েছে।","success");}catch{alertError("আইডি কপি করা যায়নি।");}
        break;
      case "reset":
        if(user?.email&&confirm("পাসওয়ার্ড পরিবর্তনের লিংক ইমেইলে পাঠাবেন?"))try{await sendPasswordResetEmail(auth,user.email);say("লিংক ইমেইলে পাঠানো হয়েছে।","success");}catch{alertError("লিংক পাঠানো যায়নি।");}
        break;
      case "logout":
        if(mayLeave()&&confirm("আপনি কি লগআউট করতে চান?"))try{await signOut(auth);}catch{alertError("লগআউট করা যায়নি।");}
        break;
    }
  };
  view.addEventListener("keydown",e=>{
    if(e.key==="Escape"){e.stopPropagation();if(mayLeave())close();}
    if(e.key==="Tab"){
      const focusable=[...view.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')].filter(x=>!x.hidden&&x.getClientRects().length);
      if(!focusable.length)return;
      if(e.shiftKey&&document.activeElement===focusable[0]){e.preventDefault();focusable.at(-1).focus();}
      if(!e.shiftKey&&document.activeElement===focusable.at(-1)){e.preventDefault();focusable[0].focus();}
    }
  });
  onAuthStateChanged(auth,u=>{
    generation++;close();user=u;data={};ready=false;dirty=false;busy=false;photoBusy=false;loading=false;form.reset();clearPreview();say("");syncControls();
  });
  return ()=>{
    if(!user)return;
    if(!visible()){opener=document.activeElement;oldOverflow=document.body.style.overflow;view.classList.remove("hidden");document.body.style.overflow="hidden";view.scrollTop=0;showTab("about",{scroll:false});view.focus();}
    if(ready){if(!dirty)fill();render();return;}
    data={};render();load();
  };
}
