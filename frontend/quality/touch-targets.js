// Runs in the page: lists visible controls whose touch target is smaller than `min` CSS px.
// The target of a control is its own box or, if larger, Material's invisible touch area inside
// it; a text input counts with its whole form field. Shared by the e2e tests and manual audits.
// eslint-disable-next-line no-unused-vars
function smallTouchTargets(min = 48) {
  const controls = document.querySelectorAll(
    'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=menuitem], [role=menuitemradio], [role=option], [role=tab], [role=slider], [tabindex="0"]');
  const touchAreas = '.mat-mdc-button-touch-target, .mat-mdc-checkbox-touch-target, .mat-mdc-radio-touch-target, .mdc-checkbox__native-control, .mat-mdc-slide-toggle-touch-target, .mat-mdc-chip-action-touch-target';
  const small = [];
  const seen = new Set();
  for (const el of controls) {
    // the target is the visible control, not the native input inside a Material wrapper
    const host = el.closest('.mat-mdc-form-field')?.querySelector('.mat-mdc-text-field-wrapper')
      ?? el.closest('mat-checkbox, mat-slide-toggle, mat-radio-button, mat-slider') ?? el;
    if (seen.has(host)) continue;
    seen.add(host);
    const style = getComputedStyle(el);
    const box = host.getBoundingClientRect();
    if (!box.width || !box.height || style.visibility === 'hidden' || el.closest('[aria-hidden=true], [inert]')) continue;
    let w = box.width, h = box.height;
    for (const t of host.querySelectorAll(touchAreas)) {
      const r = t.getBoundingClientRect();
      w = Math.max(w, r.width); h = Math.max(h, r.height);
    }
    if (w < min - 0.5 || h < min - 0.5) {
      const label = el.getAttribute('aria-label') || el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) || el.tagName;
      small.push(`${label} (${Math.round(w)}×${Math.round(h)})`);
    }
  }
  return small;
}
