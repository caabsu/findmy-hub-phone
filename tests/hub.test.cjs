const test = require("node:test");
const assert = require("node:assert/strict");
require("../static/hub.js");
const { place, commit, validAck, validSet, same, savePlace } = Hub;
function state() {
  return {
    seq: 0,
    local: { enabled: true },
    peers: [{ enabled: true }, { enabled: true }],
    places: [],
    history: true,
    recent: [],
    target: place({ name: "Zero", lat: 0, lon: 0 }),
  };
}
test("numbers, links and boundaries", () => {
  assert.ok(same(Hub.coordinates("https://maps.apple.com/?ll=51.5,-0.12"), { lat: 51.5, lon: -0.12 }));
  assert.ok(same(Hub.coordinates("90, -180"), { lat: 90, lon: -180 }));
  assert.throws(() => Hub.coordinates("120, 10"));
  assert.throws(() => place({ lat: "30", lon: 10 }));
  assert.equal(Hub.coordinates("100 Main Street"), null);
});
test("editing replaces a saved address, duplicate locations and names do not accumulate", () => {
  const s = state();
  const p = savePlace(s, { name: "Home", lat: 1, lon: 1 });
  assert.throws(() => savePlace(s, { name: " home ", lat: 9, lon: 9 }));
  assert.throws(() => savePlace(s, { name: "duplicate", lat: 1.000001, lon: 1 }));
  s.target = p;
  savePlace(s, { name: "New place", address: "Main St", lat: 10, lon: 10 }, p.id);
  assert.equal(s.target.address, "Main St");
  assert.equal(s.places.length, 1);
});
test("local-only set and restore never update a follower or send an address", () => {
  const s = state();
  commit(s, "location", true);
  const snapshot = structuredClone(s.peers);
  assert.ok(validSet(s.local.desired));
  assert.equal(s.peers[0].desired.name, undefined);
  s.target = place({ name: "Next", lat: 42, lon: 4 });
  commit(s, "location", true, true);
  assert.equal(s.local.desired.lat, 42);
  assert.deepEqual(s.peers, snapshot);
  commit(s, "real", true, true);
  assert.deepEqual(s.peers, snapshot);
  assert.equal(s.local.desired.mode, "real");
});
test("group moves restore excluded devices and retain missed restores", () => {
  const s = state();
  commit(s, "location", true);
  s.peers[0].enabled = false;
  commit(s, "location", true);
  assert.equal(s.peers[0].desired.mode, "real");
  const pending = structuredClone(s.peers[0]);
  commit(s, "real", true);
  commit(s, "location", true);
  assert.deepEqual(s.peers[0], pending);
  assert.equal(s.peers[1].desired.mode, "location");
  assert.equal(s.recent.length, 1);
});
test("mismatched, future, late and wrong-state receipts stay unconfirmed", () => {
  const s = state();
  commit(s, "location", false);
  const d = s.peers[0];
  const ack = { ...d.desired, type: "ack", state: "applied", at: 100 };
  assert.ok(validAck(d, ack));
  assert.ok(!validAck(d, { ...ack, token: crypto.randomUUID() }));
  assert.ok(!validAck(d, { ...ack, revision: 2 }));
  assert.ok(!validAck(d, { ...ack, state: "real" }));
  d.ack = ack;
  assert.ok(!validAck(d, { ...ack, at: 90 }));
  commit(s, "real", false);
  assert.ok(!validAck(d, ack));
});
test("per-device encryption rejects tampering and foreign keys", async () => {
  const a = await Hub.channel(Hub.code()),
    b = await Hub.channel(Hub.code());
  const s = state();
  commit(s, "location", true);
  const payload = await a.seal(s.local.desired);
  assert.deepEqual(await a.open(payload), s.local.desired);
  assert.equal(await a.open("xx" + payload), null);
  assert.equal(await b.open(payload), null);
});
test("legacy places migrate without replaying public commands or overwriting a failed write", () => {
  const old = {
    presets: [{ name: "Home · Street", lat: 34.4, lon: -118.2 }],
    desired: { assignments: { a: { mode: "location", lat: 9, lon: 2 } } },
  };
  global.localStorage = {
    getItem: (k) => (k.endsWith("authority.v3") ? JSON.stringify(old) : null),
    setItem: () => {
      throw Error("full");
    },
  };
  const s = Hub.load();
  assert.equal(s.places[0].address, "Street");
  assert.equal(s.places[0].favorite, true);
  assert.equal(s.target.lat, 9);
  assert.equal(s.local.desired, undefined);
  assert.throws(() => Hub.transaction(s, (d) => commit(d, "location", true)), /full/);
  assert.equal(s.seq, 0);
  assert.equal(s.local.desired, undefined);
});

test("a new Mac follows the applied phone choice, never a preview, and reconnecting is idempotent", () => {
  const s = state();
  s.peers = [];
  commit(s, "location", true);
  s.local.ack = { token: s.local.desired.token, state: "applied" };
  s.target = place({ name: "Not applied", lat: 23, lon: 12 });
  const mac = { secret: Hub.code(), kind: "mac", name: "MacBook" };
  assert.ok(Hub.addPeer(s, mac));
  const peer = s.peers[0];
  assert.ok(same(peer.desired, s.local.desired));
  assert.equal(peer.label, "Zero");
  assert.ok(!Hub.addPeer(s, mac));
  assert.equal(s.peers.length, 1);
  const old = structuredClone(peer.desired);
  Hub.setFollowing(s, peer, false);
  assert.equal(peer.desired.mode, "real");
  assert.ok(peer.desired.revision > old.revision);
  const reset = structuredClone(peer.desired);
  Hub.setFollowing(s, peer, false);
  assert.deepEqual(peer.desired, reset);
  Hub.setFollowing(s, peer, true);
  assert.ok(same(peer.desired, old));
  const newer = peer.desired;
  Hub.retryPeer(s, peer);
  assert.ok(peer.desired.revision > newer.revision);
  assert.ok(same(peer.desired, newer));
  assert.notEqual(peer.desired.token, newer.token);
});

test("joining and re-enabling never disclose a phone-only or failed move", () => {
  for (const scenario of ["private", "failed", "pending"]) {
    const s = state();
    s.peers = [];
    commit(s, "location", true, scenario === "private");
    if (scenario !== "pending")
      s.local.ack = { token: s.local.desired.token, state: scenario === "failed" ? "error" : "applied" };
    Hub.addPeer(s, { secret: Hub.code(), kind: "mac", name: "MacBook" });
    const mac = s.peers[0];
    assert.equal(mac.desired, undefined);
    Hub.setFollowing(s, mac, false);
    Hub.setFollowing(s, mac, true);
    assert.equal(mac.desired, undefined);
  }
});

test("check Mac requests a fresh verdict without changing the location revision", () => {
  const s = state();
  s.peers = [{ enabled: true, kind: "mac" }];
  commit(s, "location", true);
  const d = s.peers[0];
  assert.throws(() => Hub.checkMac(s, d));
  d.ack = { ...d.desired, type: "ack", state: "applied", at: Date.now() };
  assert.equal(Hub.macReading(d), "saved");
  const previous = structuredClone(d.desired);
  Hub.checkMac(s, d);
  assert.deepEqual(d.desired, { ...previous, check: 1 });
  assert.equal(Hub.macReading(d), "checking");
  const reply = { ...d.ack, at: d.ack.at + 1, checked: 1, reading: "match" };
  assert.equal(validAck(d, { ...reply, checked: 2 }), false);
  assert.ok(validAck(d, reply));
  d.ack = reply;
  assert.equal(Hub.macReading(d), "match");
  assert.equal(Hub.macReading(d, d.ack.at + 300001), "earlier");
  Hub.checkMac(s, d);
  assert.equal(Hub.macReading(d), "checking");
  commit(s, "location", true);
  assert.equal(Hub.macReading(d), null);
  assert.ok(!validAck(d, reply));
});
