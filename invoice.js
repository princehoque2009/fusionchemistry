/* FCC payment receipts: rendered locally, only from a confirmed server record.
   No receipt URL, upload, or change to a payment or its stored receipt. */
const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icon = '<svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>';
export const invoiceAvailable = p => p?.status === "approved" && typeof p.receiptNo === "string" && !!p.receiptNo.trim();
export const invoiceButton = (id, admin = false) => admin
  ? `<button type="button" class="adm-btn ghost fcc-invoice-link" data-admin-action="payment-invoice" data-record="${escape(id)}">${icon} ইনভয়েস</button>`
  : `<button type="button" class="btn outline small fcc-invoice-link" data-invoice="${escape(id)}">${icon} ইনভয়েস</button>`;

const timestamp = t => t?.toDate?.() ?? (Number.isFinite(t?.seconds) ? new Date(t.seconds * 1000) : null);
const date = t => {
  const d = timestamp(t);
  return d && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat("bn-BD", {dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Dhaka"}).format(d) : "তারিখ পাওয়া যায়নি";
};
const amount = n => "৳ " + Number(n).toLocaleString("en-BD", {minimumFractionDigits:2,maximumFractionDigits:2});
const label = m => m === "admission" ? "ভর্তি ফি" : `${m} মাসের বেতন`;
const method = m => ({bKash:"বিকাশ (bKash)",Nagad:"নগদ (Nagad)","Office Cash":"অফিসে নগদ"})[m] || m;

// Match the existing immutable receipt to the currently approved payment.
// The payment is re-read from Firestore, not trusted from the displayed row.
export function confirmedReceipt(payment, paymentId, receipts) {
  if (!invoiceAvailable(payment) || !Number.isFinite(Number(payment.amount)) || Number(payment.amount) <= 0) return null;
  return receipts.find(r => r.paymentId === paymentId && r.receiptNo === payment.receiptNo &&
    r.uid === payment.uid && r.feeId === payment.feeId && r.month === payment.month &&
    r.method === payment.method && Number(r.amount) === Number(payment.amount) && timestamp(r.createdAt)) || null;
}

let revision = 0;
export function closeInvoice() {
  revision++;
  const dialog = document.getElementById("fccInvoiceDialog");
  if (dialog?.open) dialog.close();
  dialog?.remove();
}
export async function openInvoice({load, validSession, notify}) {
  closeInvoice();
  const run = revision;
  const dialog = document.createElement("dialog");
  dialog.id = "fccInvoiceDialog";
  dialog.setAttribute("aria-labelledby", "fccInvoiceTitle");
  dialog.innerHTML = `<div class="fcc-invoice-controls"><div><strong id="fccInvoiceTitle">পেমেন্ট ইনভয়েস</strong><small>যাচাইকৃত পেমেন্টের রসিদ</small></div><button class="payment-close" type="button" aria-label="বন্ধ করুন">×</button></div>
  <div class="fcc-invoice-content" role="status" aria-live="polite"><p class="fcc-invoice-loading">রসিদ যাচাই হচ্ছে…</p></div>
  <div class="fcc-invoice-actions" hidden><button type="button" class="btn fcc-invoice-print"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6zM18 12h1"/></svg> PDF / প্রিন্ট</button><small>প্রিন্ট অপশনে PDF হিসেবে সংরক্ষণ করতে পারবেন।</small></div>`;
  document.body.append(dialog);
  dialog.querySelector(".payment-close").onclick = closeInvoice;
  dialog.addEventListener("close", () => { if (document.getElementById("fccInvoiceDialog") === dialog) closeInvoice(); }, {once:true});
  dialog.showModal();
  try {
    const {receipt:r, student} = await load();
    if (run !== revision || !dialog.isConnected || !dialog.open || !validSession()) return;
    if (!r) throw new Error("অনুমোদিত রসিদটি পাওয়া যায়নি। শিক্ষককে জানান।");
    const content = dialog.querySelector(".fcc-invoice-content");
    content.removeAttribute("role"); content.removeAttribute("aria-live");
    const person = student?.name || "নাম পাওয়া যায়নি";
    const facts = [
      ["রসিদ নম্বর",r.receiptNo], ["ইস্যুর তারিখ",date(r.createdAt)],
      ["শিক্ষার্থী",person], ["শিক্ষার্থী আইডি",r.uid],
      ["পেমেন্ট মাধ্যম",method(r.method)], ...(r.trxId && r.method !== "Office Cash" ? [["Transaction ID",r.trxId]] : [])
    ];
    content.innerHTML = `<article class="fcc-invoice-paper" data-copy-allow>
      <header class="fcc-invoice-brand"><img src="logo.webp" alt="Fusion Chemistry Care" width="64" height="64"><div><h2>Fusion Chemistry Care</h2><p>LEARN · PRACTICE · SUCCEED</p></div></header>
      <div class="fcc-invoice-heading"><div><span>PAYMENT RECEIPT</span><h3>পেমেন্ট রসিদ</h3></div><span class="fcc-invoice-paid"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m5 12 4 4L19 6"/></svg> পরিশোধিত</span></div>
      <dl class="fcc-invoice-facts">${facts.map(([k,v])=>`<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join("")}</dl>
      <div class="fcc-invoice-row fcc-invoice-row-label"><span>বিবরণ</span><span>প্রাপ্ত টাকা (BDT)</span></div>
      <div class="fcc-invoice-row"><strong>${escape(label(r.month))}</strong><strong>${amount(r.amount)}</strong></div>
      <div class="fcc-invoice-total"><span>মোট প্রাপ্ত টাকা<br><small>Total received</small></span><strong>${amount(r.amount)}</strong></div>
      <p class="fcc-invoice-note">এই রসিদটি অ্যাডমিন কর্তৃক যাচাইকৃত পেমেন্টের জন্য স্বয়ংক্রিয়ভাবে ইস্যু করা হয়েছে। এটি কেবল এই লেনদেনের প্রাপ্ত অর্থ নিশ্চিত করে।</p>
      <div class="fcc-invoice-footer"><strong>Fusion Chemistry Care</strong><span>হাজী মার্কেট, টি এন টি রোড, শৈলকুপা, ঝিনাইদহ</span><span>01307636781 · fusionchemistrycare@gmail.com</span><span>fusionchemistrycare.vercel.app</span></div>
    </article>`;
    await Promise.allSettled([document.fonts.ready,content.querySelector("img").decode()]);
    if (run !== revision || !dialog.isConnected || !dialog.open || !validSession()) return;
    dialog.querySelector(".fcc-invoice-actions").hidden = false;
    dialog.querySelector(".fcc-invoice-print").onclick = () => {
      if (!validSession() || run !== revision) { closeInvoice(); return; }
      const previousTitle = document.title;
      document.title = "FCC-" + String(r.receiptNo).replace(/^FCC-/,"").replace(/[^\w-]/g,"_");
      const restore = () => { document.title = previousTitle; window.removeEventListener("afterprint", restore); };
      window.addEventListener("afterprint", restore, {once:true});
      try { window.print(); } catch { restore(); notify("প্রিন্ট করা যায়নি। আবার চেষ্টা করুন।"); }
    };
  } catch (err) {
    if (run !== revision || !dialog.isConnected || !dialog.open || !validSession()) return;
    dialog.querySelector(".fcc-invoice-content").textContent = err?.message?.startsWith("অনুমোদিত রসিদ") ? err.message : "রসিদ লোড করা যায়নি। ইন্টারনেট সংযোগ বা অনুমতি যাচাই করে আবার চেষ্টা করুন।";
  }
}
