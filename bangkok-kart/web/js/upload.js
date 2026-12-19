// Phone page served by the TV app: add or remove family racers.
import { openCropper } from './cropper.js';
import { PALETTE } from './palette.js';

const $ = (s) => document.querySelector(s);
let pin = localStorage.getItem('bk.pin') || '';
let photo = null, color = PALETTE[0];

async function check(p) { try { const r = await fetch('/api/check?pin=' + encodeURIComponent(p)); return r.ok; } catch (e) { return false; } }
async function refresh() {
  const { players } = await (await fetch('/api/players', { cache: 'no-store' })).json();
  $('#list').innerHTML = players.length ? '' : '<p>No racers yet.</p>';
  for (const m of players) {
    const row = document.createElement('div'); row.className = 'who'; row.style.setProperty('--c', m.color);
    row.innerHTML = '<img alt=""><span></span><button class="del" type="button">Remove</button>';
    row.querySelector('img').src = m.photo; row.querySelector('span').textContent = m.name;
    row.querySelector('button').onclick = async () => {
      if (!confirm('Remove ' + m.name + '?')) return;
      await fetch('/api/players/delete', { method: 'POST', body: JSON.stringify({ pin, id: m.id }) }); refresh();
    };
    $('#list').appendChild(row);
  }
}
function start() { $('#pinCard').hidden = true; $('#app').hidden = false; refresh(); }

$('#colors').innerHTML = PALETTE.map((c, i) => `<i style="background:${c}" data-c="${c}" class="${i ? '' : 'on'}"></i>`).join('');
$('#colors').onclick = (e) => { const c = e.target.dataset.c; if (!c) return; color = c; $('#colors').querySelectorAll('i').forEach((i) => i.classList.toggle('on', i.dataset.c === c)); };
$('#pinOk').onclick = async () => {
  const p = $('#pin').value.trim();
  if (await check(p)) { pin = p; localStorage.setItem('bk.pin', p); start(); } else $('#pinErr').textContent = 'That PIN is not right. Look at the TV: Family racers.';
};
// The file input must stay in the page: iPhone Safari drops the chosen photo from a detached input.
const picker = document.createElement('input'); picker.type = 'file'; picker.accept = 'image/*'; picker.hidden = true; document.body.appendChild(picker);
picker.onchange = () => {
  const file = picker.files[0]; picker.value = '';
  if (!file) return;
  $('#err').textContent = '';
  openCropper(file, {
    onDone: (data) => { photo = data; $('#preview').src = data; $('#preview').hidden = false; $('#save').disabled = false; },
    onError: () => { $('#err').textContent = 'This photo could not be opened. Try another photo, or a screenshot of it.'; },
  });
};
$('#pick').onclick = () => picker.click();
$('#save').onclick = async () => {
  $('#err').textContent = ''; $('#save').disabled = true;
  try {
    const r = await fetch('/api/players', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, name: $('#name').value.trim() || 'Racer', color, image: photo }) });
    if (r.ok) { photo = null; $('#preview').hidden = true; $('#name').value = ''; $('#err').textContent = '✓ Added. Look at the TV!'; refresh(); return; }
    $('#err').textContent = (await r.json().catch(() => ({}))).error || 'The TV said no (error ' + r.status + ').';
  } catch (e) {
    $('#err').textContent = 'Could not reach the TV. Is Bangkok Kart open on the TV, and is this phone on the same Wi-Fi?';
  }
  $('#save').disabled = false;
};
if (pin) check(pin).then((ok) => (ok ? start() : null));
