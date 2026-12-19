// Square photo cropper (drag to move, slider/wheel/pinch to zoom). Used by the TV upload page and the browser family screen.
export function openCropper(file, { onDone, onCancel, onError, title = 'Move and zoom so the face fills the circle' } = {}) {
  const wrap = document.createElement('div'); wrap.className = 'crop-wrap';
  wrap.innerHTML = `<div class="crop-box"><p class="crop-title"></p><div class="crop-stage"><canvas width="600" height="600"></canvas><div class="crop-ring"></div></div>
    <input class="crop-zoom" type="range" min="1" max="4" step="0.01" value="1.2" aria-label="Zoom">
    <div class="crop-actions"><button class="crop-cancel" type="button">Cancel</button><button class="crop-rotate" type="button">Rotate ⟳</button><button class="crop-ok" type="button">Use photo</button></div></div>`;
  wrap.querySelector('.crop-title').textContent = title;
  document.body.appendChild(wrap);
  const cv = wrap.querySelector('canvas'), g = cv.getContext('2d'), zoom = wrap.querySelector('.crop-zoom');
  const img = new Image(); let ox = 0, oy = 0, rot = 0;
  const url = URL.createObjectURL(file);
  img.onload = () => draw(); img.onerror = () => { close(); onError && onError(); }; img.src = url;
  function base() { const w = rot % 2 ? img.height : img.width, h = rot % 2 ? img.width : img.height; return 600 / Math.min(w, h); }
  function draw() {
    g.fillStyle = '#222'; g.fillRect(0, 0, 600, 600);
    const s = base() * zoom.value;
    g.save(); g.translate(300 + ox, 300 + oy); g.rotate(rot * Math.PI / 2); g.scale(s, s); g.drawImage(img, -img.width / 2, -img.height / 2); g.restore();
  }
  let drag = null, pinch = null;
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ox, oy }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (!drag || pinch) return; const k = 600 / cv.clientWidth; ox = drag.ox + (e.clientX - drag.x) * k; oy = drag.oy + (e.clientY - drag.y) * k; draw(); });
  cv.addEventListener('pointerup', () => (drag = null));
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom.value = Math.max(1, Math.min(4, +zoom.value * (e.deltaY < 0 ? 1.08 : 0.92))); draw(); }, { passive: false });
  cv.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: dist(e), z: +zoom.value }; }, { passive: true });
  cv.addEventListener('touchmove', (e) => { if (pinch && e.touches.length === 2) { zoom.value = Math.max(1, Math.min(4, pinch.z * dist(e) / pinch.d)); draw(); } }, { passive: true });
  cv.addEventListener('touchend', () => (pinch = null));
  const dist = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  zoom.addEventListener('input', draw);
  const close = () => { URL.revokeObjectURL(url); wrap.remove(); };
  wrap.querySelector('.crop-rotate').onclick = () => { rot = (rot + 1) % 4; draw(); };
  wrap.querySelector('.crop-cancel').onclick = () => { close(); onCancel && onCancel(); };
  wrap.querySelector('.crop-ok').onclick = () => {
    const out = document.createElement('canvas'); out.width = out.height = 384;
    out.getContext('2d').drawImage(cv, 0, 0, 600, 600, 0, 0, 384, 384);
    const data = out.toDataURL('image/jpeg', 0.86); close(); onDone && onDone(data);
  };
}
