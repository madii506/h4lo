// trains the network off the main thread and runs the 20-task test, streaming progress back to the page
import * as C from './core.js';
self.onmessage = e => {
  const { runs, seed } = e.data; const post = m => self.postMessage(m);
  try {
    const steps = runs.reduce((a, r) => a + r.acts.length, 0);
    const rot = runs.length <= 5 ? 6 : runs.length <= 10 ? 4 : 2;
    const every = Math.max(1, Math.ceil(steps * (1 + rot) / 6500));
    const d = C.dataset(runs, every, rot, seed);
    const ep = Math.round(Math.min(60, Math.max(20, 260000 / Math.max(1, d.n))));
    post({ type: 'data', n: d.n, rot, every, ep, runs: runs.length, steps });
    const net = C.makeNet(seed), rnd = C.rng(seed + 5); const t0 = Date.now();
    for (let i = 0; i < ep; i++) { const loss = C.trainEpoch(net, d, rnd, i > ep * 0.7 ? 0.001 : 0.003); post({ type: 'epoch', i, ep, loss, ms: Date.now() - t0 }); }
    const pol = C.netAct(net);
    C.TEST_SEEDS.forEach((sd, i) => post({ type: 'trial', i, r: C.trial(pol, sd) }));
    post({ type: 'done', weights: C.netWeights(net) });
  } catch (err) { post({ type: 'error', msg: String(err && err.message || err) }); }
};
