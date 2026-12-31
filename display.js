let row, lastHtml = '', offset = 0;
function draw() {
  const d = row?.data || {}, at = row ? new Date(row.updated_at).getTime() : 0;
  if (d.server_now) offset = new Date(d.server_now) - Date.now();
  let mode = d.mode || 'idle';
  if (mode === 'paid' && Date.now() + offset - at > 12000) mode = 'idle';
  const list = d.items || [];
  const lines = list.map((i, n) => `<li><span class="no">${n + 1}</span><div><b>${esc(i.name)}</b><small>${baht(i.price)} × ${i.qty}</small></div><b>${baht(i.price * i.qty)}</b></li>`).join('');
  const bill = `<section class="dbill"><h2>${icon('cart')} รายการสินค้า <small>${list.reduce((n, i) => n + i.qty, 0)} ชิ้น</small></h2><ul class="list">${lines}</ul>
    <div class="dsum"><div class="row"><span>รวมสินค้า</span><span>${baht(d.subtotal)}</span></div><div class="row"><span>ส่วนลด</span><span>-${baht(d.discount)}</span></div><div class="row net"><span>ยอดสุทธิ</span><b>${baht(d.total)}</b></div></div></section>`;
  const banner = `<div class="banner"><span>ยอดชำระ</span><div class="huge">${baht(d.total)}</div></div>`;
  let body;
  if (mode === 'cart') body = `<div class="split">${bill}<section class="dpay">${banner}<div class="dmain"><div class="bubble">${icon('shop')}</div><p>ตรวจสอบรายการได้เลย</p></div></section></div>`;
  else if (mode === 'qr') {
    const left = Math.max(0, Math.floor((new Date(d.expires_at) - Date.now() - offset) / 1000));
    body = `<div class="split">${bill}<section class="dpay">${banner}<div class="dmain">
      ${left ? `<span class="tag">พร้อมเพย์ · PromptPay</span><div class="qr">${qrSvg(promptpayPayload(d.promptpay, d.total))}</div><p>สแกนด้วยแอปธนาคารได้เลย</p><span class="lock">${icon('lock')} ล็อคยอดบิล #${d.id} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</span>` : `<div class="bubble">${icon('clock')}</div><p>QR หมดเวลา กรุณาแจ้งพนักงาน</p>`}</div></section></div>`;
  } else if (mode === 'paid') body = `<div class="center"><div class="bubble check">${icon('check')}</div><h1>ชำระเงินเรียบร้อย</h1><div class="huge">${baht(d.total)}</div>${d.method === 'cash' ? `<h2>เงินทอน ${baht(d.change)}</h2>` : ''}<p>ขอบคุณที่ใช้บริการ</p></div>`;
  else body = `<div class="center"><div class="bubble">${icon('shop')}</div><h1>${esc(d.store || 'DualPay')}</h1><p>ยินดีต้อนรับ</p></div>`;
  const html = `<header><b>${icon('shop')} ${esc(d.store || 'DualPay')}</b></header>${body}`;
  if (html !== lastHtml) { $('#screen').innerHTML = lastHtml = html; const l = $('.list'); if (l) l.scrollTop = l.scrollHeight; }
}
async function fetchRow() {
  const {data, error} = await sb.from('dp_display').select('*').eq('register', REG).maybeSingle();
  $('#net').style.display = error ? 'block' : 'none';
  if (!error) { row = data; draw(); }
}
sb.channel('display').on('postgres_changes', {event: '*', schema: 'public', table: 'dp_display', filter: 'register=eq.' + REG},
  p => { row = p.new; draw(); }).subscribe();
fetchRow();
setInterval(fetchRow, 2000); // สำรองกรณี Realtime หลุด
setInterval(draw, 1000);
$('#full').onclick = () => document.documentElement.requestFullscreen?.();
