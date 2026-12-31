let session, D, tab = 'sum', from = today(), to = today(), editing = null, picData = '';
const TABS = {sum: 'สรุป/กำไร', bills: 'บิลขาย', products: 'สินค้า/สต็อก', expenses: 'รายจ่าย', shifts: 'กะเงินสด', staff: 'พนักงาน', settings: 'ตั้งค่า'};
const METHOD = {cash: 'เงินสด', qr: 'พร้อมเพย์'}, STATUS = {paid: 'จ่ายแล้ว', pending: 'รอจ่าย', cancelled: 'ยกเลิก', void: 'คืนบิล'};
const when = t => t ? new Date(t).toLocaleString('th-TH', {dateStyle: 'short', timeStyle: 'short'}) : '—';
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}" class="muted">ยังไม่มีข้อมูล</td></tr>`}</tbody></table></div>`;
const field = (label, name, value = '', attr = '') => `<label>${label}<input name="${name}" value="${esc(value)}" autocomplete="off" ${attr}></label>`;
const period = () => `<div class="row period">จาก ${dateField('from', from)} ถึง ${dateField('to', to)}</div>`;
const formData = f => Object.fromEntries(new FormData(f));

async function load() { D = await rpc('dp_admin_data', {p_token: session.token, p_from: from, p_to: to}); await loadImages(session.token, D.products); render(); }
async function act(action, p, msg = 'บันทึกแล้ว') { await rpc('dp_admin_action', {p_token: session.token, p_action: action, p}); toast(msg); editing = null; await load(); }
function csv(name, rows) {
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && isNaN(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\n')], {type: 'text/csv'}));
  a.download = name; a.click();
}

// ย่อและครอปรูปเป็นสี่เหลี่ยมจัตุรัสก่อนส่ง เพื่อให้ไฟล์เล็ก
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('เปิดรูปนี้ไม่ได้ ลองใช้ไฟล์ JPG หรือ PNG'); });
  const c = document.createElement('canvas'), x = c.getContext('2d'), side = Math.min(img.width, img.height);
  c.width = c.height = Math.min(320, side);
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .75);
}
function picker(p) {
  const image = !!p.img_ver, src = image ? imgCache[p.id]?.data : '';
  return `<div class="picbox"><div class="seg"><button type="button" data-a="mode" data-mode="emoji" class="${image ? '' : 'on'}">${icon('smile')} อีโมจิ</button><button type="button" data-a="mode" data-mode="image" class="${image ? 'on' : ''}">${icon('image')} รูปภาพ</button></div>
    <input type="hidden" name="pic_mode" value="${image ? 'image' : 'emoji'}">
    <div id="emojiBox" ${image ? 'hidden' : ''}>${field('อีโมจิ', 'emoji', p.emoji)}</div>
    <div id="imageBox" ${image ? '' : 'hidden'}><img id="preview" class="preview" alt="" ${src ? `src="${esc(src)}"` : 'hidden'}><label class="btn file">${icon('camera')} เลือกรูป<input type="file" id="file" accept="image/*" hidden></label></div></div>`;
}
async function receive(id) {
  const f = await ui.form('รับ / ปรับสต็อก', [{name: 'qty', label: 'จำนวน (ติดลบ = ตัดออก)', attr: 'type="number" step="1" required'},
    {name: 'reason', label: 'เหตุผล', value: 'รับสินค้าเข้า'}], 'บันทึก', 'box');
  if (f && +f.qty) await act('stock', {id, qty: +f.qty, reason: f.reason});
}
// บาร์โค้ดซ้ำกับสินค้าที่มีอยู่: ถามว่าจะรับเข้าสต็อกเลยไหม
async function checkBarcode(code) {
  const p = D.products.find(x => x.barcode === code && x.id !== editing);
  if (!p) return toast('ใส่บาร์โค้ด ' + code + ' แล้ว');
  if (await ui.confirm('มีสินค้านี้แล้ว', `${p.name} คงเหลือ ${p.stock} ต้องการรับเข้าสต็อกไหม`, {ok: 'รับเข้าสต็อก', icon: 'box'})) await receive(p.id);
}
const VIEWS = {
  sum() {
    const s = D.summary, gross = s.revenue - s.cogs, max = Math.max(1, ...D.daily.map(d => d.total));
    const stat = (t, v, c = '') => `<div class="stat ${c}"><small>${t}</small><b>${v}</b></div>`;
    const low = D.products.filter(p => p.active && p.stock <= D.settings.low_stock);
    return period() + `<div class="stats">${stat('รายรับ', baht(s.revenue))}${stat('ต้นทุนสินค้า', baht(s.cogs))}${stat('กำไรขั้นต้น', baht(gross))}${stat('รายจ่าย', baht(s.expenses))}${stat('กำไรสุทธิ', baht(gross - s.expenses), 'hero')}${stat('จำนวนบิล', s.bills)}${stat('เงินสด', baht(s.cash))}${stat('พร้อมเพย์', baht(s.qr))}${stat('ส่วนลด', baht(s.discount))}</div>
    <h3>ยอดขายรายวัน</h3>${D.daily.map(d => `<div class="barrow"><span>${d.day}</span><i style="width:${d.total / max * 60}%"></i><b>${baht(d.total)}</b></div>`).join('') || '<p class="muted">ยังไม่มียอดขาย</p>'}
    <h3>สินค้าขายดี (กำไรก่อนหักส่วนลด)</h3>${table(['สินค้า', 'ชิ้น', 'ยอดขาย', 'กำไร'], D.top.map(t => [esc(t.name), t.qty, baht(t.sales), baht(t.profit)]))}
    <h3>ใกล้หมด (${low.length})</h3>${table(['สินค้า', 'คงเหลือ'], low.map(p => [esc(p.name), p.stock]))}`;
  },
  bills() {
    return period() + `<button class="btn" data-a="csv">ดาวน์โหลด CSV</button>` + table(['บิล', 'เวลา', 'รายการ', 'ยอด', 'วิธี', 'สถานะ', 'พนักงาน', ''], D.orders.map(o => [
      '#' + o.id, when(o.created_at), (o.items || []).map(i => esc(i.name) + ' ×' + i.qty).join('<br>'), baht(o.total), METHOD[o.method], STATUS[o.status], esc(o.staff),
      o.status === 'paid' ? `<button class="btn danger" data-a="void" data-id="${o.id}">คืนบิล</button>` : ''])) + '<p class="muted">แสดงสูงสุด 200 บิลล่าสุดในช่วงวันที่เลือก</p>';
  },
  products() {
    const p = D.products.find(x => x.id === editing) || {price: '', cost: '', stock: 0, active: true};
    return `<form class="card form" novalidate data-f="product"><h3>${p.id ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า'}</h3>
      ${field('ชื่อสินค้า', 'name', p.name, 'required')}<div class="barcode">${field('บาร์โค้ด', 'barcode', p.barcode, 'inputmode="numeric"')}<button type="button" class="btn" data-a="scan">${icon('scan')} สแกน</button></div>${field('หมวด', 'category', p.category)}${picker(p)}
      ${field('ราคาขาย', 'price', p.price, 'type="number" step="0.01" min="0" required')}${field('ต้นทุน', 'cost', p.cost, 'type="number" step="0.01" min="0" required')}
      ${p.id ? `<div>สถานะ${selectField('active', [['true', 'ขายอยู่'], ['false', 'เลิกขาย']], String(p.active))}</div>` : field('สต็อกเริ่มต้น', 'stock', 0, 'type="number" min="0"')}
      <button class="btn primary">บันทึก</button>${p.id ? '<button type="button" class="btn" data-a="new">ยกเลิก</button>' : ''}</form>` +
      table(['สินค้า', 'บาร์โค้ด', 'ขาย', 'ทุน', 'คงเหลือ', ''], D.products.map(x => [`<span class="mini">${thumb(x)}${esc(x.name)}</span>` + (x.active ? '' : ' <small>(เลิกขาย)</small>'), esc(x.barcode || '—'), baht(x.price), baht(x.cost), x.stock,
        `<button class="btn" data-a="edit" data-id="${x.id}">แก้</button> <button class="btn" data-a="stock" data-id="${x.id}">รับ/ปรับสต็อก</button>`]));
  },
  expenses() {
    return period() + `<form class="card form" novalidate data-f="expense"><div>วันที่${dateField('spent_on', today())}</div>${field('รายการ (ค่าไฟ ค่าเช่า ฯลฯ)', 'title', '', 'required')}${field('จำนวนเงิน', 'amount', '', 'type="number" step="0.01" min="0.01" required')}<button class="btn primary">เพิ่มรายจ่าย</button></form>` +
      table(['วันที่', 'รายการ', 'จำนวน', ''], D.expenses.map(e => [e.spent_on, esc(e.title), baht(e.amount), `<button class="btn danger" data-a="delexp" data-id="${e.id}">ลบ</button>`]));
  },
  shifts() {
    return period() + table(['พนักงาน', 'เปิด', 'ปิด', 'เงินตั้งต้น', 'ควรมี', 'นับได้', 'ส่วนต่าง'], D.shifts.map(h => [esc(h.staff), when(h.opened_at), when(h.closed_at), baht(h.float_cash),
      h.closed_at ? baht(h.expected_cash) : '—', h.closed_at ? baht(h.counted_cash) : '—', h.closed_at ? baht(h.counted_cash - h.expected_cash) : '—']));
  },
  staff() {
    return `<form class="card form" novalidate data-f="staff">${field('ชื่อผู้ใช้', 'name', '', 'required')}${field('PIN 6-12 หลัก', 'pin', '', 'type="password" inputmode="numeric" pattern="[0-9]{6,12}" required')}<div>สิทธิ์${selectField('role', [['cashier', 'พนักงานขาย'], ['admin', 'ผู้ดูแล']], 'cashier')}</div><button class="btn primary">เพิ่มพนักงาน</button></form>` +
      table(['ชื่อ', 'สิทธิ์', 'สถานะ', ''], D.staff.map(s => [esc(s.name), s.role === 'admin' ? 'ผู้ดูแล' : 'พนักงานขาย', s.active ? 'ใช้งาน' : 'ปิด',
        `<button class="btn" data-a="pin" data-id="${s.id}">เปลี่ยน PIN</button> <button class="btn" data-a="toggle" data-id="${s.id}">${s.active ? 'ปิดบัญชี' : 'เปิดบัญชี'}</button>`]));
  },
  settings() {
    const s = D.settings;
    return `<form class="card form" novalidate data-f="settings">${field('ชื่อร้าน', 'store_name', s.store_name, 'required')}${field('พร้อมเพย์ (เบอร์ 10 หลัก หรือเลข 13 หลัก)', 'promptpay', s.promptpay, 'inputmode="numeric"')}
      ${field('เตือนสต็อกเมื่อเหลือ', 'low_stock', s.low_stock, 'type="number" min="0" required')}${field('อายุ QR (นาที)', 'qr_minutes', s.qr_minutes, 'type="number" min="1" required')}${field('ข้อความท้ายใบเสร็จ', 'receipt_note', s.receipt_note)}
      <button class="btn primary">บันทึก</button></form>` + (s.promptpay ? `<p>QR ทดสอบ 1 บาท: สแกนแล้วตรวจชื่อผู้รับให้ถูก (ไม่ต้องกดโอน)</p><div class="qr small">${qrSvg(promptpayPayload(s.promptpay, 1))}</div>` : '');
  }
};
function render() {
  picData = '';
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button class="chip ${k === tab ? 'on' : ''}" data-t="${k}">${v}</button>`).join('');
  $('#view').innerHTML = VIEWS[tab]();
}
$('#tabs').onclick = e => { const t = e.target.dataset.t; if (t) { tab = t; editing = null; render(); } };
$('#view').onchange = guard(async e => {
  if (e.target.id === 'file') {
    const f = e.target.files[0]; if (!f) return;
    picData = await shrink(f);
    $('#preview').src = picData; $('#preview').hidden = false;
    return;
  }
  if (e.target.id === 'from') from = e.target.value || today();
  else if (e.target.id === 'to') to = e.target.value || today();
  else return;
  await load();
});
$('#view').onsubmit = guard(async e => {
  e.preventDefault();
  if (!checkForm(e.target)) return;
  const kind = e.target.dataset.f, p = formData(e.target);
  if (kind === 'product' && editing) p.id = editing;
  if (kind === 'product' && p.pic_mode === 'image' && picData) p.image = picData;
  await act(kind, p);
});
$('#view').onkeydown = guard(async e => {
  if (e.key !== 'Enter' || e.target.name !== 'barcode') return;
  e.preventDefault();
  const code = e.target.value.trim(); if (code) await checkBarcode(code);
});
$('#view').onclick = guard(async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = +b.dataset.id;
  if (a === 'mode') {
    const f = b.closest('form'), mode = b.dataset.mode;
    f.pic_mode.value = mode;
    b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    $('#emojiBox').hidden = mode !== 'emoji'; $('#imageBox').hidden = mode !== 'image';
  }
  if (a === 'edit') { editing = id; render(); scrollTo(0, 0); }
  if (a === 'new') { editing = null; render(); }
  if (a === 'stock') await receive(id);
  if (a === 'scan') {
    const code = await scanBarcode();
    if (code) { b.closest('form').barcode.value = code; await checkBarcode(code); }
  }
  if (a === 'void' && await ui.confirm('คืนบิล #' + id + '?', 'สต็อกจะถูกคืน ส่วนเงินต้องคืนลูกค้าเอง', {ok: 'คืนบิล', danger: true, icon: 'undo'})) await act('void', {id});
  if (a === 'delexp' && await ui.confirm('ลบรายจ่ายนี้?', '', {ok: 'ลบ', danger: true, icon: 'trash'})) await act('expense_delete', {id});
  if (a === 'pin') {
    const f = await ui.form('เปลี่ยน PIN', [{name: 'pin', label: 'PIN ใหม่ 6-12 หลัก', attr: 'type="password" inputmode="numeric" pattern="[0-9]{6,12}" required'}], 'บันทึก', 'key');
    if (f) await act('staff', {id, pin: f.pin});
  }
  if (a === 'toggle') await act('staff', {id, active: !D.staff.find(s => s.id === id).active});
  if (a === 'csv') csv(`bills_${from}_${to}.csv`, [['บิล', 'เวลา', 'รายการ', 'ส่วนลด', 'ยอด', 'วิธี', 'สถานะ', 'พนักงาน'],
    ...D.orders.map(o => [o.id, when(o.created_at), (o.items || []).map(i => i.name + ' x' + i.qty).join('; '), o.discount, o.total, METHOD[o.method], STATUS[o.status], o.staff])]);
});
$('#out').onclick = guard(async () => { await rpc('dp_logout', {p_token: session.token}); localStorage.removeItem('dp_admin'); location.href = 'index.html'; });
guard(async () => {
  session = JSON.parse(localStorage.getItem('dp_admin') || 'null');
  if (!session) {
    session = await loginScreen('ใส่รหัสผู้ดูแล', true);
    if (session.remember) localStorage.setItem('dp_admin', JSON.stringify(session));
  }
  await load();
})();
