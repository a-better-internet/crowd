// Dev check for M3 and M4 (not part of the app): runs a stadium scene for 60 s through the engine's
// process() in Node and prints the heap after a forced GC every 10 s. A flat series means
// process() keeps nothing it allocates.  Usage: node --expose-gc tools/heapcheck.js [stadium|stadium1k]
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'crowd-engine.html'), 'utf8');
const CE = new Function(html.match(/<script type="text\/plain" id="engine-src">([\s\S]*?)<\/script>/)[1] + '\nreturn CE;')();
if (typeof gc !== 'function') { console.error('run with node --expose-gc'); process.exit(2); }
const key = process.argv[2] || 'stadium', sc = CE.buildScene(key, 1729, 0.5), B = CE.BOWL;
// M4: events through the run, so reactions, the mood update and fleeing are in the loop too.
sc.timeline = [{id: 1, type: 'goal', t: 5, x: B.cx, y: B.cy - (B.b1 + B.b2) / 2}, {id: 2, type: 'danger', t: 25, x: B.cx + 70, y: B.cy},
  {id: 3, type: 'hush', t: 40, x: B.cx, y: B.cy + 50}, {id: 4, type: 'crash', t: 50, x: B.cx - 70, y: B.cy}];
const e = new CE.Engine(48000, true); e.setScene(sc); const lim = new CE.Limiter(48000); // D24 output stage, driven 12 dB hot so it limits
const L = new Float32Array(128), R = new Float32Array(128), S = new Float32Array(128), mb = [];
for (let sec = 0; sec <= 60; sec++) {
  if (sec % 10 === 0) { gc(); gc(); mb.push(process.memoryUsage().heapUsed / 1048576); }
  for (let i = 0; i < 375; i++) { L.fill(0); R.fill(0); S.fill(0); e.process(L, R, S, 128); for (let k = 0; k < 128; k++) { L[k] *= 4; R[k] *= 4; } lim.process(L, R, 128); if (i % 12 === 0) e.snapshot(); }
}
const grow = mb[mb.length - 1] - mb[1]; // from 10 s: the first interval includes JIT warm-up
console.log(`${key}: ${sc.agents.length} agents; heap MB after GC every 10 s: ${mb.map(v => v.toFixed(2)).join(' ')}`);
console.log(grow < 1 ? `PASS: heap grew ${grow.toFixed(2)} MB from 10 s to 60 s` : `FAIL: heap grew ${grow.toFixed(2)} MB`);
process.exit(grow < 1 ? 0 : 1);
