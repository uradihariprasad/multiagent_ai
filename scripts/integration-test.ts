/**
 * Integration smoke test: connects to a running server, listens for
 * all five narrow typed events, prints what arrives, exits cleanly.
 *
 * Run:
 *   tsx scripts/integration-test.ts
 */
import { io } from 'socket.io-client';

const URL = process.env.SERVER_URL ?? 'http://localhost:4000';

console.log(`[smoke] connecting to ${URL}`);
const socket = io(URL, { transports: ['websocket', 'polling'] });

let received = { state: 0, agent1: 0, agent2: 0, agent3: 0, master: 0, notify: 0 };
const start = Date.now();

socket.on('state:update', (s) => {
  received.state++;
  console.log(`[smoke] state #${received.state}: status=${s.status} cycle=${s.cycleCount} ai=${s.aiEnabled}`);
});
socket.on('agent1:update', (a) => {
  received.agent1++;
  if (received.agent1 <= 3) {
    console.log(
      `[smoke] agent1 #${received.agent1}: ${a.symbol} bias=${a.institutionalBias} signal=${a.oiPriceSignal} conf=${(a.confidence * 100).toFixed(0)}%`
    );
  }
});
socket.on('agent2:update', (a) => {
  received.agent2++;
  console.log(
    `[smoke] agent2 #${received.agent2}: scanned=${a.scannedCount} shortlist=${a.shortlist.length}`
  );
  console.log(
    `         top 3: ${a.shortlist
      .slice(0, 3)
      .map((s) => `${s.symbol}(${s.setupType}, vol=${s.volumeSurgeX.toFixed(2)}×)`)
      .join(', ')}`
  );
});
socket.on('agent3:update', (a) => {
  received.agent3++;
  if (received.agent3 <= 5) {
    console.log(
      `[smoke] agent3 #${received.agent3}: ${a.symbol} call=${a.structureCall} mtf=${a.mtfAlignment} conf=${(a.confidence * 100).toFixed(0)}%`
    );
  }
});
socket.on('master:setups', (m) => {
  received.master++;
  console.log(`[smoke] master #${received.master}: top-3 = ${m.setups.length} setups (mode=${m.mode})`);
  for (const s of m.setups) {
    console.log(
      `         #${s.rank} ${s.symbol} ${s.direction.toUpperCase()} entry=${s.entry.toFixed(2)} SL=${s.stoploss.toFixed(2)} T1=${s.target1.toFixed(2)} conf=${(s.confidenceScore * 100).toFixed(0)}% agree=${s.agentAlignment.agreementCount}/3 RR=${s.riskReward.toFixed(2)}`
    );
  }
});
socket.on('notify', (n) => {
  received.notify++;
  console.log(`[smoke] notify[${n.kind}]: ${n.message}`);
});

setTimeout(() => {
  console.log('\n[smoke] ─── summary ───');
  console.log(JSON.stringify(received, null, 2));
  console.log(`elapsed: ${((Date.now() - start) / 1000).toFixed(1)}s`);
  socket.close();
  process.exit(0);
}, 16_000);
