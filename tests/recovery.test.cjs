const { test } = require("node:test");
const assert = require("node:assert/strict");
require("../static/hub.js");

global.window = global;
global.FMH_CONFIG = { relay: "https://relay.invalid" };
const events = {};
global.addEventListener = (name, f) => {
  events[name] = f;
};
global.document = { hidden: false, addEventListener };
Object.defineProperty(global, "navigator", { value: { onLine: false } });
global.fetch = () => {
  throw Error("No network is available");
};
let timer, handler;
global.setInterval = (f, ms) => {
  assert.equal(ms, 2000);
  timer = f;
};
global.webkit = { messageHandlers: { hub: { postMessage: (msg) => handler(msg) } } };
require("../static/sync.js");
const flush = () => new Promise((resolve) => setImmediate(resolve));

function fixture(t, custom = () => {}) {
  let now = 500000;
  t.mock.method(Date, "now", () => now);
  document.hidden = false;
  const calls = [],
    alerts = [];
  const state = {
    seq: 0,
    privateMode: true,
    peers: [],
    local: { enabled: true },
    target: Hub.place({ lat: 10, lon: 20 }),
  };
  Hub.commit(state, "location", true);
  handler = async (msg) => {
    calls.push(msg);
    const override = await custom(msg);
    if (override !== undefined) return override;
    if (msg.action === "connection") return true;
    if (msg.action === "sample") return "verified";
    return { paired: true, canCheck: true, integrated: true, route: true };
  };
  let writes = 0;
  const engine = HubSync.sync(
    () => state,
    (fn) => {
      fn(state);
      writes++;
      return true;
    },
    (msg) => alerts.push(msg),
    () => {},
  );
  return {
    engine,
    state,
    calls,
    alerts,
    writes: () => writes,
    moves: () => calls.filter((c) => c.action === "move"),
    start: async () => {
      await engine.start();
      await flush();
    },
    advance: async (ms = 2000) => {
      now += ms;
      timer();
      await flush();
    },
    hide: async (value) => {
      document.hidden = value;
      events.visibilitychange();
      await flush();
    },
  };
}

test("a cold start repairs a saved error offline, then quietly renews the applied point, not a preview", async (t) => {
  const f = fixture(t);
  f.state.local.ack = { token: f.state.local.desired.token, state: "error", at: 12 };
  await f.start();
  assert.equal(f.state.local.ack.state, "applied");
  assert.equal(f.engine.runtime.verified.token, f.state.local.desired.token);
  f.state.target = Hub.place({ lat: -25, lon: 3 });
  await f.advance(19000);
  assert.equal(f.moves().length, 1);
  await f.advance();
  assert.deepEqual(
    f.moves().map((m) => [m.lat, m.lon, m.discovery, m.renewal]),
    [
      [10, 20, false, false],
      [10, 20, false, true],
    ],
  );
  assert.equal(f.writes(), 1);
  assert.equal(f.alerts.length, 0);
});

test("retries failed commands without spamming, freezing after a failure or requiring Wi-Fi", async (t) => {
  let failures = 3;
  const f = fixture(t, (m) => {
    if (m.action === "move" && failures-- > 0) throw Error("lost connection");
  });
  await f.start();
  assert.equal(f.engine.runtime.recovering, true);
  assert.equal(f.state.local.ack.state, "error");
  await f.advance(2000);
  await f.advance(2000);
  assert.equal(f.moves().length, 2);
  await f.advance(2000);
  await f.advance(8000);
  assert.equal(f.moves().length, 4);
  assert.equal(f.engine.runtime.recovering, false);
  assert.equal(f.state.local.ack.state, "applied");
  assert.equal(f.alerts.length, 1);
  assert.equal(f.writes(), 2);
});

test("a dropped local route or a mismatched reading repairs immediately even offline", async (t) => {
  let lost = true,
    different = true;
  const f = fixture(t, (m) => {
    if (m.action === "connection" && lost) {
      lost = false;
      return false;
    }
    if (m.action === "sample" && different) {
      different = false;
      return "different";
    }
  });
  await f.start();
  assert.equal(f.moves().length, 2);
  await f.advance();
  assert.equal(f.moves().length, 3);
  assert.equal(f.engine.runtime.route, true);
  assert.equal(f.engine.runtime.verified.token, f.state.local.desired.token);
});

test("one slow renewal cannot block or overwrite a subsequent restore", async (t) => {
  let finish;
  const f = fixture(t, (m) => {
    if (m.renewal)
      return new Promise((resolve) => {
        finish = resolve;
      });
  });
  await f.start();
  await f.advance(20000);
  await f.advance(30000);
  assert.equal(f.moves().length, 2);
  assert.equal(f.engine.runtime.busy, false);
  Hub.commit(f.state, "real", true);
  f.engine.tick();
  finish({ route: true });
  await flush();
  assert.equal(f.state.local.ack.state, "real");
  await f.advance(60000);
  assert.equal(f.moves().length, 2);
  assert.equal(f.calls.filter((m) => m.action === "restore").length, 1);
});

test("a failed restore recovers and a late sample cannot re-enable a location", async (t) => {
  let finish,
    fail = true;
  const f = fixture(t, (m) => {
    if (m.action === "sample")
      return new Promise((resolve) => {
        finish = resolve;
      });
    if (m.action === "restore" && fail) {
      fail = false;
      throw Error("interrupted");
    }
  });
  await f.start();
  Hub.commit(f.state, "real", true);
  f.engine.tick();
  await flush();
  assert.equal(f.state.local.ack.state, "error");
  finish("different");
  await f.advance();
  assert.equal(f.state.local.ack.state, "real");
  await f.advance(30000);
  assert.equal(f.moves().length, 1);
  assert.equal(f.calls.filter((m) => m.action === "restore").length, 2);
});

test("foreground only, including optional stay awake and immediate return from suspension", async (t) => {
  const f = fixture(t);
  f.state.stayAwake = true;
  await f.start();
  await f.hide(true);
  await f.advance(45000);
  assert.equal(f.moves().length, 1);
  await f.hide(false);
  assert.equal(f.moves().length, 2);
  Hub.commit(f.state, "real", true);
  f.engine.tick();
  await flush();
  assert.deepEqual(
    f.calls.filter((m) => m.action === "awake").map((m) => m.active),
    [true, false, true, false],
  );
});

test("only an applied local assignment arms background monitoring, and disabling it survives a refresh", async (t) => {
  const f = fixture(t);
  await f.start();
  assert.equal(f.moves()[0].background, true);
  f.state.target = Hub.place({ lat: 5, lon: 40 });
  f.state.background = false;
  await f.engine.updateBackground();
  assert.deepEqual(f.calls.at(-1), { action: "background", enabled: false });
  await f.advance(21000);
  assert.equal(f.moves().at(-1).background, false);
  assert.equal(f.moves().at(-1).lat, 10);
  await f.hide(true);
  await f.advance(30000);
  assert.equal(f.moves().length, 2);
  await f.hide(false);
  assert.equal(f.moves().at(-1).background, false);
  f.state.background = true;
  await f.engine.updateBackground();
  assert.deepEqual(f.calls.at(-1), { action: "background", enabled: true });
  Hub.commit(f.state, "real", true);
  await f.engine.apply();
  assert.equal(f.calls.at(-1).action, "restore");
  await f.advance(60000);
  assert.equal(f.moves().length, 3);
});

test("a remote follower does not keep an out-of-date command alive behind the controller", async (t) => {
  const f = fixture(t);
  f.state.follower = { ...f.state.local, id: "remote" };
  await f.engine.apply();
  assert.equal(f.moves()[0].background, false);
});
