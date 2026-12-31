(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const CONFIG = window.FMH_CONFIG;
  const AUTHORITY_KEY = "fmh.phone.authority.v3";
  const THEME_KEY = "fmh.theme";
  const SELECTED_KEY = "fmh.selected.v3";
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const els = {
    connection: $("connectionLabel"), theme: $("themeToggle"), target: $("targetHeading"), coords: $("coordText"), copy: $("copyCoords"),
    searchForm: $("searchForm"), search: $("placeSearch"), results: $("searchResults"),
    addPlace: $("addPlaceToggle"), saveForm: $("saveForm"), placeName: $("placeName"), saveConfirm: $("saveConfirm"), cancelSave: $("cancelSave"),
    places: $("placeChips"), devices: $("deviceList"), count: $("deviceCount"), selectAll: $("selectAllBtn"),
    move: $("moveBtn"), moveLabel: $("moveBtnLabel"), restore: $("restoreBtn"), summary: $("selectedSummary"), toast: $("toast"),
  };

  const ICONS = {
    iphone: '<svg viewBox="0 0 24 24" fill="none"><rect x="6.6" y="2.5" width="10.8" height="19" rx="3" stroke="currentColor" stroke-width="1.65"/><path d="M10.4 5h3.2M11 18.6h2" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/></svg>',
    ipad: '<svg viewBox="0 0 24 24" fill="none"><rect x="4.4" y="3" width="15.2" height="18" rx="2.7" stroke="currentColor" stroke-width="1.65"/><path d="M11.2 18h1.6" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/></svg>',
    mac: '<svg viewBox="0 0 24 24" fill="none"><rect x="4.3" y="4.5" width="15.4" height="10.8" rx="1.9" stroke="currentColor" stroke-width="1.65"/><path d="M2.5 18.7h19M9 18.7l.6-3.4h4.8l.6 3.4" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.8v2.3M12 18.9v2.3M2.8 12h2.3M18.9 12h2.3M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M18.5 5.5l-1.6 1.6M7.1 16.9l-1.6 1.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none"><path d="M20.4 14.2A8.6 8.6 0 0 1 9.8 3.6 8.7 8.7 0 1 0 20.4 14.2Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  };

  const DEFAULT_PRESETS = [
    { id: "new-york", name: "New York", lat: 40.758, lon: -73.9855 },
    { id: "home", name: "Home · 1636 Verdugo Blvd", lat: 34.20557, lon: -118.21225 },
    { id: "south-korea", name: "South Korea · Gyeongbokgung", lat: 37.579754, lon: 126.976682 },
  ];

  const state = {
    phone: null, devices: [], selected: new Set(), target: { ...DEFAULT_PRESETS[0] }, busy: false, relayBusy: false,
    map: null, marker: null, reverseToken: 0, searchAbort: null, stream: null, toastTimer: null, online: null,
  };

  // ---------------------------------------------------------------- authority on this phone

  function newId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return "phone-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  function loadAuthority() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(AUTHORITY_KEY) || "null"); } catch (_) { saved = null; }
    if (!saved || saved.v !== 3 || typeof saved.controllerId !== "string") {
      saved = {
        v: 3, controllerId: newId(), counter: 0, issuedAt: 0, desired: null, acks: {},
        lastPublishedRevision: 0, lastPublishAttemptAt: 0, presets: DEFAULT_PRESETS.map((p) => ({ ...p })),
      };
    }
    saved.acks = saved.acks && typeof saved.acks === "object" ? saved.acks : {};
    saved.presets = Array.isArray(saved.presets) ? saved.presets : DEFAULT_PRESETS.map((p) => ({ ...p }));
    state.phone = saved;
    try {
      const selected = JSON.parse(localStorage.getItem(SELECTED_KEY) || "null");
      const valid = new Set(CONFIG.devices.map((d) => d.id));
      state.selected = new Set(Array.isArray(selected) ? selected.filter((id) => valid.has(id)) : CONFIG.devices.map((d) => d.id));
    } catch (_) { state.selected = new Set(CONFIG.devices.map((d) => d.id)); }
    // Reopen at the active target; a fresh install starts at New York.
    const assignments = saved.desired && saved.desired.assignments ? saved.desired.assignments : {};
    const active = Object.values(assignments).find((a) => a && a.mode === "location");
    const preset = saved.presets[0] || DEFAULT_PRESETS[0];
    const initial = active
      ? { lat: Number(active.lat), lon: Number(active.lon), place: active.place || "Selected place" }
      : { lat: preset.lat, lon: preset.lon, place: preset.name };
    state.target = { ...initial };
    saveAuthority();
  }

  function saveAuthority() { try { localStorage.setItem(AUTHORITY_KEY, JSON.stringify(state.phone)); } catch (_) {} }
  function saveSelection() { try { localStorage.setItem(SELECTED_KEY, JSON.stringify([...state.selected])); } catch (_) {} }

  async function publishPending() {
    const p = state.phone;
    if (!p.desired || p.lastPublishedRevision === p.desired.revision) return true;
    p.lastPublishAttemptAt = Date.now();
    try {
      const response = await fetch(`${CONFIG.relay}/${CONFIG.commandTopic}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ v: 2, type: "desired", controller: p.controllerId, revision: p.desired.revision, issuedAt: p.desired.issuedAt, assignments: p.desired.assignments }),
      });
      if (!response.ok) throw new Error(String(response.status));
      p.lastPublishedRevision = p.desired.revision;
      saveAuthority();
      return true;
    } catch (_) { return false; }
  }

  async function syncRelay() {
    const p = state.phone;
    if (!p.desired || state.relayBusy) return;
    const unpublished = p.lastPublishedRevision !== p.desired.revision;
    const wait = unpublished ? 5000 : Number(CONFIG.republishMs || 300000);
    if (Date.now() - Number(p.lastPublishAttemptAt || 0) < wait) return;
    state.relayBusy = true;
    const ok = await publishPending();
    state.relayBusy = false;
    p.relayOnline = ok;
    renderConnection(); renderDevices();
  }

  function acceptAck(ack) {
    const p = state.phone;
    if (!ack || ack.v !== 2 || ack.type !== "ack" || ack.controller !== p.controllerId) return false;
    if (!CONFIG.devices.some((d) => d.id === ack.device_id) || typeof ack.revision !== "number") return false;
    const at = Number(ack.at) || Date.now();
    const old = p.acks[ack.device_id];
    if (old && (ack.revision < old.revision || (ack.revision === old.revision && at < Number(old.at || 0)))) return false;
    p.acks[ack.device_id] = { revision: ack.revision, state: String(ack.state), error: ack.error || null, at };
    return true;
  }

  function connectStream() {
    if (!("EventSource" in window)) return;
    const p = state.phone;
    if (state.stream) state.stream.close();
    const source = new EventSource(`${CONFIG.relay}/${CONFIG.ackTopic}/sse?since=all`);
    state.stream = source;
    source.onopen = () => { p.relayOnline = true; renderConnection(); renderDevices(); };
    source.onmessage = (event) => {
      try {
        const envelope = JSON.parse(event.data);
        if (envelope.event !== "message" || typeof envelope.message !== "string") return;
        if (acceptAck(JSON.parse(envelope.message))) { saveAuthority(); renderDevices(); }
      } catch (_) {}
    };
    source.onerror = () => { p.relayOnline = false; renderConnection(); renderDevices(); };
  }

  async function commit(assignments, ids) {
    const p = state.phone;
    p.counter += 1;
    p.issuedAt = Math.max(Date.now(), p.issuedAt + 1);
    p.desired = { revision: p.counter, issuedAt: p.issuedAt, assignments };
    saveAuthority();
    renderDevices();
    const ok = await publishPending();
    p.relayOnline = ok;
    renderConnection(); renderDevices();
    return ok;
  }

  async function moveSelected() {
    if (state.busy || !state.selected.size) return;
    state.busy = true; renderButtons();
    const p = state.phone;
    const previous = (p.desired && p.desired.assignments) || {};
    const assignments = {};
    state.selected.forEach((id) => { assignments[id] = { mode: "location", lat: state.target.lat, lon: state.target.lon, place: state.target.place || null }; });
    Object.entries(previous).forEach(([id, a]) => { if (!assignments[id] && a.mode === "location") assignments[id] = { mode: "real", lat: null, lon: null, place: null }; });
    const ok = await commit(assignments, [...state.selected]);
    state.busy = false; renderButtons();
    toast(ok ? `Sent to ${state.selected.size} device${state.selected.size === 1 ? "" : "s"}.` : "Saved on your phone. It will send when you’re back online.", ok ? "success" : "warn");
  }

  async function restoreSelected() {
    if (state.busy || !state.selected.size) return;
    state.busy = true; renderButtons();
    const p = state.phone;
    const assignments = { ...((p.desired && p.desired.assignments) || {}) };
    state.selected.forEach((id) => { assignments[id] = { mode: "real", lat: null, lon: null, place: null }; });
    const ok = await commit(assignments, [...state.selected]);
    state.busy = false; renderButtons();
    toast(ok ? "Resetting your devices to their real location." : "Reset saved on your phone. It will send when you’re back online.", ok ? "success" : "warn");
  }

  // ---------------------------------------------------------------- rendering

  function placeNameFor(assignment) {
    return assignment.place || fmtCoords(assignment.lat, assignment.lon, 3);
  }

  function statusFor(device) {
    const p = state.phone;
    const desired = p.desired;
    const assignment = desired && desired.assignments ? desired.assignments[device.id] : null;
    const ack = p.acks[device.id];
    const current = ack && desired && ack.revision === desired.revision ? ack : null;
    if (current && current.state === "error") return { tone: "error", text: "Couldn’t update · try again", title: current.error || "" };
    if (assignment && assignment.mode === "location") {
      if (current && current.state === "applied") return { tone: "active", text: placeNameFor(assignment) };
      return { tone: "pending", text: "Waiting for this device…" };
    }
    if (assignment && assignment.mode === "real") {
      if (current && current.state === "real") return { tone: "", text: "Using real location" };
      return { tone: "pending", text: "Resetting…" };
    }
    if (ack && ack.state === "applied") return { tone: "active", text: "Connected" };
    if (ack && ack.state === "real") return { tone: "", text: "Using real location" };
    return { tone: "", text: "Not connected yet" };
  }

  function renderDevices() {
    els.devices.innerHTML = "";
    els.count.textContent = String(CONFIG.devices.length);
    CONFIG.devices.forEach((device) => {
      const status = statusFor(device);
      const row = document.createElement("div");
      row.className = "device";
      row.dataset.id = device.id;
      row.innerHTML = `<span class="device-icon" aria-hidden="true">${ICONS[device.kind] || ICONS.iphone}</span>
        <div class="device-main"><div class="device-name">${esc(device.name)}${device.anchor ? '<span class="tag">This phone</span>' : ""}</div>
        <div class="device-state ${status.tone}"${status.title ? ` title="${esc(status.title)}"` : ""}><i></i><span>${esc(status.text)}</span></div></div>
        <label class="switch"><input type="checkbox" ${state.selected.has(device.id) ? "checked" : ""} aria-label="Include ${esc(device.name)}"><span></span></label>`;
      row.querySelector("input").addEventListener("change", (event) => {
        if (event.target.checked) state.selected.add(device.id); else state.selected.delete(device.id);
        saveSelection(); renderButtons();
      });
      els.devices.appendChild(row);
    });
    els.selectAll.textContent = state.selected.size === CONFIG.devices.length ? "Clear all" : "Select all";
    renderButtons();
  }

  function renderButtons() {
    const n = state.selected.size;
    els.move.disabled = state.busy || n === 0;
    els.restore.disabled = state.busy || n === 0;
    els.move.classList.toggle("busy", state.busy);
    els.moveLabel.textContent = state.busy ? "Sending…" : n ? `Move ${n} device${n === 1 ? "" : "s"} here` : "Choose a device";
    els.summary.textContent = n ? `${n} selected · your choice is saved on this phone` : "Turn on at least one device";
  }

  function renderConnection() {
    const p = state.phone;
    const online = p && p.relayOnline === true;
    const offline = p && p.relayOnline === false;
    els.connection.className = `connection ${online ? "online" : offline ? "offline" : ""}`;
    els.connection.innerHTML = `<i></i>${online ? "Online" : offline ? "Offline · saved" : "Connecting"}`;
  }

  // ---------------------------------------------------------------- places, map, theme

  function fmtCoords(lat, lon, digits = 5) {
    return `${Math.abs(lat).toFixed(digits)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(digits)}° ${lon >= 0 ? "E" : "W"}`;
  }

  function showTarget() {
    els.target.textContent = state.target.place || "Selected place";
    els.coords.textContent = fmtCoords(state.target.lat, state.target.lon);
    renderPlaces();
  }

  function setTarget(lat, lon, place = null, options = {}) {
    lat = Number(lat); lon = Number(lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { toast("That location isn’t valid.", "warn"); return; }
    state.target = { lat, lon, place: place || null };
    if (state.marker) state.marker.setLatLng([lat, lon]);
    if (options.fly && state.map) state.map.flyTo([lat, lon], Math.max(state.map.getZoom(), 12), { duration: .6 });
    showTarget();
    if (options.reverse) reverseGeocode(lat, lon);
  }

  function renderPlaces() {
    els.places.innerHTML = "";
    state.phone.presets.forEach((preset) => {
      const active = Math.abs(preset.lat - state.target.lat) < 0.00001 && Math.abs(preset.lon - state.target.lon) < 0.00001;
      const chip = document.createElement("span");
      chip.className = `place${active ? " active" : ""}`;
      const pick = document.createElement("button"); pick.type = "button"; pick.className = "place-select"; pick.textContent = preset.name;
      pick.addEventListener("click", () => setTarget(preset.lat, preset.lon, preset.name, { fly: true }));
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "place-x"; remove.textContent = "×"; remove.setAttribute("aria-label", `Remove ${preset.name}`);
      remove.addEventListener("click", () => { state.phone.presets = state.phone.presets.filter((p) => p.id !== preset.id); saveAuthority(); renderPlaces(); });
      chip.append(pick, remove); els.places.appendChild(chip);
    });
  }

  function initMap() {
    if (!window.L) return;
    state.map = L.map("map", { zoomControl: false, worldCopyJump: true, minZoom: 2 }).setView([state.target.lat, state.target.lon], 11);
    L.control.zoom({ position: "bottomright" }).addTo(state.map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(state.map);
    const icon = L.divIcon({ className: "", html: '<div class="pin"><i></i></div>', iconSize: [38, 38], iconAnchor: [19, 19] });
    state.marker = L.marker([state.target.lat, state.target.lon], { icon, draggable: true }).addTo(state.map);
    state.marker.on("dragend", () => { const pos = state.marker.getLatLng(); setTarget(pos.lat, pos.lng, null, { reverse: true }); });
    state.map.on("click", (e) => setTarget(e.latlng.lat, e.latlng.lng, null, { reverse: true }));
    setTimeout(() => state.map.invalidateSize(), 150);
  }

  async function reverseGeocode(lat, lon) {
    const token = ++state.reverseToken;
    state.target.place = "Selected place"; els.target.textContent = state.target.place;
    try {
      const params = new URLSearchParams({ format: "jsonv2", lat: String(lat), lon: String(lon), zoom: "16", addressdetails: "1" });
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { headers: { Accept: "application/json" } });
      if (!response.ok) return;
      const data = await response.json();
      if (token !== state.reverseToken) return;
      const a = data.address || {};
      const street = [a.house_number, a.road].filter(Boolean).join(" ");
      const locality = a.city || a.town || a.village || a.suburb || a.county || "";
      const name = street ? (locality ? `${street}, ${locality}` : street) : String(data.display_name || "").split(", ").slice(0, 2).join(", ");
      if (name) { state.target.place = name; els.target.textContent = name; renderPlaces(); }
    } catch (_) {}
  }

  async function searchPlaces(query) {
    if (state.searchAbort) state.searchAbort.abort();
    state.searchAbort = new AbortController();
    els.results.hidden = false; els.results.innerHTML = '<div class="search-msg">Searching…</div>';
    try {
      const params = new URLSearchParams({ format: "jsonv2", q: query, limit: "5", addressdetails: "0" });
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: state.searchAbort.signal, headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("search failed");
      const data = await response.json();
      if (!data.length) { els.results.innerHTML = '<div class="search-msg">No match. Try a city or paste coordinates.</div>'; return; }
      els.results.innerHTML = "";
      data.forEach((item) => {
        const button = document.createElement("button"); button.type = "button"; button.className = "result"; button.setAttribute("role", "option");
        button.textContent = item.display_name;
        button.addEventListener("click", () => {
          const label = String(item.display_name || query).split(", ").slice(0, 2).join(", ");
          setTarget(Number(item.lat), Number(item.lon), label, { fly: true });
          els.results.hidden = true; els.search.value = ""; els.search.blur();
        });
        els.results.appendChild(button);
      });
    } catch (error) {
      if (error.name !== "AbortError") els.results.innerHTML = '<div class="search-msg">Search is unavailable. Tap the map or enter “latitude, longitude”.</div>';
    }
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').setAttribute("content", theme === "light" ? "#f3f6f8" : "#0a1018");
    els.theme.innerHTML = theme === "light" ? ICONS.moon : ICONS.sun;
    els.theme.setAttribute("aria-label", theme === "light" ? "Switch to dark mode" : "Switch to light mode");
    try { localStorage.setItem(THEME_KEY, theme); } catch (_) {}
  }

  function toast(message, type = "success") {
    clearTimeout(state.toastTimer);
    els.toast.textContent = message;
    els.toast.className = `toast show ${type === "success" ? "" : type}`.trim();
    state.toastTimer = setTimeout(() => { els.toast.className = "toast"; }, type === "error" ? 5600 : 3800);
  }

  function saveNewPlace(event) {
    event.preventDefault();
    const name = els.placeName.value.trim();
    if (!name) { els.placeName.focus(); return; }
    if (state.phone.presets.some((p) => p.name.toLowerCase() === name.toLowerCase())) { toast("You already saved a place with that name.", "warn"); return; }
    if (state.phone.presets.length >= 16) { toast("You can save up to 16 places.", "warn"); return; }
    const preset = { id: newId().slice(0, 8), name: name.slice(0, 36), lat: state.target.lat, lon: state.target.lon };
    state.phone.presets.push(preset); state.target.place = preset.name; saveAuthority();
    els.saveForm.hidden = true; els.placeName.value = ""; showTarget(); toast(`Saved “${preset.name}”.`);
  }

  // ---------------------------------------------------------------- events and boot

  els.theme.addEventListener("click", () => applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light"));
  els.copy.addEventListener("click", async () => {
    const text = `${state.target.lat.toFixed(6)}, ${state.target.lon.toFixed(6)}`;
    try { if (navigator.clipboard) await navigator.clipboard.writeText(text); else throw new Error(); }
    catch (_) { const area = document.createElement("textarea"); area.value = text; area.style.position = "fixed"; area.style.opacity = "0"; document.body.appendChild(area); area.select(); document.execCommand("copy"); area.remove(); }
    toast("Coordinates copied.");
  });
  els.searchForm.addEventListener("submit", (event) => {
    event.preventDefault(); const query = els.search.value.trim(); if (!query) return;
    const match = query.match(/^\s*([+-]?\d{1,2}(?:\.\d+)?)\s*[, ]\s*([+-]?\d{1,3}(?:\.\d+)?)\s*$/);
    if (match && Math.abs(Number(match[1])) <= 90 && Math.abs(Number(match[2])) <= 180) { setTarget(Number(match[1]), Number(match[2]), null, { fly: true, reverse: true }); els.results.hidden = true; els.search.blur(); return; }
    searchPlaces(query);
  });
  document.addEventListener("click", (event) => { if (!els.searchForm.contains(event.target) && !els.results.contains(event.target)) els.results.hidden = true; });
  els.addPlace.addEventListener("click", () => { els.saveForm.hidden = !els.saveForm.hidden; if (!els.saveForm.hidden) { els.placeName.value = ""; els.placeName.focus(); } });
  els.cancelSave.addEventListener("click", () => { els.saveForm.hidden = true; });
  els.saveConfirm.addEventListener("click", saveNewPlace);
  els.placeName.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); saveNewPlace(event); } });
  els.selectAll.addEventListener("click", () => {
    state.selected = state.selected.size === CONFIG.devices.length ? new Set() : new Set(CONFIG.devices.map((d) => d.id));
    saveSelection(); renderDevices();
  });
  els.move.addEventListener("click", moveSelected);
  els.restore.addEventListener("click", restoreSelected);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { syncRelay(); if (state.online === false) connectStream(); } });
  window.addEventListener("online", () => { connectStream(); syncRelay(); });

  let initialTheme = "dark";
  try { initialTheme = localStorage.getItem(THEME_KEY) || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"); } catch (_) {}
  applyTheme(initialTheme === "light" ? "light" : "dark");
  loadAuthority();
  initMap();
  showTarget();
  renderConnection();
  renderDevices();
  connectStream();
  syncRelay();
  setInterval(() => { if (!state.busy && document.visibilityState === "visible") syncRelay(); }, CONFIG.tickMs || 5000);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
  window.__findMyHub = { state, setTarget, applyTheme, syncRelay, connectStream, publishPending };
})();
