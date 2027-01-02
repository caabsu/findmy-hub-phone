"use strict";
// Small, self-contained travel illustrations. The same artwork appears in
// the picker, search results and list. Only fixed paths are used as markup.
(() => {
  const sky = (color, sun = "#fff4c3", x = 45, y = 18) =>
    `<path fill="${color}" d="M0 0h64v64H0z"/><circle cx="${x}" cy="${y}" r="10" fill="${sun}"/>`;
  const hills = `<path fill="#8cb6a4" d="M0 31 8 22q4-5 8-1l9 8 10-7 11 10 12-7 6 4v35H0Z"/>
    <path fill="#477d72" d="M0 24q17 3 27 16Q43 29 64 34v30H0Z"/>`;
  const pine = (x, y, scale) =>
    `<path fill="#244f47" transform="translate(${x} ${y}) scale(${scale})" d="M0 0 6-11 3-10 8-20 6-19 10-28l5 10-3-2 6 10-4-1 6 11Z"/>`;
  const rooftops = `<path fill="#b36352" d="M0 25h8v13h4V26h6v14h23V30h8v5h5V22h6v8h4v24H0Z"/>`;
  const water = `<path fill="#588d8c" d="M0 51h64v13H0z"/><path fill="#ffcf93" d="M2 53h28l-20 2zm31 3h27l-15 2zm-20 4h23l-9 1z"/>`;
  const scene = {
    pin:
      sky("#fbe0a7") +
      hills +
      `
      <path fill="#b1cc85" d="M0 32q32 25 64 4v28H0Z"/>
      <path fill="#f9edc8" d="M30 46Q53 49 37 56T35 64H21q0-7 14-10t-5-8"/>
      <path fill="#ce4228" d="M32 47S16 32 16 22a16 16 0 0 1 32 0c0 10-16 25-16 25"/>
      <path fill="#f96938" d="M32 47S16 32 16 22A16 16 0 0 1 42 9Q27 16 32 47"/>
      <circle fill="#fff5da" cx="32" cy="22" r="6.5"/>`,
    home:
      sky("#a8d8d3") +
      hills +
      pine(-8, 44, 1.35) +
      pine(45, 46, 1.17) +
      pine(52, 48, 1.6) +
      `
      <path fill="#8aaa5e" d="M0 46 64 40v24H0Z"/>
      <path fill="#f5ce90" d="M12 34h37v17H12z"/><path fill="#fff2ce" d="M11 35 24 20l12 15v16H11Z"/>
      <path fill="#894338" d="M37 14h5v12h-5zM7 36l15-18h19l14 18H34L23 23 12 36Z"/>
      <path fill="#e36437" d="M22 18h20l13 16H35Z"/>
      <path fill="#334538" d="M19 38h8v13h-8zM39 38h6v7h-6z"/><circle fill="#ffb64c" cx="23" cy="32" r="3"/>
      <path fill="#47734a" d="M0 45q24 14 64 2v17H0Z"/>
      <path fill="#ffe0a5" d="M20 51h7q0 4 7 6l17 7H30L24 59Q18 56 20 51"/>`,
    skyline:
      sky("#ffb379", "#fff1b1", 44, 21) +
      rooftops +
      `
      <path fill="#663e44" d="M0 36h6v-7h5v13h5V32h7v-8h4v-7h2v-5h2l1-10 1 10h2v5h2v7h3v18h3v-7h4v-4h4v11h3v-6h8v-6h3v22H0Z"/>
      <path fill="#332f3d" d="M0 39h9v6h9v-5h8V27h6v20h6v-5h8v-5h5v10h8V37h5v15H0Z"/>
      <path fill="#ffc16c" d="M28 25h1v17h-1zm4-6h1v19h-1zm4 9h1v11h-1zM4 42h2v3H4zm15 2h3v2h-3zm25-4h2v3h-2zm10 8h5v1h-5z"/>` +
      water,
    palace:
      sky("#ffe3bf", "#f5744e", 44, 16) +
      hills +
      pine(-10, 57, 1.3) +
      pine(54, 60, 1.55) +
      `
      <path fill="#ebd5af" d="M0 54h64v10H0zM10 42h44v13H10Z"/>
      <path fill="#b94e34" d="M17 24h30v10H17zM12 35h40v10H12Z"/>
      <path fill="#ffd089" d="M22 24h3v6h-3zm9 0h3v6h-3zm9 0h3v6h-3zM17 38h3v6h-3zm9 0h3v6h-3zm9 0h3v6h-3zm9 0h3v6h-3z"/>
      <path fill="#253c3e" d="M10 17q9 4 14-4h16q5 8 14 4-3 9-22 9t-22-9M4 29q8 5 15-1h26q7 6 15 1-4 9-28 9T4 29M8 43h48v3H8zm9 13v-4a3 3 0 0 1 6 0v4zm11 0v-4a4 4 0 0 1 8 0v4zm13 0v-4a3 3 0 0 1 6 0v4Z"/>
      <path fill="#af9276" d="M29 56h6l7 8H22Z"/>`,
    coffee:
      sky("#e99a69", "#ffda96", 14, 12) +
      `
      <path fill="#944936" d="M0 40h64v24H0z"/><ellipse cx="33" cy="51" rx="27" ry="6" fill="#68392e"/>
      <ellipse cx="30" cy="47" rx="25" ry="6" fill="#f4d9a6"/>
      <path stroke="#ffedce" stroke-width="5" d="M42 29Q59 24 55 35q-2 6-14 6"/>
      <path fill="#ffefd8" d="M10 26h37q0 22-16 22h-5q-16 0-16-22"/>
      <path fill="#d6af82" d="M12 28q3 13 25 18-24 8-25-18"/>
      <ellipse cx="28.5" cy="26" rx="18.5" ry="6" fill="#fff8df"/><ellipse cx="28.5" cy="26.5" rx="15" ry="4.3" fill="#643323"/>
      <path stroke="#fff6e1" stroke-width="2.6" d="M25 18c-6-5 6-6 1-11m8 11c-6-5 6-6 1-11"/>`,
    work:
      sky("#a3d5cc") +
      `
      <path fill="#608780" d="M0 32h64v32H0Z"/><path fill="#2b4b48" d="M7 19 30 9l10 6v42H7Z"/>
      <path fill="#faf0ca" d="M7 19 30 9v48H7Z"/><path fill="#dc8455" d="M33 27h23v30H33Z"/>
      <path stroke="#527471" stroke-width="3" d="M13 23v26m6-29v29m6-31v31"/>
      <path stroke="#ffe9be" stroke-width="3" d="M38 33h13m-13 7h13m-13 7h13"/>
      <path fill="#234341" d="M0 52h64v12H0Z"/><circle fill="#739e60" cx="8" cy="47" r="8"/><circle fill="#98b967" cx="58" cy="43" r="9"/>`,
    plane:
      sky("#7bbebf", "#ffdf9c", 18, 18) +
      `
      <path fill="#ffdbb0" d="M0 38Q9 24 20 47q13-9 20 2 8-9 14-6 2-12 10-12v33H0Z"/>
      <path fill="#fff4dc" d="M0 46q12-5 16 6 9-4 14 5 6-7 18-4 10-10 16-6v17H0Z"/>
      <g transform="rotate(39 32 28)">
      <path fill="#fffdf1" d="M32 2q4 0 4 8v10l18 11v4l-18-5-1 11 6 5v3l-9-2-9 2v-3l6-5-1-11-18 5v-4l18-11V10q0-8 4-8"/>
      <path fill="#c5cfd1" d="m36 30 18 5-21-9-1 20 3-5z"/><path fill="#ee623b" d="M29 39h6l-3 8z"/></g>`,
    heart:
      sky("#f6bbad", "#ffe3bb") +
      `
      <path fill="#bd4c53" d="M0 49Q20 28 38 45l26-8v27H0Z"/>
      <path fill="#883b4c" d="M0 44q35 17 64-1v21H0Z"/>
      <path fill="#fff1d4" d="M32 49 13 30C-1 14 21 3 32 17 43 3 65 14 51 30Z"/>
      <path fill="#f05042" d="M32 44 16 28C5 15 23 7 32 22 41 7 59 15 48 28Z"/>`,
    star:
      sky("#554c68", "#df9982", 53, 43) +
      `
      <path fill="#e69973" d="M0 43 64 37v27H0Z"/><path fill="#37334d" d="M0 39 13 48 33 40 49 49 64 40v24H0Z"/>
      <path fill="#ffcf6c" d="m31 5 6 13 15 2-11 10 3 15-13-7-13 7 3-15-11-10 15-2Z"/>
      <path fill="#fff0ae" d="m31 5 1 22L10 20l15-2ZM32 27l12 18-13-7-13 7Z"/>
      <path stroke="#fff4d4" stroke-width="1.8" d="M9 8v6m-3-3h6m40-3v5m-2-2.5h4"/>`,
    park:
      sky("#e8dca6") +
      hills +
      `
      <path fill="#8ac1ae" d="M0 36h64v20H0z"/><path fill="#ffeaad" d="M20 40h27l-6 2h-8zm5 6h15l-5 2Z"/>
      <path fill="#3e6c48" d="M0 41q14 8 64 12v11H0Z"/>` +
      pine(-2, 48, 1.55) +
      pine(9, 54, 1.12) +
      pine(45, 58, 1.45),
  };
  globalThis.placeArt = (key) =>
    `<svg class="art" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${Object.hasOwn(scene, key) ? scene[key] : scene.pin}</svg>`;
})();
