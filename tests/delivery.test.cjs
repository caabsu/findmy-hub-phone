const { test } = require("node:test");
const assert = require("node:assert/strict");
require("../static/hub.js");
const listeners = {};
global.window = global;
global.document = { hidden: false, addEventListener() {} };
global.addEventListener = (name, f) => {
  listeners[name] = f;
};
global.FMH_CONFIG = { relay: "https://relay.invalid" };
global.EventSource = class {
  close() {}
};
Object.defineProperty(global, "navigator", { value: { onLine: true } });
global.setInterval = () => {};
const calls = [];
global.webkit = {
  messageHandlers: {
    hub: {
      postMessage: async (m) => {
        calls.push(m.action);
        return { paired: true };
      },
    },
  },
};
require("../static/sync.js");

test("an old in-flight POST cannot mark a newer restore as delivered or block the local phone", async () => {
  const secret = Hub.code(),
    channel = await Hub.channel(secret);
  let s = {
    local: { enabled: true },
    seq: 0,
    peers: [{ id: "a", secret, enabled: true }],
    target: Hub.place({ lat: 1, lon: 2 }),
  };
  const change = (fn) => {
    const next = structuredClone(s);
    fn(next);
    s = next;
    return true;
  };
  const posts = [];
  let release;
  global.fetch = async (url, request) => {
    const body = await channel.open(request.body);
    posts.push(body);
    if (posts.length === 1)
      await new Promise((resolve) => {
        release = resolve;
      });
    return { ok: true };
  };
  const engine = HubSync.sync(
    () => s,
    change,
    () => {},
    () => {},
  );
  await engine.start();
  const until = async (cond) => {
    for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(cond());
  };
  change((state) => Hub.commit(state, "location", true));
  engine.tick();
  await until(() => posts.length === 1 && s.local.ack?.state === "applied");
  change((state) => Hub.commit(state, "real", true));
  engine.tick();
  await until(() => s.local.ack?.state === "real");
  assert.equal(s.peers[0].sentAt, 0);
  release();
  await until(() => posts.length === 2 && s.peers[0].sentAt > 0);
  assert.deepEqual(
    posts.map((p) => p.mode),
    ["location", "real"],
  );
  assert.deepEqual(calls, ["status", "move", "restore"]);
  s.privateMode = true;
  change((state) => Hub.commit(state, "location", true));
  engine.tick();
  await until(() => s.local.ack?.state === "applied");
  assert.equal(posts.length, 2);
  s.privateMode = false;
  listeners.online();
  await until(() => posts.length === 3);
});
