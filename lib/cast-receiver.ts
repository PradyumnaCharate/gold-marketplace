import { sanitizeTheme } from "./theme";
import type { Shop } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The Cast web receiver: a self-contained page (CAF v3) that shows one full-screen picture with a gentle crossfade and obeys
 * show / next / prev / zoom / clear on the custom namespace. It needs no login: images are short-lived signed urls on this same origin.
 * Only urls under /api/cast/media/ of this origin are ever shown, whoever the sender is.
 */
export function receiverHtml(shop: Pick<Shop, "name" | "logoUrl" | "theme">, namespace: string): string {
  const t = sanitizeTheme(shop.theme);
  const logo = shop.logoUrl && /^https?:\/\//i.test(shop.logoUrl) ? shop.logoUrl : "";
  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(shop.name)} on your TV</title>
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%;background:#000;color:#fff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;overflow:hidden}
#idle{position:fixed;inset:0;display:grid;place-content:center;gap:18px;text-align:center;background:${t["--green"]};color:${t["--on-green"]};transition:opacity .6s}
#idle img{max-width:30vw;max-height:30vh;margin:0 auto;object-fit:contain}
#idle h1{margin:0;font-size:4vw;font-weight:600}
#idle p{margin:0;font-size:1.8vw;color:${t["--gold-soft"]}}
.layer{position:fixed;inset:0;display:grid;place-items:center;opacity:0;transition:opacity .8s ease}
.layer.on{opacity:1}
.layer img{max-width:100%;max-height:100%;object-fit:contain;transition:transform .5s ease;transform-origin:center}
#cap{position:fixed;left:0;right:0;bottom:0;padding:2.2vh 3vw;background:linear-gradient(transparent,rgba(0,0,0,.75));font-size:2.2vw;opacity:0;transition:opacity .6s}
#cap.on{opacity:1}#cap b{display:block;font-size:2.8vw}
@media (prefers-reduced-motion:reduce){.layer,.layer img,#idle,#cap{transition:none}}
</style>
</head>
<body>
<div id="idle" role="status"><div>${logo ? `<img src="${esc(logo)}" alt="">` : ""}<h1>${esc(shop.name)}</h1></div><p>Ready to show your pieces</p></div>
<div class="layer" id="a"><img alt=""></div>
<div class="layer" id="b"><img alt=""></div>
<div id="cap" aria-live="polite"></div>
<script src="https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js" async></script>
<script>
(function () {
  var NS = ${JSON.stringify(namespace)};
  var layers = [document.getElementById('a'), document.getElementById('b')];
  var idle = document.getElementById('idle');
  var cap = document.getElementById('cap');
  var list = [], index = 0, front = 0, zoom = 1;
  function allowed(u) {
    try { var x = new URL(u, location.href); return x.origin === location.origin && x.pathname.indexOf('/api/cast/media/') === 0; } catch (e) { return false; }
  }
  function paint(item) {
    if (!item || !allowed(item.url)) return;
    var next = 1 - front, img = layers[next].querySelector('img');
    img.onload = function () {
      layers[next].classList.add('on'); layers[front].classList.remove('on'); front = next; idle.style.opacity = 0;
      zoom = 1; img.style.transform = 'scale(1)';
      cap.innerHTML = ''; var b = document.createElement('b'); b.textContent = item.title || ''; cap.appendChild(b); cap.appendChild(document.createTextNode(item.caption || ''));
      cap.classList.toggle('on', !!(item.title || item.caption));
    };
    img.src = item.url;
  }
  function handle(m) {
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'show') {
      list = Array.isArray(m.items) && m.items.length ? m.items : [{ url: m.imageUrl, title: m.title, caption: m.caption }];
      index = typeof m.index === 'number' && m.index >= 0 && m.index < list.length ? m.index : 0;
      paint({ url: m.imageUrl || list[index].url, title: m.title, caption: m.caption });
    } else if (m.type === 'next' || m.type === 'prev') {
      if (list.length < 2) return;
      index = (index + (m.type === 'next' ? 1 : list.length - 1)) % list.length; paint(list[index]);
    } else if (m.type === 'zoom') {
      zoom = Math.min(3, Math.max(1, Number(m.level) || 1)); layers[front].querySelector('img').style.transform = 'scale(' + zoom + ')';
    } else if (m.type === 'clear') {
      layers.forEach(function (l) { l.classList.remove('on'); }); cap.classList.remove('on'); idle.style.opacity = 1; list = [];
    }
  }
  window.__castHandle = handle;
  function start() {
    if (!window.cast || !cast.framework) return;
    var ctx = cast.framework.CastReceiverContext.getInstance();
    var opts = new cast.framework.CastReceiverOptions();
    opts.customNamespaces = {}; opts.customNamespaces[NS] = cast.framework.system.MessageType.JSON;
    opts.disableIdleTimeout = true;
    ctx.addCustomMessageListener(NS, function (ev) { handle(ev.data); });
    ctx.start(opts);
  }
  var s = document.querySelector('script[src*="caf_receiver"]');
  if (window.cast && cast.framework) start(); else if (s) s.addEventListener('load', start);
})();
</script>
</body>
</html>
`;
}
