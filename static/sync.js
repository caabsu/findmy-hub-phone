"use strict";
(() => {
  const { validAck, validSet, channel } = Hub;
  const base = window.FMH_CONFIG.relay + "/";
  const transport = window.webkit?.messageHandlers?.hub;
  const invoke = (action, params = {}) => transport.postMessage({ action, ...params });
  const nextTry = (tries) => Date.now() + Math.min(120000, 2000 * 2 ** Math.min(tries, 6));
  function sync(get, change, alert, repaint) {
    const streams = new Map(),
      requests = new Map(),
      keys = new Map(),
      delays = new Map();
    let busy = false,
      activeToken = null,
      refreshLocal = true,
      lastCheck = Date.now();
    let leaving = false;
    const runtime = {
      busy: false,
      prepared: false,
      paired: false,
      integrated: false,
      reachable: new Set(),
      errors: new Set(),
    };
    const keyFor = (secret) => {
      if (!keys.has(secret)) keys.set(secret, channel(secret));
      return keys.get(secret);
    };
    const local = (s) => s.follower || s.local;
    const connected = () => !get().privateMode && navigator.onLine && !document.hidden;
    const device = (s, id) => (s.follower?.id === id ? s.follower : s.peers.find((p) => p.id === id));

    // Local work never depends on a publish, an external address lookup or a map tile.
    async function apply(recheck = false) {
      if (!transport || busy || leaving) return;
      const d = local(get()),
        m = d.desired;
      if (!m || (d.ack && !(recheck && m.mode === "location" && d.ack.state === "applied"))) return;
      busy = runtime.busy = true;
      activeToken = m.token;
      repaint();
      let error;
      try {
        if (m.mode === "real") await invoke("restore");
        else await invoke("move", { lat: m.lat, lon: m.lon });
      } catch (e) {
        error = e.message || "Open Settings to finish setup.";
      }
      try {
        if (local(get()).desired?.token === m.token) {
          const saved = change((s) => {
            const item = local(s);
            item.ack = {
              v: 4,
              type: "ack",
              revision: m.revision,
              token: m.token,
              state: error ? "error" : m.mode === "real" ? "real" : "applied",
              error: error || null,
              at: Math.max(Date.now(), (item.ack?.at || 0) + 1),
            };
            item.sentAt = 0;
          });
          runtime.prepared = !error;
          if (saved && (!recheck || error))
            alert(error || (m.mode === "real" ? "Restored real location" : "Location set on this device"));
        }
      } finally {
        busy = runtime.busy = false;
        repaint();
        if (local(get()).desired?.token !== activeToken) void apply();
        void publishAll();
      }
    }

    async function post(id, secret, msg, reply) {
      if (requests.has(id) || (delays.get(id)?.at || 0) > Date.now()) return;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      requests.set(id, controller);
      try {
        const c = await keyFor(secret);
        const body = await c.seal(msg);
        if (!connected() || device(get(), id)?.secret !== secret) return;
        const res = await fetch(base + c.topic + (reply ? "-ack" : ""), {
          method: "POST",
          body,
          signal: controller.signal,
          credentials: "omit",
          referrerPolicy: "no-referrer",
        });
        if (!res.ok) throw new Error("Delivery failed");
        const item = device(get(), id);
        // A restore can supersede a slow move while its POST is still in flight.
        if (item?.desired?.token === msg.token && (!reply || item.ack?.at === msg.at))
          change((s) => {
            device(s, id).sentAt = Date.now();
          });
        delays.delete(id);
        runtime.errors.delete(id);
      } catch {
        const tries = (delays.get(id)?.tries || 0) + 1;
        delays.set(id, { tries, at: nextTry(tries) });
        runtime.errors.add(id);
      } finally {
        clearTimeout(timer);
        requests.delete(id);
        repaint();
        if (device(get(), id)?.desired?.token !== msg.token) void publishAll();
      }
    }
    function publishAll() {
      if (!connected()) return;
      const s = get();
      for (const d of s.follower ? [s.follower] : s.peers) {
        const msg = s.follower ? d.ack : d.desired;
        if (msg && (!d.sentAt || Date.now() - d.sentAt >= 900000))
          void post(d.id, d.secret, msg, !!s.follower);
      }
    }
    function receive(id, items) {
      const d = device(get(), id);
      if (!connected() || !d || leaving) return;
      if (!get().follower) {
        const ack = items.filter((m) => validAck(d, m)).sort((a, b) => b.at - a.at)[0];
        if (ack)
          change((s) => {
            device(s, id).ack = ack;
          });
        return;
      }
      const m = items.filter(validSet).sort((a, b) => b.revision - a.revision)[0];
      if (m && m.revision > (d.desired?.revision || 0)) {
        refreshLocal = false;
        if (change((s) => Object.assign(s.follower, { desired: m, ack: null, sentAt: 0 }))) void apply();
      } else if (refreshLocal) {
        refreshLocal = false;
        void apply(true);
      }
    }

    async function listen(d, follower) {
      const slot = { source: null };
      streams.set(d.id, slot);
      try {
        const c = await keyFor(d.secret);
        if (streams.get(d.id) !== slot) return;
        const path = base + c.topic + (follower ? "" : "-ack");
        // A snapshot fetch brackets the stream opening. Do not walk through a
        // day's retained moves on reconnect, even when a restore is last.
        const source = (slot.source = new EventSource(path + "/sse"));
        let backlog = [],
          fetching = false,
          chain = Promise.resolve();
        const read = async (raw) => {
          try {
            const e = JSON.parse(raw);
            return e.event === "message" ? await c.open(e.message) : null;
          } catch {
            return null;
          }
        };
        source.onopen = async () => {
          if (fetching) return;
          fetching = true;
          try {
            const res = await fetch(path + "/json?poll=1&since=all", {
              cache: "no-store",
              signal: AbortSignal.timeout(12000),
            });
            if (!res.ok) throw new Error();
            const retained = await Promise.all((await res.text()).trim().split("\n").map(read));
            if (streams.get(d.id) === slot) {
              runtime.reachable.add(d.id);
              receive(d.id, [...retained, ...backlog]);
              repaint();
            }
            backlog = [];
          } catch {
            // A new connection gets a fresh snapshot before accepting a live move.
            if (streams.get(d.id) === slot) {
              close(d.id);
              delays.set("rx" + d.id, { at: Date.now() + 15000 });
            }
          } finally {
            fetching = false;
          }
        };
        source.onmessage = (e) => {
          chain = chain
            .then(async () => {
              const msg = await read(e.data);
              if (!msg || streams.get(d.id) !== slot) return;
              if (fetching) backlog.push(msg);
              else receive(d.id, [msg]);
            })
            .catch(() => alert("Couldn’t read this update."));
        };
        source.onerror = () => {
          runtime.reachable.delete(d.id);
          if (source.readyState === EventSource.CLOSED) {
            close(d.id);
            delays.set("rx" + d.id, { at: Date.now() + 15000 });
          }
          repaint();
        };
      } catch {
        close(d.id);
        delays.set("rx" + d.id, { at: Date.now() + 60000 });
        runtime.errors.add(d.id);
        repaint();
      }
    }
    function close(id) {
      streams.get(id)?.source?.close();
      streams.delete(id);
      runtime.reachable.delete(id);
    }
    function tick(expedite = false) {
      const s = get();
      const devices = connected() && !leaving ? (s.follower ? [s.follower] : s.peers) : [];
      for (const id of new Set([...streams.keys(), ...requests.keys()])) {
        if (!devices.some((d) => d.id === id)) {
          close(id);
          requests.get(id)?.abort();
        }
      }
      for (const d of devices) {
        if (expedite) delays.delete(d.id);
        if (!streams.has(d.id) && !(delays.get("rx" + d.id)?.at > Date.now())) void listen(d, !!s.follower);
      }
      if (!document.hidden) {
        if (refreshLocal && !s.follower) {
          refreshLocal = false;
          void apply(true);
        } else if (!s.follower || runtime.reachable.has(s.follower.id)) void apply();
        publishAll();
      }
    }
    async function setup(action) {
      if (busy || leaving || !transport) return;
      busy = runtime.busy = true;
      repaint();
      try {
        const { initial, ...info } = await invoke(action);
        Object.assign(runtime, info);
        if (Array.isArray(initial))
          change((s) => {
            for (const p of initial.filter(Hub.point)) {
              if (!s.places.some((x) => x.name === p.name || Hub.same(x, p))) s.places.unshift(Hub.place(p));
            }
          });
        if (action === "prepare") {
          runtime.prepared = true;
          alert("Ready to change location");
        }
      } catch (e) {
        runtime.prepared = false;
        alert(e.message);
      } finally {
        busy = runtime.busy = false;
        repaint();
      }
    }
    async function leave() {
      if (!get().follower || busy) return;
      leaving = runtime.busy = true;
      const id = get().follower.id;
      close(id);
      requests.get(id)?.abort();
      repaint();
      try {
        await invoke("restore");
        if (
          change((s) => {
            s.follower = null;
            s.local = { enabled: true };
          })
        )
          alert("Restored real location");
      } finally {
        leaving = runtime.busy = false;
        tick(true);
        repaint();
      }
    }
    function wake() {
      if (document.hidden) lastCheck = Date.now();
      else if (Date.now() - lastCheck > 30000) refreshLocal = true;
      tick(true);
      repaint();
    }
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("offline", wake);
    setInterval(() => tick(), 5000);
    return {
      tick,
      apply,
      setup,
      leave,
      runtime,
      start: async () => {
        if (transport) await setup("status");
        tick();
      },
    };
  }
  globalThis.HubSync = { sync, invoke, native: !!transport };
})();
