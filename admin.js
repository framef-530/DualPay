let session, D, tab = 'sum', from = today(), to = today(), editing = null;
const TABS = {sum: 'สรุป/กำไร', bills: 'บิลขาย', products: 'สินค้า/สต็อก', expenses: 'รายจ่าย', shifts: 'กะเงินสด', staff: 'พนักงาน', settings: 'ตั้งค่า'};
const METHOD = {cash: 'เงินสด', qr: 'พร้อมเพย์'}, STATUS = {paid: 'จ่ายแล้ว', pending: 'รอจ่าย', cancelled: 'ยกเลิก', void: 'คืนบิล'};
const when = t => t ? new Date(t).toLocaleString('th-TH', {dateStyle: 'short', timeStyle: 'short'}) : '—';
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}" class="muted">ยังไม่มีข้อมูล</td></tr>`}</tbody></table></div>`;
const field = (label, name, value = '', attr = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attr}></label>`;
const period = () => `<div class="row period">จาก <input type="date" id="from" value="${from}"> ถึง <input type="date" id="to" value="${to}"></div>`;
const formData = f => Object.fromEntries(new FormData(f));

async function load() { D = await rpc('dp_admin_data', {p_token: session.token, p_from: from, p_to: to}); render(); }
async function act(action, p, msg = 'บันทึกแล้ว') { await rpc('dp_admin_action', {p_token: session.token, p_action: action, p}); toast(msg); editing = null; await load(); }
function csv(name, rows) {
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && isNaN(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\n')], {type: 'text/csv'}));
  a.download = name; a.click();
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
    return `<form class="card form" data-f="product"><h3>${p.id ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า'}</h3>
      ${field('ชื่อสินค้า', 'name', p.name, 'required')}${field('บาร์โค้ด', 'barcode', p.barcode)}${field('หมวด', 'category', p.category)}${field('ไอคอน (อีโมจิ)', 'emoji', p.emoji)}
      ${field('ราคาขาย', 'price', p.price, 'type="number" step="0.01" min="0" required')}${field('ต้นทุน', 'cost', p.cost, 'type="number" step="0.01" min="0" required')}
      ${p.id ? `<label>สถานะ<select name="active"><option value="true" ${p.active ? 'selected' : ''}>ขายอยู่</option><option value="false" ${p.active ? '' : 'selected'}>เลิกขาย</option></select></label>` : field('สต็อกเริ่มต้น', 'stock', 0, 'type="number" min="0"')}
      <button class="btn primary">บันทึก</button>${p.id ? '<button type="button" class="btn" data-a="new">ยกเลิก</button>' : ''}</form>` +
      table(['สินค้า', 'บาร์โค้ด', 'ขาย', 'ทุน', 'คงเหลือ', ''], D.products.map(x => [esc(x.emoji + ' ' + x.name) + (x.active ? '' : ' <small>(เลิกขาย)</small>'), esc(x.barcode || '—'), baht(x.price), baht(x.cost), x.stock,
        `<button class="btn" data-a="edit" data-id="${x.id}">แก้</button> <button class="btn" data-a="stock" data-id="${x.id}">รับ/ปรับสต็อก</button>`]));
  },
  expenses() {
    return period() + `<form class="card form" data-f="expense">${field('วันที่', 'spent_on', today(), 'type="date" required')}${field('รายการ (ค่าไฟ ค่าเช่า ฯลฯ)', 'title', '', 'required')}${field('จำนวนเงิน', 'amount', '', 'type="number" step="0.01" min="0.01" required')}<button class="btn primary">เพิ่มรายจ่าย</button></form>` +
      table(['วันที่', 'รายการ', 'จำนวน', ''], D.expenses.map(e => [e.spent_on, esc(e.title), baht(e.amount), `<button class="btn danger" data-a="delexp" data-id="${e.id}">ลบ</button>`]));
  },
  shifts() {
    return period() + table(['พนักงาน', 'เปิด', 'ปิด', 'เงินตั้งต้น', 'ควรมี', 'นับได้', 'ส่วนต่าง'], D.shifts.map(h => [esc(h.staff), when(h.opened_at), when(h.closed_at), baht(h.float_cash),
      h.closed_at ? baht(h.expected_cash) : '—', h.closed_at ? baht(h.counted_cash) : '—', h.closed_at ? baht(h.counted_cash - h.expected_cash) : '—']));
  },
  staff() {
    return `<form class="card form" data-f="staff">${field('ชื่อผู้ใช้', 'name', '', 'required')}${field('PIN 6-12 หลัก', 'pin', '', 'type="password" inputmode="numeric" pattern="[0-9]{6,12}" required')}<label>สิทธิ์<select name="role"><option value="cashier">พนักงานขาย</option><option value="admin">ผู้ดูแล</option></select></label><button class="btn primary">เพิ่มพนักงาน</button></form>` +
      table(['ชื่อ', 'สิทธิ์', 'สถานะ', ''], D.staff.map(s => [esc(s.name), s.role === 'admin' ? 'ผู้ดูแล' : 'พนักงานขาย', s.active ? 'ใช้งาน' : 'ปิด',
        `<button class="btn" data-a="pin" data-id="${s.id}">เปลี่ยน PIN</button> <button class="btn" data-a="toggle" data-id="${s.id}">${s.active ? 'ปิดบัญชี' : 'เปิดบัญชี'}</button>`]));
  },
  settings() {
    const s = D.settings;
    return `<form class="card form" data-f="settings">${field('ชื่อร้าน', 'store_name', s.store_name, 'required')}${field('พร้อมเพย์ (เบอร์ 10 หลัก หรือเลข 13 หลัก)', 'promptpay', s.promptpay, 'inputmode="numeric"')}
      ${field('เตือนสต็อกเมื่อเหลือ', 'low_stock', s.low_stock, 'type="number" min="0" required')}${field('อายุ QR (นาที)', 'qr_minutes', s.qr_minutes, 'type="number" min="1" required')}${field('ข้อความท้ายใบเสร็จ', 'receipt_note', s.receipt_note)}
      <button class="btn primary">บันทึก</button></form>` + (s.promptpay ? `<p>QR ทดสอบ 1 บาท: สแกนแล้วตรวจชื่อผู้รับให้ถูก (ไม่ต้องกดโอน)</p><div class="qr small">${qrSvg(promptpayPayload(s.promptpay, 1))}</div>` : '');
  }
};
function render() {
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button class="chip ${k === tab ? 'on' : ''}" data-t="${k}">${v}</button>`).join('');
  $('#view').innerHTML = VIEWS[tab]();
}
$('#tabs').onclick = e => { const t = e.target.dataset.t; if (t) { tab = t; editing = null; render(); } };
$('#view').onchange = guard(async e => {
  if (e.target.id === 'from') from = e.target.value || today();
  else if (e.target.id === 'to') to = e.target.value || today();
  else return;
  await load();
});
$('#view').onsubmit = guard(async e => {
  e.preventDefault();
  const kind = e.target.dataset.f, p = formData(e.target);
  if (kind === 'product' && editing) p.id = editing;
  await act(kind, p);
});
$('#view').onclick = guard(async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = +b.dataset.id;
  if (a === 'edit') { editing = id; render(); scrollTo(0, 0); }
  if (a === 'new') { editing = null; render(); }
  if (a === 'stock') {
    const q = prompt('จำนวนที่รับเข้า (ใส่ติดลบเพื่อตัดออก)'); if (!q || !Number.isInteger(+q)) return;
    const reason = prompt('เหตุผล', +q > 0 ? 'รับสินค้าเข้า' : 'ของเสีย/หมดอายุ'); if (reason === null) return;
    await act('stock', {id, qty: +q, reason});
  }
  if (a === 'void' && confirm('คืนบิล #' + id + ' และคืนสต็อก? (เงินต้องคืนลูกค้าเอง)')) await act('void', {id});
  if (a === 'delexp' && confirm('ลบรายจ่ายนี้?')) await act('expense_delete', {id});
  if (a === 'pin') { const pin = prompt('PIN ใหม่ 6-12 หลัก'); if (pin) await act('staff', {id, pin}); }
  if (a === 'toggle') await act('staff', {id, active: !D.staff.find(s => s.id === id).active});
  if (a === 'csv') csv(`bills_${from}_${to}.csv`, [['บิล', 'เวลา', 'รายการ', 'ส่วนลด', 'ยอด', 'วิธี', 'สถานะ', 'พนักงาน'],
    ...D.orders.map(o => [o.id, when(o.created_at), (o.items || []).map(i => i.name + ' x' + i.qty).join('; '), o.discount, o.total, METHOD[o.method], STATUS[o.status], o.staff])]);
});
$('#out').onclick = guard(async () => { await rpc('dp_logout', {p_token: session.token}); location.href = 'index.html'; });
guard(async () => {
  session = await loginScreen('🔒 ใส่รหัสผู้ดูแล', true);
  await load();
})();
