let session, D, cart = [], cat = 'ทั้งหมด', pushTimer, chain = Promise.resolve(), payRef, scanner;
const store = (k, v) => v === undefined ? JSON.parse(localStorage.getItem(k) || 'null') : localStorage.setItem(k, JSON.stringify(v));
const product = id => D.products.find(p => p.id === id);
const items = () => cart.map(c => ({id: c.id, qty: c.qty}));
const subtotal = () => cart.reduce((s, c) => s + (product(c.id)?.price || 0) * c.qty, 0);
const discount = () => Math.min(Math.max(+$('#discount').value || 0, 0), subtotal());
const total = () => Math.round((subtotal() - discount()) * 100) / 100;

async function load() {
  D = await rpc('dp_pos_data', {p_token: session.token, p_register: REG});
  await loadImages(session.token, D.products);
  $('#storeName').textContent = D.settings.store_name;
  $('#me').textContent = D.me.name;
  $('#shiftBtn').textContent = D.shift ? 'ปิดกะ' : 'เปิดกะ';
  cart = cart.filter(c => product(c.id));
  render();
}
function render() {
  const cats = ['ทั้งหมด', ...new Set(D.products.map(p => p.category))];
  $('#cats').innerHTML = cats.map(c => `<button class="chip ${c === cat ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('');
  const q = $('#search').value.trim().toLowerCase();
  $('#grid').innerHTML = D.products.filter(p => (cat === 'ทั้งหมด' || p.category === cat) && (!q || p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q)))
    .map(p => `<button class="item" data-id="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>
      ${thumb(p)}<span class="name">${esc(p.name)}</span><b>${baht(p.price)}</b>
      <small class="${p.stock <= D.settings.low_stock ? 'low' : ''}">${p.stock <= 0 ? 'สินค้าหมด' : 'เหลือ ' + p.stock}</small></button>`).join('') || '<p class="muted">ไม่พบสินค้า</p>';
  $('#lines').innerHTML = cart.map(c => { const p = product(c.id); return `<div class="line">
      <div><b>${esc(p.name)}</b><small>${baht(p.price)}</small></div>
      <div class="qty"><button data-d="-1" data-id="${c.id}">${icon('minus')}</button><span>${c.qty}</span><button data-d="1" data-id="${c.id}">${icon('plus')}</button></div>
      <b>${baht(p.price * c.qty)}</b></div>`; }).join('') || '<p class="muted empty">กดสินค้าหรือสแกนบาร์โค้ดเพื่อเริ่มบิล</p>';
  $('#total').textContent = baht(total());
  $('#cashBtn').disabled = $('#qrBtn').disabled = !cart.length || !!D.pending;
}
// ส่งตะกร้าไปจอลูกค้า (เรียงคิวเพื่อไม่ให้ลำดับสลับ)
function pushCart() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    const args = {p_token: session.token, p_register: REG, p_items: items(), p_discount: discount()};
    chain = chain.then(() => rpc('dp_show_cart', args)).catch(e => toast(e.message, true));
  }, 250);
}
function changed() { payRef = null; store('dp_cart_' + REG, cart); render(); pushCart(); }
function add(id, d = 1) {
  if (D.pending) return toast('ยอดถูกล็อคอยู่', true);
  const p = product(id), c = cart.find(x => x.id === id), q = (c?.qty || 0) + d;
  if (q > p.stock && d > 0) return toast(`${p.name} เหลือ ${p.stock}`, true);
  if (!c) cart.push({id, qty: q}); else if (q <= 0) cart.splice(cart.indexOf(c), 1); else c.qty = q;
  changed();
}
function scanCode(code) {
  const p = D.products.find(x => x.barcode === code);
  if (!p) return toast('ไม่พบบาร์โค้ด ' + code, true);
  add(p.id); toast('เพิ่ม ' + p.name);
}

function modal(html) {
  $('#modal').innerHTML = `<div class="overlay"><div class="card">${html}</div></div>`;
  return $('#modal .card');
}
async function closeModal() {
  if (scanner) { const s = scanner; scanner = null; try { await s.stop(); } catch {} }
  $('#modal').innerHTML = '';
}

function cashModal() {
  const t = total();
  const m = modal(`<h2>รับเงินสด</h2><div class="amount">${baht(t)}</div>
    <input id="recv" type="number" inputmode="decimal" min="0" step="0.01" placeholder="รับเงินมา">
    <div class="chips">${[t, 20, 50, 100, 500, 1000].filter((v, i) => i === 0 || v >= t).map((v, i) => `<button class="chip" data-v="${v}">${i ? v : 'พอดี'}</button>`).join('')}</div>
    <div class="row total"><span>เงินทอน</span><b id="chg">—</b></div>
    <div class="pay"><button class="btn big" id="x">ยกเลิก</button><button class="btn big primary" id="ok" disabled>รับเงินแล้ว</button></div>`);
  const upd = () => { const v = +$('#recv').value; $('#chg').textContent = v >= t ? baht(v - t) : '—'; $('#ok').disabled = v < t || $('#recv').value === ''; };
  $('#recv').oninput = upd;
  m.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { $('#recv').value = b.dataset.v; upd(); });
  $('#x').onclick = closeModal;
  $('#ok').onclick = guard(async () => { $('#ok').disabled = true; try { await checkout('cash', +$('#recv').value); } finally { if ($('#ok')) upd(); } });
  $('#recv').focus();
}
async function checkout(method, received = null) {
  clearTimeout(pushTimer); await chain;
  payRef = payRef || crypto.randomUUID(); // กดซ้ำตอนเน็ตช้าจะไม่เกิดบิลซ้ำ
  const o = await rpc('dp_checkout', {p_token: session.token, p_register: REG, p_ref: payRef, p_items: items(),
    p_method: method, p_discount: discount(), p_received: received});
  payRef = null; cart = []; $('#discount').value = ''; store('dp_cart_' + REG, cart);
  await load();
  method === 'qr' ? qrModal(o) : receipt(o);
}
function qrModal(o) {
  const offset = new Date(D.server_now) - Date.now();
  const m = modal(`<h2>ล็อคยอด บิล #${o.id}</h2><div class="amount">${baht(o.total)}</div>
    <div class="qr">${qrSvg(promptpayPayload(o.promptpay, o.total))}</div>
    <p id="left" class="muted"></p>
    <p class="warn">ตรวจยอดเงินเข้าในแอปธนาคารก่อนกดยืนยัน อย่าดูจากสลิปของลูกค้าอย่างเดียว</p>
    <button class="btn big primary" id="ok">ยืนยันว่าเงินเข้าแล้ว</button>
    <div class="pay"><button class="btn" id="ext">ต่อเวลา QR</button><button class="btn danger" id="cancel">ยกเลิกบิล</button></div>`);
  const tick = () => {
    if (!m.isConnected) return clearInterval(timer);
    const s = Math.max(0, Math.floor((new Date(o.expires_at) - Date.now() - offset) / 1000));
    $('#left').textContent = s ? `QR หมดเวลาใน ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'QR หมดเวลาบนจอลูกค้าแล้ว (ยอดยังล็อคอยู่)';
  };
  const timer = setInterval(tick, 1000); tick();
  const act = a => guard(async () => {
    if (a === 'cancel' && !await ui.confirm('ยกเลิกบิลนี้?', 'ถ้าลูกค้าโอนเงินแล้ว ห้ามยกเลิก', {ok: 'ยกเลิกบิล', danger: true, icon: 'warn'})) return;
    let r;
    try { r = await rpc('dp_qr_action', {p_token: session.token, p_order: o.id, p_action: a}); }
    catch (e) { await load(); if (!D.pending) closeModal(); throw e; }
    await load();
    if (a === 'confirm') receipt(r); else if (a === 'extend') qrModal(r); else closeModal();
  });
  $('#ok').onclick = act('confirm'); $('#ext').onclick = act('extend'); $('#cancel').onclick = act('cancel');
}
function receipt(o) {
  modal(`<div id="receipt"><h3>${esc(D.settings.store_name)}</h3>
    <p class="muted">บิล #${o.id} · ${new Date(o.paid_at).toLocaleString('th-TH')}<br>พนักงาน: ${esc(o.staff)}</p>
    ${o.items.map(i => `<div class="row"><span>${esc(i.name)} ×${i.qty}</span><span>${baht(i.price * i.qty)}</span></div>`).join('')}
    <hr>${+o.discount ? `<div class="row"><span>ส่วนลด</span><span>-${baht(o.discount)}</span></div>` : ''}
    <div class="row total"><span>สุทธิ</span><b>${baht(o.total)}</b></div>
    ${o.method === 'cash' ? `<div class="row"><span>รับเงิน</span><span>${baht(o.received)}</span></div><div class="row total"><span>ทอน</span><b>${baht(o.change)}</b></div>` : '<div class="row"><span>ชำระด้วย</span><span>พร้อมเพย์</span></div>'}
    <p class="muted">${esc(D.settings.receipt_note)}</p></div>
    <div class="pay"><button class="btn" id="print">พิมพ์ใบเสร็จ</button><button class="btn primary" id="x">บิลถัดไป</button></div>`);
  $('#print').onclick = () => print();
  $('#x').onclick = () => { closeModal(); pushCart(); };
}

async function camera() {
  modal(`<h2>สแกนบาร์โค้ด</h2><div id="reader"></div><button class="btn" id="x">ปิด</button>`);
  $('#x').onclick = closeModal;
  let last = '', at = 0;
  scanner = new Html5Qrcode('reader');
  try {
    await scanner.start({facingMode: 'environment'}, {fps: 10, qrbox: {width: 260, height: 140}}, code => {
      if (code === last && Date.now() - at < 2000) return;
      last = code; at = Date.now(); scanCode(code); navigator.vibrate?.(60);
    });
  } catch { scanner = null; toast('เปิดกล้องไม่ได้ (ต้องใช้ https และอนุญาตกล้อง)', true); closeModal(); }
}

$('#grid').onclick = e => { const b = e.target.closest('.item'); if (b) add(+b.dataset.id); };
$('#lines').onclick = e => { const b = e.target.closest('[data-d]'); if (b) add(+b.dataset.id, +b.dataset.d); };
$('#cats').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { cat = b.dataset.c; render(); } };
$('#search').oninput = () => render();
$('#search').onkeydown = e => {
  if (e.key !== 'Enter') return;
  const v = e.target.value.trim(); if (!v) return;
  e.target.value = ''; scanCode(v); render();
};
// เครื่องยิงบาร์โค้ด USB/Bluetooth พิมพ์เร็วแล้วกด Enter แม้ไม่ได้โฟกัสช่องค้นหา
let buf = '', lastKey = 0;
addEventListener('keydown', e => {
  if (!D || $('#modal').innerHTML || $('.dlg') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (Date.now() - lastKey > 100) buf = '';
  lastKey = Date.now();
  if (e.key === 'Enter') { if (buf.length >= 4) { e.preventDefault(); scanCode(buf); } buf = ''; }
  else if (e.key.length === 1) buf += e.key;
});
$('#discount').oninput = changed;
$('#clearBtn').onclick = () => { cart = []; $('#discount').value = ''; changed(); };
$('#holdBtn').onclick = () => {
  if (!cart.length) return toast('ตะกร้าว่าง', true);
  store('dp_held_' + REG, [...(store('dp_held_' + REG) || []), {at: Date.now(), cart, total: total()}]);
  cart = []; $('#discount').value = ''; changed(); toast('พักบิลแล้ว');
};
$('#recallBtn').onclick = () => {
  if (cart.length) return toast('พักหรือล้างบิลปัจจุบันก่อน', true);
  const held = store('dp_held_' + REG) || [];
  const m = modal(`<h2>บิลที่พักไว้</h2>${held.map((h, i) => `<button class="btn" data-i="${i}">${new Date(h.at).toLocaleTimeString('th-TH')} · ${baht(h.total)}</button>`).join('') || '<p class="muted">ไม่มี</p>'}<button class="btn" id="x">ปิด</button>`);
  $('#x').onclick = closeModal;
  m.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
    cart = held.splice(+b.dataset.i, 1)[0].cart.filter(c => product(c.id));
    store('dp_held_' + REG, held); closeModal(); changed();
  });
};
$('#cashBtn').onclick = cashModal;
$('#qrBtn').onclick = guard(async () => { $('#qrBtn').disabled = true; try { await checkout('qr'); } catch (e) { await load(); throw e; } });
$('#scanBtn').onclick = camera;
$('#displayBtn').onclick = () => open('display.html?r=' + encodeURIComponent(REG), 'dp_display');
$('#shiftBtn').onclick = guard(async () => {
  const opening = !D.shift;
  const f = await ui.form(opening ? 'เปิดกะ' : 'ปิดกะ', [{name: 'amount', label: opening ? 'เงินทอนตั้งต้นในลิ้นชัก (บาท)' : 'นับเงินสดในลิ้นชักได้ (บาท)', attr: 'type="number" min="0" step="0.01" inputmode="decimal" required'}], opening ? 'เปิดกะ' : 'ปิดกะ', 'money');
  if (!f) return;
  const h = await rpc('dp_shift', {p_token: session.token, p_register: REG, p_action: opening ? 'open' : 'close', p_amount: +f.amount});
  if (!opening) await ui.alert('ปิดกะเรียบร้อย', `<div class="row"><span>ควรมี</span><b>${baht(h.expected_cash)}</b></div><div class="row"><span>นับได้</span><b>${baht(h.counted_cash)}</b></div><div class="row"><span>ส่วนต่าง</span><b>${baht(h.counted_cash - h.expected_cash)}</b></div>`, 'money');
  await load();
});
$('#logoutBtn').onclick = guard(async () => { await rpc('dp_logout', {p_token: session.token}); localStorage.removeItem('dp_cashier'); location.reload(); });

guard(async () => {
  session = store('dp_cashier');
  if (!session) { session = await loginScreen('เข้าสู่ระบบพนักงาน'); store('dp_cashier', session); }
  cart = store('dp_cart_' + REG) || [];
  await load();
  if (D.pending) { cart = []; render(); qrModal(D.pending); } else pushCart();
  // รีเฟรชสต็อก/ราคาเป็นระยะ
  setInterval(() => { if (!$('#modal').innerHTML) load().catch(() => {}); }, 30000);
})();
