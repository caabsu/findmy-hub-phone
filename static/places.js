"use strict";
// Small silhouettes share a horizon and a limited dusk palette. No external
// image requests or place names enter the artwork.
(() => {
  const sun = '<circle cx="43" cy="23" r="11" fill="#ffe4c5"/>';
  const hills =
    '<path fill="#846773" d="M0 31Q16 17 31 31T64 27V64H0Z"/><path fill="#51414c" d="M0 32Q19 45 40 33T64 32V64H0Z"/>';
  const ground = '<path fill="#332c35" d="M0 45q29 5 64-3v22H0Z"/>';
  const ink = "#342c36";
  const scenes = {
    home:
      sun +
      hills +
      `<path fill="${ink}" d="M11 36 29 19l10 9v-6h5v11l5 4h-5v14H16V36Z"/>
      <path fill="#ffd6ac" d="M23 37h6v6h-6zm11 0h4v12h-4Z"/>` +
      ground,
    skyline:
      sun +
      `
      <path fill="#806472" d="M0 23h9v17h6V26h8v15h12V29h12v7h4V21h5v10h8v33H0Z"/>
      <path fill="${ink}" d="M0 37h7v-6h6v10h7V30h4v-8h3v-5h2l2-12 2 12h2v5h3v17h5v-6h6v10h5V32h6v5h4v27H0Z"/>
      <path fill="#f3bd9b" d="M28 25h2v11h-2zm5 0h1v11h-1zM9 35h2v3H9z"/>
      <path fill="#735966" d="M0 51h64v13H0Z"/><path fill="#d6a092" d="M29 54h26l-18 2zm-9 5h19l-12 1z"/>`,
    palace:
      sun +
      hills +
      `
      <path fill="${ink}" d="M11 22q9 1 15-6h12q6 7 15 6-4 6-11 6v5q8 4 17 1-3 6-10 7v11H15V41q-7-1-10-7 9 3 17-1v-5q-7 0-11-6Z"/>
      <path fill="#facaaa" d="M26 29h12v3H26zm-6 12h4v5h-4zm9 7v-5a3 3 0 0 1 6 0v5zm11-7h4v5h-4z"/>` +
      ground,
    work:
      sun +
      `
      <path fill="#6e596a" d="M0 36h42V23h13v15h9v26H0Z"/>
      <path fill="${ink}" d="M11 21 34 10v25l17-5v22H11Z"/>
      <path stroke="#eab699" stroke-width="2" d="M18 25v19m6-22v22m16-5v5m5-6v6"/>` +
      ground,
    park:
      sun +
      hills +
      `
      <path fill="#ab8290" d="M0 39h64v18H0Z"/><path fill="#f3bfaa" d="M26 41h28l-16 2zm5 5h20l-10 1Z"/>
      <path fill="${ink}" d="M0 43h4l7-12H8l8-16 8 16h-3l8 14h-8l25 7 7-14h-4l7-12 8 13h-4l4 8v17H0Z"/>`,
    plane:
      sun + `<path fill="${ink}" d="m6 29 5-2 10 4 11-8-15-9 6-2 19 5 9-6q10-4 6 4L20 41l-5-1Z"/>` + ground,
    pin: `<path fill="${ink}" fill-rule="evenodd" d="M32 52S14 34 14 23a18 18 0 0 1 36 0c0 11-18 29-18 29zm0-22a7 7 0 1 0 0-14 7 7 0 1 0 0 14Z"/>`,
    coffee: `<path fill="${ink}" d="M11 27h34q0 21-16 21h-3q-15 0-15-21"/>
      <path stroke="${ink}" stroke-width="4" d="M45 29q12-2 9 6-2 5-11 5M10 51h40"/>
      <path stroke="#ffecd8" stroke-width="2.8" d="M23 21c-5-5 6-6 1-12m9 12c-5-5 6-6 1-12"/>`,
    heart: `<path fill="${ink}" d="M32 52 12 32C-1 16 19 3 32 18 45 3 65 16 52 32Z"/>`,
    star: `<path fill="${ink}" d="m32 8 7 15 17 2-12 12 3 17-15-8-15 8 3-17L8 25l17-2Z"/>`,
  };
  globalThis.placeArt = (key) => {
    const name = Object.hasOwn(scenes, key) ? key : "pin";
    return `<svg class="art ${name}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${scenes[name]}</svg>`;
  };
})();
