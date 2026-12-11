/* HOẠT CẢNH MỞ APP (v3 – theo mẫu GIF: nền xanh trầm, logo kim loại vàng)
 * Chạy 1 lần mỗi lần mở app (mỗi phiên). Bấm "Bỏ qua" hoặc chạm 2 lần để vào ngay.
 * Chỉ dùng transform/opacity (chạy trên GPU) nên mượt, không giật.
 * Muốn tắt hẳn: đặt ENABLED = false. Muốn chạy mỗi lần tải lại trang: ONCE_PER_SESSION = false.
 */
(function () {
  'use strict';
  var ENABLED = true;
  var ONCE_PER_SESSION = true;
  var SPEED = 0.73;            // < 1 = chậm hơn. 0.73 ≈ 8,6 giây; 1 ≈ 6,3 giây; 1.5 ≈ 4,2 giây
  if (!ENABLED || !document.body || !Element.prototype.animate) return;
  try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { /* bỏ qua */ }
  try {
    if (ONCE_PER_SESSION && sessionStorage.getItem('vi_intro_seen') === '1') return;
    sessionStorage.setItem('vi_intro_seen', '1');
  } catch (e) { /* trình duyệt chặn bộ nhớ: vẫn chạy */ }

  var CSS = 'html.vi-on, html.vi-on body{overflow:hidden;background:#05303f}\n.vi{position:fixed;inset:0;z-index:9999;overflow:hidden;color:#eaf6fb;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;will-change:opacity;\n background:radial-gradient(50% 30% at 22% 98%,rgba(6,82,110,.75) 0%,rgba(6,82,110,0) 100%),radial-gradient(35% 35% at 100% 58%,rgba(5,72,98,.55) 0%,rgba(5,72,98,0) 100%),radial-gradient(35% 30% at 100% 100%,rgba(1,26,38,.8) 0%,rgba(1,26,38,0) 100%),radial-gradient(55% 40% at 0% 50%,rgba(1,28,42,.85) 0%,rgba(1,28,42,0) 100%),radial-gradient(40% 30% at 50% 45%,rgba(10,70,94,.4) 0%,rgba(10,70,94,0) 100%),linear-gradient(180deg,#073f55 0%,#05334a 28%,#053246 60%,#06384d 100%)}\n.vi-streaks{position:absolute;inset:-10%;width:120%;height:120%;will-change:transform;animation:viDrift 18s ease-in-out infinite alternate}\n@keyframes viDrift{from{transform:translate3d(-1.5%,0,0) rotate(-1deg)}to{transform:translate3d(1.5%,-1%,0) rotate(1deg)}}\n.vi-parts{position:absolute;inset:0}\n.vi-parts i{position:absolute;bottom:-10px;border-radius:50%;background:radial-gradient(circle,#ffe9a8 0%,rgba(255,210,110,.6) 40%,transparent 70%);opacity:0;will-change:transform,opacity;animation:viRise linear infinite}\n@keyframes viRise{0%{transform:translate3d(0,0,0);opacity:0}15%{opacity:.8}85%{opacity:.5}100%{transform:translate3d(var(--dx),-105vh,0);opacity:0}}\n.vi-stage{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}\n.vi-logo{position:relative;width:210px;height:195px;will-change:transform}\n.vi-logo>svg.vi-mark{position:absolute;inset:0;width:100%;height:100%;overflow:visible}\n.vi-orbit{position:absolute;left:50%;top:50%;width:330px;height:330px;margin:-165px 0 0 -165px;opacity:0;overflow:visible}\n.vi-spin{transform-origin:0 0;will-change:transform}\n.vi-flare{position:absolute;left:50%;top:100%;width:420px;height:70px;margin:-20px 0 0 -210px;opacity:0;mix-blend-mode:screen;will-change:transform,opacity;\n background:radial-gradient(50% 6% at 50% 50%,#fff8dc 0%,rgba(255,220,130,.9) 30%,transparent 100%),radial-gradient(35% 40% at 50% 50%,rgba(255,200,90,.45) 0%,transparent 70%)}\n.vi-title{margin-top:34px;text-align:center;opacity:0}\n.vi-title b{display:block;font-size:19px;letter-spacing:.22em;color:#f2cd68;font-weight:800;text-shadow:0 2px 10px rgba(0,0,0,.35)}\n.vi-title span{display:block;margin-top:6px;font-size:12px;color:rgba(234,246,251,.7);letter-spacing:.04em}\n.vi-loader{position:relative;width:200px;height:6px;margin-top:22px;border-radius:6px;background:rgba(160,220,245,.12);box-shadow:inset 0 0 0 1px rgba(160,220,245,.25);opacity:0}\n.vi-bar{position:absolute;inset:0;border-radius:6px;transform-origin:0 50%;transform:scaleX(0);background:linear-gradient(90deg,rgba(120,210,240,.4),#bdf0ff)}\n.vi-headl{position:absolute;top:50%;left:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:radial-gradient(circle,#fff 0%,rgba(150,230,255,.7) 25%,transparent 65%)}\n.vi-pre{position:absolute;inset:0;pointer-events:none;overflow:hidden}\n.vi-c{position:absolute;left:50%;top:calc(50% - 40px)}\n.vi-black{position:absolute;inset:0;background:#01090f}\n.vi-iris{width:150vmax;height:150vmax;margin:-75vmax 0 0 -75vmax;border-radius:50%;background:radial-gradient(circle closest-side,transparent 0,transparent 2%,rgba(2,11,19,.85) 3.6%,#020b13 5%);will-change:transform,opacity}\n.vi-spark{width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;opacity:0;background:radial-gradient(circle,#fff 0%,#fff2c6 35%,#ffc457 70%,transparent 100%);box-shadow:0 0 24px 8px rgba(255,205,100,.55),0 0 70px 24px rgba(255,180,60,.25)}\n.vi-cross{width:360px;height:2px;margin:-1px 0 0 -180px;opacity:0;background:linear-gradient(90deg,transparent,#ffe3a0 45%,#fff 50%,#ffe3a0 55%,transparent)}\n.vi-ring{width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;opacity:0;box-shadow:0 0 0 2px rgba(255,225,150,.9),0 0 18px 4px rgba(255,200,90,.45),inset 0 0 18px 4px rgba(255,200,90,.3)}\n.vi-ring.r2{box-shadow:0 0 0 1px rgba(170,230,255,.8),0 0 14px 3px rgba(120,210,255,.35)}\n.vi-burst i{position:absolute;left:-2px;top:-2px;width:4px;height:4px;border-radius:50%;opacity:0;background:#ffe7a6;box-shadow:0 0 8px 2px rgba(255,200,90,.7)}\n.vi-skip{position:absolute;right:16px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:3;font:inherit;font-size:13px;color:rgba(234,246,251,.75);background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:99px;padding:6px 14px;cursor:pointer}\n';
  var HTML = '<svg class="vi-streaks" viewBox="0 0 1000 1000" preserveAspectRatio="none"><defs><linearGradient id="viSk" x1="0" x2="1"><stop offset="0" stop-color="#5fb8d8" stop-opacity="0"/><stop offset=".55" stop-color="#86d0ec" stop-opacity=".45"/><stop offset="1" stop-color="#5fb8d8" stop-opacity="0"/></linearGradient><filter id="viB1" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter><filter id="viB2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter></defs>\n<path d="M-50 980 C 250 760, 620 900, 1050 600" stroke="url(#viSk)" stroke-width="60" fill="none" filter="url(#viB2)" opacity=".35"/><path d="M-50 960 C 260 770, 620 900, 1050 620" stroke="url(#viSk)" stroke-width="4" fill="none" filter="url(#viB1)"/><path d="M-50 958 C 260 768, 620 898, 1050 618" stroke="#c8f2ff" stroke-width="1.2" fill="none" opacity=".55"/><path d="M-50 1010 C 300 830, 650 930, 1050 700" stroke="url(#viSk)" stroke-width="2" fill="none" opacity=".5"/><path d="M120 -40 C 40 200, 60 420, 260 560" stroke="url(#viSk)" stroke-width="2" fill="none" filter="url(#viB1)" opacity=".35"/><path d="M500 -50 C 820 60, 980 220, 1060 420" stroke="url(#viSk)" stroke-width="40" fill="none" filter="url(#viB2)" opacity=".25"/></svg>\n<div class="vi-parts" id="viParticles"></div>\n<div class="vi-stage"><div class="vi-logo" id="viLogo">\n<svg class="vi-orbit" id="viOrbit" viewBox="0 0 330 330"><defs><radialGradient id="viHG"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#ffe7a0" stop-opacity=".9"/><stop offset="1" stop-color="#ffc85a" stop-opacity="0"/></radialGradient></defs><g transform="translate(165 165) rotate(-22) scale(1 .8)"><g class="vi-spin" id="viSpin"><circle r="150" fill="none" stroke="#ffd572" stroke-width="1.2" pathLength="100" stroke-dasharray="34 66" opacity=".22"/><circle r="150" fill="none" stroke="#ffd98a" stroke-width="2.2" pathLength="100" stroke-dasharray="18 82" stroke-dashoffset="-16" opacity=".55"/><circle r="150" fill="none" stroke="#fff1c4" stroke-width="3.2" pathLength="100" stroke-dasharray="6 94" stroke-dashoffset="-28" stroke-linecap="round"/><circle id="viHead" cx="0" cy="0" r="16" fill="url(#viHG)"/></g></g></svg>\n<svg class="vi-mark" viewBox="-6 -6 864 803"><defs><linearGradient id="viGF" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="#fff1b3"/><stop offset=".35" stop-color="#f2c75a"/><stop offset=".7" stop-color="#d49a2e"/><stop offset="1" stop-color="#a86f17"/></linearGradient><linearGradient id="viGS" x1="0" x2="1"><stop offset="0" stop-color="#ffe9a6"/><stop offset="1" stop-color="#ffcf5e"/></linearGradient><linearGradient id="viSh" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="viBG" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="22"/></filter>\n<g id="viShapes"><path pathLength="1" d="M10,85 L91,55 Q131.5,260 222,393 Q324,303 327,77 L327,13 L410,13 L410,197 Q417.5,348.5 191,514 Q57.5,354.5 10,85 Z"/><path pathLength="1" d="M447,10 Q663.5,10 842,86 L810,221 L735,196 L745,141 Q639,109 533,101 L535,185 Q668,199 801,253 L770,335 Q664.5,286 557,273 Q604,375 711,445 L666,515 Q453,378 444,197 Z"/><path pathLength="1" d="M429,291 Q496,416 615,525 L648,542 L537,667 L474,614 L518,554 L429,470 L340,554 L384,614 L321,667 L210,542 L243,525 Q362,416 429,291 Z"/><path pathLength="1" d="M429,650 L493,714 L429,778 L365,714 Z"/></g><clipPath id="viClip"><use href="#viShapes"/></clipPath></defs>\n<use href="#viShapes" id="viGhost" fill="#3e8aa6" opacity="0"/><use href="#viShapes" id="viGlow" fill="#ffc94d" filter="url(#viBG)" opacity="0"/><image href="img/vae-metal.webp" id="viFill" x="-6" y="-6" width="864" height="803" opacity="0"/><use href="#viShapes" id="viStroke" fill="none" stroke="url(#viGS)" stroke-width="7" stroke-linejoin="round" stroke-dasharray="1 1" stroke-dashoffset="1" opacity="0"/>\n<g clip-path="url(#viClip)"><rect id="viShine" x="0" y="-80" width="240" height="960" fill="url(#viSh)" opacity="0" transform="translate(-300 0) skewX(-18)"/></g></svg>\n<div class="vi-flare" id="viFlare"></div></div>\n<div class="vi-title" id="viTitle"><b>SAG &amp; ATVSLĐ</b><span>Check list hằng ngày · VAECO HAN</span></div>\n<div class="vi-loader" id="viLoader"><div class="vi-bar" id="viBar"></div><div class="vi-headl" id="viHeadL"></div></div></div>\n<div class="vi-pre"><div class="vi-c vi-iris" id="viIris"></div><div class="vi-black" id="viBlack"></div><div class="vi-c vi-ring" id="viRing"></div><div class="vi-c vi-ring r2" id="viRing2"></div><div class="vi-c vi-cross" id="viCrossH"></div><div class="vi-c vi-cross" id="viCrossV" style="transform:rotate(90deg)"></div><div class="vi-c vi-burst" id="viBurst"></div><div class="vi-c vi-spark" id="viSpark"></div></div>\n<button class="vi-skip" id="viSkip" type="button">Bỏ qua ›</button>';

  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  var root = document.createElement('div'); root.id = 'vIntro'; root.className = 'vi'; root.setAttribute('aria-hidden', 'true');
  root.innerHTML = HTML;
  document.body.appendChild(root);
  document.documentElement.classList.add('vi-on');

  var $ = function (id) { return document.getElementById(id); };
  var T = function (ms) { return ms / SPEED; };
  var EO = 'cubic-bezier(.22,1,.36,1)', EIO = 'cubic-bezier(.65,0,.35,1)';
  var anims = [], BASE = 0, done = false;
  function A(el, frames, start, dur, easing, extra) {
    var o = { delay: T(start + BASE), duration: T(dur), easing: easing || EO, fill: 'both' };
    if (extra) for (var k in extra) o[k] = extra[k];
    var a = el.animate(frames, o); anims.push(a); return a;
  }

  /* hạt bụi vàng nền */
  var P = $('viParticles');
  for (var i = 0; i < 16; i++) {
    var s = document.createElement('i'), z = 2 + Math.random() * 3;
    s.style.cssText = 'left:' + (Math.random() * 100) + '%;width:' + z + 'px;height:' + z + 'px;--dx:' + Math.round(Math.random() * 80 - 40) + 'px;animation-duration:' + (9 + Math.random() * 9).toFixed(1) + 's;animation-delay:' + (-Math.random() * 15).toFixed(1) + 's';
    P.appendChild(s);
  }
  var ang = 0.34 * 2 * Math.PI;
  $('viHead').setAttribute('cx', (150 * Math.cos(ang)).toFixed(2));
  $('viHead').setAttribute('cy', (150 * Math.sin(ang)).toFixed(2));

  /* CHẶNG 0: mở app – đốm sáng lóe, màn đen mở ra */
  A($('viSpark'), [{ opacity: 0, transform: 'scale(0)' }, { opacity: 1, transform: 'scale(1)', offset: .35 }, { opacity: 1, transform: 'scale(.8)', offset: .6 }, { opacity: 1, transform: 'scale(2.6)', offset: .78 }, { opacity: 0, transform: 'scale(.4)' }], 150, 1100, 'ease-in-out');
  A($('viCrossH'), [{ opacity: 0, transform: 'scaleX(0)' }, { opacity: 1, transform: 'scaleX(1)', offset: .55 }, { opacity: 0, transform: 'scaleX(1.6)' }], 350, 900);
  A($('viCrossV'), [{ opacity: 0, transform: 'rotate(90deg) scaleX(0)' }, { opacity: .7, transform: 'rotate(90deg) scaleX(.45)', offset: .55 }, { opacity: 0, transform: 'rotate(90deg) scaleX(.7)' }], 400, 850);
  A($('viBlack'), [{ opacity: 1 }, { opacity: 0 }], 700, 120, 'linear');
  A($('viIris'), [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(60)', opacity: 1, offset: .92 }, { transform: 'scale(60)', opacity: 0 }], 720, 1100, 'cubic-bezier(.6,0,.25,1)');
  A($('viRing'), [{ opacity: 0, transform: 'scale(.1)' }, { opacity: 1, transform: 'scale(.3)', offset: .05 }, { opacity: 0, transform: 'scale(7)' }], 720, 900, 'cubic-bezier(.2,.7,.3,1)');
  A($('viRing2'), [{ opacity: 0, transform: 'scale(.1)' }, { opacity: .9, transform: 'scale(.3)', offset: .05 }, { opacity: 0, transform: 'scale(5)' }], 840, 900, 'cubic-bezier(.2,.7,.3,1)');
  var burst = $('viBurst');
  for (var j = 0; j < 16; j++) {
    var d = document.createElement('i'); burst.appendChild(d);
    var a = (j / 16) * Math.PI * 2 + Math.random() * .3, dist = 90 + Math.random() * 120, x = Math.cos(a) * dist, y = Math.sin(a) * dist;
    A(d, [{ opacity: 0, transform: 'translate3d(0,0,0)' }, { opacity: 1, transform: 'translate3d(' + x * .25 + 'px,' + y * .25 + 'px,0)', offset: .15 }, { opacity: 0, transform: 'translate3d(' + x + 'px,' + y + 'px,0) scale(.3)' }], 720 + Math.random() * 80, 800 + Math.random() * 300, 'cubic-bezier(.15,.8,.3,1)');
  }

  /* CHẶNG 1: logo */
  BASE = 1100;
  A($('viGhost'), [{ opacity: 0 }, { opacity: .2 }], 200, 700, 'ease-out');
  A($('viGhost'), [{ opacity: .2 }, { opacity: 0 }], 1900, 600, 'ease-in', { fill: 'forwards' });
  A($('viOrbit'), [{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1, offset: .78 }, { opacity: 0 }], 450, 2600, 'linear');
  A($('viSpin'), [{ transform: 'rotate(-40deg)' }, { transform: 'rotate(560deg)' }], 450, 2600, 'cubic-bezier(.4,0,.2,1)');
  A($('viStroke'), [{ opacity: 0 }, { opacity: 1 }], 650, 300, 'linear');
  A($('viStroke'), [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 650, 1400, EIO);
  A($('viStroke'), [{ opacity: 1 }, { opacity: 0 }], 2200, 600, 'ease-out', { fill: 'forwards' });
  A($('viFill'), [{ opacity: 0 }, { opacity: 1 }], 1700, 800, 'ease-out');
  A($('viGlow'), [{ opacity: 0 }, { opacity: .9, offset: .5 }, { opacity: .4 }], 1700, 1300, 'ease-in-out');
  A($('viShine'), [{ opacity: 0, transform: 'translate(-300px,0) skewX(-18deg)' }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .8 }, { opacity: 0, transform: 'translate(1100px,0) skewX(-18deg)' }], 2300, 900, 'cubic-bezier(.45,0,.25,1)');
  A($('viFlare'), [{ opacity: 0, transform: 'scaleX(.15)' }, { opacity: 1, transform: 'scaleX(1)', offset: .35 }, { opacity: 0, transform: 'scaleX(1.15)' }], 2500, 1000, 'ease-out');
  A($('viTitle'), [{ opacity: 0, transform: 'translate3d(0,10px,0)' }, { opacity: 1, transform: 'translate3d(0,0,0)' }], 2700, 700);
  A($('viLoader'), [{ opacity: 0 }, { opacity: 1 }], 3000, 300, 'ease-out');
  A($('viBar'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 3150, 1250, EIO);
  A($('viHeadL'), [{ transform: 'translateX(0)' }, { transform: 'translateX(200px)' }], 3150, 1250, EIO);
  A($('viLoader'), [{ opacity: 1 }, { opacity: 0 }], 4400, 300, 'ease-in', { fill: 'forwards' });

  /* CHẶNG 2: mở vào app – logo phóng nhẹ, lớp intro mờ dần */
  A($('viLogo'), [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }], 4500, 700, 'cubic-bezier(.5,0,.2,1)');
  var out = A(root, [{ opacity: 1 }, { opacity: 0 }], 4550, 650, 'ease-in-out');

  function finish() {
    if (done) return; done = true;
    root.remove(); st.remove();
    document.documentElement.classList.remove('vi-on');
  }
  function skip() {
    if (done) return;
    anims.forEach(function (x) { try { x.cancel(); } catch (e) { /* bỏ qua */ } });
    root.animate([{ opacity: getComputedStyle(root).opacity }, { opacity: 0 }], { duration: 250, easing: 'ease-out', fill: 'forwards' }).finished.then(finish, finish);
  }
  out.finished.then(finish, finish);
  $('viSkip').addEventListener('click', skip);
  root.addEventListener('dblclick', skip);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') skip(); });
  setTimeout(finish, T(BASE + 6000) + 2000); // chốt an toàn: không bao giờ kẹt màn intro
})();
