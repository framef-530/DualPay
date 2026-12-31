let row, lastHtml = '', offset = 0;
function draw() {
  const d = row?.data || {}, at = row ? new Date(row.updated_at).getTime() : 0;
  if (d.server_now) offset = new Date(d.server_now) - Date.now();
  let mode = d.mode || 'idle';
  if (mode === 'paid' && Date.now() + offset - at > 12000) mode = 'idle';
  const lines = (d.items || []).map(i => `<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${baht(i.price)}</td><td>${baht(i.price * i.qty)}</td></tr>`).join('');
  const table = `<div class="list"><table><thead><tr><th>รายการ</th><th>จำนวน</th><th>ราคา</th><th>รวม</th></tr></thead><tbody>${lines}</tbody></table></div>`;
  const disc = +d.discount ? `<p>ส่วนลด ${baht(d.discount)}</p>` : '';
  let body;
  if (mode === 'cart') body = `<div class="split">${table}<div class="side"><p>ยอดรวม</p><div class="huge">${baht(d.total)}</div>${disc}</div></div>`;
  else if (mode === 'qr') {
    const left = Math.max(0, Math.floor((new Date(d.expires_at) - Date.now() - offset) / 1000));
    body = `<div class="split">${table}<div class="side"><p>สแกนจ่ายด้วยพร้อมเพย์</p><div class="huge">${baht(d.total)}</div>${disc}
      ${left ? `<div class="qr">${qrSvg(promptpayPayload(d.promptpay, d.total))}</div><p>🔒 ล็อคยอดบิล #${d.id} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</p>` : '<p class="expired">QR หมดเวลา กรุณาแจ้งพนักงาน</p>'}</div></div>`;
  } else if (mode === 'paid') body = `<div class="center"><div class="check">✓</div><h1>ชำระเงินเรียบร้อย</h1><div class="huge">${baht(d.total)}</div>${d.method === 'cash' ? `<h2>เงินทอน ${baht(d.change)}</h2>` : ''}<p>ขอบคุณค่ะ</p></div>`;
  else body = `<div class="center"><h1>${esc(d.store || 'DualPay')}</h1><p>ยินดีต้อนรับ</p></div>`;
  const html = `<header><b>${esc(d.store || 'DualPay')}</b></header>${body}`;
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
