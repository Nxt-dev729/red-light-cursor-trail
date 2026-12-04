(function () {
  if (window.__redLaserTrail) { return; }
  window.__redLaserTrail = true;

  var DEFAULTS = { enabled: true, life: 700, width: 7, glow: 18, size: 7, hidecur: true, color: '#ff1a1a' };
  var s = {};
  for (var key in DEFAULTS) { s[key] = DEFAULTS[key]; }

  var host = null, canvas = null, ctx = null, styleEl = null;
  var dpr = 1, W = 0, H = 0;
  var pts = [];
  var hx = 0, hy = 0, visible = false, running = false;
  var rgb = [255, 26, 26];

  function parseColor(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) { return [255, 26, 26]; }
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function applyCursorStyle() {
    var want = s.enabled && s.hidecur;
    if (want && !styleEl) {
      styleEl = document.createElement('style');
      styleEl.textContent = 'html, html * { cursor: none !important; }';
      (document.head || document.documentElement).appendChild(styleEl);
    } else if (!want && styleEl) {
      styleEl.remove();
      styleEl = null;
    }
  }

  function ensureCanvas() {
    if (canvas) { return; }
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:2147483647;pointer-events:none;';
    var root = host.attachShadow({ mode: 'closed' });
    canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none;';
    root.appendChild(canvas);
    document.documentElement.appendChild(host);
    ctx = canvas.getContext('2d');
    resize();
  }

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

  function onMove(e) {
    if (!s.enabled) { return; }
    ensureCanvas();
    var list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    if (!list.length) { list = [e]; }
    for (var i = 0; i < list.length; i++) { add(list[i].clientX, list[i].clientY); }
    kick();
  }

  window.addEventListener('pointermove', onMove, { passive: true, capture: true });
  window.addEventListener('pointerdown', onMove, { passive: true, capture: true });
  window.addEventListener('resize', resize);
  document.documentElement.addEventListener('mouseleave', function () {
    visible = false;
    kick();
  });

  function applySettings(next) {
    for (var k in next) { s[k] = next[k]; }
    rgb = parseColor(s.color);
    applyCursorStyle();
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
