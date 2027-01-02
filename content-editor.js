// One editor for all public content types. No writes before an explicit save.
const definitions = {
  notices:{label:"নোটিশ",fields:[["title","শিরোনাম","text",140],["body","বিস্তারিত","textarea"]]},
  news:{label:"খবর / ঘোষণা",fields:[["title","খবর / ঘোষণা","text",180]]},
  galleryPhotos:{label:"গ্যালারির ছবি",fields:[["title","ছবির শিরোনাম","text"]]},
  galleryVideos:{label:"ভিডিও",fields:[["title","ভিডিওর শিরোনাম","text"],["url","ভিডিও লিংক","url"]]},
  liveClasses:{label:"লাইভ ক্লাস",fields:[["title","ক্লাসের নাম","text"],["date","তারিখ ও সময়","datetime-local"],["url","ক্লাস লিংক","url"],["details","বিবরণ","textarea",0,false]]}
};
const photoTypes = ["image/jpeg","image/png","image/webp","image/gif","image/bmp","image/avif"];
export const isContentCollection = name => Object.hasOwn(definitions,name);
export function initContentEditor({activeAdmin,read,save,compressImage,imageSrc,safeUrl,youtubeEmbed,onSaved,onNotify,friendly}) {
  const dialog=document.createElement("dialog");
  dialog.id="contentEditDialog";dialog.className="fcc-content-editor";
  dialog.setAttribute("aria-labelledby","contentEditTitle");
  dialog.innerHTML='<header><div><p class="fcc-editor-kicker">প্রকাশিত কনটেন্ট</p><h2 id="contentEditTitle">সম্পাদনা করুন</h2></div><button type="button" class="fcc-editor-close" aria-label="বন্ধ করুন">×</button></header><form><div class="fcc-editor-fields"></div><p class="fcc-editor-status" role="status" aria-live="polite"></p><footer><button type="button" class="btn outline fcc-editor-cancel">বাতিল</button><button type="submit" class="btn fcc-editor-save">পরিবর্তন সংরক্ষণ</button></footer></form>';
  document.body.append(dialog);
  const form=dialog.querySelector("form"),fields=form.querySelector(".fcc-editor-fields"),status=form.querySelector(".fcc-editor-status"),submit=form.querySelector(".fcc-editor-save"),cancel=form.querySelector(".fcc-editor-cancel"),closeBtn=dialog.querySelector(".fcc-editor-close");
  let session=null;
  function note(message,error=false){status.textContent=message;status.classList.toggle("error",error);}
  function busy(value){if(session)session.busy=value;submit.disabled=value;cancel.disabled=value;closeBtn.disabled=value;fields.querySelectorAll("input,textarea").forEach(x=>x.disabled=value);}
  function close(force=false){
    if(session?.busy&&!force)return;
    const old=session;session=null;
    if(dialog.open)dialog.close();
    fields.replaceChildren();note("");submit.disabled=true;cancel.disabled=false;closeBtn.disabled=false;
    if(old){document.body.style.overflow=old.overflow;if(!force&&old.opener?.isConnected)old.opener.focus({preventScroll:true});}
  }
  function valid(s){return session===s&&activeAdmin()===s.owner;}
  closeBtn.onclick=cancel.onclick=()=>close();
  dialog.addEventListener("cancel",event=>{event.preventDefault();close();});
  dialog.addEventListener("keydown",event=>{
    if(event.key!=="Tab")return;
    const controls=[...dialog.querySelectorAll("button:not(:disabled),input:not(:disabled),textarea:not(:disabled)")].filter(x=>x.getClientRects().length);
    if(!controls.length){event.preventDefault();return;}
    if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1).focus();}
    else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0].focus();}
  });
  function addInput(key,label,type,max,required=true,value=""){
    const wrap=document.createElement("label"),control=document.createElement(type==="textarea"?"textarea":"input");
    wrap.textContent=label;control.name=key;control.required=required;
    if(type==="textarea")control.rows=4;else control.type=type;
    if(max)control.maxLength=max;
    control.value=typeof value==="string"?value:"";
    wrap.append(control);fields.append(wrap);
    return control;
  }
  async function open(name,id){
    const owner=activeAdmin(),kind=definitions[name];
    if(!owner||!isContentCollection(name)||!id||session||dialog.open||document.querySelector("dialog[open]"))return;
    const s={owner,name,id,opener:document.activeElement,overflow:document.body.style.overflow,busy:false};
    session=s;fields.replaceChildren();dialog.querySelector("#contentEditTitle").textContent=kind.label+" সম্পাদনা";
    dialog.showModal();document.body.style.overflow="hidden";busy(true);note("কনটেন্ট লোড হচ্ছে…");
    try{
      const data=await read(name,id);
      if(!valid(s))return;
      if(!data)throw new Error("এই কনটেন্টটি আর নেই।");
      s.base=data;
      for(const [key,label,type,max,required] of kind.fields)addInput(key,label,type,max,required,data[key]);
      if(name==="galleryPhotos"){
        const url=imageSrc(data.url);
        if(url){
          const preview=document.createElement("img");preview.className="fcc-editor-photo";preview.alt="বর্তমান ছবি";preview.src=url;
          fields.append(preview);
        }
        const input=addInput("file","ছবি পরিবর্তন (ঐচ্ছিক, সর্বোচ্চ 8 MB)","file",0,false);input.accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif";
        const hint=document.createElement("p");hint.className="fcc-editor-hint";hint.textContent="নতুন ছবি না দিলে বর্তমান ছবি অপরিবর্তিত থাকবে।";fields.append(hint);
      }
      busy(false);note("");form.elements.title.focus();
    }catch(err){
      if(!valid(s))return;
      busy(false);submit.disabled=true;note(friendly(err),true);
    }
  }
  form.addEventListener("submit",async event=>{
    event.preventDefault();const s=session;
    if(!s||s.busy||!s.base||!valid(s)||!form.reportValidity())return;
    const values=new FormData(form),patch={};
    try{
      for(const [key,label,type,max,required] of definitions[s.name].fields){
        const val=String(values.get(key)||"").trim();
        if(required!==false&&!val)throw new Error(label+" লিখুন।");
        if(max&&val.length>max)throw new Error(label+" খুব দীর্ঘ।");
        patch[key]=val;
      }
      if(s.name==="galleryVideos"){
        // Do not break legacy direct video URLs when changing only the title.
        if(patch.url!==s.base.url){patch.url=safeUrl(patch.url);if(!youtubeEmbed(patch.url))throw new Error("সঠিক YouTube ভিডিও লিংক দিন।");}
      }
      if(s.name==="liveClasses"){
        if(!patch.date||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(patch.date))throw new Error("সঠিক তারিখ ও সময় দিন।");
        if(patch.url!==s.base.url){patch.url=safeUrl(patch.url);if(!patch.url||!patch.url.startsWith("https://"))throw new Error("সঠিক https ক্লাস লিংক দিন।");}
      }
      busy(true);note("সংরক্ষণ হচ্ছে…");
      const file=values.get("file");
      if(s.name==="galleryPhotos"&&file?.size){
        if(file.size>8*1024*1024||!photoTypes.includes(file.type))throw new Error("সঠিক ছবি নির্বাচন করুন (সর্বোচ্চ 8 MB)।");
        patch.url=await compressImage(file,1280,300000);
      }
      if(!valid(s))return;
      const changed=Object.fromEntries(Object.entries(patch).filter(([key,val])=>val!==String(s.base[key]??"")));
      if(!Object.keys(changed).length){busy(false);note("কোনো পরিবর্তন করা হয়নি।");return;}
      await save(s.name,s.id,s.owner,s.base,changed);
      if(!valid(s))return;
      onSaved?.(s.name,s.id,{...s.base,...changed});busy(false);close();onNotify("কনটেন্ট আপডেট হয়েছে।");
    }catch(err){if(valid(s)){busy(false);note(friendly(err),true);}}
  });
  return {open,clear:()=>close(true)};
}
