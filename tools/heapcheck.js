// Dev check for M3 (not part of the app): runs a stadium scene for 60 s through the engine's
// process() in Node and prints the heap after a forced GC every 10 s. A flat series means
// process() keeps nothing it allocates.  Usage: node --expose-gc tools/heapcheck.js [stadium|stadium1k]
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'crowd-engine.html'), 'utf8');
const CE = new Function(html.match(/<script type="text\/plain" id="engine-src">([\s\S]*?)<\/script>/)[1] + '\nreturn CE;')();
if (typeof gc !== 'function') { console.error('run with node --expose-gc'); process.exit(2); }
const key = process.argv[2] || 'stadium', sc = CE.buildScene(key, 1729, 0.5), e = new CE.Engine(48000, true); e.setScene(sc);
const L = new Float32Array(128), R = new Float32Array(128), S = new Float32Array(128), mb = [];
for (let sec = 0; sec <= 60; sec++) {
  if (sec % 10 === 0) { gc(); gc(); mb.push(process.memoryUsage().heapUsed / 1048576); }
  for (let i = 0; i < 375; i++) { L.fill(0); R.fill(0); S.fill(0); e.process(L, R, S, 128); if (i % 12 === 0) e.snapshot(); }
}
const grow = mb[mb.length - 1] - mb[1]; // from 10 s: the first interval includes JIT warm-up
console.log(`${key}: ${sc.agents.length} agents; heap MB after GC every 10 s: ${mb.map(v => v.toFixed(2)).join(' ')}`);
console.log(grow < 1 ? `PASS: heap grew ${grow.toFixed(2)} MB from 10 s to 60 s` : `FAIL: heap grew ${grow.toFixed(2)} MB`);
process.exit(grow < 1 ? 0 : 1);
