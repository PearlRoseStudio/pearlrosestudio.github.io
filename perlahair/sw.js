/* Perla Hair web sürümü: internetsiz çalışma için önbellek */
const V="perlahair-v2";
const FILES=["./","index.html","urunler.json","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png",
 "ocr/tesseract.min.js","ocr/worker.min.js","ocr/tesseract-core-lstm.wasm.js","ocr/tesseract-core-simd-lstm.wasm.js","ocr/eng.traineddata.gz"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  const r=e.request; if(r.method!=="GET") return;
  const u=new URL(r.url);
  if(u.origin===location.origin&&(u.pathname.includes("/android/")||u.pathname.endsWith(".apk"))) return; /* Android indirme sayfası ve APK: önbelleğe alınmaz */
  const fresh=u.origin===location.origin&&(/\/perlahair\/(index\.html)?$/.test(u.pathname)||u.pathname.endsWith("urunler.json"));
  if(fresh){ /* önce internet, yoksa önbellek */
    e.respondWith(fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(V).then(ca=>ca.put(r,c))}return res})
      .catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||caches.match("index.html"))));
    return;
  }
  /* diğerleri: önce önbellek (yazı tipleri dahil) */
  e.respondWith(caches.match(r,{ignoreSearch:true}).then(m=>m||fetch(r).then(res=>{
    if(res&&(res.ok||res.type==="opaque")){const c=res.clone();caches.open(V).then(ca=>ca.put(r,c))}return res})));
});
