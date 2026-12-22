/* ============================================================
   sessions.js — marks workshop sessions as done once they end,
   so outreach.html stays accurate without an edit.
   ============================================================ */

const now = Date.now();

document.querySelectorAll('[data-ends]').forEach((el) => {
  const ends = Date.parse(el.getAttribute('data-ends'));
  if(!Number.isFinite(ends) || now < ends) return;
  el.classList.add('is-done');
  const state = el.querySelector('[data-session-state]');
  if(state) state.textContent = ' · Done';
});
