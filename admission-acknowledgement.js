/* An application acknowledgement is not an admission decision or payment receipt.
   Only a freshly read, access-checked Firestore application reaches the renderer. */
const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icon = '<svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>';
const statuses = {
  pending: "Submitted / Awaiting review",
  awaiting_payment: "Admission fee due",
  approved: "Approved (portal record)",
  rejected: "Not approved (portal record)"
};
const date = t => {
  const d = t?.toDate?.() ?? (Number.isFinite(t?.seconds) ? new Date(t.seconds * 1000) : null);
  return d && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat("en-GB", {
    dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Dhaka"
  }).format(d) : "";
};
export const acknowledgementAvailable = a => typeof a?.applicationNo === "string" && !!a.applicationNo.trim();
export const acknowledgementButton = (id, admin=false) => admin ? `<button type="button" class="adm-btn ghost fcc-ack-button" data-admin-action="admission-acknowledgement" data-record="${escape(id)}">${icon} স্বীকৃতিপত্র PDF</button>` : `<button type="button" class="btn outline small fcc-ack-button" data-admission-ack="${escape(id)}">${icon} আবেদন স্বীকৃতিপত্র PDF</button>`;

// Copy the submitted admission fields only. The PDF contains no login credentials,
// internal UID, payment data, or unrelated profile records.
const field = (v, fallback="Not provided") => typeof v==="string"&&v.trim()?v.trim():fallback;
const photo = v => typeof v==="string"&&v.length<=150000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(v)?v:"";
export function confirmedApplication(application, ownerUid) {
  if (!ownerUid || application?.uid !== ownerUid || !acknowledgementAvailable(application)) return null;
  const submitted = date(application.createdAt);
  const status = Object.hasOwn(statuses,application.status) ? statuses[application.status] : "";
  if (!submitted || !status || !field(application.fullName,"") || !field(application.course,"")) return null;
  return {
    reference: application.applicationNo, name: application.fullName,
    course: application.course, academicYear: field(application.academicYear),
    submitted, status, photo:photo(application.photoData),
    dob:field(application.dateOfBirth||application.dob), phone:field(application.phone),
    father:field(application.fatherName), mother:field(application.motherName),
    guardian:field(application.guardian||application.guardianName), guardianPhone:field(application.guardianPhone),
    institution:field(application.institution), className:field(application.className||application.currentClass),
    exam:field(application.previousExam), result:field(application.previousResult), address:field(application.address)
  };
}
const fact = (label,value,wide=false) => `<div${wide?' class="fcc-ack-wide"':''}><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`;
export function buildAcknowledgementPaper(a) {
  const paper = document.createElement("article");
  paper.className = "fcc-invoice-paper fcc-ack-paper";
  paper.setAttribute("data-copy-allow", "");
  paper.innerHTML = `
    <header class="fcc-ack-letterhead">
      <div class="fcc-ack-issuer"><img src="/logo.webp" alt="Fusion Chemistry Care" width="68" height="68"><div><strong>Fusion Chemistry Care</strong><span>ফিউশন কেমিস্ট্রি কেয়ার</span><small>Hazi Market, T N T Road, Shailkupa, Jhenaidah</small><small>01307636781 · fusionchemistrycare@gmail.com</small></div></div>
      <div class="fcc-ack-reference"><small>APPLICATION REFERENCE</small><strong>${escape(a.reference)}</strong><span>Submitted: ${escape(a.submitted)} (BD)</span></div>
    </header>
    <div class="fcc-ack-heading"><span>ONLINE ADMISSIONS · OFFICIAL APPLICATION RECORD</span><h2>Admission Application</h2><p>ভর্তি আবেদনপত্র ও প্রাপ্তির স্বীকৃতি</p></div>
    <div class="fcc-ack-summary">
      <div><span>Application status</span><strong>${escape(a.status)}</strong></div>
      <div><span>Course applied for</span><strong>${escape(a.course)}</strong></div>
      <div><span>Academic year</span><strong>${escape(a.academicYear)}</strong></div>
    </div>
    <section class="fcc-ack-section fcc-ack-personal">
      <h3><span>01</span> Applicant information <small>শিক্ষার্থীর তথ্য</small></h3>
      <div class="fcc-ack-person-layout"><dl class="fcc-ack-grid">
        ${fact("Full name / পূর্ণ নাম",a.name,true)}
        ${fact("Date of birth",a.dob)}${fact("Mobile number",a.phone)}
        ${fact("Current & permanent address",a.address,true)}
      </dl><div class="fcc-ack-photo">${a.photo?`<img src="${escape(a.photo)}" alt="Applicant photograph">`:'<span>Photograph unavailable</span>'}<small>Applicant photo</small></div></div>
    </section>
    <section class="fcc-ack-section">
      <h3><span>02</span> Family & guardian <small>অভিভাবকের তথ্য</small></h3>
      <dl class="fcc-ack-grid">${fact("Father’s name",a.father)}${fact("Mother’s name",a.mother)}${fact("Guardian’s name",a.guardian)}${fact("Guardian’s mobile",a.guardianPhone)}</dl>
    </section>
    <section class="fcc-ack-section">
      <h3><span>03</span> Academic information <small>শিক্ষাগত তথ্য</small></h3>
      <dl class="fcc-ack-grid">${fact("Educational institution",a.institution,true)}${fact("Current class",a.className)}${fact("Previous examination",a.exam)}${fact("Previous result",a.result)}</dl>
    </section>
    <section class="fcc-ack-verification">
       <div><h3>For office use only</h3><p>Match the application reference and submitted information with the FCC admin portal before confirming admission. This document acknowledges submission only; it is not an admission confirmation or proof of payment.</p></div>
       <div class="fcc-ack-sign"><span>Teacher / authorized officer signature</span><span>Date</span></div>
    </section>
    <div class="fcc-ack-foot"><div><strong>Fusion Chemistry Care · Student application record</strong><span>System-generated from the online application. Keep this copy private and present it to the teacher for verification.</span><span>fusionchemistrycare.vercel.app</span></div><span>Page 1</span></div>`;
  return paper;
}

let inProgress = false;
export async function downloadApplicationAcknowledgement({button, load, validSession, notify}) {
  if (!validSession() || !button) return false;
  if (inProgress) { notify("একটি PDF তৈরি হচ্ছে। একটু অপেক্ষা করুন।"); return false; }
  inProgress = true;
  const original = button.innerHTML;
  button.disabled = true; button.textContent = "PDF তৈরি হচ্ছে…";
  try {
    const application = await load();
    if (!validSession()) return false;
    if (!application) { notify("যাচাই করা আবেদন পাওয়া যায়নি। পরে আবার চেষ্টা করুন।"); return false; }
    const paper = buildAcknowledgementPaper(application);
    const applicantPhoto = paper.querySelector(".fcc-ack-photo img");
    if(applicantPhoto) {
      try { await applicantPhoto.decode(); }
      catch { const label = document.createElement("span"); label.textContent = "Photograph unavailable"; applicantPhoto.replaceWith(label); }
    }
    const {downloadInvoice} = await import("./invoice-download.js");
    if (!validSession()) return false;
    return await downloadInvoice(paper, application.reference + "-Acknowledgement", validSession);
  } catch {
    if (validSession()) notify("স্বীকৃতিপত্র ডাউনলোড করা যায়নি। আবার চেষ্টা করুন।");
    return false;
  } finally {
    inProgress = false;
    if (validSession() && button.isConnected) { button.disabled = false; button.innerHTML = original; }
  }
}
