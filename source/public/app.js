const $ = (id) => document.getElementById(id);
let file = null;
let billId = null;

const fmt = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const esc = (s) => String(s ?? '—').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const label = (t) => t.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function status(text, kind = '') {
  $('status').innerHTML = text ? `<span class="msg ${kind}">${esc(text)}</span>` : '';
}

async function api(url, options) {
  let res;
  try { res = await fetch(url, options); } catch { throw new Error('Cannot reach the server. Is it running?'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Check the API key on load
api('/api/health').then((h) => {
  if (!h.apiKeySet) status('No GEMINI_API_KEY found. Add it to the .env file and restart the server.', 'err');
  $('chips').innerHTML = Object.values(h.questions).map((q) => `<button type="button" class="chip">${esc(q)}</button>`).join('');
  document.querySelectorAll('.chip').forEach((c) => (c.onclick = () => ask(c.textContent)));
}).catch((e) => status(e.message, 'err'));

function pickFile(f) {
  if (!f) return;
  if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return status('Please choose a PNG, JPG or WEBP image.', 'err');
  file = f;
  $('preview').src = URL.createObjectURL(f);
  $('preview').hidden = false;
  $('readBtn').disabled = false;
  $('drop').querySelector('span').textContent = f.name;
  status('');
}
$('file').onchange = (e) => pickFile(e.target.files[0]);
$('drop').ondragover = (e) => { e.preventDefault(); $('drop').classList.add('over'); };
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = (e) => { e.preventDefault(); $('drop').classList.remove('over'); pickFile(e.dataTransfer.files[0]); };

$('readBtn').onclick = async () => {
  const fd = new FormData();
  fd.append('bill', file);
  $('readBtn').disabled = true;
  status('Reading the bill with AI… this takes about 10–30 seconds.');
  try {
    const data = await api('/api/extract', { method: 'POST', body: fd });
    billId = data.id;
    show(data);
    status('Bill read successfully.', 'ok');
  } catch (e) {
    status(e.message, 'err');
  } finally {
    $('readBtn').disabled = false;
  }
};

function show({ level1: b, extra }) {
  const items = [
    ['Provider', b.provider], ['Bill month', b.bill_month], ['Tariff', b.tariff], ['Sanctioned load (kW)', b.sanctioned_load_kw],
    ['Reading date', b.reading_date], ['Issue date', b.issue_date], ['Due date', b.due_date],
    ['Previous reading', fmt(b.previous_reading)], ['Current reading', fmt(b.current_reading)], ['Units used', fmt(b.units_consumed)],
    ['Current bill (PKR)', fmt(b.current_bill)], ['Arrears (PKR)', fmt(b.arrears)],
    ['Pay by due date (PKR)', fmt(b.payable_within_due_date), true], ['Pay after due date (PKR)', fmt(b.payable_after_due_date)],
    ['Connection', extra.net_metering ? 'Net-metered (solar)' : 'Standard'],
  ];
  $('summary').innerHTML = items.map(([k, v, big]) => `<div class="item ${big ? 'big' : ''}"><b>${k}</b>${esc(v)}</div>`).join('');
  const table = (rows, total) => (rows.length ? rows.map((r) => `<tr><td>${label(r.type)}</td><td>${fmt(r.amount)}</td></tr>`).join('') : '<tr><td colspan="2">No separate lines printed</td></tr>')
    + `<tr><th>Total</th><th>${fmt(total)}</th></tr>`;
  $('charges').innerHTML = table(b.charges, b.total_charges);
  $('taxes').innerHTML = table(b.taxes, b.total_taxes);

  const hist = extra.history.filter((h) => h.units !== null);
  if (b.bill_month && b.units_consumed !== null && !hist.some((h) => h.month === b.bill_month)) hist.push({ month: b.bill_month, units: b.units_consumed });
  const max = Math.max(1, ...hist.map((h) => Math.abs(h.units)));
  $('chart').innerHTML = hist.length
    ? hist.map((h) => `<div class="bar ${h.month === b.bill_month ? 'cur' : ''} ${h.units < 0 ? 'neg' : ''}" title="${h.month}: ${h.units} units"><span>${fmt(h.units)}</span><div style="height:${(Math.abs(h.units) / max) * 120}px"></div><span>${h.month.slice(2)}</span></div>`).join('')
    : '<p class="muted">No usage history printed on this bill.</p>';
  $('json').textContent = JSON.stringify(b, null, 2);
  $('details').hidden = false;
  $('qa').hidden = false;
  $('answers').innerHTML = '';
}

async function ask(question) {
  if (!billId) return status('Upload and read a bill first.', 'err');
  const box = document.createElement('div');
  box.className = 'answer';
  box.innerHTML = `<div class="q">${esc(question)}</div><div>Thinking…</div>`;
  $('answers').prepend(box);
  try {
    const r = await api('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: billId, question }) });
    box.lastChild.innerHTML = `${esc(r.answer)}<br><small>${r.source === 'ai' ? 'Answered by AI using the bill data' : 'Calculated from the bill'}</small>`;
  } catch (e) {
    box.lastChild.innerHTML = `<span class="msg err">${esc(e.message)}</span>`;
  }
}
$('askForm').onsubmit = (e) => { e.preventDefault(); const q = $('question').value.trim(); if (q) { ask(q); $('question').value = ''; } };

$('batchBtn').onclick = async () => {
  $('batchBtn').disabled = true;
  $('batchLog').hidden = false;
  $('batchLog').textContent = 'Running… (new bills take ~10–30 s each; cached bills are instant)';
  try {
    const r = await api('/api/batch', { method: 'POST' });
    $('batchLog').textContent = r.logs.join('\n');
  } catch (e) {
    $('batchLog').textContent = 'Error: ' + e.message;
  } finally {
    $('batchBtn').disabled = false;
  }
};
