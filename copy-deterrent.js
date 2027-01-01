/* A UX deterrent only, not a security or DRM mechanism.
   Allowlisted public, site-owned static content; never select all of body/main.
   Public notices, uploaded gallery items, student data, forms, account and payment
   views, phone numbers, payment numbers, and contact data are intentionally excluded. */
(() => {
  'use strict';

  const selector = [
    '.topbar .brand-logo', '.topbar .brand > span',
    '.hero .eyebrow', '.hero h1', '.hero p', '.hero-art', '.stats',
    '.ticker-section > strong',
    '#notice > .section-title', '#notice .notice-grid > .panel > h3',
    '#courses > .section-title', '#courses .course',
    '#admission > .section-title',
    '#director > .section-title', '#director .director-photo',
    '#director .director-info', '#director .inspiration-grid',
    '#gallery > .section-title', '#gallery .media-group-header',
    '#live > .section-title', '#contact > .section-title',
    '#contact .contact > div > h3',
    '#footer .fcc-footer-brandlink img', '#footer .fcc-footer-brandlink strong',
    '#footer .fcc-footer-brand > p', '#footer .fcc-footer-nav > h2',
    '#footer .fcc-footer-contact > h2', '#footer .fcc-footer-bottom > p'
  ].join(',');

  const allowed = 'input,textarea,select,button,label,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="button"],[data-copy-allow]';

  for (const element of document.querySelectorAll(selector)) {
    element.setAttribute('data-site-copy-protected', '');
    if (element instanceof HTMLImageElement) element.draggable = false;

    element.addEventListener('contextmenu', event => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest(allowed)) return;
      // Keep native link menus on text links; image save menus are the exception.
      if (target.closest('a') && !(target instanceof HTMLImageElement)) return;
      // Keyboard-invoked context menus stay available to keyboard users.
      if (event.button === 0 && event.detail === 0 && event.pointerType !== 'touch' && !event.sourceCapabilities?.firesTouchEvents) return;
      event.preventDefault();
    });

    element.addEventListener('dragstart', event => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest(allowed)) return;
      if (target instanceof HTMLImageElement || !target.closest('a')) {
        event.preventDefault();
      }
    });
  }
})();
