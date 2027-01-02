import { onAuthStateChanged, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { doc, getDoc, getDocFromServer, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { normalizeBangladeshPhone } from "./site-ui.js";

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
const nonblank=value=>String(value??"").trim().length>0;
function profileCompletionPercent(data){
  const count=FIELDS.filter(([key])=>nonblank(data[key])).length+(photoOK(data.photo)?1:0);
  return Math.round(count/(FIELDS.length+1)*100);
}
function missingProfileBasics(data){
  const missing=[];
  if(!nonblank(data.name))missing.push({key:"name",label:"পূর্ণ নাম",required:true});
  if(!normalizeBangladeshPhone(data.phone))missing.push({key:"phone",label:"সঠিক মোবাইল নম্বর"});
  if(!nonblank(data.className))missing.push({key:"className",label:"বর্তমান শ্রেণি"});
  if(!nonblank(data.school)&&!nonblank(data.college))missing.push({key:["একাদশ","দ্বাদশ"].includes(data.className)?"college":"school",label:"স্কুল বা কলেজের নাম"});
  // The remaining profile fields, including the photo, are optional and do
  // not trigger a reminder. This is a suggestion, not an access condition.
  return missing;
}

const CSS = `
#profileView{
 --pf-ink:#17324d;--pf-muted:#65788d;--pf-line:#e0e9f1;--pf-blue:#087fbd;--pf-soft:#edf7fc;
 position:fixed;inset:0;z-index:15;overflow:auto;overflow-x:hidden;background:#f3f7fa;color:var(--pf-ink);
 overscroll-behavior:contain;scroll-behavior:auto;scrollbar-gutter:stable;
}
.pf{max-width:1130px;margin:auto;padding:0 26px 56px;font-family:inherit}
.pf *{box-sizing:border-box}.pf h2,.pf h3,.pf p{margin:0}.pf button,.pf input,.pf select,.pf textarea{font:inherit}
.pf button{cursor:pointer;touch-action:manipulation}.pf button:disabled{opacity:.52;cursor:not-allowed}
.pf button:focus-visible,.pf input:focus-visible,.pf select:focus-visible,.pf textarea:focus-visible{outline:3px solid #55b8ed;outline-offset:2px}
.pf-icon{width:18px;height:18px;flex:none}
.pf-header{position:sticky;top:0;z-index:6;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 0 13px;background:#f3f7fa;border-bottom:1px solid var(--pf-line);margin-bottom:22px}
.pf-header-brand{display:flex;align-items:center;gap:11px;min-width:0}.pf-header-brand img{width:40px;height:40px;object-fit:contain;flex:none;border-radius:11px;background:white;border:1px solid var(--pf-line);padding:3px}
.pf-header h2{font-size:25px;line-height:1.2;font-weight:750;white-space:nowrap}.pf-header-actions{display:flex;gap:8px;flex-shrink:0;align-items:center}
.pf-header-actions button{white-space:nowrap}.pf-home-short{display:none}.pf-kicker{color:#087fbd;font-size:10px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;white-space:nowrap}
.pf-back,.pf-action,.pf-secondary,.pf-danger{border:1px solid #d4e2ec;border-radius:999px;padding:10px 16px;background:white;color:#294c69;font-weight:650;min-height:44px;display:inline-flex;align-items:center;justify-content:center;gap:7px;text-align:center;line-height:1.3}
.pf-action{background:var(--pf-blue);color:white;border-color:var(--pf-blue)}.pf-action:hover:not(:disabled){background:#076fa4}.pf-danger{color:#a82d2a;border-color:#f0d0ca;background:#fff9f8}
.pf-secondary:hover:not(:disabled),.pf-back:hover:not(:disabled){background:#edf7fc;border-color:#b9d9eb}.pf-danger:hover:not(:disabled){background:#fff0ef}.pf button{transition:background-color .15s,border-color .15s,color .15s}
.pf-layout{display:grid;grid-template-columns:minmax(264px,306px) minmax(0,1fr);gap:20px;align-items:start}
.pf-side{display:grid;gap:13px;position:sticky;top:100px;min-width:0}.pf-card{background:#fff;border:1px solid var(--pf-line);border-radius:19px;box-shadow:0 3px 12px #153c5b08;overflow:hidden;min-width:0}
.pf-identity{text-align:left;padding:16px;position:relative}.pf-identity:before{content:"";display:block;height:3px;background:linear-gradient(90deg,#087fbd,#72c4dc);position:absolute;top:0;left:0;right:0}
.pf-identity-head{display:flex;align-items:center;gap:13px;min-width:0}.pf-identity-copy{flex:1;min-width:0}
.pf-avatar{position:relative;isolation:isolate;width:70px;height:70px;flex:none;border:2px solid #fff;outline:1px solid #cae2f0;border-radius:50%;background:#dceffa;color:#087fbd;display:grid;place-items:center;font-size:28px;font-weight:750;overflow:hidden}
.pf-avatar img{width:100%;height:100%;object-fit:cover}.pf-identity h3{font-size:20px;line-height:1.23;font-weight:750;overflow-wrap:anywhere;margin-bottom:3px}
.pf-muted{font-size:13px;color:var(--pf-muted);overflow-wrap:anywhere;line-height:1.5}.pf-email{font-size:12px;margin-top:2px!important;color:#7a8795}
.pf-photo-actions{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:7px;margin-top:14px}.pf-photo-actions button{font-size:13px;padding:9px 10px}
.pf-photo-actions .pf-icon{width:16px;height:16px}.pf-photo-note{margin-top:7px!important;text-align:center;font-size:11px;color:#7a8795}
.pf-completion{border-top:1px solid #edf1f6;margin-top:15px;padding-top:13px;text-align:left}.pf-progress-label{display:flex;align-items:center;justify-content:space-between;font-weight:650;font-size:13px;gap:8px}
.pf-progress-label strong{color:var(--pf-blue);font-size:14px;font-variant-numeric:tabular-nums}.pf progress{display:block;width:100%;height:7px;margin:8px 0 5px;border:0;border-radius:10px;background:#e9f1f6;accent-color:var(--pf-blue);overflow:hidden}
.pf progress::-webkit-progress-bar{background:#e9f1f6;border-radius:10px}.pf progress::-webkit-progress-value{background:var(--pf-blue);border-radius:10px}
.pf-nav{padding:7px;display:grid;gap:4px}.pf-nav button{border:0;background:none;border-radius:14px;text-align:left;padding:11px 12px;color:#526b82;font-weight:650;min-height:46px;display:flex;align-items:center;gap:12px}
.pf-nav button[aria-current="page"]{background:#e7f4fc;color:#086caa}.pf-nav button:hover{background:#f0f7fb}.pf-nav button .pf-nav-arrow{margin-left:auto;color:#8b9eae}.pf-nav button[aria-current="page"] .pf-nav-arrow{color:#087fbd}
.pf-nav-label{flex:1;text-align:left}.pf-nav-short{display:none}
.pf-main{display:grid;gap:13px;min-width:0}.pf-panel{display:grid;gap:13px;min-width:0}
.pf-section-head{display:flex;align-items:center;justify-content:space-between;gap:15px;padding:1px 2px 4px}
.pf-section-head h3{font-size:25px;line-height:1.3;font-weight:750}.pf-section-head p{margin-top:3px}.pf-section-head .pf-action{flex-shrink:0}
.pf-heading{padding:17px 20px;display:flex;justify-content:space-between;gap:14px;align-items:center}.pf-heading-title{display:flex;align-items:center;gap:10px;min-width:0}
.pf-heading-icon{display:grid;place-items:center;width:36px;height:36px;flex:none;color:var(--pf-blue);background:var(--pf-soft);border-radius:11px}
.pf-heading-icon .pf-icon{width:18px;height:18px}.pf-heading h3{font-size:18px;line-height:1.35;font-weight:720}.pf-heading p{margin-top:2px;font-size:12px}
.pf-content{border-top:1px solid #edf1f6;padding:5px 20px 10px}
.pf-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 22px;margin:0}.pf-fact{padding:12px 0 11px;border-bottom:1px solid #edf2f6;min-width:0}
.pf-fact:nth-last-child(-n+2){border-bottom:0}.pf-fact dt{font-size:12px;font-weight:550;color:#6b8097;margin-bottom:3px}.pf-fact dd{margin:0;font-weight:630;overflow-wrap:anywhere;white-space:pre-wrap;line-height:1.5}
.pf-fact dd.pf-empty{color:#8799ab;font-weight:400}.pf-fact.pf-fact-wide{grid-column:1/-1}
.pf-portal-link{padding:16px 19px}.pf-portal-link .pf-heading-title{flex:1}.pf-portal-link .pf-secondary{flex-shrink:0}
.pf-form{display:grid;gap:13px;min-width:0}.pf-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;padding:16px 20px 20px}
.pf-fields label{display:block;font-weight:650;font-size:14px;min-width:0;color:#34536d}.pf-fields input,.pf-fields select,.pf-fields textarea{display:block;width:100%;max-width:100%;margin-top:6px;border:1px solid #d8e3ed;border-radius:12px;background:#fbfdff;color:var(--pf-ink);padding:11px 12px;min-height:46px;line-height:1.45;font-size:16px}
.pf-fields input:focus,.pf-fields select:focus,.pf-fields textarea:focus{background:#fff;border-color:#80bce0}.pf-fields textarea{resize:vertical;min-height:87px}.pf-fields .pf-wide{grid-column:1/-1}
.pf-form-footer{display:flex;align-items:center;gap:9px;justify-content:flex-end;background:#fff;border:1px solid var(--pf-line);border-radius:17px;padding:12px;z-index:3}
.pf-form[data-dirty="true"] .pf-form-footer{position:sticky;bottom:14px;box-shadow:0 5px 18px #163b5b15}.pf-form-footer p{margin-right:auto;font-size:12px}
.pf-status{border:1px solid #c7e7d9;color:#126b49;background:#effbf5;border-radius:14px;padding:11px 14px;font-size:14px;line-height:1.5}.pf-status[data-tone="error"]{border-color:#f2c9c5;color:#a62620;background:#fff2f1}.pf-status[data-tone="info"]{border-color:#cbe1f3;color:#215a7c;background:#edf7ff}
.pf-photo-review{margin-top:12px;padding:11px;border:1px solid #cfe5f5;border-radius:14px;background:#f6fbfe;text-align:left}.pf-photo-review-head{display:flex;align-items:center;gap:10px}.pf-photo-review img{display:block;width:66px;height:66px;flex:none;object-fit:cover;border-radius:10px}.pf-photo-review p{font-size:12px}
.pf-review-actions{display:flex;gap:7px;margin-top:10px}.pf-review-actions button{font-size:12px;flex:1}
.pf-setting{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 0;border-bottom:1px solid #edf1f6}.pf-setting:last-child{border:0;padding-bottom:8px}.pf-setting strong{display:block;font-size:14px}
.pf-setting>div{min-width:0}.pf-setting button{flex-shrink:0}.pf-uid{font-family:monospace;font-size:12px}.pf-tag{display:inline-flex;align-items:center;border-radius:100px;padding:3px 9px;background:#eaf7ff;color:#087fbd;font-size:12px;font-weight:650;white-space:nowrap}
.pf-loading{padding:17px 19px;border-radius:18px;border:1px solid var(--pf-line);background:#fff;display:grid;gap:13px}
.pf-skeleton-bar{height:13px;border-radius:7px;background:#e9eff4;width:82%}.pf-skeleton-bar:nth-child(2n){width:56%}.pf-skeleton-bar:last-child{width:70%}
.pf-retry{padding:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;background:white;border:1px solid var(--pf-line);border-radius:16px}
.pf [hidden],.pf .hidden{display:none!important}
@media(max-width:760px){
 #profileView{scrollbar-gutter:auto;scroll-padding-top:76px;scroll-padding-bottom:calc(100px + env(safe-area-inset-bottom,0px))}
 .pf{padding:0 13px calc(92px + env(safe-area-inset-bottom,0px))}.pf-header{padding:11px 0 10px;gap:9px;margin-bottom:13px}
 .pf-header-brand{gap:7px}.pf-header-brand img{width:32px;height:32px;border-radius:9px}.pf-header h2{font-size:19px}.pf-kicker{font-size:8px;letter-spacing:.3px}
 .pf-header-actions{gap:5px}.pf-header-actions button{padding:8px 10px;min-height:44px;font-size:12px}.pf-header-actions .pf-icon{width:16px;height:16px}.pf-home-long{display:none}.pf-home-short{display:inline}
 .pf-layout{display:flex;flex-direction:column;gap:14px}.pf-side,.pf-main{width:100%;position:static}.pf-side{gap:0}
 #profileView[data-tab="edit"]:not([data-photo-pending="true"]) .pf-identity,#profileView[data-tab="account"]:not([data-photo-pending="true"]) .pf-identity{display:none}
 .pf-identity{padding:15px}.pf-avatar{width:68px;height:68px}.pf-identity h3{font-size:19px}
 .pf-nav{position:fixed;bottom:calc(9px + env(safe-area-inset-bottom,0px));left:12px;right:12px;z-index:7;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:6px;background:#fff;border:1px solid #dce7ef;border-radius:23px;box-shadow:0 5px 23px #173b641c}
 .pf-nav button{min-height:54px;flex-direction:column;justify-content:center;gap:2px;padding:6px 3px;line-height:1.2;font-size:11px;text-align:center}.pf-nav .pf-icon{height:20px;width:20px}
 .pf-nav .pf-nav-arrow,.pf-nav-long{display:none}.pf-nav-short{display:inline}.pf-nav-label{flex:none;text-align:center;white-space:nowrap}
 .pf-section-head{gap:8px;padding:0 2px 3px}.pf-section-head h3{font-size:22px}.pf-section-head .pf-action{font-size:12px;padding:10px 13px}.pf-section-head .pf-muted{font-size:12px}
 .pf-heading{padding:15px 15px}.pf-heading-icon{width:34px;height:34px}.pf-heading h3{font-size:17px}.pf-content{padding:2px 15px 7px}
 .pf-facts{grid-template-columns:1fr;gap:0}.pf-fact{display:grid;grid-template-columns:minmax(90px,.9fr) minmax(0,1.2fr);gap:9px;align-items:baseline;padding:10px 0}.pf-fact dt{font-size:13px;margin:0}.pf-fact dd{font-size:14px;text-align:right}
 .pf-fact:nth-last-child(-n+2){border-bottom:1px solid #edf2f6}.pf-fact:last-child{border-bottom:0}
 .pf-fields{padding:14px 15px 17px;gap:13px}.pf-fields label{font-size:13px}.pf-fields .pf-mobile-wide{grid-column:1/-1}
 .pf-form[data-dirty="true"] .pf-form-footer{bottom:calc(84px + env(safe-area-inset-bottom,0px))}
 .pf-form-footer{padding:10px;gap:7px;flex-wrap:wrap}.pf-form-footer p{flex-basis:100%}.pf-form-footer button{flex:1}
 .pf-portal-link{padding:14px 15px;gap:9px}.pf-portal-link .pf-secondary{font-size:12px;padding:9px 12px}
 .pf-setting{align-items:flex-start}.pf-setting button{font-size:12px;padding:9px 12px}
}
@media(max-width:360px){
 .pf{padding-inline:10px}.pf-header-brand img{display:none}.pf-header h2{font-size:18px}.pf-header-actions button{padding:8px 9px}
 .pf-photo-actions button{font-size:12px}.pf-fields{grid-template-columns:1fr}.pf-nav{left:8px;right:8px}.pf-nav button{font-size:10px}.pf-portal-link .pf-heading-icon{display:none}
 .pf-section-head .pf-muted{font-size:11px}.pf-section-head .pf-action{padding-inline:10px}.pf-retry{align-items:flex-start}
}
@media(prefers-reduced-motion:reduce){.pf button{transition:none}}
.pf-reminder-dialog{border:1px solid #dce7ef;border-radius:20px;background:#fff;color:#17324d;width:min(440px,calc(100vw - 28px));max-height:calc(100dvh - 28px);overflow:auto;box-shadow:0 16px 60px #15334b33;padding:24px;font:inherit;line-height:1.5}
.pf-reminder-dialog::backdrop{background:#17334d80}
.pf-reminder-dialog *{box-sizing:border-box}
.pf-reminder-head{display:flex;align-items:center;gap:12px;margin-bottom:12px}
.pf-reminder-symbol{width:42px;height:42px;flex:none;display:grid;place-items:center;border-radius:12px;background:#edf7fc;color:#087fbd}
.pf-reminder-symbol .pf-icon{width:23px;height:23px}
.pf-reminder-dialog h2{font-size:1.33rem;line-height:1.3;margin:0;color:#17324d}
.pf-reminder-dialog p{font-size:.92rem;line-height:1.55;color:#536b80;margin:0}
.pf-reminder-progress{margin:17px 0 12px;padding:13px 14px;border:1px solid #e1e9ef;border-radius:12px;background:#f7fafc}
.pf-reminder-progress-label{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:.87rem;color:#34536d}
.pf-reminder-progress-label strong{color:#087fbd;font-variant-numeric:tabular-nums}
.pf-reminder-progress progress{width:100%;height:8px;border:0;border-radius:8px;margin-top:9px;display:block;accent-color:#087fbd;background:#e5eef4}
.pf-reminder-progress progress::-webkit-progress-bar{background:#e5eef4;border-radius:8px}.pf-reminder-progress progress::-webkit-progress-value{background:#087fbd;border-radius:8px}
.pf-reminder-list{list-style:none;padding:0;margin:8px 0 14px;display:grid;gap:7px}
.pf-reminder-list li{display:flex;align-items:center;gap:8px;font-size:.9rem;color:#294c69}
.pf-reminder-list li::before{content:"";width:7px;height:7px;flex:none;border-radius:50%;background:#87b4cd}
.pf-reminder-dialog .pf-reminder-note{font-size:.83rem;color:#63788a}
.pf-reminder-actions{display:flex;gap:9px;margin-top:19px}
.pf-reminder-actions button{font:inherit;font-size:.92rem;line-height:1.3;font-weight:650;border-radius:999px;min-height:44px;cursor:pointer;flex:1;padding:10px 14px}
.pf-reminder-actions button:focus-visible{outline:3px solid #55b8ed;outline-offset:2px}
.pf-reminder-primary{border:1px solid #087fbd;background:#087fbd;color:white}
.pf-reminder-secondary{border:1px solid #d5e2ec;background:#fff;color:#34536d}
@media(max-width:390px){.pf-reminder-dialog{padding:18px;border-radius:16px}.pf-reminder-actions{flex-direction:column}.pf-reminder-head{gap:9px}}
`;

const ICONS = {
 home:'<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
 arrow:'<path d="m12 19-7-7 7-7M5 12h14"/>',
 chevron:'<path d="m9 18 6-6-6-6"/>',
 logout:'<path d="M10 17l5-5-5-5m5 5H3m12-9h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>',
 camera:'<path d="M14 4h-4L8 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
 trash:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 10v6m4-6v6"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 edit:'<path d="m14 5 5 5M4 20l4-1 12-12-4-4L4 15zM3 21h18"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-.6 2.2-2 .9-2-.8-1.8 3.1L4.2 10v2l-1.6 1.6 1.8 3.1 2-.8 2 .9L9 19h4l.6-2.2 2-.9 2 .8 1.8-3.1-1.6-1.6v-2l1.6-1.6-1.8-3.1-2 .8-2-.9L13 3z"/>',
 wallet:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18m-6 5h6m-3 0h.01"/>',
 school:'<path d="m3 10 9-5 9 5-9 5zM7 12v5l5 3 5-3v-5m4-2v5"/>',
 book:'<path d="M4 19V4h6a3 3 0 0 1 3 3v14M20 19V4h-4a3 3 0 0 0-3 3v14M4 19h6l3 2 3-2h4"/>',
 shield:'<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
 external:'<path d="M7 17 17 7M7 7h10v10"/>'
};
const icon=(name,extra="")=>`<svg class="pf-icon ${extra}" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]||ICONS.user}</svg>`;
const GROUP_ICONS=["user","school","book"];

function card(title, subtitle, content, actions = "", symbol="shield") {
  return `<section class="pf-card"><div class="pf-heading"><div class="pf-heading-title"><span class="pf-heading-icon">${icon(symbol)}</span><div><h3>${title}</h3><p class="pf-muted">${subtitle}</p></div></div>${actions}</div><div class="pf-content">${content}</div></section>`;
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
    <header class="pf-header">
      <div class="pf-header-brand"><img src="logo-ui.webp" width="40" height="40" alt="" decoding="async"><div><p class="pf-kicker">Fusion Chemistry Care</p><h2 id="pfPageTitle">আমার অ্যাকাউন্ট</h2></div></div>
      <div class="pf-header-actions"><button type="button" class="pf-back" data-act="close" aria-label="হোমে ফিরুন">${icon("arrow")}<span class="pf-home-long">হোমে ফিরুন</span><span class="pf-home-short">হোম</span></button><button type="button" class="pf-danger pf-logout" data-act="logout">${icon("logout")} লগআউট</button></div>
    </header>
    <div class="pf-layout">
      <aside class="pf-side">
        <section class="pf-card pf-identity" aria-label="প্রোফাইল পরিচয়">
          <div class="pf-identity-head"><div class="pf-avatar" data-id="avatar" aria-label="প্রোফাইল ছবি"></div><div class="pf-identity-copy"><h3 data-id="title">শিক্ষার্থী</h3><p class="pf-muted" data-id="sub"></p><p class="pf-muted pf-email" data-id="email"></p></div></div>
          <div class="pf-photo-actions"><button type="button" class="pf-action" data-act="choosePhoto" aria-label="প্রোফাইল ছবি নির্বাচন করুন">${icon("camera")}<span data-id="photoButtonLabel">ছবি যোগ করুন</span></button><button type="button" class="pf-secondary" data-act="removePhoto">${icon("trash")} ছবি সরান</button></div>
          <input type="file" accept="image/jpeg,image/png,image/webp" data-id="file" hidden>
          <p class="pf-muted pf-photo-note">JPG, PNG বা WEBP · সর্বোচ্চ 8 MB</p>
          <div class="pf-photo-review hidden" data-id="photoReview"><div class="pf-photo-review-head"><img data-id="preview" alt="নতুন ছবির প্রিভিউ" width="66" height="66"><p class="pf-muted">ছবিটি ঠিক থাকলে সংরক্ষণ করুন।</p></div><div class="pf-review-actions"><button class="pf-action" type="button" data-act="savePhoto">ছবি সংরক্ষণ</button><button class="pf-secondary" type="button" data-act="cancelPhoto">বাতিল</button></div></div>
          <div class="pf-completion"><div class="pf-progress-label"><span>প্রোফাইল সম্পূর্ণতা</span><strong data-id="pct">0%</strong></div><progress max="100" aria-label="প্রোফাইল সম্পূর্ণতা" data-id="bar"></progress><p class="pf-muted" data-id="completionHint">প্রয়োজনীয় তথ্য পূরণ করুন</p></div>
        </section>
        <nav class="pf-card pf-nav" aria-label="অ্যাকাউন্ট নেভিগেশন">
          <button type="button" data-tab="about" aria-current="page" aria-label="ওভারভিউ">${icon("user")}<span class="pf-nav-label">ওভারভিউ</span>${icon("chevron","pf-nav-arrow")}</button>
          <button type="button" data-tab="edit" aria-label="তথ্য সম্পাদনা">${icon("edit")}<span class="pf-nav-label"><span class="pf-nav-long">তথ্য সম্পাদনা</span><span class="pf-nav-short">সম্পাদনা</span></span>${icon("chevron","pf-nav-arrow")}</button>
          <button type="button" data-tab="account" aria-label="সেটিংস">${icon("settings")}<span class="pf-nav-label">সেটিংস</span>${icon("chevron","pf-nav-arrow")}</button>
          <button type="button" data-act="portal" aria-label="বেতন ও পোর্টাল">${icon("wallet")}<span class="pf-nav-label"><span class="pf-nav-long">বেতন ও পোর্টাল</span><span class="pf-nav-short">বেতন</span></span>${icon("external","pf-nav-arrow")}</button>
        </nav>
      </aside>
      <main class="pf-main">
        <div class="pf-status hidden" data-id="msg" data-tone="info" role="status" aria-live="polite"></div>
        <div class="pf-panel" data-panel="about">
          <div class="pf-section-head"><div><h3>আমার তথ্য</h3><p class="pf-muted">ব্যক্তিগত ও শিক্ষাগত তথ্য এক জায়গায়।</p></div><button type="button" class="pf-action" data-tab="edit">${icon("edit")} সম্পাদনা</button></div>
          <div id="profileAdmissionFeed" class="admission-feed hidden" aria-label="আমার ভর্তি ফি"></div>
          <div class="pf-loading hidden" data-id="loading" role="status" aria-label="প্রোফাইল লোড হচ্ছে"><span class="pf-muted">প্রোফাইল লোড হচ্ছে…</span><span class="pf-skeleton-bar" aria-hidden="true"></span><span class="pf-skeleton-bar" aria-hidden="true"></span><span class="pf-skeleton-bar" aria-hidden="true"></span></div>
          <div class="pf-retry hidden" data-id="retry"><p class="pf-muted">প্রোফাইলের তথ্য পাওয়া যায়নি।</p><button type="button" class="pf-secondary" data-act="retry">আবার চেষ্টা করুন</button></div>
          <div class="pf-panel hidden" data-id="about"></div>
          <section class="pf-card pf-heading pf-portal-link"><div class="pf-heading-title"><span class="pf-heading-icon">${icon("wallet")}</span><div><h3>বেতন ও ভর্তি</h3><p class="pf-muted">আবেদন, মাসিক বেতন ও পেমেন্ট দেখুন।</p></div></div><button class="pf-secondary" type="button" data-act="portal">পোর্টালে যান ${icon("external")}</button></section>
        </div>
        <div class="pf-panel hidden" data-panel="edit">
          <div class="pf-section-head"><div><h3>প্রোফাইল সম্পাদনা</h3><p class="pf-muted">পূর্ণ নাম আবশ্যক। বাকি তথ্য চাইলে যোগ করুন।</p></div></div>
          <form class="pf-form" novalidate></form>
        </div>
        <div class="pf-panel hidden" data-panel="account">
          <div class="pf-section-head"><div><h3>অ্যাকাউন্ট সেটিংস</h3><p class="pf-muted">লগইন ও নিরাপত্তা পরিচালনা করুন।</p></div></div>
          ${card("লগইন ও নিরাপত্তা","আপনার অ্যাকাউন্টের তথ্য",`
            <div class="pf-setting"><div><strong>ইমেইল ঠিকানা</strong><p class="pf-muted" data-id="accountEmail"></p></div><span class="pf-tag" data-id="verification"></span></div>
            <div class="pf-setting"><div><strong>পাসওয়ার্ড</strong><p class="pf-muted">ইমেইলে পাসওয়ার্ড পরিবর্তনের লিংক পাঠানো হবে।</p></div><button class="pf-secondary" type="button" data-act="reset">পাসওয়ার্ড বদলান</button></div>
            <div class="pf-setting"><div><strong>অ্যাকাউন্ট আইডি</strong><p class="pf-muted pf-uid" data-id="uid"></p></div><button class="pf-secondary" type="button" data-act="copy">কপি</button></div>
            <div class="pf-setting"><div><strong>লগআউট</strong><p class="pf-muted">এই ডিভাইস থেকে বের হয়ে যান।</p></div><button class="pf-danger" type="button" data-act="logout">লগআউট</button></div>`)}
        </div>
      </main>
    </div>
  </div>`;
  document.body.append(view);
  const reminder=document.createElement("dialog");
  reminder.id="profileCompletionReminder";reminder.className="pf-reminder-dialog";
  reminder.setAttribute("aria-labelledby","pfReminderTitle");reminder.setAttribute("aria-describedby","pfReminderIntro");
  reminder.innerHTML=`<div class="pf-reminder-head"><span class="pf-reminder-symbol">${icon("user")}</span><h2 id="pfReminderTitle">প্রোফাইলটি সম্পূর্ণ করুন</h2></div>
    <p id="pfReminderIntro">প্রোফাইলের কিছু প্রাথমিক তথ্য এখনও যোগ করা হয়নি। চাইলে এখনই সেগুলো পূরণ করতে পারেন।</p>
    <div class="pf-reminder-progress"><div class="pf-reminder-progress-label"><span>প্রোফাইল সম্পূর্ণতা</span><strong id="pfReminderPercent"></strong></div><progress id="pfReminderBar" max="100" aria-label="প্রোফাইল সম্পূর্ণতা"></progress></div>
    <p id="pfReminderMissingLabel">প্রাথমিক তথ্যের তালিকা</p><ul class="pf-reminder-list" id="pfReminderMissing"></ul>
    <p class="pf-reminder-note">পূর্ণ নাম ছাড়া বাকি তথ্য ঐচ্ছিক। আপনি পরে পূরণ করলেও পোর্টাল ব্যবহার করতে পারবেন।</p>
    <div class="pf-reminder-actions"><button type="button" class="pf-reminder-primary" id="pfReminderEdit" autofocus>প্রোফাইল সম্পাদনা করুন</button><button type="button" class="pf-reminder-secondary" id="pfReminderLater">পরে করব</button></div>`;
  document.body.append(reminder);
  const el = id => view.querySelector(`[data-id="${id}"]`);
  const form = view.querySelector("form");
  const facts=new Map(),about=el("about");
  GROUPS.forEach(([title, subtitle, fields],index)=>{
    const symbol=GROUP_ICONS[index];
    const section=document.createElement("section");section.className="pf-card";
    section.innerHTML=`<div class="pf-heading"><div class="pf-heading-title"><span class="pf-heading-icon">${icon(symbol)}</span><div><h3>${title}</h3><p class="pf-muted">${subtitle}</p></div></div></div><div class="pf-content"><dl class="pf-facts"></dl></div>`;
    const dl=section.querySelector("dl");
    for(const [key,label,type] of fields){
      const item=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
      item.className="pf-fact";if(type==="area"||key==="goal")item.classList.add("pf-fact-wide");
      dt.textContent=label;dd.textContent="যোগ করা হয়নি";dd.className="pf-empty";item.append(dt,dd);dl.append(item);facts.set(key,dd);
    }
    about.append(section);
    const part=document.createElement("section");part.className="pf-card";
    part.innerHTML=`<div class="pf-heading"><div class="pf-heading-title"><span class="pf-heading-icon">${icon(symbol)}</span><div><h3>${title}</h3><p class="pf-muted">${subtitle}</p></div></div></div><div class="pf-content pf-fields"></div>`;
    for(const [key,label,type,max] of fields){
      const wrap=document.createElement("label");wrap.textContent=label+(key==="name"?" *":"");
      if(type==="area"||key==="goal")wrap.classList.add("pf-wide");
      if(["name","phone","guardianPhone","school","college"].includes(key))wrap.classList.add("pf-mobile-wide");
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
  });
  const footer=document.createElement("div");footer.className="pf-form-footer";
  footer.innerHTML='<p class="pf-muted" data-id="formState">পরিবর্তন না করলে সংরক্ষণের প্রয়োজন নেই।</p><button class="pf-secondary" type="button" data-act="cancelEdit">বাতিল</button><button class="pf-action" type="submit" data-id="save">সংরক্ষণ করুন</button>';
  form.append(footer);

  let user=null, data={}, ready=false, dirty=false, busy=false, photoBusy=false, loading=false, pendingPhoto="", currentTab="about", generation=0, oldOverflow="", opener=null, renderedAvatarKey=null, loadFailed=false;
  // A page visit may show at most one reminder per signed-in account. No
  // identifier, dismissal state, or profile data is persisted to storage.
  const checkedThisVisit=new Set();
  let profileOpenVersion=0,reminderSession=null;
  function dismissCompletionReminder(owner=null,{restoreFocus=true}={}){
    if(!reminderSession||(owner&&reminderSession.owner!==owner))return;
    const {previousOverflow,previousFocus}=reminderSession;reminderSession=null;
    if(reminder.open)reminder.close();
    reminder.querySelector("#pfReminderMissing").replaceChildren();reminder.querySelector("#pfReminderPercent").textContent="";reminder.querySelector("#pfReminderBar").value=0;
    document.body.style.overflow=previousOverflow;
    if(restoreFocus&&previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
  }
  reminder.addEventListener("cancel",event=>{event.preventDefault();dismissCompletionReminder();});
  reminder.addEventListener("keydown",event=>{
    if(event.key!=="Tab")return;
    const buttons=[...reminder.querySelectorAll("button:not(:disabled)")];
    if(!buttons.length)return;
    if(event.shiftKey&&document.activeElement===buttons[0]){event.preventDefault();buttons.at(-1).focus();}
    else if(!event.shiftKey&&document.activeElement===buttons.at(-1)){event.preventDefault();buttons[0].focus();}
  });
  reminder.addEventListener("close",()=>dismissCompletionReminder());
  reminder.querySelector("#pfReminderLater").onclick=()=>dismissCompletionReminder();
  reminder.querySelector("#pfReminderEdit").onclick=()=>{
    const session=reminderSession;
    if(!session||user!==session.owner||auth.currentUser!==session.owner||!session.eligible()){dismissCompletionReminder();return;}
    const {profileData,firstMissing}=session;
    dismissCompletionReminder(null,{restoreFocus:false});
    data=profileData;ready=true;loadFailed=false;fill();render();
    openProfile("edit");
    const target=form.elements[firstMissing];
    if(target&&!target.disabled&&target.getClientRects().length){target.scrollIntoView({block:"center",behavior:"auto"});target.focus({preventScroll:true});}
  };
  const visible=()=>!view.classList.contains("hidden");
  const say=(text,tone="info")=>{const msg=el("msg");msg.textContent=text;msg.dataset.tone=tone;msg.classList.toggle("hidden",!text);};
  const alertError=(text)=>{say(text,"error");el("msg").scrollIntoView({block:"nearest"});};
  function fill(){
    for(const [k] of FIELDS) {
      const input=form.elements[k], val=String(data[k]||"");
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
    for(const button of view.querySelectorAll('[data-tab="edit"]'))button.disabled=locked;
    el("save").textContent=busy?"সংরক্ষণ হচ্ছে…":"সংরক্ষণ করুন";
    el("formState").textContent=dirty?"সংরক্ষণ না করা পরিবর্তন রয়েছে।":"সব পরিবর্তন সংরক্ষিত।";
    for(const b of view.querySelectorAll('[data-act="choosePhoto"],[data-act="removePhoto"],[data-act="savePhoto"],[data-act="cancelPhoto"]')) {
      b.disabled=locked || (b.dataset.act==="removePhoto"&&!data.photo) || (b.dataset.act==="savePhoto"&&!pendingPhoto);
    }
    el("photoButtonLabel").textContent=data.photo?"ছবি বদলান":"ছবি যোগ করুন";
    form.dataset.dirty=String(dirty);view.dataset.photoPending=String(!!pendingPhoto);
    el("loading").classList.toggle("hidden",!loading);el("retry").classList.toggle("hidden",!loadFailed||loading||ready);
    about.classList.toggle("hidden",!ready);
    el("file").disabled=locked;view.setAttribute("aria-busy",String(busy||photoBusy||loading));
  }
  function render(){
    if(!user)return;
    const name=String(data.name||user.email||"শিক্ষার্থী");
    el("title").textContent=name; el("email").textContent=user.email||"";
    el("sub").textContent=[data.className,data.college||data.school].filter(Boolean).join(" · ")||"শিক্ষার্থী প্রোফাইল";
    const avatar=el("avatar"),initial=[...name][0]?.toUpperCase()||"?";
    const avatarKey=photoOK(data.photo)?data.photo:"initial:"+initial;
    if(renderedAvatarKey!==avatarKey){
      renderedAvatarKey=avatarKey;
      if(photoOK(data.photo)){const img=new Image();img.src=data.photo;img.alt="প্রোফাইল ছবি";img.width=70;img.height=70;img.decoding="async";avatar.replaceChildren(img);}
      else avatar.textContent=initial;
    }
    const pct=profileCompletionPercent(data);
    el("bar").value=pct;el("pct").textContent=pct+"%";
    el("completionHint").textContent=pct===100?"আপনার প্রোফাইল সম্পূর্ণ!":"চাইলে বাকি তথ্য পূরণ করুন।";
    for(const [k] of FIELDS){const dd=facts.get(k),value=data[k]||"যোগ করা হয়নি";if(dd.textContent!==value)dd.textContent=value;dd.classList.toggle("pf-empty",!data[k]);}
    el("accountEmail").textContent=user.email||"—";el("uid").textContent=user.uid;
    el("verification").textContent=user.emailVerified?"যাচাইকৃত":"যাচাই হয়নি";
    syncControls();
  }
  function clearPreview(){
    pendingPhoto="";el("preview").removeAttribute("src");el("photoReview").classList.add("hidden");syncControls();
  }
  async function load(){
    if(!user||loading)return;
    const u=user, token=generation; loading=true;ready=false;loadFailed=false;syncControls();say("");
    try{
      const [p,s]=await Promise.all([getDoc(doc(db,"profiles",u.uid)),getDoc(doc(db,"students",u.uid))]);
      if(token!==generation)return;
      const base=s.exists()?{name:s.data().name,phone:s.data().phone}:{};
      data={...base,...(p.exists()?p.data():{})};ready=true;fill();render();say("");
    } catch(err) {
      console.error(err);if(token!==generation)return;loadFailed=true;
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
    currentTab=name;view.dataset.tab=name;
    view.querySelectorAll("[data-panel]").forEach(p=>p.classList.toggle("hidden",p.dataset.panel!==name));
    view.querySelectorAll(".pf-nav [data-tab]").forEach(b=>{if(b.dataset.tab===name)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
    if(scroll)view.scrollTo({top:0,behavior:"auto"});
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
  form.oninput=()=>{dirty=FIELDS.some(([k])=>form.elements[k].value!==String(data[k]||""));syncControls();};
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
      case "retry":load();break;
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
    generation++;dismissCompletionReminder(null,{restoreFocus:false});close();user=u;data={};ready=false;dirty=false;busy=false;photoBusy=false;loading=false;loadFailed=false;renderedAvatarKey=null;
    el("avatar").replaceChildren();for(const key of ["title","sub","email","accountEmail","uid","verification"])el(key).textContent="";
    for(const dd of facts.values()){dd.textContent="যোগ করা হয়নি";dd.classList.add("pf-empty");}
    el("bar").value=0;el("pct").textContent="0%";el("completionHint").textContent="প্রয়োজনীয় তথ্য পূরণ করুন";form.reset();clearPreview();say("");syncControls();
  });
  function openProfile(initialTab="about"){
    if(!user)return;
    profileOpenVersion++;checkedThisVisit.add(user.uid);
    dismissCompletionReminder(null,{restoreFocus:false});
    if(!visible()){opener=document.activeElement;oldOverflow=document.body.style.overflow;view.classList.remove("hidden");document.body.style.overflow="hidden";view.scrollTop=0;showTab(initialTab==="edit"?"edit":"about",{scroll:false});view.focus();}
    if(ready){if(!dirty)fill();render();return;}
    data={};render();load();
  }
  openProfile.considerCompletion=async(owner,registration,eligible)=>{
    // Only the authenticated owner, with a fresh successful registration and
    // role lookup from app.js, can be considered. A successfully read but absent
    // registration document is normal for some legacy Firebase Auth accounts:
    // the portal already treats those non-admin accounts as students.
    // Never treat a failed or cached-only read as proof of incompleteness.
    if(!owner||owner!==user||owner!==auth.currentUser||!registration||registration.metadata?.fromCache||!eligible()||checkedThisVisit.has(owner.uid))return;
    checkedThisVisit.add(owner.uid);
    const token=generation,openVersion=profileOpenVersion;
    try{
      const saved=await getDocFromServer(doc(db,"profiles",owner.uid));
      if(generation!==token||profileOpenVersion!==openVersion||user!==owner||auth.currentUser!==owner||!eligible()||visible())return;
      const base=registration.exists()?registration.data():{};
      const profileData={name:base.name,phone:base.phone,...(saved.exists()?saved.data():{})};
      const missing=missingProfileBasics(profileData);
      if(!missing.length)return;
      // Don't interrupt another dialog or a student already entering data.
      if(document.querySelector("dialog[open]")||!document.getElementById("loginModal")?.classList.contains("hidden")||document.activeElement?.matches("input,select,textarea,[contenteditable]"))return;
      const pct=profileCompletionPercent(profileData);
      reminder.querySelector("#pfReminderPercent").textContent=pct+"%";
      reminder.querySelector("#pfReminderBar").value=pct;
      const list=reminder.querySelector("#pfReminderMissing");list.replaceChildren();
      for(const item of missing){const li=document.createElement("li");li.textContent=item.label+(item.required?" (আবশ্যক)":" (ঐচ্ছিক)");list.append(li);}
      reminderSession={owner,profileData,firstMissing:missing[0].key,eligible,previousFocus:document.activeElement,previousOverflow:document.body.style.overflow};
      try{reminder.showModal();document.body.style.overflow="hidden";}
      catch(err){dismissCompletionReminder(null,{restoreFocus:false});console.warn("Profile reminder unavailable",err.code||err.name);}
    }catch(err){
      // Missing permission, connection, or a failed profile read is not an
      // incomplete profile; manual profile opening keeps its existing errors.
      console.warn("Profile reminder check unavailable",err.code||err.name);
    }
  };
  openProfile.dismissCompletionReminder=(owner)=>dismissCompletionReminder(owner,{restoreFocus:false});
  return openProfile;
}
