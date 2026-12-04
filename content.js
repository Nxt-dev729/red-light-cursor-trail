(function () {
  if (window.__redLaserTrail) { return; }
  window.__redLaserTrail = true;

  // Only the top page of each tab/popup draws the laser. Embedded frames
  // (login buttons, captchas, payment forms) send their mouse position up to it.
  var isTop = (window.parent === window);
  var MSG = 1;

  var DEFAULTS = { enabled: true, life: 700, width: 7, glow: 18, size: 7, hidecur: true, color: '#ff1a1a' };
  var s = {};
  for (var key in DEFAULTS) { s[key] = DEFAULTS[key]; }

  var host = null, canvas = null, ctx = null;
  var dpr = 1, W = 0, H = 0;
  var pts = [];
  var hx = 0, hy = 0, visible = false, running = false;
  var rgb = [255, 26, 26];
  var lastRaise = 0;

  /* ---------- styles: hidden cursor ---------- */

  function mkSheet(css) {
    try { var sh = new CSSStyleSheet(); sh.replaceSync(css); return sh; } catch (e) { return null; }
  }
  var cursorSheet = mkSheet('html, * { cursor: none !important; }');

  var targets = [document];           // the page plus every shadow root we have found
  var seen = new WeakSet();

  function setSheet(target, sheet, on) {
    if (!sheet) { return; }
    try {
      var cur = Array.prototype.slice.call(target.adoptedStyleSheets || []);
      var i = cur.indexOf(sheet);
      if (on && i < 0) { cur.push(sheet); target.adoptedStyleSheets = cur; }
      else if (!on && i >= 0) { cur.splice(i, 1); target.adoptedStyleSheets = cur; }
    } catch (e) {}
  }
  function styleTarget(t) {
    setSheet(t, cursorSheet, s.enabled && s.hidecur);
  }
  function applyStyles() {
    for (var i = 0; i < targets.length; i++) { styleTarget(targets[i]); }
  }

  // Sites such as GitHub build parts of the page inside shadow roots, which the
  // page-wide rule cannot reach. Find those roots and give them the same rules.
  function getShadow(el) {
    try {
      if (typeof chrome !== 'undefined' && chrome.dom && chrome.dom.openOrClosedShadowRoot) {
        return chrome.dom.openOrClosedShadowRoot(el);
      }
    } catch (e) {}
    return el.shadowRoot || null;
  }
  var mo = null, queue = [], qTimer = null;
  function adoptRoot(sr) {
    if (seen.has(sr) || targets.length > 3000) { return; }
    seen.add(sr);
    targets.push(sr);
    styleTarget(sr);
    if (mo) { try { mo.observe(sr, { childList: true, subtree: true }); } catch (e) {} }
    scan(sr);
  }
  function scan(node) {
    if (node.nodeType === 1) { var own = getShadow(node); if (own) { adoptRoot(own); } }
    if (!node.querySelectorAll) { return; }
    var all = node.querySelectorAll('*');
    for (var j = 0; j < all.length && j < 6000; j++) {
      var sr = getShadow(all[j]);
      if (sr) { adoptRoot(sr); }
    }
  }
  function flush() {
    qTimer = null;
    var q = queue; queue = [];
    for (var i = 0; i < q.length && i < 400; i++) { scan(q[i]); }
  }
  function startObserver() {
    if (mo) { return; }
    mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) { if (added[j].nodeType === 1) { queue.push(added[j]); } }
      }
      if (queue.length && !qTimer) { qTimer = setTimeout(flush, 250); }
    });
    mo.observe(document, { childList: true, subtree: true });
    scan(document);
    document.addEventListener('DOMContentLoaded', function () { scan(document); });
    window.addEventListener('load', function () { scan(document); });
  }

  /* ---------- the laser canvas ---------- */

  function parseColor(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) { return [255, 26, 26]; }
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function ensureCanvas() {
    if (canvas || !isTop) { return; }
    host = document.createElement('div');
    host.setAttribute('popover', 'manual');
    host.style.cssText = 'all:initial!important;display:block!important;position:fixed!important;' +
      'top:0!important;left:0!important;width:100vw!important;height:100vh!important;margin:0!important;' +
      'padding:0!important;border:0!important;background:transparent!important;overflow:hidden!important;' +
      'pointer-events:none!important;z-index:2147483647!important;';
    var root = host.attachShadow({ mode: 'closed' });
    canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none;';
    root.appendChild(canvas);
    document.documentElement.appendChild(host);
    // Top layer: stays above login dialogs, modals and dropdown lists.
    try { host.showPopover(); } catch (e) {}
    ctx = canvas.getContext('2d');
    resize();
  }

  // Anything opened after our layer (dialog, popover, dropdown list) would cover
  // it, so put ours back in front.
  function maybeRaise(now, force) {
    if (!host || !host.showPopover) { return; }
    if (!force && now - lastRaise < 700) { return; }
    lastRaise = now;
    try {
      var open = document.querySelectorAll('dialog[open], [popover]:popover-open').length;
      if (open > 1) { host.hidePopover(); host.showPopover(); }
    } catch (e) {}
  }
  function raiseSoon() { setTimeout(function () { maybeRaise(performance.now(), true); }, 40); }

  function resize() {
    if (!canvas) { return; }
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    kick();
  }

  function add(x, y) {
    pts.push({ x: x, y: y, t: performance.now() });
    if (pts.length > 800) { pts.shift(); }
    hx = x; hy = y; visible = true;
  }

  function kick() {
    if (!running && canvas) {
      running = true;
      requestAnimationFrame(frame);
    }
  }

  function rgba(r, g, b, a) {
    return 'rgba(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ',' + a + ')';
  }

  function frame(now) {
    ctx.clearRect(0, 0, W, H);
    if (!s.enabled) { pts.length = 0; visible = false; running = false; return; }

    var life = s.life;
    while (pts.length && now - pts[0].t > life) { pts.shift(); }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = rgba(rgb[0], rgb[1], rgb[2], 0.95);
    ctx.shadowBlur = s.glow * dpr;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i];
      var k = 1 - (now - b.t) / life;
      if (k <= 0) { continue; }
      var mix = 0.5 * k * k * k;
      ctx.strokeStyle = rgba(
        rgb[0] + (255 - rgb[0]) * mix,
        rgb[1] + (255 - rgb[1]) * mix,
        rgb[2] + (255 - rgb[2]) * mix,
        (0.12 + 0.88 * k).toFixed(3)
      );
      ctx.lineWidth = Math.max(0.6, s.width * k);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    if (visible) {
      ctx.shadowBlur = s.glow * 1.6 * dpr;
      ctx.fillStyle = rgba(rgb[0], rgb[1], rgb[2], 1);
      ctx.beginPath();
      ctx.arc(hx, hy, s.size, 0, 6.2832);
      ctx.fill();
      ctx.shadowBlur = 0;
      var g = ctx.createRadialGradient(hx, hy, 0, hx, hy, s.size * 0.65);
      g.addColorStop(0, 'rgba(255,242,242,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(hx, hy, s.size * 0.65, 0, 6.2832);
      ctx.fill();
    }

    if (pts.length) {
      requestAnimationFrame(frame);
    } else {
      running = false;
    }
  }

  /* ---------- pointer input, including from embedded frames ---------- */

  // list = [[x, y], ...] in this frame's own coordinates.
  function emit(list, leave) {
    if (isTop) {
      if (leave) { visible = false; kick(); return; }
      ensureCanvas();
      if (!canvas) { return; }
      for (var i = 0; i < list.length; i++) { add(list[i][0], list[i][1]); }
      maybeRaise(performance.now(), false);
      kick();
    } else {
      try { window.parent.postMessage({ __redLaserTrail: MSG, pts: list, leave: !!leave }, '*'); } catch (e) {}
    }
  }

  function onMove(e) {
    if (!s.enabled) { return; }
    var evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    if (!evs.length) { evs = [e]; }
    var list = [];
    for (var i = 0; i < evs.length; i++) { list.push([evs[i].clientX, evs[i].clientY]); }
    emit(list, false);
  }

  function findFrame(win) {
    var els = document.querySelectorAll('iframe, frame');
    for (var i = 0; i < els.length; i++) {
      if (els[i].contentWindow === win) { return els[i]; }
    }
    return null;
  }

  // A frame below us reports its mouse position; shift it by the frame's place on our page.
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.__redLaserTrail !== MSG || !s.enabled) { return; }
    if (d.leave) { emit([], true); return; }
    var el = findFrame(e.source);
    if (!el || !Array.isArray(d.pts)) { return; }
    var r = el.getBoundingClientRect();
    var ox = r.left + el.clientLeft, oy = r.top + el.clientTop;
    var out = [];
    for (var i = 0; i < d.pts.length && i < 100; i++) {
      var p = d.pts[i];
      var x = p && Number(p[0]), y = p && Number(p[1]);
      if (isFinite(x) && isFinite(y)) { out.push([x + ox, y + oy]); }
    }
    emit(out, false);
  });

  // Dropdown lists, date, time and color pickers are drawn by the browser itself, outside the page. While one is
  // open the page gets no mouse events, so hide the frozen dot until the mouse moves again.
  function isNativePopup(t) {
    var el = t && t.closest ? t.closest('select, input') : null;
    if (!el) { return false; }
    if (el.tagName === 'SELECT') {
      return !(el.multiple || el.size > 1);
    }
    return /^(date|time|datetime-local|month|week|color)$/.test(el.type);
  }
  window.addEventListener('mousedown', function (e) {
    if (!s.enabled) { return; }
    var t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (isNativePopup(t)) { emit([], true); }
  }, { capture: true, passive: true });
  window.addEventListener('contextmenu', function () { if (s.enabled) { emit([], true); } }, { capture: true, passive: true });

  window.addEventListener('pointermove', onMove, { passive: true, capture: true });
  window.addEventListener('pointerdown', function (e) { onMove(e); raiseSoon(); }, { passive: true, capture: true });
  window.addEventListener('toggle', raiseSoon, true);
  window.addEventListener('resize', resize);
  document.documentElement.addEventListener('mouseleave', function () { emit([], true); });

  // Fullscreen shows only the fullscreen element, so carry the laser inside it.
  document.addEventListener('fullscreenchange', function () {
    if (!host) { return; }
    var fe = document.fullscreenElement;
    var ok = fe && !/^(VIDEO|IFRAME|IMG|CANVAS)$/.test(fe.tagName);
    var target = ok ? fe : document.documentElement;
    if (host.parentNode !== target) {
      target.appendChild(host);
      try { host.showPopover(); } catch (e) {}
    }
  });

  /* ---------- settings ---------- */

  function applySettings(next) {
    for (var k in next) { s[k] = next[k]; }
    rgb = parseColor(s.color);
    applyStyles();
    if (s.enabled && s.hidecur) { startObserver(); }
    if (!s.enabled) { pts.length = 0; visible = false; }
    kick();
  }

  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(DEFAULTS, function (v) { applySettings(v || {}); });
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'sync') { return; }
        var next = {};
        for (var k in changes) { next[k] = changes[k].newValue; }
        applySettings(next);
      });
    } else {
      applySettings({});
    }
  } catch (err) {
    applySettings({});
  }
})();
