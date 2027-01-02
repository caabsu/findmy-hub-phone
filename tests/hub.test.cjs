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
