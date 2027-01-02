"use strict";
(() => {
  const shapes = {
    search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
    logo: `<g stroke="none"><circle fill="#292428" cx="12" cy="12" r="11.5"/>
      <circle fill="none" stroke="#e2c8b5" stroke-width=".8" stroke-dasharray=".1 2.81" cx="12" cy="12" r="9.25"/>
      <g transform="rotate(37 12 12)" stroke-linejoin="round" stroke-width=".9">
        <path fill="#ed967c" stroke="#ed967c" d="M12 3 15.65 12h-7.3Z"/>
        <path fill="#ffd2b1" d="M12 3v9H8.35Z"/>
        <path fill="#f8ede0" stroke="#f8ede0" d="M12 21 8.35 12h7.3Z"/>
        <path fill="#cdafa5" d="M12 21v-9h3.65Z"/>
        <circle fill="#342a2d" stroke="#f3c3a9" cx="12" cy="12" r="1.45"/>
      </g></g>`,
    settings:
      '<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
    expand: '<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"/>',
    back: '<path d="m14 5-7 7 7 7"/>',
    shrink: '<path d="M20 10h-6V4m0 6 7-7M4 14h6v6m0-6-7 7"/>',
    signal:
      '<path d="M2.5 8a15.3 15.3 0 0 1 19 0M6 12a10 10 0 0 1 12 0m-8 4a3.6 3.6 0 0 1 4 0"/><circle cx="12" cy="19" r=".8" fill="currentColor"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>',
    map: '<path d="m2.5 5.5 6-3 7 3 6-3v16l-6 3-7-3-6 3zM8.5 2.5v16m7-13v16"/>',
    home: '<path d="m3 10 9-8 9 8v9a2 2 0 0 1-2 2h-5v-7h-4v7H5a2 2 0 0 1-2-2Z"/>',
    work: '<rect x="2" y="6" width="20" height="15" rx="3"/><path d="M8 6V3h8v3M2 11q10 5 20 0M12 12v3"/>',
    coffee: '<path d="M3 9h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zm14 1h2a3 3 0 1 1 0 6h-2M6 3v2m4-3v3m4-2v2"/>',
    star: '<path d="m12 2 3 6.4 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3L7 14.4l-5-5 7-1z"/>',
    heart: '<path d="M12 21 3.8 13A5.8 5.8 0 1 1 12 4.9a5.8 5.8 0 1 1 8.2 8.1Z"/>',
    plane: '<path d="m3 15 7-6V4a2 2 0 0 1 4 0v5l7 6v2l-7-3v4l2 2v2l-4-1-4 1v-2l2-2v-4l-7 3z"/>',
    bookmark: '<path d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4.5L5 21z"/>',
    saved: '<path fill="currentColor" d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4.5L5 21z"/>',
    devices:
      '<rect x="2" y="3" width="14" height="17" rx="2.6"/><rect x="12" y="8" width="10" height="14" rx="2" fill="var(--surface)"/><path d="M16 19h2"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18.5h2"/>',
    tablet: '<rect x="4" y="2" width="16" height="20" rx="3"/><path d="M11 18.5h2"/>',
    mac: '<rect x="4" y="4" width="16" height="13" rx="2"/><path d="M2 20h20"/>',
    arrow: '<path d="m9 5 7 7-7 7"/>',
    go: '<path fill="currentColor" d="M3 11 21 3l-8 18-2-8Z"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    check: '<path d="m4 13 5 5L20 6"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    minus: '<path d="M5 12h14"/>',
    center:
      '<circle cx="12" cy="12" r="7.6"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>',
    undo: '<path d="M4 4v6h6M4 10a8.5 8.5 0 1 1 1.5 8"/>',
    edit: '<path d="m4 16 12-12a3 3 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M16 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1"/>',
    more: '<path stroke-width="3.5" d="M5 12h.1M12 12h.1M19 12h.1"/>',
  };
  window.icon = (name) =>
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    (shapes[name] || shapes.pin) +
    "</svg>";
  for (const i of document.querySelectorAll("[data-i]")) i.outerHTML = window.icon(i.dataset.i);
})();
