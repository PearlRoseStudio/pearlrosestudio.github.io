/* Perla Hair web sürümü: internetsiz çalışma için önbellek (Kod paketi A, 12 Aralık 2026)
   Üç önbellek:
   - çekirdek (CORE, sürümlü): sayfa, ürün listesi, manifest, simgeler, yazı tipleri. Kurulumda iner.
   - OCR (sabit ad, sürüm artışında silinmez): Tesseract dosyaları ~6,6 MB. Etkinleştikten sonra arka planda iner;
     SIMD olmayan çekirdek yalnız gerekirse (eski cihaz) ilk kullanımda iner.
   - görseller (sabit ad): bakılan ürün görselleri. Hiç bakılmamış görsel internetsizken yer tutucuyla gösterilir.
   Güncelleme: yeni sürüm kendiliğinden devreye girmez; sayfa "Yeni sürüm hazır · Yenile" bandı gösterir,
   dokununca {type:"skip-waiting"} gelir. İlk kurulumda (önceki sürüm yokken) hemen devreye girer. */
const V = 7;                                   // her yayında artır
const CORE = "perlahair-core-v" + V;
const OCR = "perlahair-ocr-5";
const IMG = "perlahair-img-v1";
const KEEP = [CORE, OCR, IMG];
const FONTS = ["fraunces", "dm-sans"].flatMap(f => (f === "fraunces"
  ? ["500-normal", "600-normal", "700-normal", "500-italic"] : ["400-normal", "500-normal", "600-normal", "700-normal"])
  .flatMap(w => ["latin", "latin-ext"].map(s => `fonts/${f}-${s}-${w}.woff2`)));
const CORE_FILES = ["index.html", "urunler.json", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", ...FONTS];
/* Arka planda inen OCR dosyaları ve yaklaşık açık boyutları (ilerleme yüzdesi için) */
const OCR_FILES = [["ocr/tesseract.min.js", 66695], ["ocr/worker.min.js", 123724], ["ocr/tesseract-core-simd-lstm.wasm.js", 3938657], ["ocr/eng.traineddata.gz", 2952873]];
const SCOPE = new URL("./", self.location).href;
const abs = p => new URL(p, SCOPE).href;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CORE);
    await c.addAll(CORE_FILES.map(f => new Request(abs(f), { cache: "reload" })));
    if (!self.registration.active) await self.skipWaiting();   // ilk kurulum: beklemeye gerek yok
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    await Promise.all(ks.filter(k => k.startsWith("perlahair-") && !KEEP.includes(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
  ocrPrefetch();                                // arka planda; sayfa "status" sorunca da devam eder
});

self.addEventListener("message", e => {
  const d = e.data || {};
  if (d.type === "skip-waiting") self.skipWaiting();
  else if (d.type === "status") e.waitUntil(ocrPrefetch());
});

async function post(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: "window" })) c.postMessage(msg);
}

/* OCR dosyalarını tek tek indir (kesilirse kalanlardan devam eder), ilerlemeyi bildir */
let prefetching = null;
function ocrPrefetch() {
  if (!prefetching) prefetching = (async () => {
    try {
      const oc = await caches.open(OCR), core = await caches.open(CORE);
      const total = OCR_FILES.reduce((a, f) => a + f[1], 0);
      const have = await Promise.all(OCR_FILES.map(([f]) => oc.match(abs(f))));
      let done = OCR_FILES.reduce((a, f, i) => a + (have[i] ? f[1] : 0), 0), last = 0;
      const coreOk = (await Promise.all(CORE_FILES.map(f => core.match(abs(f))))).every(Boolean);
      if (have.every(Boolean) && coreOk) { await post({ type: "offline-ready" }); return; }
      await post({ type: "ocr-progress", done, total });
      for (let i = 0; i < OCR_FILES.length; i++) {
        if (have[i]) continue;
        const [f, size] = OCR_FILES[i];
        const res = await fetch(abs(f), { cache: "no-cache" });
        if (!res.ok || res.type === "opaque") throw new Error("ocr " + f + " " + res.status);
        const rd = res.clone().body.getReader(); let got = 0;
        for (;;) {
          const { done: end, value } = await rd.read(); if (end) break;
          got += value.length;
          const now = Date.now();
          if (now - last > 400) { last = now; await post({ type: "ocr-progress", done: done + Math.min(got, size), total }); }
        }
        await oc.put(abs(f), res);
        done += size;
        await post({ type: "ocr-progress", done, total });
      }
      if (!coreOk) await core.addAll(CORE_FILES.map(f => new Request(abs(f), { cache: "reload" })));
      await post({ type: "offline-ready" });
    } catch (err) {
      /* internet kesildi ya da sekme kapandı: bir sonraki açılışta kalan dosyalardan devam edilir */
    } finally { prefetching = null; }
  })();
  return prefetching;
}

/* Hiç bakılmamış görsel + internet yok: kırık resim yerine küçük yer tutucu */
const PLACEHOLDER = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f3ece6"/>' +
  '<g fill="#c9bcb1"><rect x="42" y="14" width="16" height="10" rx="2"/><rect x="38" y="24" width="24" height="8" rx="2"/>' +
  '<path d="M32 40q0-8 8-8h20q8 0 8 8v40q0 8-8 8H40q-8 0-8-8z"/></g></svg>';
const placeholder = () => new Response(PLACEHOLDER, { status: 200, headers: { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" } });

const okToCache = res => res && res.ok && res.type === "basic";

self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;                         /* başka sitelere karışılmaz, önbelleğe alınmaz */
  if (u.pathname.includes("/android/") || u.pathname.endsWith(".apk")) return; /* Android indirme sayfası ve APK: önbelleğe alınmaz */
  if (!u.href.startsWith(SCOPE)) return;
  const path = u.pathname.slice(new URL(SCOPE).pathname.length);  // "index.html", "img/x.jpg", "" …

  /* Sayfa ve ürün listesi: önce önbellek (hemen açılır), arka planda güncellenir */
  if (r.mode === "navigate" || path === "" || path === "index.html" || path === "urunler.json") {
    const key = abs(path === "urunler.json" ? "urunler.json" : "index.html");
    e.respondWith(staleWhileRevalidate(e, key));
    return;
  }
  if (path.startsWith("ocr/")) { e.respondWith(cacheFirst(r, OCR)); return; }
  if (path.startsWith("img/")) {
    e.respondWith(cacheFirst(r, IMG).catch(() => placeholder()));
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(m => m || fetch(r)));
});

async function staleWhileRevalidate(e, key) {
  const c = await caches.open(CORE), hit = await c.match(key, { ignoreSearch: true });
  const net = fetch(key, { cache: "no-cache" }).then(async res => { if (okToCache(res)) await c.put(key, res.clone()); return res; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net.catch(() => Response.error());
}

async function cacheFirst(r, name) {
  const c = await caches.open(name), hit = await c.match(r, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(r);
  if (okToCache(res)) await c.put(r, res.clone());
  return res;
}
