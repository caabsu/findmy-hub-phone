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
  // Reuse the same vector tiles in both themes. Tint the underlying features
  // so street names and control overlays stay crisp at every zoom.
  function mapStyle() {
    const style = structuredClone(HubStyles[theme]);
    const color = (sun, moon) => (theme === "dark" ? moon : sun);
    const ground = color("#f1e8e0", "#302c30");
    for (const layer of style.layers) {
      const { id, type } = layer;
      const paint = (layer.paint ??= {});
      if (type === "symbol") {
        if (!layer.layout?.["text-field"]) continue;
        paint["text-color"] = id.startsWith("water")
          ? color("#766971", "#ccbbc9")
          : /^(highway|poi)/.test(id)
            ? color("#7c6e69", "#bdaea9")
            : color("#554848", "#e3d3c7");
        paint["text-halo-color"] = color("#fff9ef", "#302c30");
        continue;
      }
      let tint;
      if (id === "background" || id === "landuse_residential") tint = ground;
      else if (id.startsWith("water")) tint = color("#c9c5ca", "#443e4d");
      else if (/park|grass|wood|pitch|cemetery|wetland/.test(id)) {
        tint = /wood|pitch/.test(id) ? color("#bdc6b9", "#373b3a") : color("#d3d7c5", "#3a3b37");
        if (paint["fill-outline-color"]) paint["fill-outline-color"] = tint;
      } else if (id.startsWith("building")) {
        tint = color("#e7dcd1", "#393338");
        if (type === "fill") paint["fill-outline-color"] = color("#dcd0c8", "#302b30");
      } else if (id.startsWith("landuse_")) tint = color("#eddacd", "#47393a");
      else if (/^(highway|bridge|tunnel|road|railway)_?/.test(id) && type === "line") {
        if (/casing|rail/.test(id)) tint = color("#ddcec1", "#2f2b30");
        else if (/motorway|trunk_primary/.test(id)) tint = color("#ebc3aa", "#956e62");
        else if (/major|secondary/.test(id)) tint = color("#fff9ee", "#6a5956");
        else tint = color("#fffdf6", "#484247");
      }
      if (tint) paint[type + "-color"] = tint;
    }
    return style;
  }
  function layers(next, local) {
    theme = next;
    offline = local;
    notice(local || !navigator.onLine ? "Offline map" : "");
    if (view) view.setStyle(mapStyle(), { diff: false });
  }
  function init(p, drop) {
    const gl = window.maplibregl;
    onDrop = drop;
    try {
      gl.addProtocol("localmap", load);
      view = new gl.Map({
        container: "map",
        style: mapStyle(),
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
      el.innerHTML = `<div class="aura"></div><div class="target">${icon("go")}</div>`;
      pin = new gl.Marker({ element: el, anchor: "center", draggable: true })
        .setLngLat([p.lon, p.lat])
        .addTo(view);
      const choose = (position) => {
        const pos = position.wrap();
        onDrop(pos.lat, pos.lng);
      };
      pin.on("dragend", () => choose(pin.getLngLat()));
      view.on("click", (e) => choose(e.lngLat));
      // A network error can mean a single missing label, or no tiles at all.
      // Keep any useful, cached geography visible in the first case.
      let coverageTimer;
      const coverage = () => {
        clearTimeout(coverageTimer);
        const covered = view.getSource("openmaptiles") && view.queryRenderedFeatures().length > 0;
        view.getContainer().classList.toggle("unmapped", !covered);
        notice(!covered ? "Map unavailable" : offline || !navigator.onLine ? "Offline map" : "");
      };
      view.on("error", () => {
        clearTimeout(coverageTimer);
        coverageTimer = setTimeout(coverage, 250);
      });
      view.on("idle", coverage);
      new ResizeObserver(() => view.resize()).observe(document.getElementById("map"));
    } catch {
      notice("Map offline");
    }
  }
  globalThis.HubMap = {
    init,
    layers,
    set: (p) => {
      if (!pin) return;
      const previous = pin.getLngLat();
      if (previous.lat !== p.lat || previous.lng !== p.lon) pin.setLngLat([p.lon, p.lat]);
    },
    highlight: () => {
      if (!pin || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      pin
        .getElement()
        .querySelector(".target")
        .animate(
          [
            { transform: "translateY(-16px) scale(.75)", opacity: 0 },
            { transform: "translateY(2px) scale(1.08)", opacity: 1, offset: 0.6 },
            { transform: "translateY(0) scale(1)" },
          ],
          { duration: 390, easing: "ease-out" },
        );
    },
    resize: () => view?.resize(),
    center: (p, zoom) => {
      if (!view) return;
      view.resize();
      const center = [p.lon, p.lat];
      const camera = { center, zoom: zoom || view.getZoom() };
      // Don't fetch a trail of unrelated tiles when jumping between cities.
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return view.jumpTo(camera);
      if (!view.getBounds().contains(center)) {
        view.jumpTo(camera);
        view.getCanvas().animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 350 });
      } else view.easeTo({ ...camera, duration: 440 });
    },
    zoomIn: () => view?.zoomIn(),
    zoomOut: () => view?.zoomOut(),
  };
})();
