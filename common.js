const sb = supabase.createClient(DUALPAY.url, DUALPAY.key);
const REG = new URLSearchParams(location.search).get('r') || 'main';
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const baht = n => '฿' + Number(n || 0).toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const today = () => new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Bangkok'});

async function rpc(fn, args) {
  const {data, error} = await sb.rpc(fn, args);
  if (error) {
    if (error.message.includes('SESSION_EXPIRED')) { localStorage.removeItem('dp_cashier'); localStorage.removeItem('dp_admin'); location.reload(); }
    throw new Error(error.message);
  }
  return data;
}
function toast(msg, bad) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 3000);
}
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };

// ---- PromptPay (EMVCo) ----
function crc16(s) {
  let c = 0xFFFF;
  for (let i = 0; i < s.length; i++) {
    c ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xFFFF;
  }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
function promptpayPayload(id, amount) {
  const f = (t, v) => t + String(v.length).padStart(2, '0') + v;
  const acc = id.length === 13 ? f('02', id) : f('01', '0066' + id.slice(1));
  const s = f('00', '01') + f('01', '12') + f('29', f('00', 'A000000677010111') + acc) +
    f('53', '764') + f('54', Number(amount).toFixed(2)) + f('58', 'TH') + '6304';
  return s + crc16(s);
}
function qrSvg(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({cellSize: 6, margin: 24, scalable: true});
}

// ---- ล็อกอิน ----
async function loginScreen(title, adminOnly) {
  const setup = await rpc('dp_needs_setup', {});
  return new Promise(done => {
    const box = document.createElement('div');
    box.className = 'overlay';
    box.innerHTML = `<form class="card login" novalidate>
      <div class="icon">🐳</div><h2>${setup ? 'สร้างบัญชีผู้ดูแลครั้งแรก' : title}</h2>
      <label>ชื่อผู้ใช้<input name="n" required autocomplete="username"></label>
      <label>PIN (ตัวเลข 6-12 หลัก)<input name="p" type="password" inputmode="numeric" pattern="[0-9]{6,12}" required></label>
      <button class="btn primary">${setup ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}</button>
      <label class="check"><input type="checkbox" name="remember"> จำการเข้าสู่ระบบไว้ 30 วัน</label>
      ${adminOnly ? '<a href="index.html">← กลับหน้าขาย</a>' : ''}</form>`;
    document.body.append(box);
    box.querySelector('form').onsubmit = guard(async e => {
      e.preventDefault();
      if (!checkForm(e.target)) return;
      const f = e.target, args = {p_name: f.n.value, p_pin: f.p.value};
      if (setup) await rpc('dp_setup', args);
      const remember = f.remember.checked;
      const r = await rpc('dp_login', {...args, p_remember: remember});
      if (!r.ok) throw new Error(r.error);
      if (adminOnly && r.role !== 'admin') throw new Error('บัญชีนี้ไม่ใช่ผู้ดูแล');
      box.remove(); done({...r, remember});
    });
  });
}

// ---- ป๊อปอัปสไตล์ DualPay (ไม่ใช้กล่องของเบราว์เซอร์) ----
function dialog(html, setup) {
  return new Promise(done => {
    const box = document.createElement('div');
    box.className = 'overlay dlg';
    box.innerHTML = `<div class="card" role="dialog" aria-modal="true">${html}</div>`;
    const close = v => { removeEventListener('keydown', key, true); box.remove(); done(v); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); close(null); } };
    addEventListener('keydown', key, true);
    document.body.append(box);
    box.onclick = e => { if (e.target === box || e.target.closest('[data-close]')) close(null); };
    setup?.(box, close);
  });
}
const actions = (ok, danger) => `<div class="pay"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn ${danger ? 'danger solid' : 'primary'}" data-ok>${ok}</button></div>`;
function checkForm(f) {
  for (const el of f.elements) {
    if (!el.willValidate || el.checkValidity()) continue;
    const name = el.closest('label')?.firstChild?.textContent.trim() || 'ข้อมูล';
    toast(el.validity.valueMissing ? `กรุณากรอก ${name}` : `${name} ไม่ถูกต้อง`, true);
    el.focus(); return false;
  }
  return true;
}
const ui = {
  alert: (title, body = '', icon = '🐳') => dialog(`<div class="icon">${icon}</div><h2>${esc(title)}</h2><div class="dbody">${body}</div><button class="btn primary" data-close>ตกลง</button>`),
  confirm: (title, text = '', {ok = 'ตกลง', danger = false, icon = '🫧'} = {}) =>
    dialog(`<div class="icon">${icon}</div><h2>${esc(title)}</h2><p class="muted center-text">${esc(text)}</p>${actions(ok, danger)}`,
      (box, close) => box.querySelector('[data-ok]').onclick = () => close(true)),
  // fields: [{name, label, value, attr}] คืนค่า object หรือ null ถ้ายกเลิก
  form: (title, fields, ok = 'บันทึก', icon = '✏️') =>
    dialog(`<div class="icon">${icon}</div><h2>${esc(title)}</h2><form novalidate>${fields.map(f => `<label>${esc(f.label)}<input name="${f.name}" value="${esc(f.value ?? '')}" autocomplete="off" ${f.attr || ''}></label>`).join('')}${actions(ok)}</form>`,
      (box, close) => {
        const form = box.querySelector('form');
        form.onsubmit = e => { e.preventDefault(); e.stopPropagation(); if (checkForm(form)) close(Object.fromEntries(new FormData(form))); };
        form.elements[0].focus();
      })
};

// ---- ตัวเลือกและปฏิทินของเว็บเอง ----
const thaiDate = v => new Date(v + 'T00:00:00').toLocaleDateString('th-TH', {day: 'numeric', month: 'short', year: 'numeric'});
const dateField = (name, value) => `<span class="picker"><input type="hidden" name="${name}" id="${name}" value="${value}"><button type="button" class="pick" data-pick="date">📅 <span>${thaiDate(value)}</span></button></span>`;
const selectField = (name, options, value) => `<span class="picker"><input type="hidden" name="${name}" value="${esc(value)}"><button type="button" class="pick" data-pick="select" data-options="${esc(JSON.stringify(options))}"><span>${esc(options.find(o => o[0] === value)?.[1])}</span> ▾</button></span>`;
function calendar(value) {
  let [y, m] = value.split('-').map(Number);
  return dialog('<div class="cal"></div><button type="button" class="btn" data-close>ปิด</button>', (box, close) => {
    const draw = () => {
      const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
      const iso = d => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      box.querySelector('.cal').innerHTML = `<div class="row"><button type="button" class="btn" data-m="-1">‹</button><b>${first.toLocaleDateString('th-TH', {month: 'long', year: 'numeric'})}</b><button type="button" class="btn" data-m="1">›</button></div>
        <div class="days">${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map(d => `<small>${d}</small>`).join('')}${'<i></i>'.repeat(first.getDay())}${Array.from({length: days}, (_, i) => `<button type="button" data-day="${iso(i + 1)}" class="${iso(i + 1) === value ? 'on' : ''}">${i + 1}</button>`).join('')}</div>`;
    };
    box.querySelector('.cal').onclick = e => {
      e.stopPropagation();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.day) return close(b.dataset.day);
      m += +b.dataset.m; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
      draw();
    };
    draw();
  });
}
addEventListener('click', async e => {
  const b = e.target.closest('[data-pick]'); if (!b) return;
  const input = b.previousElementSibling;
  let v, label;
  if (b.dataset.pick === 'date') { v = await calendar(input.value); if (v) label = thaiDate(v); }
  else {
    const options = JSON.parse(b.dataset.options);
    v = await dialog(`<h2>เลือกรายการ</h2>${options.map((o, i) => `<button type="button" class="btn ${o[0] === input.value ? 'primary' : ''}" data-i="${i}">${esc(o[1])}</button>`).join('')}`,
      (box, close) => box.querySelectorAll('[data-i]').forEach(x => x.onclick = () => close(options[x.dataset.i][0])));
    label = options.find(o => o[0] === v)?.[1];
  }
  if (!v) return;
  input.value = v; b.querySelector('span').textContent = label;
  input.dispatchEvent(new Event('change', {bubbles: true}));
});

// ---- รูปสินค้า (โหลดเฉพาะรูปที่ยังไม่มีหรือเปลี่ยนใหม่) ----
const imgCache = {};
async function loadImages(token, products) {
  const need = products.filter(p => p.img_ver && imgCache[p.id]?.ver !== p.img_ver);
  if (!need.length) return;
  const data = await rpc('dp_images', {p_token: token, p_ids: need.map(p => p.id)});
  need.forEach(p => imgCache[p.id] = {ver: p.img_ver, data: data[p.id]});
}
const thumb = p => p.img_ver && imgCache[p.id]?.data ? `<img class="emoji" src="${esc(imgCache[p.id].data)}" alt="">` : `<span class="emoji">${esc(p.emoji)}</span>`;
