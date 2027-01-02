"use strict";
(() => {
  const { same, macReading } = Hub;
  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const dot = (state) => `<i aria-hidden="true" class="dot ${state}"></i>`;
  const button = (action, glyph, label, id = "") =>
    `<button type="button" class="round" data-action="${action}" data-id="${escape(id)}" aria-label="${escape(label)}">${icon(glyph)}</button>`;
  const copy = (title, detail, tone = "") =>
    `<span class="copy"><strong>${escape(title)}</strong><small class="${tone}">${escape(detail)}</small></span>`;
  const title = (s, d) => (d === s.local ? "This iPhone" : d === s.follower ? "This device" : d.name);
  const top = (text, right) =>
    `<div class="head">${button("map", "back", "Back")}<h1>${text}</h1>${right}</div>`;
  function connection(s, r, d) {
    if (d === s.local || d === s.follower) {
      if (r.busy) return ["Checking", "wait"];
      if (!r.paired) return ["Set up", "off"];
      if (d.ack?.state === "error" || (r.route === false && d.desired?.mode === "location"))
        return ["Disconnected", "off"];
      if (r.route === true || (r.route == null && r.prepared && d.ack?.state !== "real"))
        return ["Connected", "on"];
      return ["Ready", "idle"];
    }
    if (s.privateMode) return ["Paused", "off"];
    if (!navigator.onLine) return ["Disconnected", "off"];
    const live = r.presence.get(d.id);
    if (live?.state === "on" && Date.now() - live.at < 112000) return ["Connected", "on"];
    if (live?.state === "checking" || (!live && !r.errors.has(d.id) && Date.now() - r.opened < 18000))
      return ["Checking", "wait"];
    return ["Disconnected", "off"];
  }
  function connections(s, r, list) {
    const shown = s.follower ? [s.follower] : list;
    const pieces = shown.slice(0, 2).map((d) => {
      const [label, tone] = connection(s, r, d);
      return `<span class="device-mini">${icon(d.kind || "phone")}<span class="copy"><strong>${escape(title(s, d))}</strong><small>${dot(tone)}${label}</small></span></span>`;
    });
    if (!shown.length)
      pieces.push(`<span class="device-mini">${icon("devices")}${copy("Devices", "Link a device")}</span>`);
    return `<button class="device-strip" data-action="devices">${pieces.join("")}${shown.length > 2 ? "<b>+" + (shown.length - 2) + "</b>" : ""}${icon("arrow")}</button>`;
  }
  function controls(s, r, list, native) {
    if (s.follower) return '<button class="primary" data-action="devices">Following another phone</button>';
    const selected = list.filter((d) => d.enabled);
    const setup = native && s.local.enabled && !r.paired;
    const action = !selected.length ? (list.length ? "devices" : "link") : setup ? "settings" : "move";
    const label = {
      move: "Set location",
      devices: "Choose devices",
      link: "Link a device",
      settings: "Set up iPhone",
    }[action];
    const restore = selected.length && (native || list.some((d) => d.desired));
    return `<div class="split"><button class="primary" data-action="${action}" ${r.busy ? "disabled" : ""}>${r.busy ? '<i class="spinner"></i>Connecting…' : icon(action === "move" ? "go" : "plus") + label}</button>
      ${restore ? button("restore", "undo", "Restore real location") : ""}</div>`;
  }
  function presets(list, target) {
    return (
      list
        .map((p) => {
          const chosen = same(p, target);
          return `<div class="preset ${chosen ? "chosen" : ""}"><button data-action="choose" data-id="${escape(p.id)}" aria-pressed="${chosen}">
        <span class="badge">${icon(p.icon)}</span>${copy(p.name, p.address || Hub.coords(p))}
        ${chosen ? '<span class="tick">' + icon("check") + "</span>" : ""}</button>${button("edit", "more", "Edit " + p.name, p.id)}</div>`;
        })
        .join("") ||
      '<button data-action="add" class="empty-add">' + icon("plus") + "Save your first preset</button>"
    );
  }
  function devicePanel(s, r, list, status, verifyButton, native) {
    const header = top("Devices", button("settings", "settings", "Settings"));
    const pause =
      s.privateMode && (s.follower || s.peers.length)
        ? '<div class="banner">Sync paused<button class="text" data-action="resumeSync">Resume</button></div>'
        : "";
    if (s.follower)
      return (
        header +
        pause +
        `<div class="group"><div class="item">${icon("phone")}${copy("Following phone", status(s.follower)[0], "wrap")}</div></div>
      ${s.follower.ack?.state === "error" ? '<button class="primary" data-action="retry">Retry</button>' : verifyButton(s.follower)}
      <button class="secondary spaced" data-action="leave">Stop following & restore</button>`
      );
    const cards = list
      .map((d) => {
        const local = d === s.local,
          mac = d.kind === "mac";
        const [connected, tone] = connection(s, r, d);
        const [place, style] = status(d);
        const checking = macReading(d) === "checking";
        const check = mac && macReading(d);
        const detail =
          d.desired?.mode === "location" && d.label
            ? d.label
            : d.ack?.state === "real"
              ? "Real location"
              : "No place set";
        return `<article class="device-card">
        <div class="row"><span class="badge">${icon(d.kind || "phone")}</span><div class="stretch"><h3>${escape(title(s, d))}</h3><div class="connection">${dot(tone)}${connected}</div></div>${button(local ? "settings" : "peer", "more", "Manage " + title(s, d), d.id)}</div>
        <div class="device-info">${copy(detail, place === detail ? "" : place, style + " wrap")}
        ${check ? `<button class="small-action" data-action="checkMac" data-id="${escape(d.id)}" ${s.privateMode || checking ? "disabled" : ""}>${checking ? "Checking…" : "Check Mac"}</button>` : local ? verifyButton(d) : ""}</div>
        <label class="toggle">${local ? "Include this iPhone" : "Move with iPhone"}<input type="checkbox" data-device="${escape(d.id || "local")}" ${d.enabled ? "checked" : ""} ${r.busy ? "disabled" : ""}></label>
      </article>`;
      })
      .join("");
    return (
      header +
      pause +
      cards +
      `
      ${native && s.peers.length ? '<button class="secondary spaced" data-action="only" ' + (r.busy ? "disabled" : "") + ">" + icon("phone") + "Set on iPhone only</button>" : ""}
      ${list.length ? '<button class="secondary spaced" data-action="restore" ' + (r.busy || !list.some((d) => d.enabled) ? "disabled" : "") + ">" + icon("undo") + "Restore real location</button>" : ""}
      <button class="primary spaced" data-action="link">${icon("plus")}Link a device</button>
      ${native && !s.peers.length ? '<button class="text follow" data-action="follow">Follow another phone</button>' : ""}
      ${s.peers.length ? '<p class="hint">Turning off following requests a reset. Find My may differ.</p>' : ""}`
    );
  }
  globalThis.HubViews = { connections, controls, presets, devicePanel, top };
})();
