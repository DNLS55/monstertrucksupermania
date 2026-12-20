// Renders the TV banner, launcher icon and Family Apps tile from the game's own title scene.
// Serve night-residents/web on http://localhost:8731 first (python3 -m http.server 8731), then:
//   node night-residents/tools/make-art.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = {
  banner: path.join(ROOT, 'night-residents/android/res/drawable-xhdpi/banner.png'),
  icon: path.join(ROOT, 'night-residents/android/res/mipmap-xxhdpi/ic_launcher.png'),
  tile: path.join(ROOT, 'appstore/art/th.family.nightresidents.png'),
};

function bannerHTML(bg, w, h) {
  const s = h / 360;
  return `<html><body style="margin:0;width:${w}px;height:${h}px;overflow:hidden;background:#000;font-family:Georgia,'Times New Roman',serif">
  <div style="position:absolute;inset:0;background:url(${bg}) center/cover;filter:saturate(0.9)"></div>
  <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,0.92) 0%,rgba(0,0,0,0.55) 55%,rgba(0,0,0,0.1) 100%)"></div>
  <div style="position:absolute;left:${34 * s}px;top:${96 * s}px;color:#e8e0c9;letter-spacing:${6 * s}px;font-size:${58 * s}px;line-height:1;text-shadow:0 0 ${18 * s}px #000">NIGHT</div>
  <div style="position:absolute;left:${34 * s}px;top:${158 * s}px;color:#c0261c;letter-spacing:${6 * s}px;font-size:${58 * s}px;line-height:1;text-shadow:0 0 ${24 * s}px rgba(200,20,10,0.6)">RESIDENTS</div>
  <div style="position:absolute;left:${36 * s}px;top:${230 * s}px;color:#c9a96a;letter-spacing:${5 * s}px;font-size:${17 * s}px;text-transform:uppercase">Manila Hotel Horror</div>
  </body></html>`;
}
function iconHTML(bg) {
  return `<html><body style="margin:0;width:512px;height:512px;overflow:hidden;background:#000;font-family:Georgia,serif">
  <div style="position:absolute;inset:0;background:url(${bg}) 58% 40%/auto 160%;filter:saturate(0.85) brightness(0.8)"></div>
  <div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,rgba(0,0,0,0) 0%,rgba(0,0,0,0.85) 75%)"></div>
  <div style="position:absolute;left:0;right:0;top:150px;text-align:center;color:#e8e0c9;font-size:210px;line-height:1;letter-spacing:-6px;text-shadow:0 0 30px #000">N<span style="color:#c0261c">R</span></div>
  <div style="position:absolute;left:0;right:0;top:390px;text-align:center;color:#c9a96a;font-size:40px;letter-spacing:10px">MANILA</div>
  </body></html>`;
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.goto('http://localhost:8731/index.html');
  await page.waitForTimeout(9000);
  await page.evaluate(() => { for (const id of ['boot', 'screen', 'hud']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; } document.getElementById('fade').style.opacity = '0'; });
  await page.waitForTimeout(2500);
  const bgPath = path.join(__dirname, '.title-bg.png');
  await page.screenshot({ path: bgPath });
  const bg = 'data:image/png;base64,' + fs.readFileSync(bgPath).toString('base64');
  const art = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [file, w, h] of [[OUT.tile, 640, 360], [OUT.banner, 320, 180]]) {
    await art.setViewportSize({ width: w, height: h });
    await art.setContent(bannerHTML(bg, w, h));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await art.screenshot({ path: file });
  }
  await art.setViewportSize({ width: 512, height: 512 });
  await art.setContent(iconHTML(bg));
  const big = path.join(__dirname, '.icon-512.png');
  await art.screenshot({ path: big });
  await art.setViewportSize({ width: 144, height: 144 });
  await art.setContent(`<html><body style="margin:0"><img src="data:image/png;base64,${fs.readFileSync(big).toString('base64')}" style="width:144px;height:144px"></body></html>`);
  fs.mkdirSync(path.dirname(OUT.icon), { recursive: true });
  await art.screenshot({ path: OUT.icon });
  fs.unlinkSync(bgPath); fs.unlinkSync(big);
  await browser.close();
  console.log('Wrote', Object.values(OUT).join('\n      '));
})();
