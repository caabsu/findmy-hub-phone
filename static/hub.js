"use strict";
(() => {
  const key = "fmh.hub.4";
  const uuid = () => crypto.randomUUID();
  const point = (p) =>
    !!p &&
    Number.isFinite(p.lat) &&
    Math.abs(p.lat) <= 90 &&
    Number.isFinite(p.lon) &&
    Math.abs(p.lon) <= 180;
  const coords = (p) => [p.lat, p.lon].map((n) => n.toFixed(6)).join(", ");
  const clean = (s, max = 80) => (typeof s === "string" ? s.trim().slice(0, max) : "");
  const icons = ["pin", "home", "work", "heart", "coffee", "plane", "star", "park", "skyline", "palace"];
  function place(raw) {
    if (!point(raw)) throw new Error("Check the latitude and longitude.");
    const name = clean(raw.name) || "Dropped pin";
    return {
      id: uuid(),
      name,
      address: clean(raw.address, 320),
      lat: raw.lat,
      lon: raw.lon,
      icon: icons.includes(raw.icon) ? raw.icon : "pin",
      favorite: !!raw.favorite,
    };
  }
  function coordinates(query) {
    let text = query.trim();
    if (/^https?:/i.test(text)) {
      const url = new URL(text);
      text =
        ["ll", "coordinate", "q", "query", "destination"]
          .map((k) => url.searchParams.get(k))
          .find((v) => v && /^[-+\d.,\s]+$/.test(v)) ||
        url.pathname.match(/@([\d.+-]+,[\d.+-]+)/)?.[1] ||
        "";
      if (!text) throw new Error("Paste a full map link with coordinates, or type the address.");
    }
    const m = text.match(/^([+-]?(?:\d*\.)?\d+)(?:\s*,\s*|\s+)([+-]?(?:\d*\.)?\d+)$/);
    if (!m) return null;
    return place({ lat: +m[1], lon: +m[2] });
  }
  function defaults() {
    const old = JSON.parse(localStorage.getItem("fmh.phone.authority.v3") || "null");
    const initial = [
      {
        name: "New York",
        address: "Times Square, Manhattan, NY",
        lat: 40.758,
        lon: -73.9855,
        icon: "skyline",
        favorite: true,
      },
      {
        name: "Seoul",
        address: "Gyeongbokgung, Jongno-gu, Seoul",
        lat: 37.579754,
        lon: 126.976682,
        icon: "palace",
        favorite: true,
      },
    ];
    const places = (Array.isArray(old?.presets) ? old.presets : initial).filter(point).map((p) => {
      const [name, address] = p.name.split(" · ");
      return place({
        ...p,
        name,
        address: p.address || address,
        favorite: p.favorite ?? true,
        icon: name === "Home" ? "home" : p.icon,
      });
    });
    const active = Object.values(old?.desired?.assignments || {}).find(
      (p) => p?.mode === "location" && point(p),
    );
    return {
      version: 4,
      seq: 0,
      places,
      recent: [],
      target: active ? place({ ...active, name: active.place }) : places[0] || place(initial[0]),
      peers: [],
      local: { enabled: true },
      follower: null,
      theme: localStorage.getItem("fmh.theme") || "dark",
      history: true,
      privateMode: false,
      updated: 0,
    };
  }
  function load() {
    const raw = localStorage.getItem(key);
    const s = raw ? JSON.parse(raw) : defaults();
    if (s.version !== 4 || !point(s.target) || !Array.isArray(s.places) || !Array.isArray(s.peers))
      throw new Error("Couldn’t read the places saved on this device.");
    // Upgrade the old automatic default once. Subsequent choices, including
    // "Automatic", must survive cold launches.
    if (!s.darkDefault) {
      if (s.theme !== "light") s.theme = "dark";
      s.darkDefault = true;
    }
    // Only update the original example artwork. Keep custom choices and IDs.
    if (!s.illustrations) {
      for (const p of s.places) {
        if (p.icon === "star" && p.name === "New York" && same(p, { lat: 40.758, lon: -73.9855 }))
          p.icon = "skyline";
        if (p.icon === "plane" && p.name === "Seoul" && same(p, { lat: 37.579754, lon: 126.976682 }))
          p.icon = "palace";
      }
      s.illustrations = true;
    }
    return s;
  }
  function transaction(current, edit) {
    // A second tab must not overwrite a newer restore with an older snapshot.
    const raw = localStorage.getItem(key);
    if (raw && JSON.parse(raw).updated !== current.updated)
      throw new Error("Another window made a change. Reopen Hub.");
    const next = structuredClone(current);
    edit(next);
    next.updated = current.updated + 1;
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  }
  function same(a, b) {
    return point(a) && point(b) && Math.abs(a.lat - b.lat) < 0.00001 && Math.abs(a.lon - b.lon) < 0.00001;
  }
  function savePlace(s, input, id) {
    const p = place(input);
    if (!clean(input.name)) throw new Error("Give this place a name.");
    const dup = s.places.find(
      (x) => x.id !== id && (same(x, p) || x.name.toLowerCase() === p.name.toLowerCase()),
    );
    if (dup) throw new Error("Already saved as “" + dup.name + "”. Edit that place or choose another.");
    if (id) {
      const i = s.places.findIndex((x) => x.id === id);
      if (i < 0) throw new Error("This place was removed.");
      p.id = id;
      s.places[i] = p;
    } else s.places.push(p);
    if (s.target.id === id || same(s.target, p)) s.target = p;
    return p;
  }
  function assign(d, revision, point, label) {
    d.desired = {
      v: 4,
      type: "set",
      revision,
      token: uuid(),
      mode: point ? "location" : "real",
      ...(point ? { lat: point.lat, lon: point.lon } : {}),
    };
    d.label = point ? label : "";
    d.ack = null;
    d.sentAt = 0;
  }

  // A map preview is never a command. Only copy a choice applied to this
  // phone, and never share a place the user marked "only this device".
  function setFollowing(s, peer, enabled) {
    if (s.follower || !s.peers.includes(peer)) throw new Error("Choose a linked device.");
    if (peer.enabled === enabled) return;
    peer.enabled = enabled;
    if (!enabled) {
      if (peer.desired?.mode === "location") assign(peer, ++s.seq, null);
      return;
    }
    const local = s.local;
    if (
      local?.enabled &&
      !local.onlyLocal &&
      local.desired?.mode === "location" &&
      local.ack?.state === "applied" &&
      local.ack.token === local.desired.token
    )
      assign(peer, ++s.seq, local.desired, local.label);
  }

  function addPeer(s, { name, kind, secret }) {
    if (
      s.follower ||
      !["mac", "tablet", "phone"].includes(kind) ||
      !clean(name) ||
      !/^hub4\.[A-Za-z0-9_-]{43}$/.test(secret)
    )
      throw new Error("Check the device name and code.");
    if (s.peers.some((d) => d.secret === secret)) return false;
    const d = { id: uuid(), secret, name: clean(name), kind, enabled: false };
    s.peers.push(d);
    setFollowing(s, d, true);
    return true;
  }

  function checkMac(s, d) {
    if (
      !s.peers.includes(d) ||
      d.kind !== "mac" ||
      d.desired?.mode !== "location" ||
      d.ack?.state !== "applied" ||
      d.ack.token !== d.desired.token
    )
      throw new Error("Wait for the Mac to save this place first.");
    d.desired.check = Math.max(d.desired.check || 0, d.ack.checked || 0) + 1;
    d.checkStarted = Date.now();
    d.sentAt = 0;
  }

  function macReading(d, now = Date.now()) {
    if (d.kind !== "mac" || d.ack?.state !== "applied") return null;
    if (d.desired.check > (d.ack.checked || 0)) return now - d.checkStarted < 45000 ? "checking" : "waiting";
    if (!d.desired.check || d.desired.check !== d.ack.checked) return "saved";
    return d.ack.reading === "match" && now - d.ack.at >= 300000 ? "earlier" : d.ack.reading;
  }

  function retryPeer(s, d) {
    if (!s.peers.includes(d) || !d.desired) throw new Error("Choose a device first.");
    assign(d, ++s.seq, d.desired.mode === "location" ? d.desired : null, d.label);
  }

  function commit(s, mode, native, onlyLocal = false) {
    if (s.follower) throw new Error("Stop following before making changes.");
    if (!["location", "real"].includes(mode) || !point(s.target)) throw new Error("Choose a place.");
    const devices = [...(native ? [s.local] : []), ...s.peers];
    if (!devices.some((d) => (onlyLocal ? d === s.local : d.enabled)))
      throw new Error("Choose a device first.");
    const revision = ++s.seq;
    for (const d of devices) {
      const selected = onlyLocal ? d === s.local : d.enabled;
      // A smaller group restores former members. Local-only operations never
      // touch the other devices or their pending commands.
      if (!selected && (onlyLocal || mode === "real" || d.desired?.mode !== "location")) continue;
      const move = selected && mode === "location";
      if (d === s.local) d.onlyLocal = onlyLocal;
      assign(d, revision, move ? s.target : null, s.target.name);
    }
    if (s.history && mode === "location")
      s.recent = [s.target, ...s.recent.filter((x) => !same(x, s.target))].slice(0, 10);
    return revision;
  }
  function validSet(m) {
    return (
      m?.v === 4 &&
      m.type === "set" &&
      Number.isSafeInteger(m.revision) &&
      m.revision > 0 &&
      typeof m.token === "string" &&
      /^[a-f0-9-]{36}$/.test(m.token) &&
      (m.mode === "real" || (m.mode === "location" && point(m)))
    );
  }
  function validAck(d, m) {
    return (
      !!d?.desired &&
      !(d.ack && d.ack.state !== "preview" && m?.state === "preview") &&
      m?.v === 4 &&
      m.type === "ack" &&
      m.token === d.desired.token &&
      m.revision === d.desired.revision &&
      Number.isSafeInteger(m.at) &&
      m.at > (d.ack?.at || 0) &&
      (m.checked === undefined ||
        (d.kind === "mac" &&
          Number.isSafeInteger(m.checked) &&
          m.checked > 0 &&
          m.checked <= d.desired.check &&
          ["match", "different", "unavailable"].includes(m.reading))) &&
      ["error", "preview", d.desired.mode === "location" ? "applied" : "real"].includes(m.state)
    );
  }
  const base64 = (a) =>
    btoa(String.fromCharCode(...a))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
  const bytes = (s) =>
    Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
  const utf = (s) => new TextEncoder().encode(s);
  const code = () => "hub4." + base64(crypto.getRandomValues(new Uint8Array(32)));
  async function channel(secret) {
    if (!/^hub4\.[A-Za-z0-9_-]{43}$/.test(secret) || base64(bytes(secret.slice(5))) !== secret.slice(5))
      throw new Error("Paste the full code from your other device.");
    const key = await crypto.subtle.importKey("raw", bytes(secret.slice(5)), "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
    const topic =
      "hub4-" + base64(new Uint8Array(await crypto.subtle.digest("SHA-256", utf(secret)))).slice(0, 32);
    return {
      topic,
      async seal(msg) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const body = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: utf(topic) },
          key,
          utf(JSON.stringify(msg)),
        );
        return base64([...iv, ...new Uint8Array(body)]);
      },
      async open(payload) {
        if (typeof payload !== "string" || payload.length > 3500) return null;
        try {
          const buf = bytes(payload);
          const plain = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: buf.slice(0, 12), additionalData: utf(topic) },
            key,
            buf.slice(12),
          );
          return JSON.parse(new TextDecoder().decode(plain));
        } catch {
          return null;
        }
      },
    };
  }
  globalThis.Hub = {
    key,
    uuid,
    point,
    coords,
    clean,
    place,
    coordinates,
    icons,
    load,
    transaction,
    same,
    savePlace,
    commit,
    setFollowing,
    addPeer,
    retryPeer,
    checkMac,
    macReading,
    validSet,
    validAck,
    code,
    channel,
  };
})();
