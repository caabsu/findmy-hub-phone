"use strict";
// A small, replaceable cache of visible map resources. A missing map must
// never prevent choosing coordinates or setting a saved location.
(() => {
  let db,
    offline = false,
    view,
    pin,
    onDrop,
    theme;
  const host = "https://tiles.openfreemap.org/";
  const openDB = () =>
    (db ||= new Promise((resolve, reject) => {
      const req = indexedDB.open("hub.map", 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore("tiles", { keyPath: "url" }).createIndex("saved", "saved");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch(() => null));
  const get = (db, url) =>
    new Promise((resolve) => {
      const read = db.transaction("tiles").objectStore("tiles").get(url);
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => resolve(null);
    });
  function keep(db, record) {
    const store = db.transaction("tiles", "readwrite").objectStore("tiles");
    store.put(record);
    const count = store.count();
    count.onsuccess = () => {
      let extra = count.result - 180;
      if (extra <= 0) return;
      const cursor = store.index("saved").openCursor();
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (item && extra-- > 0) {
          item.delete();
          item.continue();
        }
      };
    };
  }
  const notice = (message) => {
    const note = document.getElementById("mapNotice");
    note.hidden = !message;
    note.textContent = message;
  };
  async function load(params, abort) {
    const url = params.url.replace(/^localmap:\/\//, "https://");
    if (!url.startsWith(host)) throw Error("Unknown map source");
    const db = await openDB();
    const old = db && (await get(db, url).catch(() => null));
    const decode = (buf) => (params.type === "json" ? JSON.parse(new TextDecoder().decode(buf)) : buf);
    if (old && (offline || Date.now() - old.saved < (url.endsWith("/planet") ? 3600000 : 604800000)))
      return { data: decode(old.data) };
    try {
      if (offline || !navigator.onLine) throw Error("offline");
      const res = await fetch(url, { signal: abort.signal, credentials: "omit" });
      if (!res.ok) throw Error("Map unavailable");
      const data = await res.arrayBuffer();
      if (db && data.byteLength < 1500000) keep(db, { url, data, saved: Date.now() });
      return { data: decode(data) };
    } catch (e) {
      if (old) return { data: decode(old.data) };
      if (!abort.signal.aborted) notice("Map offline");
      throw e;
    }
  }
  function layers(next, local) {
    theme = next;
    offline = local;
    notice(local || !navigator.onLine ? "Offline map" : "");
    if (view) view.setStyle(structuredClone(HubStyles[theme]), { diff: false });
  }
  function init(p, drop) {
    const gl = window.maplibregl;
    onDrop = drop;
    try {
      gl.addProtocol("localmap", load);
      view = new gl.Map({
        container: "map",
        style: structuredClone(HubStyles[theme]),
        center: [p.lon, p.lat],
        zoom: 12.45,
        minZoom: 2,
        maxZoom: 19,
        pitchWithRotate: false,
        touchPitch: false,
        dragRotate: false,
        attributionControl: false,
        renderWorldCopies: true,
        transformRequest: (url) => ({
          url: url.startsWith(host) ? url.replace("https://", "localmap://") : url,
        }),
      });
      view.touchZoomRotate.disableRotation();
      view.setPadding({ top: 0, left: 0, right: 0, bottom: 56 });
      const el = document.createElement("div");
      el.className = "marker";
      el.innerHTML = '<div class="aura"></div><div class="target"></div>';
      pin = new gl.Marker({ element: el, anchor: "center", draggable: true })
        .setLngLat([p.lon, p.lat])
        .addTo(view);
      const choose = (position) => {
        const pos = position.wrap();
        onDrop(pos.lat, pos.lng);
      };
      pin.on("dragend", () => choose(pin.getLngLat()));
      view.on("click", (e) => choose(e.lngLat));
      view.on("error", () => notice("Map offline"));
      view.on("idle", () => {
        if (
          view.areTilesLoaded() &&
          view.getSource("openmaptiles") &&
          view.queryRenderedFeatures().length > 1
        )
          notice(offline || !navigator.onLine ? "Offline map" : "");
      });
      new ResizeObserver(() => view.resize()).observe(document.getElementById("map"));
    } catch {
      notice("Map offline");
    }
  }
  globalThis.HubMap = {
    init,
    layers,
    set: (p) => pin?.setLngLat([p.lon, p.lat]),
    resize: () => view?.resize(),
    center: (p, zoom) =>
      view
        ?.resize()
        .easeTo({
          center: [p.lon, p.lat],
          zoom: zoom || view.getZoom(),
          duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 460,
        }),
    zoomIn: () => view?.zoomIn(),
    zoomOut: () => view?.zoomOut(),
  };
})();
