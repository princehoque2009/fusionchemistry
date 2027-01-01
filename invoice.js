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

let revision = 0, stopFit = () => {};
export function closeInvoice() {
  revision++;
  stopFit(); stopFit = () => {};
  document.querySelectorAll(".fcc-invoice-export").forEach(el=>el.remove());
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
  dialog.innerHTML = `<div class="fcc-invoice-controls"><div><strong id="fccInvoiceTitle">পেমেন্ট ইনভয়েস</strong><small>A4 · 210 × 297 mm</small></div><button class="payment-close" type="button" aria-label="বন্ধ করুন">×</button></div>
  <div class="fcc-invoice-content" role="status" aria-live="polite"><p class="fcc-invoice-loading">রসিদ যাচাই হচ্ছে…</p></div>
  <div class="fcc-invoice-actions" hidden><button type="button" class="btn fcc-invoice-download"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg> PDF ডাউনলোড</button><button type="button" class="btn outline fcc-invoice-zoom" aria-pressed="false">পূর্ণ আকার</button><small>সরাসরি A4 PDF ফাইল ডাউনলোড করুন।</small></div>`;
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
    const detail = r.month === "admission" ? "Admission fee" : "Monthly tuition";
    const contact = [student?.email,student?.phone].filter(v => typeof v === "string" && v.trim());
    content.innerHTML = `<div class="fcc-invoice-viewport"><article class="fcc-invoice-paper" data-copy-allow>
      <header class="fcc-invoice-brand">
        <div class="fcc-invoice-issuer"><img src="logo.webp" alt="Fusion Chemistry Care" width="72" height="72"><div><strong>Fusion Chemistry Care</strong><span>Hazi Market, T N T Road</span><span>Shailkupa, Jhenaidah, Bangladesh</span><span>01307636781 · fusionchemistrycare@gmail.com</span></div></div>
        <div class="fcc-invoice-reference"><strong>Invoice # ${escape(r.receiptNo)}</strong><span>Issue date</span><span>${escape(date(r.createdAt))}</span></div>
      </header>
      <div class="fcc-invoice-heading"><h2>Payment Invoice</h2><p>Thank you for your payment. This is your official FCC payment receipt.</p></div>
      <div class="fcc-invoice-facts">
        <section><h3>Bill to</h3><strong>${escape(person)}</strong>${contact.map(v=>`<span>${escape(v)}</span>`).join("")}<span class="fcc-invoice-muted">Student ID</span><span>${escape(r.uid)}</span></section>
        <section><h3>Details</h3><strong>${escape(detail)}</strong><span>${escape(label(r.month))}</span><span class="fcc-invoice-muted">Verified by FCC administration</span></section>
        <section><h3>Payment</h3><strong class="fcc-invoice-paid">Received · পরিশোধিত</strong><span>${escape(method(r.method))}</span>${r.trxId && r.method !== "Office Cash"?`<span class="fcc-invoice-muted">Transaction ID</span><span>${escape(r.trxId)}</span>`:""}</section>
      </div>
      <table class="fcc-invoice-table" aria-label="Payment items"><thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Price</th><th scope="col">Amount</th></tr></thead>
        <tbody><tr><td><strong>${escape(detail)}</strong><span>${escape(label(r.month))}</span></td><td>1</td><td>${amount(r.amount)}</td><td>${amount(r.amount)}</td></tr></tbody></table>
      <div class="fcc-invoice-totals"><div><span>Subtotal</span><span>${amount(r.amount)}</span></div><div><span>Amount received</span><span>${amount(r.amount)}</span></div><div class="fcc-invoice-total"><strong>Total paid (BDT)</strong><strong>${amount(r.amount)}</strong></div></div>
      <div class="fcc-invoice-footer"><div><strong>Fusion Chemistry Care</strong><span>System-generated receipt for a verified payment; it confirms only the amount received for this transaction.</span><span>fusionchemistrycare.vercel.app</span></div><span class="fcc-invoice-page">Page 1</span></div>
    </article></div>`;
    // Preserve the actual A4 document proportions, including the three columns,
    // on narrow screens. A full-size toggle permits reading small details.
    const viewport = content.querySelector(".fcc-invoice-viewport");
    const paper = viewport.querySelector(".fcc-invoice-paper");
    const zoom = dialog.querySelector(".fcc-invoice-zoom");
    let actualSize = false;
    const fit = () => {
      const pageWidth = 210 / 25.4 * 96;
      const scale = actualSize ? 1 : Math.min(1, viewport.clientWidth / pageWidth);
      paper.style.setProperty("--invoice-scale", String(Math.max(0.1,scale)));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(viewport);
    stopFit = () => observer.disconnect();
    zoom.onclick = () => { actualSize = !actualSize; zoom.setAttribute("aria-pressed", String(actualSize)); zoom.textContent = actualSize ? "পাতায় ফিট" : "পূর্ণ আকার"; fit(); if(!actualSize)viewport.scrollLeft=0; };
    fit();
    await Promise.allSettled([document.fonts.ready,content.querySelector("img").decode()]);
    if (run !== revision || !dialog.isConnected || !dialog.open || !validSession()) return;
    dialog.querySelector(".fcc-invoice-actions").hidden = false;
    const download = dialog.querySelector(".fcc-invoice-download");
    download.onclick = async () => {
      const stillValid = () => validSession() && run === revision && dialog.open && dialog.isConnected;
      if (!stillValid()) { closeInvoice(); return; }
      if (download.disabled) return;
      const original = download.innerHTML;
      download.disabled = true; download.textContent = "PDF তৈরি হচ্ছে…";
      try {
        const {downloadInvoice} = await import("./invoice-download.js");
        await downloadInvoice(paper,r.receiptNo,stillValid);
      } catch (err) {
        if(stillValid()) { notify("PDF ডাউনলোড করা যায়নি। আবার চেষ্টা করুন।"); download.textContent = "আবার চেষ্টা করুন"; }
      } finally { if(stillValid()){ download.disabled=false; if(download.textContent==="PDF তৈরি হচ্ছে…")download.innerHTML=original; } }
    };
  } catch (err) {
    if (run !== revision || !dialog.isConnected || !dialog.open || !validSession()) return;
    dialog.querySelector(".fcc-invoice-content").textContent = err?.message?.startsWith("অনুমোদিত রসিদ") ? err.message : "রসিদ লোড করা যায়নি। ইন্টারনেট সংযোগ বা অনুমতি যাচাই করে আবার চেষ্টা করুন।";
  }
}
