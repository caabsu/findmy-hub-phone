(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const els = {
    modeBadge: $("modeBadge"), connection: $("connection"), connectionLabel: $("connectionLabel"),
    targetHeading: $("targetHeading"), coordText: $("coordText"), copyCoords: $("copyCoords"),
    searchForm: $("searchForm"), placeSearch: $("placeSearch"), searchResults: $("searchResults"),
    placeChips: $("placeChips"), saveToggle: $("savePlaceToggle"), saveForm: $("savePlaceForm"),
    placeName: $("placeName"), cancelSave: $("cancelSavePlace"), refreshBtn: $("refreshBtn"),
    deviceCount: $("deviceCount"), anchorTitle: $("anchorTitle"), anchorSubtitle: $("anchorSubtitle"),
    discoveryError: $("discoveryError"), deviceList: $("deviceList"), selectedSummary: $("selectedSummary"),
    moveBtn: $("moveBtn"), moveBtnLabel: $("moveBtnLabel"), restoreBtn: $("restoreBtn"), toast: $("toast"),
  };

  const ICONS = {
    iphone: '<svg viewBox="0 0 24 24" fill="none"><rect x="6.6" y="2.5" width="10.8" height="19" rx="3" stroke="currentColor" stroke-width="1.6"/><path d="M10.4 5h3.2M11 18.6h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    ipad: '<svg viewBox="0 0 24 24" fill="none"><rect x="4.4" y="3" width="15.2" height="18" rx="2.7" stroke="currentColor" stroke-width="1.6"/><path d="M11.2 18h1.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    mac: '<svg viewBox="0 0 24 24" fill="none"><rect x="4.3" y="4.5" width="15.4" height="10.8" rx="1.9" stroke="currentColor" stroke-width="1.6"/><path d="M2.5 18.7h19M9 18.7l.6-3.4h4.8l.6 3.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    airpods: '<svg viewBox="0 0 24 24" fill="none"><path d="M8.1 4.1c1.8 0 2.8 1.5 2.8 3.4v7.1H8.5c-1.5 0-2.6-1.1-2.6-2.7V6.3c0-1.2.8-2.2 2.2-2.2ZM15.9 4.1c-1.8 0-2.8 1.5-2.8 3.4v7.1h2.4c1.5 0 2.6-1.1 2.6-2.7V6.3c0-1.2-.8-2.2-2.2-2.2Z" stroke="currentColor" stroke-width="1.5"/><path d="M8.1 14.6v4.2c0 1 .9 1.9 2 1.9h.2c1 0 1.8-.7 1.8-1.7v-4.4M15.9 14.6v4.2c0 1-.9 1.9-2 1.9h-.2c-1 0-1.8-.7-1.8-1.7v-4.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    watch: '<svg viewBox="0 0 24 24" fill="none"><rect x="7" y="6.3" width="10" height="11.4" rx="3.2" stroke="currentColor" stroke-width="1.6"/><path d="M9.2 6.3 9.8 2.6h4.4l.6 3.7M9.2 17.7l.6 3.7h4.4l.6-3.7M17 9.4h2.2M17 12h1.3M17 14.6h2.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.6 2.8 6 6.6.7-4.9 4.5 1.4 6.5-5.9-3.4-5.9 3.4 1.4-6.5L2.6 9.3l6.6-.7 2.8-6Z"/></svg>',
  };

  const START = { lat: 48.85837, lon: 2.29448, place: "Paris · Eiffel Tower", id: "paris" };
  const state = {
    mode: "", devices: [], presets: [], anchor_id: null, selected: new Set(), target: { ...START },
    busy: false, online: null, map: null, marker: null, reverseToken: 0, searchAbort: null, toastTimer: null,
    phone: null, relayOnline: null, relayBusy: false,
  };

  // ------------------------------------------------------------------ utilities

  function fmtCoords(lat, lon, digits = 5) {
    const ns = lat >= 0 ? "N" : "S";
    const ew = lon >= 0 ? "E" : "W";
    return `${Math.abs(lat).toFixed(digits)}° ${ns}, ${Math.abs(lon).toFixed(digits)}° ${ew}`;
  }

  function placeLabel() {
    return state.target.place || fmtCoords(state.target.lat, state.target.lon, 3);
  }

  function relativeTime(timestamp) {
    const seconds = Math.max(0, Math.round(Date.now() / 1000 - Number(timestamp || 0)));
    if (seconds < 12) return "just now";
    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    return `${Math.floor(seconds / 3600)}h ago`;
  }

  function toast(message, type = "success") {
    window.clearTimeout(state.toastTimer);
    els.toast.textContent = message;
    els.toast.className = `toast is-visible ${type === "success" ? "" : `is-${type}`}`.trim();
    state.toastTimer = window.setTimeout(() => { els.toast.className = "toast"; }, type === "error" ? 6500 : 4800);
  }

  // ------------------------------------------------------- phone-owned authority
  //
  // Everything in `state.phone` lives on this phone. The relay only forwards
  // immutable desired revisions and acknowledgements; it never invents a target
  // or decides membership. A new command increments `counter` locally first.

  const CONFIG = window.FMH_CONFIG;
  const AUTHORITY_KEY = "fmh.phone.authority.v2";
  const DEFAULT_PRESETS = [
    { id: "paris", name: "Paris · Eiffel Tower", lat: 48.85837, lon: 2.29448 },
    { id: "tokyo", name: "Tokyo · Shibuya", lat: 35.65948, lon: 139.70046 },
    { id: "newyork", name: "New York · Times Square", lat: 40.758, lon: -73.9855 },
  ];

  function newControllerId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return "phone-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  function initPhoneAuthority() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(AUTHORITY_KEY) || "null"); } catch (_) { saved = null; }
    if (!saved || saved.v !== 2 || typeof saved.controllerId !== "string") {
      saved = {
        v: 2, controllerId: newControllerId(), counter: 0, issuedAt: 0,
        desired: null, acks: {}, lastPublishedRevision: 0,
        anchorId: (CONFIG.devices.find((d) => d.anchor) || CONFIG.devices[0]).id,
        presets: DEFAULT_PRESETS.map((p) => ({ ...p })),
      };
    }
    saved.acks = saved.acks && typeof saved.acks === "object" ? saved.acks : {};
    saved.presets = Array.isArray(saved.presets) ? saved.presets : DEFAULT_PRESETS.map((p) => ({ ...p }));
    state.phone = saved;
    persistPhoneAuthority();
  }

  function persistPhoneAuthority() {
    try { localStorage.setItem(AUTHORITY_KEY, JSON.stringify(state.phone)); } catch (_) { /* private mode */ }
  }

  function phoneCommand() {
    const p = state.phone;
    if (!p.desired) return null;
    return {
      v: 2, type: "desired", controller: p.controllerId,
      revision: p.desired.revision, issuedAt: p.desired.issuedAt,
      assignments: p.desired.assignments,
    };
  }

  async function publishPendingCommand() {
    const p = state.phone;
    if (!p.desired || p.lastPublishedRevision === p.desired.revision) return true;
    p.lastPublishAttemptAt = Date.now();
    try {
      const response = await fetch(`${CONFIG.relay}/${CONFIG.commandTopic}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(phoneCommand()),
      });
      if (!response.ok) throw new Error(`Relay publish failed (${response.status}).`);
      p.lastPublishedRevision = p.desired.revision;
      persistPhoneAuthority();
      return true;
    } catch (_) {
      return false;
    }
  }

  function buildPhoneState() {
    const p = state.phone;
    const desired = p.desired;
    const devices = CONFIG.devices.map((element) => {
      const d = { ...element, connected: true, controllable: true, experimental: Boolean(element.experimental) };
      const assignment = desired && desired.assignments ? desired.assignments[d.id] : null;
      const ack = p.acks[d.id] || null;
      const currentAck = ack && desired && ack.revision === desired.revision ? ack : null;
      d.is_anchor = d.id === p.anchorId;
      d.desired_revision = desired ? desired.revision : null;
      d.applied_revision = currentAck && currentAck.state !== "error" ? currentAck.revision : null;
      d.in_travel_group = Boolean(assignment && assignment.mode === "location");
      d.location = null; d.error = null; d.detail = null;

      if (!ack) {
        d.status = "pending"; d.sync_state = "pending";
        d.detail = d.role === "ios" ? "Waiting for this device's native follower agent to check in." : "Waiting for the follower agent to check in.";
        return d;
      }
      if (currentAck && currentAck.state === "error") {
        d.status = "error"; d.sync_state = "failed"; d.error = currentAck.error || "The follower could not apply this revision.";
        d.detail = `Acknowledged for revision ${desired.revision}${currentAck.at ? " · " + relativeTime(currentAck.at / 1000) : ""}.`;
        return d;
      }
      if (assignment && assignment.mode === "location") {
        if (currentAck && currentAck.state === "applied") {
          d.status = "active"; d.sync_state = "applied";
          d.location = { lat: assignment.lat, lon: assignment.lon, place: assignment.place || null, since: currentAck.at / 1000 };
          return d;
        }
        d.status = "pending"; d.sync_state = "pending";
        d.detail = p.lastPublishedRevision === desired.revision
          ? `Revision ${desired.revision} published — waiting for acknowledgement.`
          : `Saved on this phone — waiting for the relay to come back.`;
        return d;
      }
      if (assignment && assignment.mode === "real") {
        if (currentAck && currentAck.state === "real") {
          d.status = "idle"; d.sync_state = "excluded"; d.detail = `Real location restored at revision ${desired.revision}.`;
          return d;
        }
        d.status = "pending"; d.sync_state = "pending";
        d.detail = "Restore saved — waiting for the follower to acknowledge.";
        return d;
      }
      // The follower has checked in but is intentionally outside this command.
      d.status = "idle"; d.sync_state = "excluded"; d.detail = `Agent online · last acknowledged revision ${ack.revision || "—"}.`;
      return d;
    });
    devices.push(
      {
        id: "info-airpods", name: "AirPods Pro", kind: "airpods", role: "inherited", model: "Inherited location", os_version: "", transport: "Bluetooth",
        connected: true, controllable: false, experimental: false, is_anchor: false, status: "inherited", location: null, error: null,
        detail: "No GPS. They can appear around the paired iPhone, but nearby Apple devices may still reveal where they really are.",
        sync_state: "inherited", in_travel_group: false, desired_revision: null, applied_revision: null,
      },
      {
        id: "info-watch", name: "Apple Watch", kind: "watch", role: "unsupported", model: "Not directly controllable", os_version: "", transport: "Wi-Fi / cellular / iPhone",
        connected: true, controllable: false, experimental: false, is_anchor: false, status: "unsupported", location: null, error: null,
        detail: "Find My reports a Watch over its own connection. These iPhone/iPad tools cannot command it.",
        sync_state: "unsupported", in_travel_group: false, desired_revision: null, applied_revision: null,
      }
    );
    return {
      mode: "phone", version: "2.0", anchor_id: p.anchorId, devices,
      presets: p.presets.map((preset) => ({ ...preset })),
      desired: desired ? { revision: desired.revision, issuedAt: desired.issuedAt, assignments: desired.assignments } : null,
      discovery_error: null, generated_at: Date.now() / 1000,
    };
  }

  async function publishChange(assignments, resultIds) {
    const p = state.phone;
    p.counter += 1;
    const issuedAt = Math.max(Date.now(), p.issuedAt + 1);
    p.issuedAt = issuedAt;
    p.desired = { revision: p.counter, issuedAt, assignments };
    p.lastPublishedRevision = 0;
    persistPhoneAuthority(); // durable intent precedes any network I/O
    const published = await publishPendingCommand();
    state.relayOnline = published;
    p.relayOnline = published || Boolean(state.ackStream && state.ackStream.readyState === 1);
    return {
      results: resultIds.map((id) => ({ id, ok: true, pending: true, message: published ? "Published." : "Saved on this phone." })),
      state: buildPhoneState(),
    };
  }

  async function phoneLocation(body) {
    const ids = Array.isArray(body.device_ids) ? body.device_ids : [];
    const previous = (state.phone.desired && state.phone.desired.assignments) || {};
    const assignments = {};
    // A fresh intent makes the selected devices the current travel group.
    // Formerly active followers left out of it are explicitly restored.
    ids.forEach((id) => { assignments[id] = { mode: "location", lat: Number(body.lat), lon: Number(body.lon), place: body.place || null }; });
    Object.entries(previous).forEach(([id, assignment]) => {
      if (!assignments[id] && assignment.mode === "location") assignments[id] = { mode: "real", lat: null, lon: null, place: null };
    });
    return publishChange(assignments, ids);
  }

  async function phoneRestore(body) {
    const ids = Array.isArray(body.device_ids) ? body.device_ids : [];
    const prev = (state.phone.desired && state.phone.desired.assignments) || {};
    const assignments = {};
    Object.entries(prev).forEach(([id, assignment]) => { assignments[id] = { ...assignment }; });
    ids.forEach((id) => { assignments[id] = { mode: "real", lat: null, lon: null, place: null }; });
    return publishChange(assignments, ids);
  }

  function acceptAck(ack) {
    const p = state.phone;
    if (!ack || ack.v !== 2 || ack.type !== "ack" || ack.controller !== p.controllerId) return false;
    if (!CONFIG.devices.some((d) => d.id === ack.device_id) || typeof ack.revision !== "number") return false;
    const at = Number(ack.at) || Date.now();
    const old = p.acks[ack.device_id];
    if (old && (ack.revision < old.revision || (ack.revision === old.revision && at < (Number(old.at) || 0)))) return false;
    p.acks[ack.device_id] = { revision: ack.revision, state: String(ack.state), error: ack.error || null, at };
    return true;
  }

  function connectAckStream() {
    if (!("EventSource" in window)) return;
    const p = state.phone;
    if (state.ackStream) state.ackStream.close();
    const source = new EventSource(`${CONFIG.relay}/${CONFIG.ackTopic}/sse?since=all`);
    state.ackStream = source;
    source.onopen = () => {
      p.relayOnline = true;
      applyState(buildPhoneState());
    };
    source.onmessage = (event) => {
      try {
        const envelope = JSON.parse(event.data);
        if (envelope.event !== "message" || typeof envelope.message !== "string") return;
        if (acceptAck(JSON.parse(envelope.message))) {
          persistPhoneAuthority();
          applyState(buildPhoneState());
        }
      } catch (_) { /* unrelated or malformed relay event */ }
    };
    source.onerror = () => {
      p.relayOnline = false;
      applyState(buildPhoneState());
      // EventSource reconnects automatically using the server's retry hint.
    };
  }

  async function syncRelay() {
    const p = state.phone;
    if (!p || state.relayBusy || !p.desired) return;
    const unpublished = p.lastPublishedRevision !== p.desired.revision;
    const wait = unpublished ? 5000 : Number(CONFIG.republishMs || 300000);
    if (Date.now() - Number(p.lastPublishAttemptAt || 0) < wait) return;
    state.relayBusy = true;
    p.lastPublishAttemptAt = Date.now();
    const online = await publishPendingCommand();
    state.relayBusy = false;
    p.relayOnline = online || state.ackStream && state.ackStream.readyState === EventSource.OPEN;
    applyState(buildPhoneState());
  }

  async function api(path, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    let body = {};
    if (options.body) { try { body = JSON.parse(options.body); } catch (_) { body = {}; } }
    if (path === "/api/state" || path === "/api/scan") return buildPhoneState();
    if (path === "/api/location" && method === "POST") return phoneLocation(body);
    if (path === "/api/restore" && method === "POST") return phoneRestore(body);
    if (path === "/api/anchor" && method === "POST") {
      const p = state.phone;
      if (!CONFIG.devices.some((d) => d.id === body.device_id)) throw new Error("Unknown follower.");
      p.anchorId = body.device_id; persistPhoneAuthority(); return buildPhoneState();
    }
    if (path === "/api/presets" && method === "POST") {
      const p = state.phone;
      const name = String(body.name || "").trim();
      if (!name) throw new Error("Give this place a name.");
      if (p.presets.length >= 16) throw new Error("You can save up to 16 places.");
      if (p.presets.some((preset) => preset.name.toLowerCase() === name.toLowerCase())) throw new Error("A saved place already has that name.");
      const preset = { id: newControllerId().slice(0, 8), name: name.slice(0, 36), lat: Number(body.lat), lon: Number(body.lon) };
      p.presets.push(preset); persistPhoneAuthority();
      return { preset, state: buildPhoneState() };
    }
    if (path.startsWith("/api/presets/") && method === "DELETE") {
      const p = state.phone;
      const id = decodeURIComponent(path.slice("/api/presets/".length));
      p.presets = p.presets.filter((preset) => preset.id !== id); persistPhoneAuthority();
      return buildPhoneState();
    }
    throw new Error(`Unsupported local operation: ${method} ${path}`);
  }

  // ------------------------------------------------------------------ target + map

  function initMap() {
    if (!window.L) { els.targetHeading.textContent = "Map unavailable"; return; }
    state.map = L.map("map", { zoomControl: false, attributionControl: true, worldCopyJump: true, minZoom: 2 })
      .setView([START.lat, START.lon], 12);
    L.control.zoom({ position: "bottomright" }).addTo(state.map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors',
    }).addTo(state.map);
    const icon = L.divIcon({ className: "", html: '<div class="target-pin"><span></span></div>', iconSize: [42, 42], iconAnchor: [21, 21] });
    state.marker = L.marker([START.lat, START.lon], { icon, draggable: true, keyboard: true, title: "Target location" }).addTo(state.map);
    state.marker.on("dragend", () => {
      const position = state.marker.getLatLng();
      setTarget(position.lat, position.lng, null, { reverse: true });
    });
    state.map.on("click", (event) => {
      setTarget(event.latlng.lat, event.latlng.lng, null, { reverse: true });
    });
    window.setTimeout(() => state.map.invalidateSize(), 120);
  }

  function updateTargetUI() {
    const { lat, lon, place } = state.target;
    els.targetHeading.textContent = place || "Custom pin";
    els.coordText.textContent = fmtCoords(lat, lon);
    renderPresets();
  }

  function setTarget(lat, lon, place = null, options = {}) {
    const latitude = Number(lat), longitude = Number(lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      toast("Those coordinates don’t look valid.", "warn");
      return;
    }
    state.target = { lat: latitude, lon: longitude, place: place || null };
    if (state.marker) state.marker.setLatLng([latitude, longitude]);
    if (options.fly && state.map) state.map.flyTo([latitude, longitude], Math.max(state.map.getZoom(), 12), { duration: 0.65 });
    updateTargetUI();
    if (options.reverse) reverseGeocode(latitude, longitude);
  }

  async function reverseGeocode(lat, lon) {
    const token = ++state.reverseToken;
    state.target.place = null;
    els.targetHeading.textContent = "Custom pin";
    try {
      const params = new URLSearchParams({ format: "jsonv2", lat: String(lat), lon: String(lon), zoom: "14", addressdetails: "0", limit: "1" });
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { headers: { Accept: "application/json" } });
      if (!response.ok) return;
      const data = await response.json();
      const name = data && data.display_name;
      if (name && token === state.reverseToken && state.target.lat === lat && state.target.lon === lon) {
        state.target.place = String(name).split(", ").slice(0, 3).join(", ");
        updateTargetUI();
      }
    } catch (_) { /* Coordinates still work without a network place name. */ }
  }

  async function copyCoordinates() {
    const text = `${state.target.lat.toFixed(6)}, ${state.target.lon.toFixed(6)}`;
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else {
        const area = document.createElement("textarea");
        area.value = text; area.style.position = "fixed"; area.style.opacity = "0";
        document.body.appendChild(area); area.select(); document.execCommand("copy"); area.remove();
      }
      toast("Coordinates copied.");
    } catch (_) { toast(text); }
  }

  // ------------------------------------------------------------------ search

  function showSearchMessage(message) {
    els.searchResults.hidden = false;
    els.searchResults.innerHTML = `<div class="search-message">${esc(message)}</div>`;
  }

  async function searchPlaces(query) {
    if (state.searchAbort) state.searchAbort.abort();
    state.searchAbort = new AbortController();
    showSearchMessage("Searching…");
    try {
      const params = new URLSearchParams({ format: "jsonv2", q: query, limit: "5", addressdetails: "0" });
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: state.searchAbort.signal, headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("search failed");
      const results = await response.json();
      if (!Array.isArray(results) || results.length === 0) { showSearchMessage("No matching place. Try a city or paste coordinates."); return; }
      els.searchResults.hidden = false;
      els.searchResults.replaceChildren();
      results.forEach((result) => {
        const button = document.createElement("button");
        button.type = "button"; button.className = "search-result"; button.setAttribute("role", "option");
        button.textContent = result.display_name;
        button.addEventListener("click", () => {
          const label = String(result.display_name || result.name || query).split(", ").slice(0, 3).join(", ");
          setTarget(Number(result.lat), Number(result.lon), label, { fly: true });
          els.searchResults.hidden = true;
          els.placeSearch.value = "";
          els.placeSearch.blur();
        });
        els.searchResults.appendChild(button);
      });
    } catch (error) {
      if (error.name === "AbortError") return;
      showSearchMessage("Place search is unavailable right now. Tap the map or enter “lat, lon” instead.");
    }
  }

  function handleSearch(event) {
    event.preventDefault();
    const query = els.placeSearch.value.trim();
    if (!query) return;
    const coordinate = query.match(/^\s*([+-]?\d{1,2}(?:\.\d+)?)\s*[, ]\s*([+-]?\d{1,3}(?:\.\d+)?)\s*$/);
    if (coordinate) {
      const lat = Number(coordinate[1]), lon = Number(coordinate[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        setTarget(lat, lon, null, { fly: true });
        els.searchResults.hidden = true; els.placeSearch.blur();
        reverseGeocode(lat, lon);
        return;
      }
    }
    searchPlaces(query);
  }

  // ------------------------------------------------------------------ saved places

  function renderPresets() {
    els.placeChips.replaceChildren();
    if (!state.presets.length) {
      const empty = document.createElement("span"); empty.className = "place-empty"; empty.textContent = "No saved places yet.";
      els.placeChips.appendChild(empty);
      return;
    }
    state.presets.forEach((preset) => {
      const active = Math.abs(preset.lat - state.target.lat) < 0.00001 && Math.abs(preset.lon - state.target.lon) < 0.00001;
      const chip = document.createElement("span"); chip.className = `place-chip${active ? " is-active" : ""}`;
      const select = document.createElement("button"); select.type = "button"; select.className = "place-select"; select.textContent = preset.name;
      select.title = `${preset.name} · ${fmtCoords(preset.lat, preset.lon)}`;
      select.addEventListener("click", () => setTarget(preset.lat, preset.lon, preset.name, { fly: true }));
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "chip-remove"; remove.textContent = "×"; remove.setAttribute("aria-label", `Remove ${preset.name}`);
      remove.addEventListener("click", async (event) => {
        event.stopPropagation();
        if (state.busy) return;
        try {
          const updated = await api(`/api/presets/${encodeURIComponent(preset.id)}`, { method: "DELETE" });
          state.presets = updated.presets; state.devices = updated.devices; state.anchor_id = updated.anchor_id;
          renderPresets(); toast(`Removed “${preset.name}”.`);
        } catch (error) { toast(error.message, "error"); }
      });
      chip.append(select, remove); els.placeChips.appendChild(chip);
    });
  }

  async function savePlace(event) {
    event.preventDefault();
    const name = els.placeName.value.trim();
    if (!name) { els.placeName.focus(); return; }
    try {
      const data = await api("/api/presets", { method: "POST", body: JSON.stringify({ name, lat: state.target.lat, lon: state.target.lon }) });
      state.presets = data.state.presets; state.target.place = data.preset.name;
      els.saveForm.hidden = true; els.placeName.value = "";
      updateTargetUI(); toast(`Saved “${data.preset.name}”.`);
    } catch (error) { toast(error.message, "error"); }
  }

  // ------------------------------------------------------------------ devices

  function canSelect(device) {
    return Boolean(device.controllable && (device.connected || device.location));
  }

  function osLabel(device) {
    if (!device.os_version) return "";
    if (device.kind === "mac") return `macOS ${device.os_version}`;
    if (device.kind === "ipad") return `iPadOS ${device.os_version}`;
    return `iOS ${device.os_version}`;
  }

  function deviceNames(ids) {
    return ids.map((id) => (state.devices.find((d) => d.id === id) || {}).name || "Device");
  }

  function statusMarkup(device) {
    if (device.sync_state === "pending") {
      return `<div class="device-status is-pending"><span class="status-dot"></span><span>${device.desired_revision ? "Awaiting acknowledgement · target retained on phone" : "Waiting for follower agent to check in"}</span></div>`;
    }
    if (device.status === "active" && device.location) {
      const where = device.location.place || fmtCoords(device.location.lat, device.location.lon, 3);
      return `<div class="device-status is-active"><span class="status-dot"></span><span>Reporting ${esc(where)} · ${esc(relativeTime(device.location.since))}</span></div>`;
    }
    if (device.status === "error") {
      return '<div class="device-status is-error"><span class="status-dot"></span><span>Needs attention</span></div>';
    }
    if (device.role === "inherited") return '<div class="device-status is-inherited"><span class="status-dot"></span><span>Inherited from paired iPhone</span></div>';
    if (device.role === "unsupported") return '<div class="device-status"><span class="status-dot"></span><span>Not directly controllable</span></div>';
    if (!device.connected) return '<div class="device-status"><span class="status-dot"></span><span>Unavailable on this Mac</span></div>';
    if (device.kind === "mac") return '<div class="device-status"><span class="status-dot"></span><span>Ready · experimental · may request Mac password</span></div>';
    return '<div class="device-status"><span class="status-dot"></span><span>Ready for a simulated location</span></div>';
  }

  function renderDevices() {
    els.deviceList.replaceChildren();
    const actualCount = state.devices.filter((d) => d.role !== "inherited" && d.role !== "unsupported").length;
    els.deviceCount.textContent = String(actualCount);
    const hasIos = state.devices.some((d) => d.role === "ios");
    if (state.mode === "live" && !hasIos && !state.discovery_error) {
      const empty = document.createElement("div"); empty.className = "empty-state";
      empty.innerHTML = "<strong>No iPhone or iPad is visible yet.</strong>Connect one by USB, unlock it, and tap <b>Trust This Computer</b>. For Wi-Fi control, pair it by USB first and enable Wi-Fi sync. The one-time iOS setup is Settings → Privacy &amp; Security → Developer Mode.";
      els.deviceList.appendChild(empty);
    }
    state.devices.forEach((device) => {
      const selectable = canSelect(device);
      const selected = selectable && state.selected.has(device.id);
      const row = document.createElement("article");
      row.className = ["device-row", selected ? "is-selected" : "", device.is_anchor ? "is-anchor" : "", selectable ? "" : "is-info", device.status === "error" ? "is-error" : ""].filter(Boolean).join(" ");
      row.dataset.id = device.id;
      const checkbox = selectable
        ? `<input class="check" type="checkbox" ${selected ? "checked" : ""} aria-label="Include ${esc(device.name)} when moving" data-id="${esc(device.id)}">`
        : '<span class="check-placeholder" aria-hidden="true"></span>';
      const badgeAnchor = device.is_anchor ? `<span class="badge badge-anchor">${ICONS.star} Anchor</span>` : "";
      const badgeMac = device.experimental ? '<span class="badge badge-experimental">Experimental</span>' : "";
      const badgeInfo = device.role === "inherited" ? '<span class="badge badge-info">Piggybacks</span>' : device.role === "unsupported" ? '<span class="badge badge-info">Not supported</span>' : "";
      const hasIphone = state.devices.some((d) => d.role === "ios" && d.kind === "iphone" && d.connected);
      const canAnchor = device.role === "ios" && device.controllable && device.connected && !device.is_anchor && (device.kind === "iphone" || !hasIphone);
      const anchorSwitch = canAnchor ? `<button type="button" class="anchor-switch" data-anchor="${esc(device.id)}">Make anchor</button>` : "";
      const meta = [device.model, osLabel(device), device.transport].filter(Boolean).join(" · ");
      const detail = device.detail ? `<p class="device-detail">${esc(device.detail)}</p>` : "";
      const error = device.error ? `<p class="device-error">${esc(device.error)}</p>` : "";
      row.innerHTML = `${checkbox}<span class="device-icon kind-${esc(device.kind)}" aria-hidden="true">${ICONS[device.kind] || ICONS.iphone}</span><div class="device-body"><div class="device-title-line"><h3 class="device-name">${esc(device.name)}</h3>${badgeAnchor}${badgeMac}${badgeInfo}</div><p class="device-meta">${esc(meta)}</p>${statusMarkup(device)}${error}${detail}${anchorSwitch}</div>`;
      const input = row.querySelector(".check");
      if (input) {
        input.addEventListener("change", () => {
          if (input.checked) state.selected.add(device.id); else state.selected.delete(device.id);
          persistSelection();
          row.classList.toggle("is-selected", input.checked);
          renderActionState();
        });
      }
      const anchorButton = row.querySelector(".anchor-switch");
      if (anchorButton) anchorButton.addEventListener("click", () => setAnchor(device.id));
      els.deviceList.appendChild(row);
    });
    renderActionState();
  }

  function updateAnchorUI() {
    const anchor = state.devices.find((d) => d.id === state.anchor_id);
    if (anchor) {
      els.anchorTitle.textContent = `Anchor · ${anchor.name}`;
      els.anchorSubtitle.textContent = "Change the anchor here and every enabled follower mirrors the same coordinates.";
    } else {
      els.anchorTitle.textContent = "No anchor available yet";
      els.anchorSubtitle.textContent = state.mode === "live" ? "Connect an iPhone or iPad to this Mac to start." : "Choose any controllable iPhone or iPad as the anchor.";
    }
  }

  function renderActionState() {
    const count = state.selected.size;
    const names = deviceNames([...state.selected]);
    let summary = "Select at least one device";
    if (count === 1) summary = names[0];
    else if (count === 2) summary = `${names[0]} + ${names[1]}`;
    else if (count > 2) summary = `${names[0]} + ${count - 1} more`;
    if (state.busy) summary = "Talking to the selected devices…";
    els.selectedSummary.textContent = state.online === false ? "Relay offline · target still stays on this phone" : summary;
    els.moveBtn.classList.toggle("is-busy", state.busy);
    els.moveBtn.disabled = state.busy || count === 0;
    els.restoreBtn.disabled = state.busy || count === 0;
    els.moveBtnLabel.textContent = state.busy ? "Moving devices…" : !count ? "Choose devices first" : state.online === false ? `Queue for ${count} device${count === 1 ? "" : "s"}` : `Move ${count} device${count === 1 ? "" : "s"} here`;
  }

  function persistSelection() {
    const known = new Set(JSON.parse(localStorage.getItem("fmh.known") || "[]"));
    state.devices.filter(canSelect).forEach((d) => known.add(d.id));
    localStorage.setItem("fmh.known", JSON.stringify([...known]));
    localStorage.setItem("fmh.selected", JSON.stringify([...state.selected]));
  }

  function reconcileSelection() {
    const available = state.devices.filter(canSelect).map((d) => d.id);
    let saved = null, known = [];
    try { saved = JSON.parse(localStorage.getItem("fmh.selected") || "null"); known = JSON.parse(localStorage.getItem("fmh.known") || "[]"); } catch (_) { /* fresh start */ }
    const knownSet = new Set(Array.isArray(known) ? known : []);
    if (Array.isArray(saved)) {
      const next = new Set(saved.filter((id) => available.includes(id)));
      available.forEach((id) => { if (!knownSet.has(id)) next.add(id); });
      state.selected = next;
    } else {
      state.selected = new Set(available);
    }
    persistSelection();
  }

  function setConnection(online) {
    state.online = online;
    els.connection.className = `connection ${online ? "is-live" : "is-offline"}`;
    els.connectionLabel.textContent = online ? (state.mode === "phone" ? "Relay online" : state.mode === "demo" ? "Demo · only simulated" : "Hub connected") : "Relay offline · saved";
  }

  function applyState(data) {
    state.mode = data.mode || "live";
    state.devices = data.devices || [];
    state.presets = data.presets || [];
    state.anchor_id = data.anchor_id || null;
    try { localStorage.setItem("fmh.lastState", JSON.stringify(data)); } catch (_) { /* private mode */ }
    els.modeBadge.hidden = state.mode !== "demo";
    els.discoveryError.hidden = !data.discovery_error;
    els.discoveryError.textContent = data.discovery_error ? `Device scan: ${data.discovery_error}` : "";
    reconcileSelection();
    setConnection(state.relayOnline !== false);
    updateAnchorUI();
    renderDevices();
    renderPresets();
  }

  function hydrateCachedState() {
    try {
      const data = JSON.parse(localStorage.getItem("fmh.lastState") || "null");
      if (!data || !Array.isArray(data.devices)) return;
      state.mode = data.mode || "live";
      state.devices = data.devices;
      state.presets = data.presets || [];
      state.anchor_id = data.anchor_id || null;
      els.modeBadge.hidden = state.mode !== "demo";
      reconcileSelection();
      updateAnchorUI();
      renderDevices();
      renderPresets();
    } catch (_) { /* first launch or corrupted cache */ }
  }

  const QUEUE_KEY = "fmh.pendingIntent.v1";
  function readQueuedIntent() {
    try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "null"); } catch (_) { return null; }
  }
  function writeQueuedIntent(intent) {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(intent)); return true; } catch (_) { return false; }
  }
  function clearQueuedIntent() { try { localStorage.removeItem(QUEUE_KEY); } catch (_) { /* ignore */ } }
  function isNetworkError(error) { return error && (error.name === "TypeError" || /failed to fetch|networkerror|load failed/i.test(error.message || "")); }
  function queueIntent(kind, ids) {
    const saved = writeQueuedIntent({ kind, ids, lat: state.target.lat, lon: state.target.lon, place: state.target.place, queuedAt: Date.now() });
    if (!saved) { toast("This browser could not save the offline change.", "error"); return; }
    toast("Hub offline — target saved on this phone. It will apply automatically when the hub returns.", "warn");
  }

  async function flushQueuedIntent() {
    const intent = readQueuedIntent();
    if (!intent || state.busy || state.online !== true) return;
    state.busy = true; renderActionState();
    try {
      const path = intent.kind === "restore" ? "/api/restore" : "/api/location";
      const payload = intent.kind === "restore"
        ? { device_ids: intent.ids }
        : { lat: intent.lat, lon: intent.lon, place: intent.place, device_ids: intent.ids };
      const data = await api(path, { method: "POST", body: JSON.stringify(payload) });
      clearQueuedIntent();
      applyState(data.state);
      if (intent.kind === "restore") toast("Saved restore request applied.");
      else if (state.mode === "demo") toast("Saved preview request applied — demo only.");
      else toast("Saved target published. Enabled followers will reconcile automatically.");
    } catch (error) {
      if (!isNetworkError(error)) {
        clearQueuedIntent();
        toast(`Queued request could not be applied: ${error.message}`, "error");
        await loadState(false);
      }
    } finally { state.busy = false; renderActionState(); }
  }

  async function loadState(scan = false) {
    try {
      const data = await api(scan ? "/api/scan" : "/api/state", scan ? { method: "POST", body: "{}" } : {});
      applyState(data);
      if (readQueuedIntent() && !state.busy) await flushQueuedIntent();
    } catch (error) {
      setConnection(false);
      if (!state.devices.length) hydrateCachedState();
      renderActionState();
    }
  }

  function setBusy(value) {
    state.busy = value;
    renderActionState();
  }

  function resultToast(results, successVerb) {
    const ok = results.filter((r) => r.ok && !r.pending);
    const pending = results.filter((r) => r.ok && r.pending);
    const failed = results.filter((r) => !r.ok);
    if (!failed.length) {
      if (pending.length) {
        toast(state.relayOnline === false
          ? `Revision saved on this phone. Relay is offline; it will publish automatically when connectivity returns.`
          : `${pending.length} follower${pending.length === 1 ? "" : "s"} pending acknowledgement. The phone will keep the target until agents confirm.`, "warn");
        return;
      }
      const n = ok.length;
      toast(n ? `${successVerb(n, ok)}` : "Nothing needed changing.");
      return;
    }
    const first = failed[0];
    const failedName = deviceNames([first.id])[0];
    if (!ok.length) {
      toast(failed.length === 1 ? `${failedName}: ${first.message}` : `${failed.length} devices need attention. ${failedName}: ${first.message}`, "error");
    } else {
      toast(`${ok.length} updated, but ${failedName}: ${first.message}`, "warn");
    }
  }

  async function moveSelected() {
    if (state.busy || !state.selected.size) return;
    const ids = [...state.selected];
    setBusy(true);
    try {
      const data = await api("/api/location", { method: "POST", body: JSON.stringify({ lat: state.target.lat, lon: state.target.lon, place: state.target.place, device_ids: ids }) });
      applyState(data.state);
      if (state.mode === "demo") resultToast(data.results, (n) => `Demo only: ${n} fake rows updated. No real location changed.`);
      else resultToast(data.results, (n) => `${n} device${n === 1 ? " is" : "s are"} now following ${placeLabel()}.`);
    } catch (error) {
      if (isNetworkError(error) || state.online === false) { setConnection(false); queueIntent("location", ids); }
      else { toast(error.message, "error"); await loadState(false); }
    } finally { setBusy(false); }
  }

  async function restoreSelected() {
    if (state.busy || !state.selected.size) return;
    const ids = [...state.selected];
    setBusy(true);
    try {
      const data = await api("/api/restore", { method: "POST", body: JSON.stringify({ device_ids: ids }) });
      applyState(data.state);
      if (state.mode === "demo") resultToast(data.results, (n) => `Demo only: ${n} preview rows restored.`);
      else resultToast(data.results, (n) => `Real location restored on ${n} device${n === 1 ? "" : "s"}.`);
    } catch (error) {
      if (isNetworkError(error) || state.online === false) { setConnection(false); queueIntent("restore", ids); }
      else { toast(error.message, "error"); await loadState(false); }
    } finally { setBusy(false); }
  }

  async function setAnchor(deviceId) {
    if (state.busy) return;
    try {
      const data = await api("/api/anchor", { method: "POST", body: JSON.stringify({ device_id: deviceId }) });
      applyState(data);
      const name = deviceNames([deviceId])[0];
      toast(`${name} is now the anchor. Enabled followers will mirror it.`);
    } catch (error) { toast(error.message, "error"); }
  }

  // ------------------------------------------------------------------ events

  els.searchForm.addEventListener("submit", handleSearch);
  els.placeSearch.addEventListener("focus", () => { if (els.searchResults.children.length) els.searchResults.hidden = false; });
  document.addEventListener("click", (event) => {
    if (!els.searchForm.contains(event.target) && !els.searchResults.contains(event.target)) els.searchResults.hidden = true;
  });
  els.placeSearch.addEventListener("keydown", (event) => { if (event.key === "Escape") els.searchResults.hidden = true; });
  els.copyCoords.addEventListener("click", copyCoordinates);
  els.saveToggle.addEventListener("click", () => {
    els.saveForm.hidden = !els.saveForm.hidden;
    if (!els.saveForm.hidden) { els.placeName.value = ""; els.placeName.focus(); }
  });
  els.cancelSave.addEventListener("click", () => { els.saveForm.hidden = true; });
  els.saveForm.addEventListener("submit", savePlace);
  els.moveBtn.addEventListener("click", moveSelected);
  els.restoreBtn.addEventListener("click", restoreSelected);
  els.refreshBtn.addEventListener("click", async () => {
    if (state.busy) return;
    els.refreshBtn.classList.add("is-spinning");
    await loadState(true);
    els.refreshBtn.classList.remove("is-spinning");
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !state.busy) loadState(false); });
  window.addEventListener("online", () => { if (state.mode === "phone") syncRelay(); });

  // ------------------------------------------------------------------ boot

  initPhoneAuthority();
  initMap();
  updateTargetUI();
  hydrateCachedState();
  applyState(buildPhoneState());
  renderActionState();
  connectAckStream();
  syncRelay();
  window.setInterval(() => { if (!state.busy && document.visibilityState === "visible") syncRelay(); }, CONFIG.tickMs || 5000);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
  window.__findMyHub = { state, setTarget, loadState, syncRelay, connectAckStream, buildPhoneState, publishPendingCommand };
})();
