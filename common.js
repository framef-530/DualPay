const sb = supabase.createClient(DUALPAY.url, DUALPAY.key);
const REG = new URLSearchParams(location.search).get('r') || 'main';
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const baht = n => '฿' + Number(n || 0).toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const today = () => new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Bangkok'});

async function rpc(fn, args) {
  const {data, error} = await sb.rpc(fn, args);
  if (error) {
    if (error.message.includes('SESSION_EXPIRED')) { localStorage.removeItem('dp_cashier'); location.reload(); }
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
    box.innerHTML = `<form class="card login">
      <h2>${setup ? 'สร้างบัญชีผู้ดูแลครั้งแรก' : title}</h2>
      <label>ชื่อผู้ใช้<input name="n" required autocomplete="username"></label>
      <label>PIN (ตัวเลข 6-12 หลัก)<input name="p" type="password" inputmode="numeric" pattern="[0-9]{6,12}" required></label>
      <button class="btn primary">${setup ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}</button>
      ${adminOnly ? '<a href="index.html">← กลับหน้าขาย</a>' : ''}</form>`;
    document.body.append(box);
    box.querySelector('form').onsubmit = guard(async e => {
      e.preventDefault();
      const f = e.target, args = {p_name: f.n.value, p_pin: f.p.value};
      if (setup) await rpc('dp_setup', args);
      const r = await rpc('dp_login', args);
      if (!r.ok) throw new Error(r.error);
      if (adminOnly && r.role !== 'admin') throw new Error('บัญชีนี้ไม่ใช่ผู้ดูแล');
      box.remove(); done(r);
    });
  });
}
