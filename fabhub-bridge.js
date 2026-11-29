/* Fab Hub bridge (optional).
   Include this on YOUR OWN sites (FabBot, Kemist, ...) to let Fab Hub
   remember the exact page + scroll position when reopening the web app.
   It only talks to the parent window; it never reads cookies or storage. */
(function () {
  var last = 0;
  function send() {
    try {
      parent.postMessage({ type: 'fabhub:location', href: location.href, scrollY: window.scrollY || 0 }, '*');
    } catch (e) {}
  }
  function throttled() {
    var n = Date.now();
    if (n - last > 500) { last = n; send(); }
  }
  addEventListener('load', send);
  addEventListener('pageshow', send);
  addEventListener('popstate', send);
  addEventListener('scroll', throttled, { passive: true });

  // Report on history changes too.
  try {
    var push = history.pushState, replace = history.replaceState;
    history.pushState = function () { var r = push.apply(this, arguments); send(); return r; };
    history.replaceState = function () { var r = replace.apply(this, arguments); send(); return r; };
  } catch (e) {}

  // Restore scroll when Fab Hub asks.
  addEventListener('message', function (e) {
    var d = e.data;
    if (d && typeof d === 'object' && d.type === 'fabhub:restore') {
      try { scrollTo(0, Number(d.scrollY) || 0); } catch (err) {}
    }
  });
})();