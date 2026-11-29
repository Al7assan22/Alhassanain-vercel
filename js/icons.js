/* Inline SVG icon helper — symbols live in the sprite at the top of index.html */
window.ico = function (name, cls) {
  return '<svg class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#ic-' + name + '"/></svg>';
};
