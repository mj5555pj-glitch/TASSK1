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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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
 * Measures real download speed (Mbps) using Cloudflare's global edge CDN
 * with 4 parallel streaming connections and warm-up ramp trimming for accurate
 * sustained throughput on both slow lines and high-speed fiber connections.
 */
export async function measureDownloadSpeed(
  onProgress?: (liveMbps: number, progressRatio: number, serverLocation?: string) => void,
  signal?: AbortSignal
): Promise<DownloadTestResult> {
  const cfBase = 'https://speed.cloudflare.com/__down';
  let serverLocation: string | undefined;

  const readServerMeta = (res: Response) => {
    const colo = res.headers.get('cf-meta-colo')?.trim();
    const city = res.headers.get('cf-meta-city')?.trim();
    if (!serverLocation && (city || colo)) {
      serverLocation = city && colo ? `${city} (${colo})` : city || colo;
    }
  };

  try {
    // 1. Small warm-up probe (250 KB) to establish TLS/TCP and estimate line speed
    let estimatedBps = 2_000_000;
    {
      const t = createTimeoutController(10000, signal);
      try {
        const probeStart = performance.now();
        const res = await fetch(
          `${cfBase}?bytes=250000&cb=${Date.now()}_${Math.random().toString(36).slice(2)}`,
          { cache: 'no-store', signal: t.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        readServerMeta(res);
        const buf = await res.arrayBuffer();
        const probeSec = Math.max(0.05, (performance.now() - probeStart) / 1000);
        estimatedBps = Math.max(125_000, buf.byteLength / probeSec);
        onProgress?.(round2((buf.byteLength * 8) / (probeSec * 1_000_000)), 0.1, serverLocation);
      } finally {
        t.cleanup();
      }
    }

    // 2. Parallel multi-stream download (4 streams, adaptive chunk per stream)
    const streams = estimatedBps < 400_000 ? 2 : 4;
    const perStreamBytes = Math.min(
      15_000_000,
      Math.max(500_000, Math.round((estimatedBps * 4.5) / streams))
    );
    const totalExpectedBytes = perStreamBytes * streams;
    const loadedPerStream = new Array<number>(streams).fill(0);
    const throughputSamples: number[] = [];

    const startAll = performance.now();
    let lastEmit = 0;

    // Track interval-based sustained speed (trims TCP slow-start)
    let windowStart = startAll;
    let windowBytes = 0;

    const recordProgress = () => {
      const now = performance.now();
      if (now - lastEmit < 100) return;
      lastEmit = now;

      const totalLoaded = loadedPerStream.reduce((a, b) => a + b, 0);
      const elapsedSec = Math.max(0.08, (now - startAll) / 1000);
      const overallMbps = (totalLoaded * 8) / (elapsedSec * 1_000_000);

      const winSec = (now - windowStart) / 1000;
      const winDeltaBytes = totalLoaded - windowBytes;
      if (winSec >= 0.4 && winDeltaBytes > 0) {
        const instantMbps = (winDeltaBytes * 8) / (winSec * 1_000_000);
        // Ignore the very first 350ms warm-up window
        if (now - startAll >= 350) {
          throughputSamples.push(instantMbps);
        }
        windowStart = now;
        windowBytes = totalLoaded;
      }

      const ratio = 0.1 + Math.min(1, totalLoaded / totalExpectedBytes) * 0.9;
      onProgress?.(round2(overallMbps), ratio, serverLocation);
    };

    const runStream = async (index: number) => {
      const t = createTimeoutController(15000, signal);
      try {
        const url = `${cfBase}?bytes=${perStreamBytes}&cb=${Date.now()}_${index}_${Math.random().toString(36).slice(2)}`;
        const res = await fetch(url, { cache: 'no-store', signal: t.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        readServerMeta(res);

        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            loadedPerStream[index] += value.byteLength;
            recordProgress();
          }
        } else {
          const buf = await res.arrayBuffer();
          loadedPerStream[index] = buf.byteLength;
          recordProgress();
        }
      } finally {
        t.cleanup();
      }
    };

    await Promise.all(Array.from({ length: streams }, (_, i) => runStream(i)));

    const totalLoaded = loadedPerStream.reduce((a, b) => a + b, 0);
    const totalSec = Math.max(0.08, (performance.now() - startAll) / 1000);
    const overallMbps = (totalLoaded * 8) / (totalSec * 1_000_000);

    // Final sustained speed: blend 70th-percentile-ish trimmed mean of steady samples with overall
    let finalMbps = overallMbps;
    if (throughputSamples.length >= 3) {
      const sorted = [...throughputSamples].sort((a, b) => a - b);
      // Drop lowest 20% slow-start samples and top single spike
      const lowIdx = Math.floor(sorted.length * 0.2);
      const highIdx = Math.max(lowIdx + 1, sorted.length - 1);
      const trimmed = sorted.slice(lowIdx, highIdx);
      const trimmedAvg = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
      finalMbps = Math.max(overallMbps, trimmedAvg * 0.8 + overallMbps * 0.2);
    }

    const rounded = round2(Math.max(0.05, finalMbps));
    onProgress?.(rounded, 1, serverLocation);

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

function buildUploadPayload(byteLength: number): Blob {
  const chunk = new Uint8Array(Math.min(byteLength, 65536));
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(chunk);
  } else {
    for (let i = 0; i < chunk.length; i++) {
      chunk[i] = (i * 37 + 13) & 0xff;
    }
  }
  const parts: BlobPart[] = [];
  let remaining = byteLength;
  while (remaining > 0) {
    const take = Math.min(remaining, chunk.byteLength);
    parts.push(take === chunk.byteLength ? chunk : chunk.subarray(0, take));
    remaining -= take;
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

/**
 * Measures real upload speed (Mbps) using 3 parallel XHR POST streams to Cloudflare's
 * edge upload endpoint (`speed.cloudflare.com/__up`) with httpbin.org fallback.
 */
export async function measureUploadSpeed(
  estimatedDownloadMbps: number,
  onProgress?: (liveMbps: number, progressRatio: number) => void,
  signal?: AbortSignal
): Promise<number> {
  const roughUploadBps = Math.max(80_000, ((estimatedDownloadMbps * 0.45) * 1_000_000) / 8);
  const streams = roughUploadBps < 250_000 ? 1 : 3;
  const perStreamBytes = Math.min(
    4_000_000,
    Math.max(256_000, Math.round((roughUploadBps * 3.5) / streams))
  );
  const totalExpectedBytes = perStreamBytes * streams;

  const runParallelUpload = (urlBuilder: (idx: number) => string, blobSize: number, streamCount: number) =>
    new Promise<number>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }

      const payload = buildUploadPayload(blobSize);
      const loadedPerStream = new Array<number>(streamCount).fill(0);
      const throughputSamples: number[] = [];
      const xhrs: XMLHttpRequest[] = [];

      let completed = 0;
      let failed = false;
      let lastEmit = 0;
      const startAll = performance.now();
      let windowStart = startAll;
      let windowBytes = 0;

      const cleanup = () => {
        window.clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
      };

      const abortAll = () => {
        for (const x of xhrs) {
          try {
            x.abort();
          } catch {
            // ignore
          }
        }
      };

      const onAbort = () => {
        failed = true;
        abortAll();
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      };

      const timer = window.setTimeout(() => {
        if (completed === streamCount || failed) return;
        failed = true;
        abortAll();
        cleanup();
        reject(new Error('Upload timeout'));
      }, 20000);

      if (signal) signal.addEventListener('abort', onAbort, { once: true });

      const emit = () => {
        const now = performance.now();
        if (now - lastEmit < 100) return;
        lastEmit = now;

        const totalLoaded = loadedPerStream.reduce((a, b) => a + b, 0);
        const elapsedSec = Math.max(0.08, (now - startAll) / 1000);
        const overallMbps = (totalLoaded * 8) / (elapsedSec * 1_000_000);

        const winSec = (now - windowStart) / 1000;
        const delta = totalLoaded - windowBytes;
        if (winSec >= 0.35 && delta > 0) {
          if (now - startAll >= 300) {
            throughputSamples.push((delta * 8) / (winSec * 1_000_000));
          }
          windowStart = now;
          windowBytes = totalLoaded;
        }

        const ratio = Math.min(1, totalLoaded / (blobSize * streamCount || totalExpectedBytes));
        onProgress?.(round2(overallMbps), ratio);
      };

      for (let i = 0; i < streamCount; i++) {
        const xhr = new XMLHttpRequest();
        xhrs.push(xhr);
        xhr.open('POST', urlBuilder(i), true);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');

        xhr.upload.onprogress = (ev) => {
          if (failed) return;
          if (ev.lengthComputable && ev.total > 0) {
            loadedPerStream[i] = ev.loaded;
            emit();
          }
        };

        xhr.onload = () => {
          if (failed) return;
          if (xhr.status >= 200 && xhr.status < 400) {
            loadedPerStream[i] = blobSize;
            completed += 1;
            emit();
            if (completed === streamCount) {
              cleanup();
              const totalSec = Math.max(0.08, (performance.now() - startAll) / 1000);
              const totalBytes = blobSize * streamCount;
              const overallMbps = (totalBytes * 8) / (totalSec * 1_000_000);
              let finalMbps = overallMbps;
              if (throughputSamples.length >= 3) {
                const sorted = [...throughputSamples].sort((a, b) => a - b);
                const trimmed = sorted.slice(Math.floor(sorted.length * 0.2));
                const trimmedAvg = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
                finalMbps = Math.max(overallMbps, trimmedAvg * 0.7 + overallMbps * 0.3);
              }
              const rounded = round2(Math.max(0.05, finalMbps));
              onProgress?.(rounded, 1);
              resolve(rounded);
            }
          } else {
            failed = true;
            abortAll();
            cleanup();
            reject(new Error(`Upload HTTP ${xhr.status}`));
          }
        };

        xhr.onerror = () => {
          if (failed) return;
          failed = true;
          abortAll();
          cleanup();
          reject(new Error('Upload network error'));
        };

        xhr.send(payload);
      }
    });

  try {
    return await runParallelUpload(
      (idx) => `https://speed.cloudflare.com/__up?cb=${Date.now()}_${idx}`,
      perStreamBytes,
      streams
    );
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new DOMException('Aborted', 'AbortError');
    }
    // Single-stream fallback on httpbin.org
    try {
      return await runParallelUpload(() => 'https://httpbin.org/post', 512_000, 1);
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
