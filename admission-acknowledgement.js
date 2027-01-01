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

// Return only the few fields needed in this document; no photos, phone, UID,
// addresses, family information, or payment details from the application.
export function confirmedApplication(application, ownerUid) {
  if (!ownerUid || application?.uid !== ownerUid || !acknowledgementAvailable(application)) return null;
  const submitted = date(application.createdAt);
  const status = Object.hasOwn(statuses,application.status) ? statuses[application.status] : "";
  if (!submitted || !status || typeof application.fullName !== "string" || !application.fullName.trim() ||
      typeof application.course !== "string" || !application.course.trim()) return null;
  return {
    reference: application.applicationNo,
    name: application.fullName,
    course: application.course,
    academicYear: String(application.academicYear || "Not recorded"),
    submitted, status
  };
}
export function buildAcknowledgementPaper(a) {
  const paper = document.createElement("article");
  paper.className = "fcc-invoice-paper fcc-ack-paper";
  paper.setAttribute("data-copy-allow", "");
  paper.innerHTML = `
    <header class="fcc-invoice-brand">
      <div class="fcc-invoice-issuer"><img src="/logo.webp" alt="Fusion Chemistry Care" width="72" height="72"><div><strong>Fusion Chemistry Care</strong><span>Hazi Market, T N T Road</span><span>Shailkupa, Jhenaidah, Bangladesh</span><span>01307636781 · fusionchemistrycare@gmail.com</span></div></div>
      <div class="fcc-invoice-reference"><span>APPLICATION REFERENCE</span><strong>${escape(a.reference)}</strong><span>Student copy</span></div>
    </header>
    <div class="fcc-ack-heading"><span>ONLINE ADMISSIONS</span><h2>Application Acknowledgement</h2><p>অনলাইন ভর্তি আবেদন প্রাপ্তির স্বীকৃতিপত্র</p></div>
    <p class="fcc-ack-statement">Fusion Chemistry Care acknowledges receipt of the online application identified above. This document confirms submission to the FCC portal, not admission or enrolment.</p>
    <section class="fcc-ack-facts" aria-label="Application details">
      <h3>Application details</h3>
      <dl>
        <div><dt>Applicant name</dt><dd>${escape(a.name)}</dd></div>
        <div><dt>Course applied for</dt><dd>${escape(a.course)}</dd></div>
        <div><dt>Academic year</dt><dd>${escape(a.academicYear)}</dd></div>
        <div><dt>Submitted on (Dhaka time)</dt><dd>${escape(a.submitted)}</dd></div>
        <div><dt>Application status at download</dt><dd>${escape(a.status)}</dd></div>
      </dl>
    </section>
    <section class="fcc-ack-instructions">
      <h3>For the applicant</h3>
      <p>Present this copy to your teacher or the FCC office. The application reference allows FCC staff to locate and verify the online submission. Check the student portal and follow the teacher's instructions about review, fees and next steps.</p>
      <p><strong>শিক্ষকের কাছে এই PDF বা প্রিন্ট কপি উপস্থাপন করুন।</strong> আবেদন নম্বর দিয়ে শিক্ষক আপনার আবেদন যাচাই করতে পারবেন।</p>
    </section>
    <p class="fcc-ack-disclaimer"><strong>Important:</strong> This is not an admission confirmation, enrolment certificate or proof of payment. The current portal record is authoritative.</p>
    <div class="fcc-invoice-footer"><div><strong>Fusion Chemistry Care</strong><span>System-generated online application acknowledgement. Verify using the application reference in the FCC administration portal.</span><span>fusionchemistrycare.vercel.app</span></div><span class="fcc-invoice-page">Page 1</span></div>`;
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
