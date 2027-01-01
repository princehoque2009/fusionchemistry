/* Independent header navigation and input validation. No Firebase dependency. */
const BD_PHONE = /^01[3-9][0-9]{8}$/;
const PHONE_ERROR = "সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (যেমন 01XXXXXXXXX)।";
const DOB_ERROR = "সঠিক জন্মতারিখ দিন। ভবিষ্যতের তারিখ গ্রহণযোগ্য নয়।";

export function normalizeBangladeshPhone(value) {
  let digits = String(value ?? "").trim()
    .replace(/[০-৯]/g, ch => String(ch.charCodeAt(0) - 0x09E6))
    .replace(/[\s-]/g, "");
  if (/^\+?8801[3-9][0-9]{8}$/.test(digits)) digits = "0" + digits.replace(/^\+?880/, "");
  return BD_PHONE.test(digits) ? digits : null;
}

function bangladeshToday(now = new Date()) {
  // Explicit Dhaka offset avoids a wrong date around local midnight on UTC devices.
  return new Date(now.getTime() + 6 * 3600000).toISOString().slice(0, 10);
}

export function isValidBirthDate(value, now = new Date()) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value || "") || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value <= bangladeshToday(now);
}

function validatePhone(input, normalize = false) {
  if (!input) return false;
  const canonical = normalizeBangladeshPhone(input.value);
  input.setCustomValidity(input.value && !canonical ? PHONE_ERROR : "");
  if (canonical && normalize) input.value = canonical;
  return !!canonical && input.validity.valid;
}

function validateBirthDate(input) {
  if (!input) return false;
  input.max = bangladeshToday();
  const valid = isValidBirthDate(input.value);
  input.setCustomValidity(input.value && !valid ? DOB_ERROR : "");
  return valid && input.validity.valid;
}

function reportFirstInvalid(form) {
  form.reportValidity();
  return false;
}

export function validateSignupForm(form) {
  return validatePhone(form.elements.phone, true) || reportFirstInvalid(form);
}

export function validateAdmissionForm(form) {
  const phone = validatePhone(form.elements.phone, true);
  const guardian = validatePhone(form.elements.guardianPhone, true);
  const dob = validateBirthDate(form.elements.dateOfBirth);
  return phone && guardian && dob || reportFirstInvalid(form);
}

function initValidation() {
  const signup = document.getElementById("signupForm");
  const admission = document.getElementById("admissionForm");
  const phones = [signup?.elements.phone, admission?.elements.phone, admission?.elements.guardianPhone].filter(Boolean);
  for (const field of phones) {
    field.addEventListener("input", () => validatePhone(field));
    field.addEventListener("change", () => validatePhone(field));
    field.addEventListener("blur", () => validatePhone(field, true));
  }
  const dob = admission?.elements.dateOfBirth;
  if (dob) {
    dob.max = bangladeshToday();
    for (const name of ["focus", "input", "change"]) dob.addEventListener(name, () => validateBirthDate(dob));
  }
  for (const form of [signup, admission].filter(Boolean)) {
    form.addEventListener("reset", () => {
      for (const field of form.querySelectorAll('input[type="tel"],input[type="date"]')) field.setCustomValidity("");
      if (dob) dob.max = bangladeshToday();
    });
  }
}

function initNavigation() {
  const header = document.querySelector(".topbar");
  const nav = document.getElementById("siteNav");
  const toggle = document.getElementById("siteMenuToggle");
  if (!header || !nav || !toggle) return;
  const mobile = matchMedia("(max-width: 1199px)");
  const expanded = () => toggle.getAttribute("aria-expanded") === "true";
  const close = (restoreFocus = false) => setOpen(false, restoreFocus);

  function setOpen(open, restoreFocus = false) {
    const active = open && mobile.matches;
    header.toggleAttribute("data-menu-open", active);
    toggle.setAttribute("aria-expanded", String(active));
    toggle.setAttribute("aria-label", active ? "মেনু বন্ধ করুন" : "মেনু খুলুন");
    if (restoreFocus && mobile.matches) toggle.focus({preventScroll: true});
  }
  header.setAttribute("data-nav-ready", "");
  toggle.hidden = false;
  toggle.addEventListener("click", () => setOpen(!expanded()));
  nav.addEventListener("click", event => {
    if (event.target.closest("a") && mobile.matches && expanded()) close(true);
  });
  document.addEventListener("click", event => {
    if (expanded() && !header.contains(event.target)) close(false);
    else if (expanded() && event.target.closest("#openLogin")) close(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && expanded()) {
      event.preventDefault();
      close(true);
    }
  });
  document.addEventListener("focusin", event => {
    if (expanded() && !header.contains(event.target)) close(false);
  });
  // Do not leave a hidden menu active after rotating or resizing a phone.
  const onBreakpoint = () => close(false);
  if (mobile.addEventListener) mobile.addEventListener("change", onBreakpoint);
  else mobile.addListener(onBreakpoint);

  const adminNav = document.querySelector(".adm-nav");
  const headingOffset = () => {
    const height = Math.ceil(header.getBoundingClientRect().height);
    if (height) document.documentElement.style.setProperty("--site-header-height", height + "px");
    const adminHeight = Math.ceil(adminNav?.getBoundingClientRect().height || 0);
    if (adminHeight) document.documentElement.style.setProperty("--site-admin-nav-height", adminHeight + "px");
  };
  headingOffset();
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(headingOffset);
    ro.observe(header);
    if (adminNav) ro.observe(adminNav);
  } else {
    window.addEventListener("resize", headingOffset, {passive:true});
    document.fonts?.ready.then(headingOffset);
  }
}

if (typeof document !== "undefined") {
  initNavigation();
  initValidation();
}
