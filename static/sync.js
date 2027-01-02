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
      opened: Date.now(),
      reachable: new Set(),
      presence: new Map(),
      errors: new Set(),
    };
    const keyFor = (secret) => {
      if (!keys.has(secret)) keys.set(secret, channel(secret));
      return keys.get(secret);
    };
    const local = (s) => s.follower || s.local;
    const connected = () => !get().privateMode && navigator.onLine && !document.hidden;
    const device = (s, id) => (s.follower?.id === id ? s.follower : s.peers.find((p) => p.id === id));

    // Watch only the persisted local command. A preview or a relay outage
    // cannot change it. Never queue timer work behind a slower operation.
    const health = { token: null, due: 0, failures: 0, generation: 0 };
    let reading = false,
      routeCheck = false,
      awake = false;
    const current = () => local(get()).desired;
    // A remote follower must reconcile newer commands before reapplying.
    // Only the controlling iPhone keeps a native background assignment.
    const backgroundEnabled = () => !get().follower && get().background !== false;
    async function updateBackground() {
      if (!transport) return;
      runtime.backgroundStatus = await invoke("background", { enabled: backgroundEnabled() });
    }
    function setAwake() {
      const active = !!(get().stayAwake && current()?.mode === "location" && !document.hidden);
      if (!transport || active === awake) return;
      awake = active;
      void invoke("awake", { active }).catch(() => {
        awake = !active;
      });
    }
    function schedule(m, failed) {
      health.token = m.token;
      health.failures = failed ? health.failures + 1 : 0;
      const delay = failed ? Math.min(30, 2 ** Math.min(5, health.failures)) : 20;
      health.due = Date.now() + delay * 1000;
      runtime.recovering = failed;
    }
    async function checkFix(m, generation) {
      if (reading || document.hidden || !runtime.canCheck) return;
      reading = true;
      try {
        const status = await invoke("sample", { lat: m.lat, lon: m.lon });
        if (generation !== health.generation || current()?.token !== m.token || document.hidden) return;
        runtime.verified = status === "verified" ? { token: m.token, at: Date.now() } : null;
        if (status === "different") {
          runtime.recovering = true;
          runtime.route = false;
          health.due = Date.now();
          void apply();
        }
        repaint();
      } catch {
        // A missing reading alone is inconclusive. The next renewal still runs.
      } finally {
        reading = false;
      }
    }

    // Local work never waits for the Mac, an address lookup or a map tile.
    async function apply(recheck = false) {
      if (!transport || busy || leaving || document.hidden) return;
      const d = local(get()),
        m = d.desired;
      if (!m || !validSet(m)) return;
      const prior = d.ack?.token === m.token ? d.ack : null;
      if (m.mode === "real" && prior?.state === "real") return;
      if (health.token !== m.token) {
        health.failures = 0;
        runtime.verified = null;
        runtime.recovering = false;
      }
      if (prior && !recheck && health.token === m.token && Date.now() < health.due) return;
      const renewal = prior?.state === "applied" && !recheck && !runtime.recovering;
      const generation = ++health.generation;
      busy = true;
      runtime.busy = !prior || recheck;
      activeToken = m.token;
      setAwake();
      if (!renewal) repaint();
      let error;
      try {
        const discovery = !get().privateMode && navigator.onLine;
        const info =
          m.mode === "real"
            ? await invoke("restore", { discovery })
            : await invoke("move", {
                lat: m.lat,
                lon: m.lon,
                renewal,
                discovery,
                background: backgroundEnabled(),
              });
        if (info?.backgroundStatus) runtime.backgroundStatus = info.backgroundStatus;
        if (m.mode === "location" && info?.route === false) throw Error("Local connection interrupted.");
        runtime.route = m.mode === "location";
      } catch (e) {
        error = e.message || "Couldn’t reach this iPhone.";
        runtime.route = false;
        runtime.verified = null;
      }
      try {
        if (current()?.token !== m.token) return;
        schedule(m, !!error);
        runtime.prepared = !error;
        const state = error ? "error" : m.mode === "real" ? "real" : "applied";
        // An ordinary heartbeat creates no disk writes, peer updates or alerts.
        const unchanged = prior?.state === state && prior.error === (error || null);
        const saved =
          unchanged ||
          change((s) => {
            const item = local(s);
            item.ack = {
              v: 4,
              type: "ack",
              revision: m.revision,
              token: m.token,
              state,
              error: error || null,
              at: Math.max(Date.now(), (item.ack?.at || 0) + 1),
            };
            if (error) item.checkedToken = null;
            item.sentAt = 0;
          });
        if (!saved) schedule(m, true);
        if (saved && !prior)
          alert(
            error
              ? error + " Retrying automatically."
              : m.mode === "real"
                ? "Restored real location"
                : "Location set on this device",
          );
        if (!error && m.mode === "location") void checkFix(m, generation);
      } finally {
        busy = runtime.busy = false;
        if (!renewal || error) repaint();
        if (current()?.token !== activeToken) void apply();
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
        if (
          item?.desired?.token === msg.token &&
          (reply ? item.ack?.at === msg.at : item.desired.check === msg.check)
        )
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
        const current = device(get(), id)?.desired;
        if (current?.token !== msg.token || (!reply && current?.check !== msg.check)) void publishAll();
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
    // Relay connectivity alone says nothing about the other device.
    // Only a reply to this session's challenge can light the connection dot.
    async function presence(d, reply = null) {
      if (!connected()) return;
      const id = d.id;
      const slot = streams.get(id);
      if (!slot || !runtime.reachable.has(id)) return;
      const now = Date.now();
      if (!reply) {
        if (now - (slot.pingAt || 0) < 90000) return;
        slot.pingAt = now;
        slot.challenge = Hub.uuid();
        if (!runtime.presence.has(id)) runtime.presence.set(id, { state: "checking", at: now });
      }
      try {
        const c = await keyFor(d.secret);
        const body = await c.seal({
          v: 4,
          type: reply ? "pong" : "ping",
          token: reply || slot.challenge,
          at: now,
        });
        if (!connected() || streams.get(id) !== slot) return;
        await fetch(base + c.topic + (reply ? "-ack" : ""), {
          method: "POST",
          body,
          signal: AbortSignal.timeout(10000),
          credentials: "omit",
          referrerPolicy: "no-referrer",
          headers: { Cache: "no" },
        });
      } catch {
        // Presence is optional. Never block a location change on a probe.
      }
    }

    function pulse() {
      for (const d of get().peers) {
        const p = runtime.presence.get(d.id);
        if (p && p.state !== "off" && Date.now() - p.at > (p.state === "on" ? 112000 : 18000)) {
          runtime.presence.set(d.id, { state: "off", at: Date.now() });
          repaint();
        }
        void presence(d);
      }
    }

    function receive(id, items) {
      const d = device(get(), id);
      if (!connected() || !d || leaving) return;
      const slot = streams.get(id);
      if (!get().follower) {
        if (
          slot?.challenge &&
          items.some((m) => m.v === 4 && m.type === "pong" && m.token === slot.challenge)
        ) {
          slot.challenge = null;
          runtime.presence.set(id, { state: "on", at: Date.now() });
          repaint();
        }
        const ack = items.filter((m) => validAck(d, m)).sort((a, b) => b.at - a.at)[0];
        if (ack)
          change((s) => {
            device(s, id).ack = ack;
          });
        return;
      }
      const ping = items.find(
        (m) =>
          m.v === 4 &&
          m.type === "ping" &&
          typeof m.token === "string" &&
          /^[a-f0-9-]{36}$/.test(m.token) &&
          Math.abs(m.at - Date.now()) < 30000,
      );
      if (ping) void presence(d, ping.token);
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
              if (!follower) void presence(d);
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
          runtime.presence.delete(d.id);
          slot.pingAt = 0;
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
      runtime.presence.delete(id);
    }
    function tick(expedite = false) {
      const s = get();
      setAwake();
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
        if (!busy && refreshLocal && !s.follower) {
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
        const { initial, link, ...info } = await invoke(action);
        Object.assign(runtime, info);
        if (Array.isArray(initial))
          change((s) => {
            for (const p of initial.filter(Hub.point)) {
              if (!s.places.some((x) => x.name === p.name || Hub.same(x, p))) s.places.unshift(Hub.place(p));
            }
          });
        if (link?.kind === "mac" && typeof link.id === "string") {
          await channel(link.secret);
          let added = false;
          const ok = change((s) => {
            added = Hub.addPeer(s, link);
            if (added) s.privateMode = false;
          });
          if (ok) {
            await invoke("linkSaved", { id: link.id });
            if (added) alert("Mac linked. It will follow the places you set.");
          }
        }
        if (action === "prepare") {
          health.due = 0;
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
    async function readRoute() {
      if (!transport || busy || document.hidden || !runtime.integrated || routeCheck) return;
      const generation = health.generation;
      routeCheck = true;
      try {
        const route = await invoke("connection");
        if (
          !busy &&
          generation === health.generation &&
          typeof route === "boolean" &&
          runtime.route !== route
        ) {
          runtime.route = route;
          if (!route && current()?.mode === "location" && !runtime.recovering) {
            runtime.recovering = true;
            runtime.verified = null;
            health.due = 0;
            if (!get().follower) void apply();
          }
          repaint();
        }
      } catch {
        /* wait for next refresh */
      } finally {
        routeCheck = false;
      }
    }
    function wake() {
      if (document.hidden) lastCheck = Date.now();
      else if (Date.now() - lastCheck > 3000) {
        refreshLocal = true;
        lastCheck = Date.now();
      }
      runtime.opened = Date.now();
      tick(true);
      void readRoute();
      repaint();
    }
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", () => {
      tick(true);
      repaint();
    });
    window.addEventListener("offline", () => {
      tick(true);
      repaint();
    });
    setInterval(() => {
      tick();
      if (connected()) pulse();
      void readRoute();
    }, 2000);
    return {
      tick,
      apply,
      updateBackground,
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
