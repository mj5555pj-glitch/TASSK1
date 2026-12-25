export interface IspDetectionResult {
  ispName: string;
  publicIp?: string;
  source: string;
}

export interface DownloadTestResult {
  mbps: number;
  serverSource: string;
  serverLocation?: string;
}

export interface SpeedProgressMeta {
  serverLocation?: string;
  elapsedSec?: number;
  totalSec?: number;
}

export const DOWNLOAD_TEST_DURATION_MS = 10_000;
export const UPLOAD_TEST_DURATION_MS = 10_000;

const DOWNLOAD_WARMUP_MS = 1_500;
const DOWNLOAD_HARD_CAP_MS = 16_000;

const UPLOAD_WARMUP_MS = 1_500;
const UPLOAD_HARD_CAP_MS = 20_000;

const SAMPLE_BUCKET_MS = 500;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function computeTrimmedMean(samples: number[], lowFrac = 0.15, highFrac = 0.15): number | null {
  const valid = samples.filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length === 0) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  const lowIdx = Math.floor(sorted.length * lowFrac);
  const highDrop = Math.floor(sorted.length * highFrac);
  const highIdx = Math.max(lowIdx + 1, sorted.length - highDrop);
  const trimmed = sorted.slice(lowIdx, highIdx);
  if (trimmed.length === 0) return sorted[Math.floor(sorted.length / 2)];
  return trimmed.reduce((acc, v) => acc + v, 0) / trimmed.length;
}

function createTimeoutController(ms: number, parentSignal?: AbortSignal) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  return {
    controller,
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
    },
  };
}

/**
 * Detects the subscriber's ISP directly from the technician's browser so it reads
 * the real Wi-Fi network provider rather than any backend server IP.
 * All endpoints below are verified CORS-enabled (`access-control-allow-origin: *`).
 */
export async function detectClientIsp(signal?: AbortSignal): Promise<IspDetectionResult | null> {
  // 1. ipwho.is (returns clean connection.isp / connection.org + ip)
  try {
    const t = createTimeoutController(4500, signal);
    try {
      const res = await fetch('https://ipwho.is/', {
        cache: 'no-store',
        signal: t.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          ip?: string;
          connection?: { isp?: string; org?: string };
        };
        const ispName = (data.connection?.isp || data.connection?.org || '').trim();
        if (data.success !== false && ispName) {
          return {
            ispName,
            publicIp: data.ip?.trim() || undefined,
            source: 'ipwho.is',
          };
        }
      }
    } finally {
      t.cleanup();
    }
  } catch {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  }

  // 2. ipinfo.io fallback (strips leading "AS12345 " prefix from org)
  try {
    const t = createTimeoutController(4500, signal);
    try {
      const res = await fetch('https://ipinfo.io/json', {
        cache: 'no-store',
        signal: t.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          org?: string;
          ip?: string;
        };
        const rawOrg = (data.org || '').trim().replace(/^AS\d+\s+/i, '').trim();
        if (rawOrg) {
          return {
            ispName: rawOrg,
            publicIp: data.ip?.trim() || undefined,
            source: 'ipinfo.io',
          };
        }
      }
    } finally {
      t.cleanup();
    }
  } catch {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  }

  // 3. geojs.io fallback
  try {
    const t = createTimeoutController(4500, signal);
    try {
      const res = await fetch('https://get.geojs.io/v1/ip/geo.json', {
        cache: 'no-store',
        signal: t.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          organization_name?: string;
          organization?: string;
          ip?: string;
        };
        const rawOrg = (data.organization_name || data.organization || '')
          .trim()
          .replace(/^AS\d+\s+/i, '')
          .trim();
        if (rawOrg) {
          return {
            ispName: rawOrg,
            publicIp: data.ip?.trim() || undefined,
            source: 'geojs.io',
          };
        }
      }
    } finally {
      t.cleanup();
    }
  } catch {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  }

  return null;
}

/**
 * Measures sustained real download speed (Mbps) using Cloudflare's global edge CDN.
 * Runs a warm-up probe (excluded from results), then continuously downloads across
 * parallel streams for a full fixed duration (10 seconds), discards the initial TCP
 * slow-start window, and computes the trimmed mean of 500ms steady throughput samples.
 */
export async function measureDownloadSpeed(
  onProgress?: (liveMbps: number, progressRatio: number, meta?: SpeedProgressMeta) => void,
  signal?: AbortSignal
): Promise<DownloadTestResult> {
  const cfBase = 'https://speed.cloudflare.com/__down';
  const totalSecTarget = DOWNLOAD_TEST_DURATION_MS / 1000;
  let serverLocation: string | undefined;

  const readServerMeta = (res: Response) => {
    const colo = res.headers.get('cf-meta-colo')?.trim();
    const city = res.headers.get('cf-meta-city')?.trim();
    if (!serverLocation && (city || colo)) {
      serverLocation = city && colo ? `${city} (${colo})` : city || colo;
    }
  };

  try {
    // 1. Warm-up probe (500 KB) to establish TLS/TCP and estimate initial line speed.
    // Excluded from final throughput calculation so slow-start does not skew results.
    let estimatedBps = 1_500_000;
    {
      const t = createTimeoutController(10_000, signal);
      try {
        const probeStart = performance.now();
        const res = await fetch(
          `${cfBase}?bytes=500000&cb=${Date.now()}_${Math.random().toString(36).slice(2)}`,
          { cache: 'no-store', signal: t.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        readServerMeta(res);
        const buf = await res.arrayBuffer();
        const probeSec = Math.max(0.05, (performance.now() - probeStart) / 1000);
        estimatedBps = Math.max(100_000, buf.byteLength / probeSec);
        onProgress?.(round2((buf.byteLength * 8) / (probeSec * 1_000_000)), 0.05, {
          serverLocation,
          elapsedSec: 0,
          totalSec: totalSecTarget,
        });
      } finally {
        t.cleanup();
      }
    }

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    // 2. Time-boxed sustained multi-stream download loop (10 full seconds)
    const streams = estimatedBps < 375_000 ? 2 : 4;
    let totalBytes = 0;
    let steadyStartMs: number | null = null;
    let steadyStartBytes = 0;
    let windowStartMs = 0;
    let windowStartBytes = 0;
    const steadySamples: number[] = [];
    const recentSamples: number[] = [];

    const phaseTimer = createTimeoutController(DOWNLOAD_HARD_CAP_MS, signal);
    const stopTimer = window.setTimeout(() => {
      phaseTimer.controller.abort();
    }, DOWNLOAD_TEST_DURATION_MS);

    const startAll = performance.now();
    windowStartMs = startAll;

    const getDynamicChunkBytes = () => {
      const elapsedSec = Math.max(0.5, (performance.now() - startAll) / 1000);
      const observedBps = totalBytes > 0 ? Math.max(estimatedBps, totalBytes / elapsedSec) : estimatedBps;
      // Target ~1.5s per chunk per stream so workers stay saturated without huge tails
      return clamp(Math.round((observedBps * 1.5) / streams), 250_000, 25_000_000);
    };

    const emitSnapshot = (force = false) => {
      const now = performance.now();
      const elapsedMs = Math.max(0, now - startAll);

      // Latch start of post-warmup steady phase
      if (steadyStartMs === null && elapsedMs >= DOWNLOAD_WARMUP_MS) {
        steadyStartMs = now;
        steadyStartBytes = totalBytes;
      }

      const winMs = now - windowStartMs;
      if (winMs >= SAMPLE_BUCKET_MS || (force && winMs >= 200)) {
        const winBytes = totalBytes - windowStartBytes;
        if (winBytes > 0) {
          const sampleMbps = (winBytes * 8) / ((winMs / 1000) * 1_000_000);
          recentSamples.push(sampleMbps);
          if (recentSamples.length > 4) recentSamples.shift();
          if (elapsedMs >= DOWNLOAD_WARMUP_MS) {
            steadySamples.push(sampleMbps);
          }
        }
        windowStartMs = now;
        windowStartBytes = totalBytes;
      }

      // Display rolling steady average for smooth accurate live readout
      let liveMbps = 0;
      if (recentSamples.length > 0) {
        liveMbps = recentSamples.reduce((a, b) => a + b, 0) / recentSamples.length;
      } else if (elapsedMs > 80 && totalBytes > 0) {
        liveMbps = (totalBytes * 8) / ((elapsedMs / 1000) * 1_000_000);
      }

      const cappedElapsedSec = Math.min(totalSecTarget, elapsedMs / 1000);
      const ratio = 0.05 + Math.min(1, elapsedMs / DOWNLOAD_TEST_DURATION_MS) * 0.95;
      onProgress?.(round2(Math.max(0, liveMbps)), ratio, {
        serverLocation,
        elapsedSec: Math.round(cappedElapsedSec * 10) / 10,
        totalSec: totalSecTarget,
      });
    };

    const progressTicker = window.setInterval(() => emitSnapshot(false), 120);

    const runWorker = async (workerIdx: number) => {
      let round = 0;
      while (!phaseTimer.signal.aborted && !signal?.aborted) {
        round += 1;
        const chunkBytes = getDynamicChunkBytes();
        const url = `${cfBase}?bytes=${chunkBytes}&cb=${Date.now()}_${workerIdx}_${round}_${Math.random()
          .toString(36)
          .slice(2)}`;
        try {
          const res = await fetch(url, { cache: 'no-store', signal: phaseTimer.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          readServerMeta(res);

          if (res.body && typeof res.body.getReader === 'function') {
            const reader = res.body.getReader();
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                totalBytes += value.byteLength;
              }
            } finally {
              try {
                await reader.cancel();
              } catch {
                // ignore cancel errors on aborted streams
              }
            }
          } else {
            const buf = await res.arrayBuffer();
            totalBytes += buf.byteLength;
          }
        } catch (err) {
          if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          if (phaseTimer.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
            break;
          }
          // Retry briefly on transient chunk drop during sustained window
          if (totalBytes === 0 && round >= 2) {
            throw err;
          }
          await new Promise<void>((resolve) => {
            const retryTimer = window.setTimeout(resolve, 150);
            phaseTimer.signal.addEventListener(
              'abort',
              () => {
                window.clearTimeout(retryTimer);
                resolve();
              },
              { once: true }
            );
          });
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: streams }, (_, i) => runWorker(i)));
    } finally {
      window.clearTimeout(stopTimer);
      window.clearInterval(progressTicker);
      phaseTimer.cleanup();
    }

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    emitSnapshot(true);

    if (totalBytes <= 0) {
      throw new Error('No data received');
    }

    const endMs = performance.now();
    const overallMbps = (totalBytes * 8) / (Math.max(0.1, (endMs - startAll) / 1000) * 1_000_000);
    const steadyAvgMbps =
      steadyStartMs !== null && endMs - steadyStartMs >= 500 && totalBytes > steadyStartBytes
        ? ((totalBytes - steadyStartBytes) * 8) / (((endMs - steadyStartMs) / 1000) * 1_000_000)
        : overallMbps;

    const trimmedMbps =
      steadySamples.length >= 4 ? computeTrimmedMean(steadySamples, 0.15, 0.15) : null;

    const finalMbps = trimmedMbps ?? steadyAvgMbps;
    const rounded = round2(Math.max(0.05, finalMbps));

    onProgress?.(rounded, 1, {
      serverLocation,
      elapsedSec: totalSecTarget,
      totalSec: totalSecTarget,
    });

    return {
      mbps: rounded,
      serverSource: serverLocation ? `Cloudflare (${serverLocation})` : 'Cloudflare Edge',
      serverLocation,
    };
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new DOMException('Aborted', 'AbortError');
    }
    throw new Error('تعذر قياس سرعة التنزيل. تحقق من اتصال الإنترنت وحاول مرة أخرى.');
  }
}

let cachedRandomChunk: Uint8Array<ArrayBuffer> | null = null;

function getRandomChunk(): Uint8Array<ArrayBuffer> {
  if (cachedRandomChunk) return cachedRandomChunk;
  const buffer = new ArrayBuffer(65_536);
  const chunk = new Uint8Array(buffer);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(chunk);
  } else {
    for (let i = 0; i < chunk.length; i++) {
      chunk[i] = (i * 37 + 13) & 0xff;
    }
  }
  cachedRandomChunk = chunk;
  return chunk;
}

function buildUploadPayload(byteLength: number): Blob {
  const chunk = getRandomChunk();
  const parts: BlobPart[] = [];
  let remaining = byteLength;
  while (remaining > 0) {
    const take = Math.min(remaining, chunk.byteLength);
    parts.push(take === chunk.byteLength ? chunk : chunk.subarray(0, take));
    remaining -= take;
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

interface CompletedUploadChunk {
  startMs: number;
  endMs: number;
  bytes: number;
  rateMbps: number;
}

/**
 * Integrates server-confirmed completed upload chunks into 500ms timeline buckets
 * so parallel streams produce true aggregate throughput with zero OS send-buffer bias.
 */
function computeSustainedUploadMbps(
  chunks: CompletedUploadChunk[],
  warmupMs: number
): number | null {
  if (chunks.length === 0) return null;

  const maxEndMs = chunks.reduce((max, c) => Math.max(max, c.endMs), 0);
  const bucketCount = Math.ceil(maxEndMs / SAMPLE_BUCKET_MS);
  if (bucketCount <= 0) return null;

  const bucketSums = new Array<number>(bucketCount).fill(0);
  const bucketActive = new Array<boolean>(bucketCount).fill(false);

  for (const chunk of chunks) {
    const firstBucket = Math.floor(chunk.startMs / SAMPLE_BUCKET_MS);
    const lastBucket = Math.min(bucketCount - 1, Math.floor(chunk.endMs / SAMPLE_BUCKET_MS));

    for (let b = firstBucket; b <= lastBucket; b++) {
      const bStart = b * SAMPLE_BUCKET_MS;
      const bEnd = bStart + SAMPLE_BUCKET_MS;
      const overlap = Math.min(chunk.endMs, bEnd) - Math.max(chunk.startMs, bStart);
      if (overlap > 0) {
        bucketSums[b] += chunk.rateMbps * (overlap / SAMPLE_BUCKET_MS);
        bucketActive[b] = true;
      }
    }
  }

  // Prefer full buckets after warm-up so TCP ramp-up, initial buffer fill, and partial tails are discarded
  const steadyBuckets: number[] = [];
  const allActiveBuckets: number[] = [];

  for (let b = 0; b < bucketCount; b++) {
    if (!bucketActive[b] || bucketSums[b] <= 0) continue;
    const bStart = b * SAMPLE_BUCKET_MS;
    const bEnd = bStart + SAMPLE_BUCKET_MS;
    allActiveBuckets.push(bucketSums[b]);
    if (bStart >= warmupMs && bEnd <= maxEndMs) {
      steadyBuckets.push(bucketSums[b]);
    }
  }

  if (steadyBuckets.length >= 4) {
    return computeTrimmedMean(steadyBuckets, 0.15, 0.15);
  }
  if (steadyBuckets.length >= 1) {
    return computeTrimmedMean(steadyBuckets, 0, 0);
  }
  if (allActiveBuckets.length >= 1) {
    return computeTrimmedMean(allActiveBuckets, 0.1, 0.1);
  }
  return null;
}

/**
 * Measures sustained real upload speed (Mbps) over a full 10-second window using
 * parallel XHR POST worker loops to Cloudflare's edge upload endpoint (`__up`).
 * Final speed is computed strictly from server-acknowledged (`200 OK`) chunk intervals
 * to eliminate fake spikes from the browser/OS local socket send buffer.
 */
export async function measureUploadSpeed(
  estimatedDownloadMbps: number,
  onProgress?: (liveMbps: number, progressRatio: number, meta?: SpeedProgressMeta) => void,
  signal?: AbortSignal
): Promise<number> {
  const totalSecTarget = UPLOAD_TEST_DURATION_MS / 1000;
  const roughUploadBps = Math.max(60_000, ((estimatedDownloadMbps * 0.4) * 1_000_000) / 8);
  const streams = estimatedDownloadMbps >= 4 ? 3 : estimatedDownloadMbps >= 1.5 ? 2 : 1;
  const initialChunkBytes = clamp(Math.round((roughUploadBps * 1.1) / streams), 128_000, 2_000_000);

  const runSustainedUpload = (
    urlBuilder: (workerIdx: number, round: number) => string,
    streamCount: number,
    startChunkBytes: number,
    maxChunkBytes: number
  ) =>
    new Promise<number>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }

      const startAll = performance.now();
      const activeXhrs = new Set<XMLHttpRequest>();
      const inFlightBytes = new Map<XMLHttpRequest, number>();
      const completedChunks: CompletedUploadChunk[] = [];
      let ackedBytesTotal = 0;
      let stopped = false;
      let settled = false;
      let firstError: Error | null = null;
      let activeWorkers = streamCount;
      let lastLiveMbps = 0;

      const payloadCache = new Map<number, Blob>();
      const getPayload = (size: number): Blob => {
        const roundedSize = Math.max(128_000, Math.round(size / 65_536) * 65_536);
        let blob = payloadCache.get(roundedSize);
        if (!blob) {
          blob = buildUploadPayload(roundedSize);
          if (payloadCache.size >= 6) payloadCache.clear();
          payloadCache.set(roundedSize, blob);
        }
        return blob;
      };

      const cleanup = () => {
        window.clearTimeout(durationTimer);
        window.clearTimeout(hardCapTimer);
        window.clearInterval(progressTicker);
        if (signal) signal.removeEventListener('abort', onParentAbort);
      };

      const abortAllXhrs = () => {
        for (const xhr of Array.from(activeXhrs)) {
          try {
            xhr.abort();
          } catch {
            // ignore
          }
        }
        activeXhrs.clear();
        inFlightBytes.clear();
      };

      const finalize = () => {
        if (settled) return;
        settled = true;
        stopped = true;
        abortAllXhrs();
        cleanup();

        const serverMbps = computeSustainedUploadMbps(completedChunks, UPLOAD_WARMUP_MS);
        if (serverMbps !== null && serverMbps > 0) {
          const rounded = round2(Math.max(0.05, serverMbps));
          onProgress?.(rounded, 1, { elapsedSec: totalSecTarget, totalSec: totalSecTarget });
          resolve(rounded);
          return;
        }

        reject(firstError || new Error('Upload produced no acknowledged data'));
      };

      const onParentAbort = () => {
        if (settled) return;
        settled = true;
        stopped = true;
        abortAllXhrs();
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      };

      const emitProgress = () => {
        if (settled) return;
        const now = performance.now();
        const elapsedMs = Math.max(0, now - startAll);
        const cappedElapsedSec = Math.min(totalSecTarget, elapsedMs / 1000);
        const ratio = Math.min(1, elapsedMs / UPLOAD_TEST_DURATION_MS);

        // Compute live gauge from server-confirmed recent chunks when available;
        // fallback gently to dampened in-flight progress before first ack arrives.
        if (completedChunks.length > 0) {
          const liveEstimate = computeSustainedUploadMbps(
            completedChunks.slice(-Math.max(6, streamCount * 3)),
            0
          );
          if (liveEstimate !== null && liveEstimate > 0) {
            lastLiveMbps = lastLiveMbps > 0 ? lastLiveMbps * 0.4 + liveEstimate * 0.6 : liveEstimate;
          }
        } else {
          let pending = 0;
          inFlightBytes.forEach((b) => {
            pending += b;
          });
          const elapsedSec = Math.max(0.4, elapsedMs / 1000);
          const rough = ((ackedBytesTotal + pending) * 8) / (elapsedSec * 1_000_000);
          // Clamp early unconfirmed estimate to avoid fake socket-buffer spikes
          lastLiveMbps = lastLiveMbps > 0 ? lastLiveMbps * 0.7 + rough * 0.3 : rough;
        }

        onProgress?.(round2(Math.max(0, lastLiveMbps)), ratio, {
          elapsedSec: Math.round(cappedElapsedSec * 10) / 10,
          totalSec: totalSecTarget,
        });
      };

      const durationTimer = window.setTimeout(() => {
        stopped = true;
        // If at least one server-acknowledged chunk finished, wrap up right at 10s.
        // On ultra-slow links with 0 completions so far, wait until hard cap for 1 ack.
        if (completedChunks.length > 0) {
          finalize();
        }
      }, UPLOAD_TEST_DURATION_MS);

      const hardCapTimer = window.setTimeout(() => {
        finalize();
      }, UPLOAD_HARD_CAP_MS);

      const progressTicker = window.setInterval(emitProgress, 150);

      if (signal) signal.addEventListener('abort', onParentAbort, { once: true });

      const launchWorker = (workerIdx: number) => {
        let round = 0;
        let currentSize = startChunkBytes;

        const runNext = () => {
          if (settled || stopped || signal?.aborted) {
            activeWorkers -= 1;
            if (activeWorkers <= 0 && !settled) finalize();
            return;
          }

          round += 1;
          const payload = getPayload(currentSize);
          const sentBytes = payload.size;
          const xhr = new XMLHttpRequest();
          activeXhrs.add(xhr);
          inFlightBytes.set(xhr, 0);

          const chunkStartMs = performance.now() - startAll;

          xhr.open('POST', urlBuilder(workerIdx, round), true);
          xhr.setRequestHeader('Content-Type', 'application/octet-stream');

          xhr.upload.onprogress = (ev) => {
            if (settled || stopped) return;
            if (ev.lengthComputable && ev.total > 0) {
              inFlightBytes.set(xhr, Math.min(ev.loaded, sentBytes));
            }
          };

          xhr.onload = () => {
            activeXhrs.delete(xhr);
            inFlightBytes.delete(xhr);
            if (settled) return;

            if (xhr.status >= 200 && xhr.status < 400) {
              const chunkEndMs = performance.now() - startAll;
              const durSec = Math.max(0.05, (chunkEndMs - chunkStartMs) / 1000);
              const rateMbps = (sentBytes * 8) / (durSec * 1_000_000);

              ackedBytesTotal += sentBytes;
              completedChunks.push({
                startMs: chunkStartMs,
                endMs: chunkEndMs,
                bytes: sentBytes,
                rateMbps,
              });

              // Adapt chunk size so each POST takes roughly 0.8–1.8s
              if (durSec < 0.45 && currentSize < maxChunkBytes) {
                currentSize = Math.min(maxChunkBytes, currentSize * 2);
              } else if (durSec > 2.5 && currentSize > 128_000) {
                currentSize = Math.max(128_000, Math.round(currentSize * 0.5));
              }

              emitProgress();

              if (stopped) {
                finalize();
                return;
              }
              runNext();
            } else {
              firstError = firstError || new Error(`Upload HTTP ${xhr.status}`);
              activeWorkers -= 1;
              if (activeWorkers <= 0) finalize();
            }
          };

          xhr.onerror = () => {
            activeXhrs.delete(xhr);
            inFlightBytes.delete(xhr);
            if (settled) return;
            firstError = firstError || new Error('Upload network error');
            activeWorkers -= 1;
            if (activeWorkers <= 0) finalize();
          };

          xhr.onabort = () => {
            activeXhrs.delete(xhr);
            inFlightBytes.delete(xhr);
          };

          xhr.send(payload);
        };

        runNext();
      };

      for (let i = 0; i < streamCount; i++) {
        launchWorker(i);
      }
    });

  try {
    return await runSustainedUpload(
      (idx, round) =>
        `https://speed.cloudflare.com/__up?cb=${Date.now()}_${idx}_${round}_${Math.random()
          .toString(36)
          .slice(2)}`,
      streams,
      initialChunkBytes,
      5_000_000
    );
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new DOMException('Aborted', 'AbortError');
    }
    // Fallback to httpbin.org with sustained single-stream loop
    try {
      return await runSustainedUpload(
        () => 'https://httpbin.org/post',
        1,
        256_000,
        1_000_000
      );
    } catch (fallbackErr) {
      if (
        signal?.aborted ||
        (fallbackErr instanceof DOMException && fallbackErr.name === 'AbortError')
      ) {
        throw new DOMException('Aborted', 'AbortError');
      }
      throw new Error('تعذر قياس سرعة الرفع. تحقق من اتصال الإنترنت وحاول مرة أخرى.');
    }
  }
}

export function formatMbps(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value >= 100 ? value.toFixed(1) : value.toFixed(2);
}

export function getSpeedQualityMeta(downloadMbps: number): {
  label: string;
  colorClass: string;
  badgeClass: string;
} {
  if (downloadMbps >= 30) {
    return {
      label: 'ممتازة',
      colorClass: 'text-emerald-600 dark:text-emerald-400',
      badgeClass:
        'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
    };
  }
  if (downloadMbps >= 10) {
    return {
      label: 'جيدة',
      colorClass: 'text-sky-600 dark:text-sky-400',
      badgeClass:
        'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
    };
  }
  if (downloadMbps >= 3) {
    return {
      label: 'متوسطة',
      colorClass: 'text-amber-600 dark:text-amber-400',
      badgeClass:
        'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
    };
  }
  return {
    label: 'ضعيفة',
    colorClass: 'text-rose-600 dark:text-rose-400',
    badgeClass:
      'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
  };
}
