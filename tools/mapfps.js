// Dev check for M3 (not part of the app): plays a stadium preset in headless Chromium at
// 1280x800 and reports the map frame rate during audio play and the cost of one map draw.
// Usage: node tools/mapfps.js [stadium|stadium1k]   (needs Playwright with Chromium)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required']});
  const p = await b.newPage({viewport: {width: 1280, height: 800}});
  await p.goto('file://' + path.join(__dirname, '..', 'crowd-engine.html'));
  await p.evaluate(k => App.loadPreset(k), process.argv[2] || 'stadium');
  await p.click('#playbtn'); await p.waitForTimeout(2000);
  const fps = await p.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now();
    const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
  const ms = await p.evaluate(() => { const t0 = performance.now(); for (let i = 0; i < 60; i++) Map2D.draw(); return (performance.now() - t0) / 60; });
  const n = await p.evaluate(() => App.scene.agents.length);
  console.log(`${n} agents: ${fps.toFixed(1)} fps during play, ${ms.toFixed(2)} ms per map draw. ${fps >= 30 ? 'PASS' : 'FAIL'} (>= 30 fps)`);
  await b.close(); process.exit(fps >= 30 ? 0 : 1);
})();
