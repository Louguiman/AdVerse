const baseUrl = (process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:3100').replace(/\/$/, '');
const path = process.env.SMOKE_PATH ?? '/api/v1/health';
const total = Number(process.env.SMOKE_REQUESTS ?? 200);
const concurrency = Number(process.env.SMOKE_CONCURRENCY ?? 10);
const maxP95Ms = Number(process.env.SMOKE_MAX_P95_MS ?? 1000);
const maxErrorRate = Number(process.env.SMOKE_MAX_ERROR_RATE ?? 0.01);

if (!Number.isInteger(total) || total <= 0) throw new Error('SMOKE_REQUESTS must be a positive integer');
if (!Number.isInteger(concurrency) || concurrency <= 0) throw new Error('SMOKE_CONCURRENCY must be a positive integer');

const latencies = [];
let errors = 0;
let next = 0;

async function worker() {
  while (next < total) {
    next += 1;
    const start = performance.now();
    try {
      const res = await fetch(`${baseUrl}${path}`, { headers: { 'user-agent': 'adverse-load-smoke' } });
      latencies.push(performance.now() - start);
      if (res.status !== 200) errors++;
      await res.arrayBuffer();
    } catch {
      latencies.push(performance.now() - start);
      errors++;
    }
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));

latencies.sort((a, b) => a - b);
const percentile = (p) => latencies[Math.min(latencies.length - 1, Math.ceil((p / 100) * latencies.length) - 1)] ?? 0;
const summary = {
  path,
  requests: total,
  concurrency,
  errors,
  errorRate: Number((errors / total).toFixed(6)),
  p50Ms: Number(percentile(50).toFixed(2)),
  p95Ms: Number(percentile(95).toFixed(2)),
  p99Ms: Number(percentile(99).toFixed(2)),
  maxP95Ms,
  maxErrorRate,
};
console.log(JSON.stringify(summary));
if (summary.errorRate > maxErrorRate || summary.p95Ms > maxP95Ms) process.exit(1);
