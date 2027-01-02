"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const { native, invoke, sync } = HubSync;
  const { point, coords, place, same, clean } = Hub;
  const esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const text = (a, label, id = "") =>
    `<button type="button" class="text" data-action="${a}" data-id="${esc(id)}">${esc(label)}</button>`;
  const round = (action, i, label, id = "") =>
    `<button type="button" class="round" data-action="${action}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${icon(i)}</button>`;
  const badge = (i) => `<span class="badge ${i}">${icon(i)}</span>`;
  const item = (title, subtitle, tone = "") =>
    `<span class="copy"><strong>${esc(title)}</strong><small class="${tone}">${esc(subtitle)}</small></span>`;
  const setting = (id, label, detail, value) =>
    `<label class="item">${item(label, detail, "wrap")}<input type="checkbox" data-setting="${id}" ${value ? "checked" : ""}></label>`;
  const saved = (p) => state.places.find((x) => same(x, p));
  const sorted = () => [...state.places].sort((a, b) => Number(b.favorite) - Number(a.favorite));
  const address = (p) => p.address || coords(p);
  const media = matchMedia("(prefers-color-scheme: dark)");
  const dialog = $("sheet");
  let state,
    engine,
    page = "map",
    modal = "",
    timer,
    draft,
    editId,
    matches = [],
    sequence = 0,
    abort,
    reverse = 0;
  try {
    state = Hub.load();
  } catch {
    $("controls").textContent = "Couldn’t open your saved places. Allow storage, then reopen the app.";
    return;
  }

  function toast(message) {
    if (dialog.open && $("notice")) {
      $("notice").textContent = message;
      $("notice").scrollIntoView({ block: "nearest" });
      return;
    }
    clearTimeout(timer);
    $("toast").textContent = message;
    $("toast").classList.add("show");
    timer = setTimeout(() => $("toast").classList.remove("show"), 4200);
  }
  function change(fn) {
    try {
      state = Hub.transaction(state, fn);
    } catch (e) {
      toast(e.name === "QuotaExceededError" ? "Storage is full. Free up space and try again." : e.message);
      return false;
    }
    render();
    return true;
  }
  function close() {
    abort?.abort();
    sequence++;
    modal = "";
    dialog.close();
  }
  function sheet(type, title, html, back = "close") {
    abort?.abort();
    sequence++;
    modal = type;
    $("content").innerHTML =
      `<div class="head"><h2 id="sheetTitle">${esc(title)}</h2>${round(back, "close", "Close")}</div>${html}<p class="notice" id="notice" role="status"></p>`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function navigate(name) {
    close();
    page = name;
    $("panel").scrollTop = 0;
    $("mapPage").hidden = page !== "map";
    $("panel").hidden = page === "map";
    for (const b of document.querySelectorAll("nav button")) {
      if (b.dataset.action === name) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
    render();
    requestAnimationFrame(() => HubMap.resize());
  }
  function layers() {
    const theme = state.theme === "auto" ? (media.matches ? "dark" : "light") : state.theme;
    document.documentElement.dataset.theme = theme;
    document.querySelector("meta[name=theme-color]").content = theme === "dark" ? "#19202d" : "#fff";
    HubMap.layers(theme, state.privateMode);
  }
  function center(zoom) {
    HubMap.center(state.target, zoom);
  }
  function initMap() {
    layers();
    const drop = (lat, lng) => {
      const p = place({ lat, lon: lng });
      select(p, false);
      const ticket = ++reverse;
      if (state.privateMode || !navigator.onLine) return;
      setTimeout(async () => {
        if (ticket !== reverse || state.privateMode || !same(p, state.target)) return;
        try {
          const data = await lookup("", p);
          if (ticket === reverse && !state.privateMode && data[0] && same(p, state.target) && !saved(p))
            change((s) => {
              s.target = { ...p, name: data[0].name, address: data[0].address };
            });
        } catch {
          /* The pin is usable without a street name. */
        }
      }, 850);
    };
    HubMap.init(state.target, drop);
    media.addEventListener("change", layers);
    window.addEventListener("online", layers);
  }
  function select(p, fly = true) {
    reverse++;
    if (
      !change((s) => {
        s.target = saved(p) || p;
      })
    ) {
      HubMap.set(state.target);
      return;
    }
    if (page !== "map" || dialog.open) navigate("map");
    if (fly) requestAnimationFrame(() => center(15));
  }
  let lastLookup = 0;
  async function lookup(query, pin, signal) {
    if (state.privateMode || !navigator.onLine)
      throw new Error("Address search needs internet. Choose a saved place or enter coordinates.");
    if (native) return (await invoke("search", pin ? { pin } : { query })).filter(point).map(place);
    // The public geocoder accepts explicit searches only, no keystroke traffic.
    while (Date.now() - lastLookup < 1050) await new Promise((r) => setTimeout(r, 200));
    if (signal?.aborted || state.privateMode) return [];
    lastLookup = Date.now();
    const params = new URLSearchParams({
      format: "jsonv2",
      addressdetails: "1",
      ...(pin ? { lat: pin.lat, lon: pin.lon } : { q: query, limit: "6" }),
    });
    const response = await fetch(
      "https://nominatim.openstreetmap.org/" + (pin ? "reverse" : "search") + "?" + params,
      { signal: signal || AbortSignal.timeout(8500) },
    );
    if (!response.ok) throw new Error("Search is unavailable. Enter coordinates or try again later.");
    const data = await response.json();
    return (pin ? [data] : data)
      .map((x) => {
        const a = x.address || {},
          street = [a.house_number, a.road].filter(Boolean).join(" ");
        const name = (a.house_number && street) || x.name || street || x.display_name?.split(",")[0];
        const tail = [
          street !== name ? street : "",
          a.city || a.town || a.village || a.county,
          a.state,
          a.postcode,
          a.country,
        ];
        return {
          name,
          address: [...new Set(tail.filter((v) => v && v !== name))].join(", ") || x.display_name,
          lat: Number(x.lat),
          lon: Number(x.lon),
        };
      })
      .filter(point)
      .map(place);
  }

  const row = (p, action = "choose", id = p.id) =>
    `<button class="item result" data-action="${action}" data-id="${esc(id)}">${badge(p.icon)}${item(p.name, address(p))}</button>`;
  function drawMatches(data, empty = "No matches. Try a street and city.") {
    matches = data;
    $("matches").innerHTML = data.length
      ? data.map((p, i) => row(p, "result", i)).join("")
      : `<p class="empty">${esc(empty)}</p>`;
  }
  function search(forEdit = false) {
    sheet(
      forEdit ? "findAddress" : "search",
      forEdit ? "Find an address" : "Find a place",
      `
      <form id="searchForm" class="field">${icon("search")}<input type="search" id="query" placeholder="Address, place or coordinates" aria-label="Search" enterkeyhint="search" autocomplete="off" autofocus>
      <button class="text" type="submit">Go</button></form>
      <div class="bar"><h3 id="resultLabel">Saved & recent</h3></div>
      <div class="group" id="matches" aria-live="polite"></div>
      <p class="hint">You can also paste a map link or a pair of coordinates.${native ? "" : " Address results © OpenStreetMap contributors."}</p>`,
      forEdit ? "backEdit" : "close",
    );
    function localResults() {
      sequence++;
      abort?.abort();
      const q = $("query").value.trim().toLowerCase();
      $("resultLabel").textContent = q ? "On this device" : "Saved & recent";
      const all = [...sorted(), ...state.recent.filter((p) => !saved(p))];
      drawMatches(
        all.filter((p) => (p.name + " " + p.address).toLowerCase().includes(q)).slice(0, 8),
        q ? "Tap Go to search for this address." : "Search for a city, an address or a landmark.",
      );
    }
    localResults();
    $("query").focus();
    $("query").oninput = localResults;
    $("searchForm").onsubmit = async (e) => {
      e.preventDefault();
      const q = $("query").value.trim();
      if (!q) return;
      abort?.abort();
      abort = new AbortController();
      const current = ++sequence;
      const timeout = setTimeout(() => {
        if (current === sequence) {
          sequence++;
          abort.abort();
          drawMatches([], "Search timed out. Try again.");
        }
      }, 12000);
      try {
        const p = Hub.coordinates(q);
        if (p) {
          pick(p);
          return;
        }
        $("resultLabel").textContent = "Results";
        drawMatches([], "Searching…");
        const results = await lookup(q, null, abort.signal);
        if (sequence === current) drawMatches(results);
      } catch (e) {
        if (sequence === current)
          drawMatches(
            [],
            e.name === "TypeError" ? "Couldn’t reach address search. Try coordinates." : e.message,
          );
      } finally {
        clearTimeout(timeout);
      }
    };
  }
  function pick(p) {
    if (modal === "findAddress") {
      const suggested = draft.name || p.name;
      draft = {
        ...draft,
        lat: p.lat,
        lon: p.lon,
        name: suggested,
        address: p.name === "Dropped pin" ? address(p) : [p.name, p.address].filter(Boolean).join(", "),
      };
      editor();
    } else select(p);
  }
  function startEdit(p) {
    reverse++;
    editId = p && saved(p)?.id;
    draft = p ? { ...p } : { name: "", address: "", icon: "pin", favorite: true };
    if (p && !editId && p.name !== "Dropped pin")
      draft.address = [p.name, p.address].filter(Boolean).join(", ");
    if (p && !editId) draft.favorite = true;
    editor();
  }
  function editor() {
    const selected = point(draft);
    sheet(
      "edit",
      editId ? "Edit place" : "New place",
      `<form id="editor">
      <div class="group"><button type="button" class="item result" data-action="findAddress">${badge("search")}
        ${item(selected ? draft.address || coords(draft) : "Search for an address", selected ? "Change address" : "Or paste coordinates")}${icon("arrow")}</button></div>
      ${selected ? "" : text("usePin", "Use the pin on the map")}
      <label class="caption" for="nickname">Name</label>
      <div class="field"><input id="nickname" value="${esc(draft.name)}" placeholder="Home, work, a favorite spot…" maxlength="80" autocomplete="off"></div>
      <div class="choices spaced">${Hub.icons.map((i) => `<button type="button" data-action="glyph" aria-label="${i}" data-id="${i}" class="${draft.icon === i ? "picked" : ""}">${icon(i)}</button>`).join("")}</div>
      <div class="group">${setting("favorite", "Pin to map shortcuts", "Show first in Places", draft.favorite)}</div>
      <button type="submit" class="primary">${editId ? "Save changes" : "Save place"}</button>
      ${editId ? '<button type="button" class="text danger spaced" data-action="delete">Delete place</button>' : ""}</form>`,
    );
    $("nickname").oninput = (e) => {
      draft.name = e.target.value;
      const hint = /^(home|house)$/i.test(draft.name.trim())
        ? "home"
        : /^(work|office)$/i.test(draft.name.trim())
          ? "work"
          : null;
      if (hint) glyph(hint);
    };
    $("editor").onsubmit = (e) => {
      e.preventDefault();
      if (!point(draft)) return search(true);
      if (!draft.name.trim()) {
        $("nickname").focus();
        toast("Give this place a name.");
        return;
      }
      let p;
      if (
        change((s) => {
          p = Hub.savePlace(s, draft, editId);
        })
      ) {
        close();
        if (page === "map") select(p);
        toast("Place saved");
      }
    };
  }
  function glyph(id) {
    draft.icon = id;
    document
      .querySelectorAll(".choices button")
      .forEach((b) => b.classList.toggle("picked", b.dataset.id === id));
  }

  function status(d) {
    const m = d.desired,
      ack = d.ack;
    const local = d === state.local || d === state.follower;
    if (local && !native) return ["Install the iPhone app", ""];
    if (local && engine.runtime.busy) return ["Connecting…", ""];
    if (local && !engine.runtime.paired) return ["Set up this device", ""];
    if (!m) {
      if (d === state.follower) return [state.privateMode ? "Paused" : "Waiting for a location", ""];
      if (local) return [engine.runtime.prepared ? "Ready" : "Check connection", ""];
      return [
        state.privateMode
          ? "Paused"
          : d.kind === "mac"
            ? "Experimental · Mac approval needed"
            : "No changes sent",
        "",
      ];
    }
    if (ack?.state === "error") return [clean(ack.error, 220) || "Couldn’t update. Try again.", "error"];
    if (ack?.state === "preview") return ["Test only · Location unchanged", ""];
    if (!local && engine.runtime.errors.has(d.id) && !ack) return ["Will retry automatically", ""];
    if (ack) {
      const age = Math.floor((Date.now() - ack.at) / 60000);
      const label = ack.state === "real" ? "Real location" : d.label || "Location set";
      if (local && d.checkedToken === m.token && Date.now() - d.checkedAt < 300000)
        return [label + " · Verified", "good"];
      if (age >= 5 && !local)
        return [label + " · Confirmed " + (age > 60 ? Math.floor(age / 60) + "h" : age + "m") + " ago", ""];
      return [label, "good"];
    }
    return [
      local
        ? "Updating…"
        : state.privateMode
          ? "Paused"
          : !d.sentAt
            ? "Waiting to send"
            : m.mode === "real"
              ? "Waiting for reset"
              : "Waiting for device",
      "",
    ];
  }
  function devices() {
    return [...(native ? [state.local] : []), ...state.peers];
  }
  const deviceName = (d) => (d === state.local ? "This device" : d.name);
  function summary() {
    const selected = devices().filter((d) => d.enabled);
    if (state.follower) {
      const [label, tone] = status(state.follower);
      return `<button class="device-summary" data-action="devices">${icon("devices")}Following phone<span class="muted ${tone}">${esc(label)}</span>${icon("arrow")}</button>
        <button class="secondary" data-action="leave">Stop following</button>`;
    }
    const [label, tone] =
      selected.length === 1
        ? status(selected[0])
        : selected.length
          ? [
              selected.filter((d) => d.ack && ["applied", "real"].includes(d.ack.state)).length +
                " confirmed",
              "",
            ]
          : [native ? "Choose devices" : "Set up a device", ""];
    const title =
      selected.length === 1
        ? deviceName(selected[0])
        : selected.length
          ? selected.length + " devices"
          : "Devices";
    const primary = !selected.length
      ? devices().length
        ? "devices"
        : "link"
      : native && state.local.enabled && !engine.runtime.paired
        ? "settings"
        : "move";
    const restore = selected.length && (native || devices().some((d) => d.desired));
    const route =
      selected.length === 1 && selected[0] === state.local && !engine.runtime.prepared && !state.local.ack
        ? "settings"
        : "devices";
    return `<button class="device-summary" data-action="${route}">${icon(selected.length === 1 ? selected[0].kind || "phone" : "devices")}<span class="ellipsis">${esc(title)}</span>
      <span class="muted ${tone}">${esc(label)}</span>${icon("arrow")}</button>
      <div class="split"><button class="primary" data-action="${primary}" ${engine.runtime.busy ? "disabled" : ""}>${icon(primary === "move" ? "go" : "plus")}
        ${primary === "link" ? "Link a device" : primary === "devices" ? "Choose devices" : primary === "settings" ? "Set up this device" : "Set location"}</button>
        ${restore ? round("restore", "undo", "Restore real location") : ""}</div>`;
  }
  function placesPanel() {
    return `<div class="head"><h1>Places</h1>${round("add", "plus", "Add a place")}</div>
      <button class="field muted" data-action="add">${icon("search")}Save an address</button>
      <div class="bar"><h3>Saved places</h3><small>${state.places.length}</small></div>
      <div class="group">${
        sorted()
          .map((p) => `<div class="row">${row(p)}${round("edit", "more", "Edit " + p.name, p.id)}</div>`)
          .join("") || '<p class="empty">Save places here to use them offline.</p>'
      }</div>
      ${
        state.history && state.recent.length
          ? `<div class="bar"><h3>Recent</h3>${text("clear", "Clear")}</div>
        <div class="group">${state.recent.map((p, i) => row({ ...p, icon: "clock" }, "recent", i)).join("")}</div>`
          : ""
      }
      <p class="hint">Tap a place to see it on the map. Pin your favorites for quick access.</p>`;
  }
  function verifyButton(d) {
    if (!native || !d.desired || !["real", "applied"].includes(d.ack?.state)) return "";
    return '<button class="secondary spaced" data-action="verify">Verify this location</button><p class="hint spaced">Checks what this device reports. The reading stays here.</p>';
  }
  function devicePanel() {
    const list = devices();
    const f = state.follower;
    const busy = engine.runtime.busy;
    const top = `<div class="head"><h1>Devices</h1>${round("settings", "settings", "Settings")}</div>`;
    if (f)
      return (
        top +
        `<div class="group"><div class="item">${badge("phone")}${item("Following another phone", status(f)[0], "wrap")}</div></div>
      <p>Keep Hub open to receive changes. After locking this device, reopen Hub to check for updates.</p>
      ${f.ack?.state === "error" ? text("retry", "Try again") : verifyButton(f)}
      <button class="secondary spaced" data-action="leave" ${busy ? "disabled" : ""}>Stop following & restore</button>`
      );
    return (
      top +
      `<div class="bar"><h3>Move together</h3>${list.length > 1 ? text("all", list.every((d) => d.enabled) ? "Clear all" : "Select all") : ""}</div>
      <div class="group">${
        list
          .map((d) => {
            const [label, tone] = status(d);
            return `<div class="row"><label class="item">${badge(d.kind || "phone")}${item(deviceName(d), label, tone + " wrap")}
          <input type="checkbox" aria-label="Include ${esc(deviceName(d))}" data-device="${d.id || "local"}" ${d.enabled ? "checked" : ""}></label>
          ${round(d === state.local ? "settings" : "peer", "more", "Manage " + deviceName(d), d.id)}</div>`;
          })
          .join("") ||
        '<p class="empty">Use the installed app to change this phone’s location. You can control a linked device from this page.</p>'
      }</div>
      ${
        list.length
          ? `<p class="hint">Setting a new location restores any device you leave out. Restore affects only selected devices.</p>
        <button class="secondary spaced" data-action="restore" ${busy || !list.some((d) => d.enabled) ? "disabled" : ""}>${icon("undo")}Restore real location</button>`
          : ""
      }
      ${verifyButton(state.local)}
      ${native && state.peers.length ? `<button class="secondary spaced" data-action="only" ${busy ? "disabled" : ""}>Set only this device</button><p class="hint spaced">Use the map pin here without changing any other device.</p>` : ""}
      <button class="primary spaced" data-action="link">${icon("plus")}Link a device</button>
      ${native && !state.peers.length ? '<button class="secondary spaced" data-action="follow">Follow another phone</button>' : ""}
      <div class="bar"><h3>Other devices</h3></div><p>Apple Watch and AirPods can report their own locations. Hub can’t move them. Mac support is experimental.</p>`
    );
  }
  function render() {
    if (!engine) return;
    const p = state.target,
      favorite = saved(p);
    $("title").textContent = p.name;
    $("detail").textContent = address(p);
    $("detail").title = "Copy " + coords(p);
    $("detail").setAttribute("aria-label", address(p) + ". Copy coordinates");
    $("save").innerHTML = icon(favorite ? "saved" : "bookmark");
    $("save").setAttribute("aria-label", favorite ? "Edit saved place" : "Save place");
    $("shortcuts").innerHTML =
      sorted()
        .filter((x) => x.favorite)
        .map(
          (x) =>
            `<button class="chip ${same(x, p) ? "current" : ""}" data-action="choose" data-id="${x.id}">${icon(x.icon)}<span class="ellipsis">${esc(x.name)}</span></button>`,
        )
        .join("") +
      '<button class="chip" data-action="add">' +
      icon("plus") +
      "Add place</button>";
    $("controls").innerHTML = summary();
    $("wide").innerHTML =
      '<div class="bar"><h3>Saved places</h3>' +
      text("places", "See all") +
      '</div><div class="group">' +
      (sorted()
        .slice(0, 5)
        .map((p) => row(p))
        .join("") || '<p class="empty">Save an address to use it offline.</p>') +
      "</div>";
    HubMap.set(p);
    if (page === "places") $("panel").innerHTML = placesPanel();
    if (page === "devices") $("panel").innerHTML = devicePanel();
  }
  function settings() {
    const r = engine.runtime;
    sheet(
      "settings",
      "Settings",
      `
      <div class="bar"><h3>This device</h3></div>
      ${
        native
          ? `<div class="group"><div class="item">${badge("phone")}${item(r.prepared ? "Connection checked" : r.paired ? "Paired" : "Pairing needed", r.integrated ? "Built-in local connection" : "Connect your local VPN first", "wrap")}</div></div>
      <p>${r.paired ? "Unlock this device and tap Check connection. Allow the local connection if asked. Initial setup may need internet." : "Connect this device to your Mac once and run the Hub installer. Keep it unlocked and approve pairing."}</p>
      <button class="secondary spaced" data-action="prepare" ${r.busy ? "disabled" : ""}>Check connection</button>
      <button class="secondary spaced" data-action="realLocal" ${r.busy ? "disabled" : ""}>Restore this device</button>`
          : "<p>Safari can save places and control linked devices. Changing this phone’s location requires the installed iPhone app.</p>"
      }
      <div class="bar"><h3>Appearance</h3></div>
      <div class="segment">${["auto", "light", "dark"].map((v, i) => `<button data-action="theme" data-id="${v}" aria-pressed="${state.theme === v}">${["Automatic", "Light", "Dark"][i]}</button>`).join("")}</div>
      <div class="bar"><h3>Privacy</h3></div>
      <div class="group">
      ${setting("privateMode", "Work offline", "Pause device syncing, online maps and address search. Saved places and coordinates still work.", state.privateMode)}
      ${setting("history", "Remember recent places", "Keep the last ten locations on this device. Turning this off clears them.", state.history)}</div>
      <div class="bar"><h3>Places</h3></div>
      <div class="group">
        <button class="item" data-action="add">${badge("plus")}${item("Add a place", "Save an address or the current pin")}${icon("arrow")}</button>
        <button class="item" data-action="backup">${item("Copy saved places", "Transfer to another device")}${icon("copy")}</button>
        <button class="item" data-action="import">${item("Import places", "Paste a copy from another device")}${icon("arrow")}</button>
      </div><p class="hint">Location changes affect other apps on your device. Check Maps to verify. Find My may show a different or older location.</p>`,
    );
  }
  async function copy(value, message) {
    try {
      if (native) await invoke("copy", { text: value });
      else await navigator.clipboard.writeText(value);
      toast(message);
    } catch {
      toast("Couldn’t copy. Allow clipboard access in Settings.");
    }
  }
  let code = "",
    kind = "tablet";
  function link() {
    code = Hub.code();
    kind = "tablet";
    sheet(
      "link",
      "Link a device",
      `<p>Give the other device its own code. Anyone with this code can send it location changes. Keep it private.</p>
      <div class="segment spaced">${["tablet", "phone", "mac"].map((v, i) => `<button data-action="kind" data-id="${v}" aria-pressed="${!i}">${["iPad", "iPhone", "Mac"][i]}</button>`).join("")}</div>
      <label class="caption" for="deviceName">Device name</label><div class="field"><input id="deviceName" maxlength="40" value="iPad"></div>
      <p id="linkHelp" class="spaced">On the other device, open Hub → Devices → Follow another phone and paste this code.</p>
      <div class="field spaced"><input id="key" aria-label="Private code" value="${code}" readonly>${round("copyKey", "copy", "Copy private code")}</div>
      <button class="primary spaced" data-action="create">Add device</button>`,
    );
  }
  function peer(id) {
    const d = state.peers.find((x) => x.id === id);
    sheet(
      "peer",
      d.name,
      `<p>${esc(status(d)[0])}</p>
      <label class="caption" for="deviceName">Device name</label><div class="field"><input id="deviceName" maxlength="40" value="${esc(d.name)}"></div>
      <button class="primary spaced" data-action="rename" data-id="${id}">Save name</button>
      <button class="secondary spaced" data-action="copyPeer" data-id="${id}">Copy private code</button>
      <button class="secondary spaced danger" data-action="remove" data-id="${id}">Remove device</button>`,
    );
  }
  function command(mode, only = false) {
    if (engine.runtime.busy) return;
    let rev;
    if (
      !change((s) => {
        rev = Hub.commit(s, mode, native, only);
      })
    )
      return;
    close();
    if (native && state.local.desired?.revision === rev) void engine.apply();
    else
      toast(
        state.privateMode || !navigator.onLine
          ? "Saved. Will send when back online."
          : "Waiting for devices to confirm",
      );
    engine.tick(true);
  }
  const actions = {
    map: () => navigate("map"),
    places: () => navigate("places"),
    devices: () => navigate("devices"),
    settings,
    search: () => search(),
    close,
    save: () => startEdit(saved(state.target) || state.target),
    add: () => startEdit(null),
    edit: (id) => startEdit(state.places.find((p) => p.id === id)),
    backEdit: editor,
    findAddress: () => search(true),
    glyph,
    usePin: () => pickPin(),
    result: (id) => pick(matches[id]),
    recent: (id) => select(state.recent[id]),
    choose: (id) => select(state.places.find((x) => x.id === id)),
    copy: () => copy(coords(state.target), "Coordinates copied"),
    plus: () => HubMap.zoomIn(),
    minus: () => HubMap.zoomOut(),
    center: () => center(),
    delete: () =>
      sheet(
        "delete",
        "Delete this place?",
        `<p>${esc(draft.name)} will be removed from saved places. This won’t change any device’s location.</p><button class="secondary danger spaced" data-action="confirmDelete">Delete place</button>`,
        "backEdit",
      ),
    confirmDelete: () => {
      if (
        change((s) => {
          s.places = s.places.filter((x) => x.id !== editId);
        })
      ) {
        close();
        toast("Place deleted");
      }
    },
    clear: () =>
      change((s) => {
        s.recent = [];
      }),
    theme: (id) => {
      if (
        change((s) => {
          s.theme = id;
        })
      ) {
        layers();
        settings();
      }
    },
    move: () => command("location"),
    only: () => command("location", true),
    restore: () => command("real"),
    realLocal: () => (state.follower ? actions.leave() : command("real", true)),
    verify: async () => {
      const intent = (state.follower || state.local).desired;
      const button = $("panel").querySelector('[data-action="verify"]');
      button.textContent = "Checking location…";
      button.disabled = true;
      try {
        const status = await invoke(
          "verify",
          intent.mode === "real" ? {} : { lat: intent.lat, lon: intent.lon },
        );
        if ((state.follower || state.local).desired?.token !== intent.token) return;
        change((s) => {
          const d = s.follower || s.local;
          d.checkedToken = status === "verified" ? intent.token : null;
          d.checkedAt = Date.now();
        });
        toast(
          status === "verified"
            ? "Location verified on this device"
            : status === "denied"
              ? "Allow location access in iOS Settings to verify."
              : "Couldn’t verify yet. Check Maps or try again.",
        );
      } finally {
        render();
      }
    },
    prepare: async () => {
      const b = dialog.querySelector('[data-action="prepare"]');
      b.disabled = true;
      b.textContent = "Checking connection…";
      await engine.setup("prepare");
      if (modal === "settings" && engine.runtime.prepared) settings();
      else {
        b.disabled = false;
        b.textContent = "Check connection";
      }
    },
    all: () =>
      change((s) => {
        const list = [...(native ? [s.local] : []), ...s.peers],
          enable = !list.every((d) => d.enabled);
        list.forEach((d) => {
          d.enabled = enable;
        });
      }),
    link,
    peer,
    kind: (id) => {
      kind = id;
      for (const b of dialog.querySelectorAll(".segment button"))
        b.setAttribute("aria-pressed", b.dataset.id === id);
      $("deviceName").value = { phone: "iPhone", tablet: "iPad", mac: "MacBook" }[id];
      $("linkHelp").textContent =
        id === "mac"
          ? "Enter this code in the Mac helper. macOS may ask for approval."
          : "On the other device, open Hub → Devices → Follow another phone and paste this code.";
    },
    copyKey: () => copy(code, "Private code copied"),
    copyPeer: (id) => copy(state.peers.find((d) => d.id === id).secret, "Private code copied"),
    create: async () => {
      const name = $("deviceName").value.trim();
      if (!name) return toast("Choose a name for this device.");
      const secret = code;
      await Hub.channel(secret);
      if (modal !== "link" || secret !== code) return;
      if (change((s) => s.peers.push({ id: Hub.uuid(), secret, name, kind, enabled: true }))) {
        close();
        engine.tick(true);
        toast("Added. Waiting for the first change.");
      }
    },
    rename: (id) => {
      const name = $("deviceName").value.trim();
      if (
        name &&
        change((s) => {
          s.peers.find((d) => d.id === id).name = name;
        })
      )
        close();
    },
    remove: (id) => {
      const d = state.peers.find((x) => x.id === id);
      if (d.desired && d.ack?.state !== "real" && d.ack?.state !== "preview") {
        sheet(
          "disconnect",
          "Location not restored",
          `<p>Removing this device stops updates. Its last location may stay in use. Restore it first, or stop following on that device.</p>
          <button class="primary spaced" data-action="close">Keep device</button>
          <button class="secondary danger spaced" data-action="forget" data-id="${id}">Remove anyway</button>`,
        );
        return;
      }
      actions.forget(id);
    },
    forget: (id) => {
      if (
        change((s) => {
          s.peers = s.peers.filter((x) => x.id !== id);
        })
      ) {
        close();
        engine.tick();
      }
    },
    follow: () =>
      sheet(
        "follow",
        "Follow another phone",
        `<p>Only use a code from your own phone. It will be able to set or restore this device’s location while Hub is open.</p>
      <div class="field spaced"><input id="pairCode" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="Paste private code" aria-label="Private code"></div>
      <button class="primary spaced" data-action="join">Allow location changes</button>`,
      ),
    join: async () => {
      if (!native || state.peers.length || state.follower) return;
      if (state.local.desired?.mode === "location")
        return toast("Restore this device before following another phone.");
      const secret = $("pairCode").value.trim();
      await Hub.channel(secret);
      if (modal !== "follow") return;
      if (
        change((s) => {
          s.follower = { secret, id: Hub.uuid() };
          s.privateMode = false;
        })
      ) {
        close();
        layers();
        engine.tick(true);
      }
    },
    retry: () => {
      if (
        state.follower &&
        change((s) => {
          s.follower.ack = null;
        })
      )
        void engine.apply();
    },
    leave: async () => {
      close();
      await engine.leave();
    },
    backup: () => copy(JSON.stringify({ places: state.places }), "Saved places copied"),
    import: () =>
      sheet(
        "import",
        "Import places",
        `<p>Existing names and locations will be skipped.</p><div class="field spaced"><textarea id="paste" rows="5" aria-label="Places" placeholder="Paste saved places"></textarea></div><button class="primary" data-action="read">Import</button>`,
      ),
    read: () => {
      let places;
      try {
        places = JSON.parse($("paste").value).places.map(place);
      } catch {
        return toast("Paste a saved places copy from Hub.");
      }
      let count = 0;
      if (
        change((s) => {
          for (const p of places)
            if (!s.places.some((x) => same(x, p) || x.name.toLowerCase() === p.name.toLowerCase())) {
              s.places.push(p);
              count++;
            }
        })
      ) {
        navigate("places");
        toast(count + " added");
      }
    },
  };
  function pickPin() {
    const p = state.target;
    draft = { ...draft, lat: p.lat, lon: p.lon, address: address(p), name: draft.name || p.name };
    editor();
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-action]");
    if (!b) return;
    try {
      await actions[b.dataset.action]?.(b.dataset.id);
    } catch (err) {
      toast(err.message);
    }
  });
  document.addEventListener("change", (e) => {
    const { setting: id, device } = e.target.dataset;
    const checked = e.target.checked;
    if (id === "favorite") {
      draft.favorite = checked;
      return;
    }
    if (id) {
      if (
        !change((s) => {
          s[id] = checked;
          if (id === "history" && !checked) s.recent = [];
        })
      )
        e.target.checked = !checked;
      if (id === "privateMode") {
        reverse++;
        layers();
        engine.tick(true);
      }
    } else if (device)
      change((s) => {
        (device === "local" ? s.local : s.peers.find((d) => d.id === device)).enabled = checked;
      });
  });
  window.addEventListener("storage", (e) => {
    if (e.key === Hub.key && e.newValue) {
      state = Hub.load();
      render();
      engine.tick();
    }
  });
  engine = sync(() => state, change, toast, render);
  initMap();
  render();
  if (!localStorage.getItem(Hub.key)) change(() => {});
  void engine.start();
  if (!native && "serviceWorker" in navigator)
    navigator.serviceWorker.register("./sw.js").catch(() => toast("Open online once to enable offline use."));
})();
