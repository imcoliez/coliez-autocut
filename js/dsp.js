// Coliez AutoCut - ses analizi cekirdegi (arayuzden bagimsiz, node'da test edilebilir)
(function (root) {
  const WIN = 0.01;                 // 10 ms'lik enerji penceresi
  const FT = 0.02;                  // 20 ms'lik perde (pitch) karesi
  const HOPF = 160, FRF = 400, SUMLEN = 240; // 8 kHz'de 20 ms atlama, 50 ms pencere
  const LMIN = 20, LMAX = 160, NL = LMAX - LMIN + 1; // 400 Hz .. 50 Hz

  // ---------- aralik islemleri ----------
  function norm(list) {
    const l = list.filter((x) => x[1] > x[0]).sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const x of l) {
      const last = out[out.length - 1];
      if (last && x[0] <= last[1] + 1e-9) last[1] = Math.max(last[1], x[1]);
      else out.push([x[0], x[1]]);
    }
    return out;
  }

  // A - B (ikisi de normalize / sirali). Iki isaretcili: O(|A| + |B|)
  function sub(A, B) {
    const out = [];
    let j = 0;
    for (const [s, e] of A) {
      // B[k][1] > s olan ilk k (ikili arama)
      let lo = j, hi = B.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (B[mid][1] <= s) lo = mid + 1; else hi = mid; }
      j = lo;
      let cur = s;
      for (let k = j; k < B.length; k++) {
        const bs = B[k][0], be = B[k][1];
        if (bs >= e) break;
        if (bs > cur) out.push([cur, bs]);
        if (be > cur) cur = be;
        if (cur >= e) break;
      }
      if (cur < e) out.push([cur, e]);
    }
    return out;
  }

  // ---------- sessizlik / dolgu ----------
  function silenceCuts(db, a, b, thr, p) {
    const i0 = Math.max(0, Math.floor(a / WIN));
    const i1 = Math.min(db.length, Math.ceil(b / WIN));
    const n = i1 - i0;
    if (n <= 0) return [];
    const loud = new Uint8Array(n);
    if (typeof thr === 'number') {
      for (let i = 0; i < n; i++) loud[i] = db[i0 + i] > thr ? 1 : 0;
    } else { // bolgesel esik: thr.arr[blok], thr.bw = blok basina pencere sayisi
      const arr = thr.arr, bw = thr.bw;
      for (let i = 0; i < n; i++) { const w = i0 + i; loud[i] = db[w] > arr[Math.min(arr.length - 1, (w / bw) | 0)] ? 1 : 0; }
    }

    const minSp = Math.round(p.minSpeech / WIN);
    if (minSp > 1) {
      let i = 0;
      while (i < n) {
        if (loud[i]) {
          let j = i; while (j < n && loud[j]) j++;
          if (j - i < minSp) for (let k = i; k < j; k++) loud[k] = 0;
          i = j;
        } else i++;
      }
    }

    const minSil = Math.round(p.minSilence / WIN);
    const cuts = [];
    let i = 0;
    while (i < n) {
      if (!loud[i]) {
        let j = i; while (j < n && !loud[j]) j++;
        if (j - i >= minSil) {
          let s = (i0 + i) * WIN + (i === 0 ? 0 : p.pad);
          let e = (i0 + j) * WIN - (j === n ? 0 : p.pad);
          s = Math.max(s, a); e = Math.min(e, b);
          if (e > s) cuts.push([s, e]);
        }
        i = j;
      } else i++;
    }
    return cuts;
  }

  // Kesilecek yerlerin icinde SUREN kisik ses (fisilti olabilir): esigin altinda ama ses tabaninin belirgin ustunde.
  // Model kelimeyi anlayamasa bile kesilmez; suphede kalinan ses kalir. Nefes ve tikirti bundan kisa surer.
  const QUIET = { above: 5, level: 9, minSec: 0.8, joinSec: 0.2, blockSec: 10, around: 3, maxShare: 0.25 };
  function localFloor(db, i, bw) {
    const x = [];
    for (let j = Math.max(0, i - QUIET.around * bw), n = Math.min(db.length, i + (QUIET.around + 1) * bw); j < n; j += 3) if (db[j] > -99) x.push(db[j]);
    if (!x.length) return -60;
    x.sort((a, b) => a - b);
    return x[Math.floor(x.length * 0.1)];
  }
  function quietSpeech(db, cuts) {
    const bw = Math.round(QUIET.blockSec / WIN), floors = new Map(), found = [];
    const floorAt = (i) => {
      const k = Math.floor(i / bw);
      if (!floors.has(k)) floors.set(k, localFloor(db, k * bw, bw));
      return floors.get(k);
    };
    const smooth = (i) => (dbAt(db, i - 2) + dbAt(db, i - 1) + dbAt(db, i) + dbAt(db, i + 1) + dbAt(db, i + 2)) / 5;
    const close = (a, b) => {
      if (b - a < QUIET.minSec / WIN) return;
      const lv = Array.from(db.slice(a, b)).sort((x, y) => x - y)[Math.floor((b - a) / 2)] - floorAt(a);
      if (lv >= QUIET.level) found.push({ s: a * WIN, e: b * WIN, lv });
    };
    for (const [s, e] of cuts) {
      let a = -1, last = -1;
      for (let i = Math.max(0, Math.ceil(s / WIN)), n = Math.min(db.length, Math.floor(e / WIN)); i < n; i++) {
        if (smooth(i) <= floorAt(i) + QUIET.above) continue;
        if (a >= 0 && i - last > QUIET.joinSec / WIN) { close(a, last + 1); a = -1; }
        if (a < 0) a = i;
        last = i;
      }
      if (a >= 0) close(a, last + 1);
    }
    // surekli arka plan sesi olan kayitta kesim ise yaramaz hale gelmesin: once en belirgin olanlar korunur
    let left = QUIET.maxShare * cuts.reduce((t, [s, e]) => t + e - s, 0);
    const keep = [];
    for (const f of found.sort((x, y) => y.lv - x.lv)) { if (f.e - f.s <= left) { keep.push([f.s, f.e]); left -= f.e - f.s; } }
    return norm(keep);
  }

  function dbAt(db, i) { return i >= 0 && i < db.length ? db[i] : -100; }

  // ---------- dolgu sesi (eee / ııı) dedektoru ----------
  // Dolgu: uzun, ayni perdede, ayni tinida, sabit siddette, acik unlu. "hmm" (kapali agiz) ve
  // normal konusma kesilmemeli. Her 20 ms icin ozellik cikarilir, karar plan asamasinda verilir.
  // Genis bantlar (Hz): 100-400, 400-800, 800-1300, 1300-2000, 2000-3000, 3000-3900  (FFT 512 @ 8 kHz: 15.625 Hz/bin)
  const NB = 6;
  const BEDGE = [6, 26, 52, 84, 129, 193, 250];
  const NFFT = 512, NLOG = 9;
  const HANN = new Float32Array(FRF);
  for (let n = 0; n < FRF; n++) HANN[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (FRF - 1));
  const NL2 = ((LMAX - LMIN) >> 1) + 1; // cift gecikmeler: 20, 22, ... 160
  const FCOS = new Float64Array(NFFT / 2), FSIN = new Float64Array(NFFT / 2), BREV = new Uint16Array(NFFT);
  for (let i = 0; i < NFFT / 2; i++) { FCOS[i] = Math.cos((2 * Math.PI * i) / NFFT); FSIN[i] = -Math.sin((2 * Math.PI * i) / NFFT); }
  for (let i = 0; i < NFFT; i++) { let r = 0, x = i; for (let b = 0; b < NLOG; b++) { r = (r << 1) | (x & 1); x >>= 1; } BREV[i] = r; }
  const FRE = new Float64Array(NFFT), FIM = new Float64Array(NFFT);
  // xw (FRF ornek, pencereli) -> guc spektrumu P[0..NFFT/2)
  function powerSpectrum(xw, P) {
    for (let i = 0; i < NFFT; i++) { FRE[BREV[i]] = i < FRF ? xw[i] : 0; FIM[BREV[i]] = 0; }
    for (let size = 2; size <= NFFT; size <<= 1) {
      const half = size >> 1, step = NFFT / size;
      for (let start = 0; start < NFFT; start += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const i = start + k, j = i + half;
          const tr = FRE[j] * FCOS[t] - FIM[j] * FSIN[t], ti = FRE[j] * FSIN[t] + FIM[j] * FCOS[t];
          FRE[j] = FRE[i] - tr; FIM[j] = FIM[i] - ti; FRE[i] += tr; FIM[i] += ti;
        }
      }
    }
    for (let k = 0; k < NFFT / 2; k++) P[k] = FRE[k] * FRE[k] + FIM[k] * FIM[k];
  }

  // Seviyeler: siki = konusmayi yememek icin en temkinli
  const LEVELS = {
    siki:   { v: 0.72, flux: 1.5, cv: 0.022, drift: 0.05, estd: 2.4, loud: 1.0, nasD: 6,  margin: 0.06, step: 0.035 },
    normal: { v: 0.68, flux: 2.0, cv: 0.030, drift: 0.07, estd: 3.0, loud: 3.0, nasD: 8,  margin: 0.05, step: 0.04 },
    genis:  { v: 0.62, flux: 2.6, cv: 0.040, drift: 0.10, estd: 3.8, loud: 6.0, nasD: 10, margin: 0.04, step: 0.05 }
  };

  function makeFeatState() {
    return {
      R: new Float32Array(NL2), xw: new Float32Array(FRF), xf: new Float64Array(FRF), P: new Float64Array(NFFT / 2), B: new Float32Array(NB),
      lag: 0, v: 0
    };
  }

  // x: 8 kHz Int16, o: kare baslangici. st.B: 6 genis bant icin ortalama guc (dB), st.lag/st.v: perde
  function processFeat(x, o, st) {
    st.lag = 0; st.v = 0;
    // genis bant enerjileri (FFT, Hann pencereli): yumusak spektral sekil; sessiz karelerde de lazim (gurultu tabani)
    const xw = st.xw, P = st.P, B = st.B, xf = st.xf;
    let r0 = 0;
    for (let n = 0; n < FRF; n++) { const v = x[o + n]; xf[n] = v; xw[n] = v * HANN[n]; if (n < SUMLEN) r0 += v * v; }
    powerSpectrum(xw, P);
    for (let b = 0; b < NB; b++) {
      let e = 0;
      for (let k = BEDGE[b]; k < BEDGE[b + 1]; k++) e += P[k];
      B[b] = 10 * Math.log10(e / (BEDGE[b + 1] - BEDGE[b]) + 1);
    }
    if (r0 < SUMLEN * 6400) return; // rms < 80: sessiz kare, perde aranmaz
    const R = st.R;
    // tamsayi carpimlarin toplami 2^53'un altinda: sira degisse de sonuc birebir ayni (4'lu acilim hiz icin)
    for (let j = 0; j < NL2; j++) {
      const l = LMIN + 2 * j;
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
      for (let i = 0; i < SUMLEN; i += 4) {
        s0 += xf[i] * xf[i + l]; s1 += xf[i + 1] * xf[i + 1 + l];
        s2 += xf[i + 2] * xf[i + 2 + l]; s3 += xf[i + 3] * xf[i + 3 + l];
      }
      R[j] = (s0 + s1 + s2 + s3) / r0;
    }
    // perde: ilk sifir gecisinden sonraki en kucuk gecikmeli yerel tepe (oktav hatasini onler)
    let k = 0; while (k < NL2 && R[k] > 0) k++;
    let best = -1;
    for (let j = k; j < NL2; j++) if (R[j] > best) best = R[j];
    let vRef = Math.max(0, best);
    if (best > 0.4) {
      let bk = -1;
      for (let j = Math.max(k, 1); j < NL2 - 1; j++) {
        if (R[j] >= 0.9 * best && R[j] >= R[j - 1] && R[j] >= R[j + 1]) { bk = j; break; }
      }
      if (bk > 0) {
        const y1 = R[bk - 1], y2 = R[bk], y3 = R[bk + 1];
        const den = y1 - 2 * y2 + y3;
        let d = den !== 0 ? (0.5 * (y1 - y3)) / den : 0;
        d = Math.max(-1, Math.min(1, d));
        st.lag = LMIN + 2 * (bk + d);
        vRef = Math.max(y2, y2 - 0.25 * (y1 - y3) * d);
      }
    }
    st.v = Math.min(1, vRef);
  }

  const newFeat = (cap) => ({ n: 0, lag: new Uint16Array(cap), v: new Uint8Array(cap), B: new Uint8Array(cap * NB) });
  function storeFrame(F, st) {
    const i = F.n;
    F.lag[i] = Math.round(st.lag * 32);
    F.v[i] = Math.round(st.v * 255);
    for (let b = 0; b < NB; b++) F.B[i * NB + b] = Math.max(0, Math.min(255, Math.round(st.B[b])));
    F.n++;
  }

  // Akisli ozellik cikarici: 16 kHz Int16 bloklari, bellek sabit (kare basina ~9 bayt)
  function makeFeatureStreamer() {
    const st = makeFeatState();
    let carry = new Int16Array(0), hasOdd = 0, oddVal = 0, cap = 1 << 16, F = newFeat(cap);
    const grow = () => {
      cap *= 2;
      const G = newFeat(cap);
      G.lag.set(F.lag); G.v.set(F.v); G.B.set(F.B); G.n = F.n; F = G;
    };
    return {
      push(a) {
        const total = hasOdd + a.length;
        const dec = new Int16Array(total >> 1);
        let di = 0, i = 0;
        if (hasOdd && a.length) { dec[di++] = (oddVal + a[0]) >> 1; i = 1; hasOdd = 0; }
        for (; i + 1 < a.length; i += 2) dec[di++] = (a[i] + a[i + 1]) >> 1;
        if (i < a.length) { oddVal = a[i]; hasOdd = 1; }
        const buf = new Int16Array(carry.length + di);
        buf.set(carry); buf.set(dec.subarray(0, di), carry.length);
        let o = 0;
        while (o + FRF <= buf.length) {
          processFeat(buf, o, st);
          if (F.n === cap) grow();
          storeFrame(F, st);
          o += HOPF;
        }
        carry = buf.slice(o);
      },
      frames() { return F.n; },
      result() { return { n: F.n, lag: F.lag.slice(0, F.n), v: F.v.slice(0, F.n), B: F.B.slice(0, F.n * NB) }; }
    };
  }

  // Toplu (testler icin)
  function computeFeatures(x8) {
    const st = makeFeatState(), N = x8.length;
    const n = N >= FRF ? Math.floor((N - FRF) / HOPF) + 1 : 0;
    const F = newFeat(Math.max(1, n));
    for (let f = 0; f < n; f++) { processFeat(x8, f * HOPF, st); storeFrame(F, st); }
    return F;
  }

  // Arka plan gurultusunu bant gucunden cikarir (spektral cikarma), sonra nazallik ve spektral
  // degisim (flux) hesaplar. Gurultu tabani: en sessiz %15 karenin bant ortancasi.
  async function finalizeFeatures(F, db, onProgress) {
    const n = F.n, dbs = new Float32Array(n);
    const hist = new Uint32Array(101);
    let total = 0;
    for (let f = 0; f < n; f++) {
      const d = Math.max(dbAt(db, 2 * f), dbAt(db, 2 * f + 1));
      dbs[f] = d;
      if (d > -85) { hist[Math.max(0, Math.min(100, Math.round(d + 100)))]++; total++; }
    }
    let cut = 0, acc = 0;
    for (let i = 0; i < 101; i++) { acc += hist[i]; if (acc >= total * 0.15) { cut = i - 100; break; } }
    // bant bazinda ortanca (histogram)
    const bh = []; for (let b = 0; b < NB; b++) bh.push(new Uint32Array(256));
    let nq = 0;
    for (let f = 0; f < n; f++) {
      if (dbs[f] > -85 && dbs[f] <= cut) { for (let b = 0; b < NB; b++) bh[b][F.B[f * NB + b]]++; nq++; }
    }
    const noiseP = new Float64Array(NB);
    for (let b = 0; b < NB; b++) {
      let c = 0, m = 0;
      if (nq > 0) { for (let i = 0; i < 256; i++) { c += bh[b][i]; if (c >= nq / 2) { m = i; break; } } }
      noiseP[b] = nq > 0 ? Math.pow(10, m / 10) : 0;
    }
    F.noise = Array.from(noiseP, (v) => 10 * Math.log10(v + 1));
    F.noiseDb = cut; // en sessiz %15 karenin siddeti (dB)
    F.nasC = new Int8Array(n); F.fluxC = new Uint8Array(n);
    const cl = new Float32Array(NB), prev = new Float32Array(NB);
    const W = [46, 0, 0], wl0 = 20, wl1 = 26;          // 100-400 ve 400-800 Hz: bin sayilari
    const wh = [45, 64, 57];                            // 1300-2000, 2000-3000, 3000-3900 Hz
    let havePrev = false;
    for (let f = 0; f < n; f++) {
      if (onProgress && f % 200000 === 0) await onProgress(f / n);
      for (let b = 0; b < NB; b++) {
        const p = Math.pow(10, F.B[f * NB + b] / 10) - 1;
        cl[b] = Math.max(p - noiseP[b], 0.05 * noiseP[b] + 0.05); // gurultuyu cikar
      }
      const low = (cl[0] * wl0 + cl[1] * wl1) / (wl0 + wl1);
      const high = (cl[3] * wh[0] + cl[4] * wh[1] + cl[5] * wh[2]) / (wh[0] + wh[1] + wh[2]);
      F.nasC[f] = Math.max(-60, Math.min(60, Math.round(10 * Math.log10((low + 1) / (high + 1)))));
      let flux = 255;
      if (havePrev) {
        let d = 0;
        for (let b = 0; b < NB; b++) d += Math.abs(10 * Math.log10(cl[b] + 1) - prev[b]);
        flux = Math.min(255, Math.round((d / NB) * 8));
      }
      for (let b = 0; b < NB; b++) prev[b] = 10 * Math.log10(cl[b] + 1);
      havePrev = true;
      F.fluxC[f] = flux;
    }
    return F;
  }

  // Konusmacinin kendi "normal" degerleri: acik unlulerin nazallik ortancasi ve konusma siddeti
  function featureStats(F, db, thr) {
    const nh = new Uint32Array(121), dh = new Uint32Array(101);
    let cnt = 0;
    for (let f = 0; f < F.n; f++) {
      if (F.v[f] < 150) continue;
      const d = Math.max(dbAt(db, 2 * f), dbAt(db, 2 * f + 1));
      if (d <= thr) continue;
      nh[F.nasC[f] + 60]++; dh[Math.max(0, Math.min(100, Math.round(d + 100)))]++;
      cnt++;
    }
    if (cnt < 200) return null;
    const med = (h, off) => { let c = 0; for (let i = 0; i < h.length; i++) { c += h[i]; if (c >= cnt / 2) return i - off; } return 0; };
    const dbMed = med(dh, 100);
    return { nasMed: med(nh, 60), dbMed, count: cnt, snr: dbMed - (F.noiseDb === undefined ? -80 : F.noiseDb) };
  }

  // Dolgu adaylari (medya zamani). p: {fillMin, fillLevel, keepHmm}
  // Donus: [{s, e, conf}] - kesilecek aralik (kenarlardan pay birakilmis), conf: 0..1
  function fillerCuts(F, db, a, b, thr, st, p) {
    if (!st || !F || !F.n || !F.nasC) return [];
    const L = LEVELS[p.fillLevel] || LEVELS.normal;
    const keepHmm = p.keepHmm !== false;
    const f0 = Math.max(1, Math.floor(a / FT)), f1 = Math.min(F.n, Math.ceil(b / FT));
    // gurultulu kayitta olcumler daha oynak: SNR dusukse sinirlari biraz gevset (SNR >= 32 dB: degisiklik yok)
    const rx = Math.max(0, Math.min(1, (32 - (st.snr === undefined ? 40 : st.snr)) / 16));
    const fluxLim = L.flux * (1 + 0.7 * rx) * 8, nasLim = st.nasMed + L.nasD, vLim = (L.v - 0.12 * rx) * 255;
    const LX = { cv: L.cv * (1 + 0.5 * rx), drift: L.drift * (1 + 0.4 * rx), estd: L.estd * (1 + 0.5 * rx), flux: L.flux * (1 + 0.7 * rx) };
    const dbF = (f) => Math.max(dbAt(db, 2 * f), dbAt(db, 2 * f + 1));
    const isFL = (f) => F.lag[f] > 0 && F.v[f] >= vLim && F.fluxC[f] <= fluxLim && dbF(f) > thr && (!keepHmm || F.nasC[f] <= nasLim);
    const out = [];
    let f = f0;
    while (f < f1) {
      if (!isFL(f)) { f++; continue; }
      let last = f, g = f + 1, prev = F.lag[f];
      while (g < f1) {
        let h = -1;
        if (isFL(g)) h = g; else if (g + 1 < f1 && isFL(g + 1)) h = g + 1; else break;
        if (Math.abs(Math.log(F.lag[h] / prev)) > L.step * (h - g + 1)) break; // perde sicradi
        prev = F.lag[h]; last = h; g = h + 1;
      }
      const s = f * FT, e = last * FT + 0.05;
      if (e - s >= p.fillMin) {
        const nF = last - f + 1;
        let sum = 0, sum2 = 0, cntL = 0, dsum = 0, dsum2 = 0, fsum = 0, nsum = 0;
        for (let q = f; q <= last; q++) {
          if (F.lag[q] > 0) { const l = F.lag[q] / 32; sum += l; sum2 += l * l; cntL++; }
          const d = dbF(q); dsum += d; dsum2 += d * d; fsum += F.fluxC[q] === 255 ? fluxLim : F.fluxC[q]; nsum += F.nasC[q];
        }
        const mean = sum / cntL, sd = Math.sqrt(Math.max(0, sum2 / cntL - mean * mean)), cv = sd / mean;
        const q4 = Math.max(1, Math.floor(nF / 4));
        const medOf = (lo, hi) => { const arr = []; for (let q = lo; q <= hi; q++) if (F.lag[q] > 0) arr.push(F.lag[q] / 32); arr.sort((x, y) => x - y); return arr.length ? arr[arr.length >> 1] : mean; };
        const drift = Math.abs(medOf(last - q4 + 1, last) - medOf(f, f + q4 - 1)) / mean;
        const dm = dsum / nF, dsd = Math.sqrt(Math.max(0, dsum2 / nF - dm * dm));
        const fmean = fsum / nF / 8, nmean = nsum / nF;
        const ok = cv <= LX.cv && drift <= LX.drift && dsd <= LX.estd && fmean <= LX.flux * 0.85 &&
                   dm <= st.dbMed + L.loud && (!keepHmm || nmean <= nasLim - 1);
        if (ok) {
          const mg = (val, lim) => Math.max(0, Math.min(1, 1 - val / lim));
          const conf = 0.5 + 0.5 * ((mg(cv, LX.cv) + mg(drift, LX.drift) + mg(dsd, LX.estd) + mg(fmean, LX.flux) + mg(dm - st.dbMed, L.loud + 6)) / 5);
          const cs = Math.max(a, s + L.margin), ce = Math.min(b, e - L.margin);
          if (ce > cs) out.push({ s: cs, e: ce, conf });
        }
      }
      f = last + 1;
    }
    return out;
  }

  // ---------- dolgu adaylari + ogrenen karar modeli ----------
  // Gevsek kapiyla aday havuzu cikarir; her aday icin 8 ozellikli vektor verir. Karar sonra verilir:
  // hazir seviye (siki/normal/genis) ya da kullanicinin onay/ret kararlarindan ogrenilmis model.
  function fillerCandidates(F, db, a, b, thr, st, p) {
    if (!st || !F || !F.n || !F.nasC) return [];
    const L = LEVELS.genis, keepHmm = p.keepHmm !== false;
    const rx = Math.max(0, Math.min(1, (32 - (st.snr === undefined ? 40 : st.snr)) / 16));
    const fluxLim = L.flux * 1.15 * (1 + 0.7 * rx) * 8, vLim = (L.v - 0.12 * rx) * 255, nasLim = st.nasMed + L.nasD;
    const minDur = Math.max(0.28, (p.fillMin || 0.4) * 0.8);
    const f0 = Math.max(1, Math.floor(a / FT)), f1 = Math.min(F.n, Math.ceil(b / FT));
    const dbF = (f) => Math.max(dbAt(db, 2 * f), dbAt(db, 2 * f + 1));
    const isFL = (f) => F.lag[f] > 0 && F.v[f] >= vLim && F.fluxC[f] <= fluxLim && dbF(f) > thr && (!keepHmm || F.nasC[f] <= nasLim);
    const out = [];
    let f = f0;
    while (f < f1) {
      if (!isFL(f)) { f++; continue; }
      let last = f, g = f + 1, prev = F.lag[f];
      while (g < f1) {
        let h = -1;
        if (isFL(g)) h = g; else if (g + 1 < f1 && isFL(g + 1)) h = g + 1; else break;
        if (Math.abs(Math.log(F.lag[h] / prev)) > L.step * 1.2 * (h - g + 1)) break;
        prev = F.lag[h]; last = h; g = h + 1;
      }
      const s = f * FT, e = last * FT + 0.05;
      if (e - s >= minDur) {
        const nF = last - f + 1;
        let sum = 0, sum2 = 0, cntL = 0, dsum = 0, dsum2 = 0, fsum = 0, nsum = 0, vsum = 0;
        for (let q = f; q <= last; q++) {
          if (F.lag[q] > 0) { const l = F.lag[q] / 32; sum += l; sum2 += l * l; cntL++; }
          const d = dbF(q); dsum += d; dsum2 += d * d;
          fsum += F.fluxC[q] === 255 ? fluxLim : F.fluxC[q]; nsum += F.nasC[q]; vsum += F.v[q];
        }
        const mean = sum / cntL, cv = Math.sqrt(Math.max(0, sum2 / cntL - mean * mean)) / mean;
        const q4 = Math.max(1, Math.floor(nF / 4));
        const medOf = (lo, hi) => { const arr = []; for (let q = lo; q <= hi; q++) if (F.lag[q] > 0) arr.push(F.lag[q] / 32); arr.sort((x, y) => x - y); return arr.length ? arr[arr.length >> 1] : mean; };
        const drift = Math.abs(medOf(last - q4 + 1, last) - medOf(f, f + q4 - 1)) / mean;
        const dm = dsum / nF, dsd = Math.sqrt(Math.max(0, dsum2 / nF - dm * dm));
        out.push({ f, last, s, e, x: [e - s, cv, drift, dsd, fsum / nF / 8, nsum / nF - st.nasMed, dm - st.dbMed, vsum / nF / 255] });
      }
      f = last + 1;
    }
    return out;
  }

  // Ozellik olcekleri (sabit): model sabit, anlamli sayilarla calisir
  const FSCALE = [0.5, 0.03, 0.07, 3, 2, 8, 4, 1 / 3];
  const FILLER_PRIOR = { w: [0.6, -1.4, -0.9, -0.8, -1.0, -1.0, -0.5, 1.0], b: -0.47 };
  const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
  function fillerScore(model, x) {
    const m = model || FILLER_PRIOR;
    let z = m.b;
    for (let i = 0; i < 8; i++) z += m.w[i] * (x[i] / FSCALE[i]);
    return sigmoid(z);
  }
  // samples: [{x:[8], y:0|1}]. Oncekine (prior) bagli lojistik regresyon; siniflar dengelenir.
  function trainFillerModel(samples, opts) {
    const n = samples.length;
    const o = Object.assign({ lambda: Math.max(0.02, 4 / Math.max(1, n)), iters: 500, lr: 0.3 }, opts || {});
    const pos = samples.filter((q) => q.y === 1).length, neg = n - pos;
    if (n < 30 || pos < 8 || neg < 8) return null; // az veriyle asiri uyma olur: once varsayilan agirliklar
    const w = FILLER_PRIOR.w.slice(), w0 = FILLER_PRIOR.w, sw = [0.5 / pos, 0.5 / neg]; // sinif agirligi: toplam 1
    let b = FILLER_PRIOR.b;
    for (let it = 0; it < o.iters; it++) {
      const gw = new Array(8).fill(0); let gb = 0;
      for (const q of samples) {
        let z = b; for (let i = 0; i < 8; i++) z += w[i] * (q.x[i] / FSCALE[i]);
        const err = (sigmoid(z) - q.y) * sw[q.y];
        for (let i = 0; i < 8; i++) gw[i] += err * (q.x[i] / FSCALE[i]);
        gb += err;
      }
      for (let i = 0; i < 8; i++) w[i] -= o.lr * (gw[i] + 2 * o.lambda * (w[i] - w0[i]));
      b -= o.lr * gb;
    }
    return { w, b, n, pos, neg };
  }

  // ---------- nefes sesleri ----------
  // Sessiz esigin ustunde ama konusmadan belirgin kisik, perdesiz, en az ~0.22 sn suren gurultu.
  // Kelime icindeki sessiz harfler (s, ş, f) bu kadar uzun surmez.
  function breathCuts(F, db, a, b, thr, st, p) {
    if (!st || !F || !F.n) return [];
    const minDur = (p && p.breathMin) || 0.22, maxDur = 1.4;
    const f0 = Math.max(1, Math.floor(a / FT)), f1 = Math.min(F.n, Math.ceil(b / FT));
    const dbF = (f) => Math.max(dbAt(db, 2 * f), dbAt(db, 2 * f + 1));
    const top = st.dbMed - 8;
    const isBr = (f) => F.v[f] < 77 && F.lag[f] === 0 && dbF(f) > thr && dbF(f) <= top;
    const out = [];
    let f = f0;
    while (f < f1) {
      if (!isBr(f)) { f++; continue; }
      let last = f, g = f + 1;
      while (g < f1) {
        if (isBr(g)) { last = g; g++; } else if (g + 1 < f1 && isBr(g + 1)) { last = g + 1; g += 2; } else break;
      }
      const s = f * FT, e = last * FT + 0.05, nF = last - f + 1;
      if (e - s >= minDur && e - s <= maxDur) {
        let dsum = 0, dsum2 = 0;
        for (let q = f; q <= last; q++) { const d = dbF(q); dsum += d; dsum2 += d * d; }
        const dm = dsum / nF, dsd = Math.sqrt(Math.max(0, dsum2 / nF - dm * dm));
        if (dm <= st.dbMed - 10 && dsd <= 6) {
          const conf = Math.max(0.3, Math.min(0.9, 0.5 + (st.dbMed - 10 - dm) / 40));
          const cs = Math.max(a, s + 0.03), ce = Math.min(b, e - 0.03);
          if (ce > cs) out.push({ s: cs, e: ce, conf });
        }
      }
      f = last + 1;
    }
    return out;
  }

  // Akisli enerji olcer: 16 kHz bloklar -> 10 ms basina dB
  function makeEnergyMeter() {
    let sumSq = 0, n = 0, out = new Float32Array(1 << 20), cnt = 0;
    return {
      push(a) {
        for (let i = 0; i < a.length; i++) {
          const s = a[i];
          sumSq += s * s;
          if (++n === 160) {
            const rms = Math.sqrt(sumSq / 160) / 32768;
            if (cnt === out.length) { const g = new Float32Array(out.length * 2); g.set(out); out = g; }
            out[cnt++] = rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100;
            sumSq = 0; n = 0;
          }
        }
      },
      result() { return out.slice(0, cnt); },
      count() { return cnt; }
    };
  }

  // ---------- otomatik esik ----------
  // bins: 0..90 (dB + 90). Donus: {thr (dB), quality: siniflar arasi / toplam varyans (0..1)}
  function otsuInfo(bins, total) {
    if (total < 50) return { thr: -40, quality: 0 };
    let sum = 0, sum2 = 0;
    for (let t = 0; t <= 90; t++) { sum += t * bins[t]; sum2 += t * t * bins[t]; }
    const mean = sum / total, varT = Math.max(1e-9, sum2 / total - mean * mean);
    const vs = new Array(91).fill(-1);
    let wB = 0, sumB = 0, best = -1;
    for (let t = 0; t <= 90; t++) {
      wB += bins[t];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += t * bins[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF);
      vs[t] = v;
      if (v > best) best = v;
    }
    if (!(best > 0)) return { thr: -40, quality: 0 };
    let lo = -1;
    for (let t = 0; t <= 90; t++) if (vs[t] >= best * 0.999) { lo = t; break; }
    let hi = lo;
    while (hi + 1 <= 90 && vs[hi + 1] >= best * 0.999) hi++;
    const thr = Math.min(-18, Math.max(-65, (lo + hi) / 2 - 90 - 3));
    return { thr, quality: Math.min(1, best / (total * total) / varT) };
  }
  function otsuThreshold(bins, total) { return otsuInfo(bins, total).thr; }

  // Uzun kayitlarda gurultu / ses seviyesi zamanla degisir: her blok (varsayilan 60 sn) icin ayri esik.
  // Iki kumeli (sessiz/konusma) olmayan bloklar global esige baglanir; sonuc yumusatilir.
  function localThresholds(db, globalThr, blockSec) {
    const bw = Math.round((blockSec || 60) / WIN), nb = Math.max(1, Math.ceil(db.length / bw));
    const raw = new Float32Array(nb).fill(NaN);
    for (let k = 0; k < nb; k++) {
      const bins = new Array(91).fill(0);
      let total = 0;
      const e = Math.min(db.length, (k + 1) * bw);
      for (let i = k * bw; i < e; i++) {
        const v = db[i];
        if (v <= -85) continue;
        bins[Math.min(90, Math.max(0, Math.round(v + 90)))]++; total++;
      }
      if (total < bw * 0.3) continue;
      const r = otsuInfo(bins, total);
      if (r.quality < 0.45) continue;
      raw[k] = Math.max(globalThr - 22, Math.min(globalThr + 22, r.thr));
    }
    const filled = Float32Array.from(raw, (v) => (Number.isNaN(v) ? globalThr : v));
    const arr = new Float32Array(nb);
    for (let k = 0; k < nb; k++) { // 5 blokluk ortanca
      const w = [];
      for (let j = Math.max(0, k - 2); j <= Math.min(nb - 1, k + 2); j++) w.push(filled[j]);
      w.sort((x, y) => x - y);
      arr[k] = w[w.length >> 1];
    }
    return { arr, bw };
  }

  // ---------- altyazi yardimcilari ----------
  function parseSrt(text) {
    const out = [];
    const tm = (h, m, sec, ms) => (+h) * 3600 + (+m) * 60 + (+sec) + (+ms) / 1000;
    for (const block of String(text).replace(/\r/g, '').split(/\n\s*\n/)) {
      const lines = block.split('\n').filter((l) => l.trim() !== '');
      const ti = lines.findIndex((l) => l.indexOf('-->') >= 0);
      if (ti < 0) continue;
      const m = lines[ti].match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)/);
      if (!m) continue;
      const t = lines.slice(ti + 1).join(' ').trim();
      if (!t) continue;
      out.push({ s: tm(m[1], m[2], m[3], m[4]), e: tm(m[5], m[6], m[7], m[8]), text: t });
    }
    return out;
  }

  function srtTime(t) {
    t = Math.max(0, t);
    const ms = Math.round(t * 1000);
    const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, r = ms % 1000;
    const p2 = (n) => (n < 10 ? '0' : '') + n;
    return `${p2(h)}:${p2(m)}:${p2(s)},${String(r).padStart(3, '0')}`;
  }

  function buildSrt(items) {
    return items.map((it, i) => `${i + 1}\n${srtTime(it.s)} --> ${srtTime(it.e)}\n${it.text}\n`).join('\n');
  }

  // Kesimden sonra kalan parcalar: medya zamani <-> yeni timeline zamani (O(n log n))
  function postCutPieces(clips, cuts, ripple) {
    const C = norm(cuts.map((x) => [x[0], x[1]]));
    const cum = [0]; // cum[i] = ilk i kesimin toplam suresi
    for (let i = 0; i < C.length; i++) cum.push(cum[i] + C[i][1] - C[i][0]);
    const removedBefore = (t) => { // bitisi <= t olan kesimlerin toplami
      let lo = 0, hi = C.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (C[mid][1] <= t + 1e-9) lo = mid + 1; else hi = mid; }
      return cum[lo];
    };
    const out = [];
    const sortedClips = clips.slice().sort((x, y) => x.start - y.start);
    for (const c of sortedClips) {
      for (const [a, b] of sub([[c.start, c.end]], C)) {
        out.push({
          key: c.key, media: c.media, stream: c.stream,
          mStart: c.inPoint + (a - c.start), mEnd: c.inPoint + (b - c.start),
          tStart: ripple ? a - removedBefore(a) : a
        });
      }
    }
    out.sort((x, y) => x.tStart - y.tStart);
    return out;
  }

  // Sesi dosyanin KENDI zamaninda okuyan ffmpeg ayarlari. Suzgec olmadan ffmpeg, videodan gec baslayan ya da ortasi eksik
  // sesi bosluksuz birlestirir: butun kelime ve kesim zamanlari o kadar erkene kayar (olculdu). Duzgun dosyada cikti birebir ayni.
  // lo / dur verilmezse tamami. toFixed: ffmpeg "4e-12" gibi yazilan sureyi kabul etmiyor.
  function audioArgs(file, stream, rate, lo, dur) {
    const cut = dur === undefined ? [] : ['-ss', Math.max(0, lo).toFixed(6), '-t', dur.toFixed(6)];
    return [...cut, '-i', file, '-vn', '-map', '0:a:' + (stream - 1), '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(rate)];
  }

  // Medya zamanindaki altyazilari yeni timeline zamanina cevirir (ikili arama)
  // minDur: bundan kisa kalanlar atilir (tek kelime eslerken daha kucuk verilir). Diger alanlar korunur.
  const APART_SEC = 0.1;
  function mapSubtitles(segs, piecesIn, minDur) {
    const minD = minDur === undefined ? 0.15 : minDur;
    const pieces = piecesIn.slice().sort((a, b) => a.mStart - b.mStart);
    const reach = []; // reach[i]: ilk i+1 parcanin uzandigi en ileri medya ani
    for (const p of pieces) reach.push(Math.max(p.mEnd, reach.length ? reach[reach.length - 1] : -Infinity));
    const out = [];
    for (const g of segs) {
      // mStart < g.e olan son parca
      let lo = 0, hi = pieces.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (pieces[mid].mStart < g.e - 1e-6) lo = mid + 1; else hi = mid; }
      const ov = [];
      for (let i = lo - 1; i >= 0; i--) {
        if (reach[i] <= g.s + 1e-6) break; // daha geridekilerin hicbiri bu ana uzanmiyor
        if (pieces[i].mEnd > g.s + 1e-6) ov.push(pieces[i]);
        if (ov.length > 400) break;
      }
      if (!ov.length) continue;
      ov.sort((a, b) => a.tStart - b.tStart);
      // ayni an timeline'da birden cok yerde olabilir (kopyalanmis klip): her kopya kendi altyazisini alir
      const chains = [[ov[0]]];
      for (let i = 1; i < ov.length; i++) {
        const a = ov[i - 1], b = ov[i], skip = b.mStart - a.mEnd;
        // timeline'da ayri yere tasinmis devami ayri sayilir (yoksa kelime iki yerin arasini kaplardi)
        const apart = b.tStart - (a.tStart + a.mEnd - a.mStart) > Math.max(0, skip) + APART_SEC;
        if (skip < -1e-6 || apart) chains.push([b]); else chains[chains.length - 1].push(b);
      }
      const share = (ch) => ch.reduce((a, p) => a + Math.min(g.e, p.mEnd) - Math.max(g.s, p.mStart), 0);
      const most = Math.max(...chains.map(share));
      for (const ch of chains) {
        if (share(ch) < most / 2) continue;   // kopyanin ucunda kalan kirinti
        const f = ch[0], l = ch[ch.length - 1];
        const ns = f.tStart + (Math.max(g.s, f.mStart) - f.mStart);
        const ne = l.tStart + (Math.min(g.e, l.mEnd) - l.mStart);
        if (ne - ns >= minD) out.push(Object.assign({}, g, { s: ns, e: ne }));
      }
    }
    return out;
  }

  function tidySubtitles(items) {
    const a = items.slice().sort((x, y) => x.s - y.s);
    for (let i = 1; i < a.length; i++) {
      if (a[i].s < a[i - 1].e) a[i - 1].e = Math.max(a[i - 1].s + 0.1, a[i].s - 0.001);
    }
    return a;
  }

  // ---------- ffmpeg -i ciktisini ayristir ----------
  function parseProbe(text) {
    const r = { duration: 0, video: null, audio: [] };
    const d = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (d) r.duration = (+d[1]) * 3600 + (+d[2]) * 60 + parseFloat(d[3]);
    for (const line of text.split(/\r?\n/)) {
      if (/Stream #\d+:\d+.*: Video:/.test(line) && !r.video && !/attached pic/.test(line)) {
        const wh = line.match(/,\s*(\d{2,5})x(\d{2,5})/);
        const fp = line.match(/(\d+(?:\.\d+)?)\s*fps/);
        r.video = { w: wh ? +wh[1] : 1920, h: wh ? +wh[2] : 1080, fps: fp ? parseFloat(fp[1]) : 30 };
      } else if (/Stream #\d+:\d+.*: Audio:/.test(line)) {
        const hz = line.match(/(\d+)\s*Hz/);
        let ch = 2;
        if (/\bmono\b/.test(line)) ch = 1;
        else if (/\bstereo\b/.test(line)) ch = 2;
        else if (/5\.1/.test(line)) ch = 6;
        else if (/\bquad\b/.test(line)) ch = 4;
        else {
          const m = line.match(/(\d+)\s*channels/), xy = line.match(/,\s*(\d)\.(\d)(?:\([^)]*\))?\s*(?:,|$)/); // 7.1, 4.0, 2.1
          if (m) ch = +m[1]; else if (xy) ch = +xy[1] + +xy[2];
        }
        r.audio.push({ rate: hz ? +hz[1] : 48000, channels: ch });
      }
    }
    return r;
  }

  // ---------- Premiere'e XML (xmeml) ile yeni sequence ----------
  function fileUrl(p) {
    let s = String(p).replace(/\\/g, '/');
    const drive = s.match(/^([A-Za-z]):\//);
    if (drive) {
      const rest = s.slice(3).split('/').map(encodeURIComponent).join('/');
      return `file://localhost/${drive[1]}%3a/${rest}`;
    }
    if (s.startsWith('/')) s = s.slice(1);
    return 'file://localhost/' + s.split('/').map(encodeURIComponent).join('/');
  }
  const xesc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // o: {name, fps, width, height, audioRate,
  //     media:[{path,name,duration,hasVideo,channels,rate,pieces:[{mStart,mEnd,tStart}]}]}
  function buildXmeml(o) {
    const fps = o.fps, tb = Math.round(fps), ntsc = Math.abs(fps - tb) > 0.01;
    const rate = `<rate><timebase>${tb}</timebase><ntsc>${ntsc ? 'TRUE' : 'FALSE'}</ntsc></rate>`;
    const F = (sec) => Math.round(sec * fps);
    const tcXml = `<timecode>${rate}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>`;
    let nid = 0;
    let totalEnd = 0;

    // Tum parcalar (butun dosyalar) tStart sirasiyla AYNI kanallara (lane) dizilir: zoom, karartma, fragman V1'de
    // calistigi icin her dosya ayri V track'e konmaz. Ikinci kanal yalnizca gercekten ust uste binen parcalar icin.
    const all = [], dup = new Set();
    o.media.forEach((m, mi) => {
      for (const p of m.pieces) {
        const startF = F(p.tStart), endF = F(p.tStart + (p.mEnd - p.mStart)), inF = F(p.mStart);
        if (endF <= startF) continue;
        const k = mi + ':' + startF + ':' + inF;
        if (dup.has(k)) continue; // ayni parca iki kez (video+ses kopyasi)
        dup.add(k);
        all.push({ mi, startF, endF, inF, outF: inF + (endF - startF) });
      }
    });
    all.sort((a, b) => a.startF - b.startF || a.mi - b.mi);
    const laneEnd = [];
    for (const it of all) {
      let L = laneEnd.findIndex((e) => e <= it.startF);
      if (L < 0) { L = laneEnd.length; laneEnd.push(0); }
      laneEnd[L] = it.endF;
      it.lane = L;
      totalEnd = Math.max(totalEnd, it.endF);
    }
    // kanal basina: bir video track'i (o kanalda videolu dosya varsa) + kanaldaki en cok ses kanali kadar ses track'i
    const vTracks = [], aTracks = [], laneV = [], laneA = [];
    for (let L = 0; L < laneEnd.length; L++) {
      const its = all.filter((it) => it.lane === L);
      if (its.some((it) => o.media[it.mi].hasVideo)) { laneV[L] = { items: [], kind: 'video', trackIndex: vTracks.length + 1 }; vTracks.push(laneV[L]); }
      const nch = Math.min(16, Math.max(0, ...its.map((it) => o.media[it.mi].channels || 0)));
      laneA[L] = [];
      for (let ch = 1; ch <= nch; ch++) { const t = { items: [], kind: 'audio', ch, trackIndex: aTracks.length + 1 }; laneA[L].push(t); aTracks.push(t); }
      for (const it of its) {
        const m = o.media[it.mi], group = [];
        if (m.hasVideo && laneV[L]) group.push(laneV[L]);
        for (let ch = 1; ch <= Math.min(m.channels || 0, nch); ch++) group.push(laneA[L][ch - 1]);
        const entries = group.map((t) => { const e = Object.assign({ id: ++nid, t }, it); e.idx = t.items.length; t.items.push(e); return e; });
        for (const e of entries) e.group = entries;
      }
    }

    const fileDone = new Set();
    const fileXml = (m, mi) => {
      const fid = `file-${mi + 1}`;
      if (fileDone.has(fid)) return `<file id="${fid}"/>`;
      fileDone.add(fid);
      const durF = Math.max(1, F(m.duration));
      const vid = m.hasVideo
        ? `<video><samplecharacteristics>${rate}<width>${o.width}</width><height>${o.height}</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></video>` : '';
      const aud = m.channels
        ? `<audio><samplecharacteristics><depth>16</depth><samplerate>${m.rate || 48000}</samplerate></samplecharacteristics><channelcount>${m.channels}</channelcount></audio>` : '';
      return `<file id="${fid}"><name>${xesc(m.name)}</name><pathurl>${xesc(fileUrl(m.path))}</pathurl>${rate}<duration>${durF}</duration>${tcXml}<media>${vid}${aud}</media></file>`;
    };

    const clipXml = (t, it) => {
      const m = o.media[it.mi];
      const durF = Math.max(1, F(m.duration));
      const links = it.group.map((g) =>
        `<link><linkclipref>clipitem-${g.id}</linkclipref><mediatype>${g.t.kind}</mediatype><trackindex>${g.t.trackIndex}</trackindex><clipindex>${g.idx + 1}</clipindex>${g.t.kind === 'audio' ? `<groupindex>1</groupindex>` : ''}</link>`).join('');
      const src = t.kind === 'audio' ? `<sourcetrack><mediatype>audio</mediatype><trackindex>${t.ch}</trackindex></sourcetrack>` : '';
      return `<clipitem id="clipitem-${it.id}"><masterclipid>masterclip-${it.mi + 1}</masterclipid><name>${xesc(m.name)}</name><enabled>TRUE</enabled><duration>${durF}</duration>${rate}<start>${it.startF}</start><end>${it.endF}</end><in>${it.inF}</in><out>${it.outF}</out>${fileXml(m, it.mi)}${src}${links}</clipitem>`;
    };

    const trackXml = (t, attrs) => `<track${attrs || ''}>${t.items.map((it) => clipXml(t, it)).join('')}</track>`;
    const vXml = vTracks.map((t) => trackXml(t)).join('');
    const aXml = aTracks.map((t) => trackXml(t, ' currentExplodedTrackIndex="0" totalExplodedTrackCount="1" premiereTrackType="Mono"')).join('');
    const vfmt = `<format><samplecharacteristics>${rate}<width>${o.width}</width><height>${o.height}</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></format>`;
    const afmt = `<format><samplecharacteristics><depth>16</depth><samplerate>${o.audioRate || 48000}</samplerate></samplecharacteristics></format>`;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4"><sequence id="sequence-1"><name>${xesc(o.name)}</name><duration>${totalEnd}</duration>${rate}${tcXml}<media><video>${vfmt}${vXml}</video><audio><numOutputChannels>2</numOutputChannels>${afmt}${aXml}</audio></media></sequence></xmeml>\n`;
  }

  const api = {
    WIN, FT, LEVELS, norm, sub, silenceCuts, quietSpeech, fillerCuts, featureStats, computeFeatures, finalizeFeatures, fillerCandidates, fillerScore, trainFillerModel, FILLER_PRIOR, breathCuts, makeFeatureStreamer, makeEnergyMeter, otsuThreshold, otsuInfo, localThresholds,
    audioArgs, parseSrt, buildSrt, postCutPieces, mapSubtitles, tidySubtitles, parseProbe, fileUrl, buildXmeml
  };
  root.ACDSP = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
