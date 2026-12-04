(function () {
  var DEFAULTS = { enabled: true, life: 700, width: 7, glow: 18, size: 7, hidecur: true, color: '#ff1a1a' };
  var KEYS = ['life', 'width', 'glow', 'size'];
  var UNITS = { life: ' ms', width: ' px', glow: '', size: ' px' };
  var s = {};
  for (var key in DEFAULTS) { s[key] = DEFAULTS[key]; }

  function $(id) { return document.getElementById(id); }

  function render() {
    KEYS.forEach(function (k) {
      $(k).value = s[k];
      $('o-' + k).textContent = s[k] + UNITS[k];
    });
    $('enabled').checked = !!s.enabled;
    $('hidecur').checked = !!s.hidecur;
    $('color').value = s.color;
  }

  function put(obj) {
    for (var k in obj) { s[k] = obj[k]; }
    chrome.storage.sync.set(obj);
  }

  chrome.storage.sync.get(DEFAULTS, function (v) {
    for (var k in v) { s[k] = v[k]; }
    render();
  });

  KEYS.forEach(function (k) {
    $(k).addEventListener('input', function (e) {
      var o = {};
      o[k] = Number(e.target.value);
      $('o-' + k).textContent = o[k] + UNITS[k];
      put(o);
    });
  });
  $('enabled').addEventListener('change', function (e) { put({ enabled: e.target.checked }); });
  $('hidecur').addEventListener('change', function (e) { put({ hidecur: e.target.checked }); });
  $('color').addEventListener('input', function (e) { put({ color: e.target.value }); });
  $('reset').addEventListener('click', function () {
    for (var k in DEFAULTS) { s[k] = DEFAULTS[k]; }
    chrome.storage.sync.set(DEFAULTS);
    render();
  });
})();
