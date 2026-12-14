// Capa de "vida" de la web: llum que segueix el dit, pilota a la capçalera, inclinació 3D dels dies,
// confeti (gols, campions, ous de Pasqua) i xifres que pugen. No toca la lògica; només escolta el DOM.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const $ = (s, r = document) => r.querySelector(s);

/* ---------- confeti (canvas efímer) ---------- */
const COLORS = ['#b8923a', '#d9b45a', '#9aa4ad', '#0a0a0a', '#ffffff'];
export function confetti(x = innerWidth / 2, y = innerHeight * 0.35, n = 90) {
  if (reduce) return;
  const c = document.createElement('canvas');
  c.className = 'fx-confetti';
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const parts = Array.from({ length: n }, () => {
    const a = Math.random() * Math.PI * 2;
    const v = 4 + Math.random() * 9;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, w: 5 + Math.random() * 6, h: 3 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, col: COLORS[(Math.random() * COLORS.length) | 0], round: Math.random() < 0.25 };
  });
  let t0 = 0;
  const step = (t) => {
    t0 ||= t;
    g.clearRect(0, 0, innerWidth, innerHeight);
    const life = (t - t0) / 1000;
    for (const p of parts) {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.globalAlpha = Math.max(0, 1 - life / 2.6);
      g.fillStyle = p.col;
      if (p.round) { g.beginPath(); g.arc(0, 0, p.w / 2, 0, 7); g.fill(); } else g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
    if (life < 2.6) requestAnimationFrame(step); else c.remove();
  };
  requestAnimationFrame(step);
}
window.gpConfetti = confetti;

/* ---------- capçalera: llum + pilota ---------- */
const hero = $('#hero');
if (hero) {
  const ball = document.createElement('div');
  ball.className = 'hero-ball';
  ball.setAttribute('aria-hidden', 'true');
  ball.innerHTML = '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><circle cx="50" cy="50" r="46"/><path d="M50 30l19 14-7 22H38l-7-22z"/><path d="M50 30V6M69 44l24-8M62 66l14 20M38 66L24 86M31 44L7 36"/></svg>';
  hero.appendChild(ball);
  const move = (x, y) => {
    const r = hero.getBoundingClientRect();
    const px = (x - r.left) / r.width; const py = (y - r.top) / r.height;
    hero.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    hero.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    hero.style.setProperty('--tx', `${((px - 0.5) * -22).toFixed(1)}px`);
    hero.style.setProperty('--ty', `${((py - 0.5) * -16).toFixed(1)}px`);
  };
  hero.addEventListener('pointermove', (e) => move(e.clientX, e.clientY), { passive: true });
  hero.addEventListener('pointerdown', (e) => move(e.clientX, e.clientY), { passive: true });
  ball.addEventListener('click', (e) => {
    ball.classList.remove('kick'); void ball.offsetWidth; ball.classList.add('kick');
    confetti(e.clientX, e.clientY, 60);
    navigator.vibrate?.(20);
  });
  // ou de Pasqua: 5 tocs al logo
  let taps = 0; let tt = 0;
  $('.brand')?.addEventListener('click', (e) => {
    const now = Date.now();
    taps = now - tt < 700 ? taps + 1 : 1; tt = now;
    if (taps >= 5) { e.preventDefault(); taps = 0; confetti(innerWidth / 2, innerHeight / 3, 220); navigator.vibrate?.([30, 40, 30]); }
  });
}

/* ---------- inclinació 3D dels dies (només ratolí) ---------- */
if (fine && !reduce) {
  document.addEventListener('pointermove', (e) => {
    const t = e.target.closest?.('.ticket:not(.done)');
    document.querySelectorAll('.ticket.tilt').forEach((x) => { if (x !== t) { x.classList.remove('tilt'); x.style.transform = ''; } });
    if (!t) return;
    const r = t.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5; const py = (e.clientY - r.top) / r.height - 0.5;
    t.classList.add('tilt');
    t.style.transform = `perspective(700px) rotateX(${(-py * 7).toFixed(2)}deg) rotateY(${(px * 9).toFixed(2)}deg) translateZ(0)`;
    t.style.setProperty('--gx', `${((px + 0.5) * 100).toFixed(0)}%`);
    t.style.setProperty('--gy', `${((py + 0.5) * 100).toFixed(0)}%`);
  }, { passive: true });
  document.addEventListener('pointerleave', () => document.querySelectorAll('.ticket.tilt').forEach((x) => { x.classList.remove('tilt'); x.style.transform = ''; }), true);
}

/* ---------- observador del contingut: xifres que pugen + confeti de campions ---------- */
const app = $('#app');
const celebrated = new Set();
function countUp(el) {
  const to = Number(el.textContent);
  if (!Number.isFinite(to) || to === 0 || el.dataset.cu) return;
  el.dataset.cu = '1';
  const t0 = performance.now(); const d = 700 + Math.min(to, 12) * 40;
  const f = (t) => { const k = Math.min(1, (t - t0) / d); el.textContent = Math.round(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f); };
  el.textContent = '0';
  requestAnimationFrame(f);
}
let pending = false;
function scan() {
  pending = false;
  if (!app) return;
  if (!reduce) app.querySelectorAll('td.pts').forEach(countUp);
  const champ = app.querySelector('.champ');
  const key = `${location.search}|${champ?.textContent || ''}`;
  if (champ && !celebrated.has(key)) {
    celebrated.add(key);
    if (!reduce) setTimeout(() => { const r = champ.getBoundingClientRect(); confetti(r.left + r.width / 2, Math.max(80, r.top + 40), 120); }, 500);
  }
}
if (app) new MutationObserver(() => { if (!pending) { pending = true; requestAnimationFrame(scan); } }).observe(app, { childList: true, subtree: true });

/* tocs lleugers als botons de filtre */
document.addEventListener('click', (e) => { if (e.target.closest?.('.cb, .seg button, .tabs button')) navigator.vibrate?.(8); }, { passive: true });
