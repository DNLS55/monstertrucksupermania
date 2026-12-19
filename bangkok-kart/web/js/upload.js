// Phone page served by the TV app: add or remove family racers.
import { openCropper } from './cropper.js';
import { PALETTE } from './palette.js';

const $ = (s) => document.querySelector(s);
let pin = localStorage.getItem('bk.pin') || '';
let photo = null, color = PALETTE[0];

async function check(p) { const r = await fetch('/api/check?pin=' + encodeURIComponent(p)); return r.ok; }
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
$('#pick').onclick = () => {
  const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*';
  f.onchange = () => f.files[0] && openCropper(f.files[0], { onDone: (data) => { photo = data; $('#preview').src = data; $('#preview').hidden = false; $('#save').disabled = false; } });
  f.click();
};
$('#save').onclick = async () => {
  $('#err').textContent = ''; $('#save').disabled = true;
  const r = await fetch('/api/players', { method: 'POST', body: JSON.stringify({ pin, name: $('#name').value.trim() || 'Racer', color, image: photo }) });
  if (r.ok) { photo = null; $('#preview').hidden = true; $('#name').value = ''; refresh(); }
  else { $('#err').textContent = (await r.json().catch(() => ({}))).error || 'Could not save'; $('#save').disabled = false; }
};
if (pin) check(pin).then((ok) => (ok ? start() : null));
