const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("../static/hub.js");
require("../static/places.js");

test("preset pictures are distinct, embedded and independent of user-supplied markup", () => {
  const pictures = Hub.icons.map(placeArt);
  assert.equal(new Set(pictures).size, Hub.icons.length);
  for (const picture of pictures) {
    assert.match(picture, /^<svg /);
    assert.doesNotMatch(picture, /<image|href=|url\(/i);
  }
  assert.equal(placeArt("__proto__"), placeArt("pin"));
  assert.equal(placeArt('"><script>'), placeArt("pin"));
});

test("new sample artwork preserves custom presets, commands and subsequent edits", () => {
  let raw;
  global.localStorage = {
    getItem: (key) => (key === Hub.key ? raw : null),
    setItem: (_, value) => (raw = value),
  };
  const old = Hub.load();
  delete old.illustrations;
  old.places[0].icon = "star";
  old.places[1].icon = "heart";
  old.places.push(Hub.place({ name: "Seoul", lat: 1, lon: 2, icon: "plane" }));
  Hub.commit(old, "location", true);
  raw = JSON.stringify(old);
  const updated = Hub.load();
  assert.deepEqual(updated.places, [{ ...old.places[0], icon: "skyline" }, ...old.places.slice(1)]);
  assert.deepEqual(updated.local, old.local);
  assert.equal(updated.seq, old.seq);
  Hub.transaction(updated, (s) => {
    s.places[0].icon = "star";
  });
  assert.equal(Hub.load().places[0].icon, "star");
});

test("every script, stylesheet and icon in the shell can load offline", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const shell = read("index.html");
  const assets = read("sw.js").split("];")[0];
  for (const [, url] of shell.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)) {
    assert.ok(assets.includes(JSON.stringify(url)), "Missing from cache " + url);
    assert.ok(read(url.split("?")[0]).length, "Missing from bundle " + url);
  }
});

test("dark mode is the default, with later automatic and explicit light choices preserved", () => {
  let raw;
  global.localStorage = {
    getItem: (key) => (key === Hub.key ? raw : null),
    setItem: (_, value) => (raw = value),
  };
  const fresh = Hub.load();
  assert.equal(fresh.theme, "dark");
  const prev = { ...fresh, theme: "auto" };
  delete prev.darkDefault;
  raw = JSON.stringify(prev);
  const upgraded = Hub.load();
  assert.equal(upgraded.theme, "dark");
  Hub.transaction(upgraded, (s) => {
    s.theme = "auto";
  });
  assert.equal(Hub.load().theme, "auto");
  raw = JSON.stringify({ ...prev, theme: "light" });
  assert.equal(Hub.load().theme, "light");
});
