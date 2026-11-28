/* ============================================================
   康健慧 · 个人主页
   只保留必要交互：开场动画 / 主题 / 视差 / 滚动高亮 / 灯箱 / 复制 / 打印
   ============================================================ */
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------
     开场动画
  ------------------------------------------------------------ */
  var introTimer = null;
  var introDone = false;

  function hideIntro(instant) {
    if (introDone) return;
    introDone = true;
    var intro = $("#intro");
    if (introTimer) { clearTimeout(introTimer); introTimer = null; }
    document.body.classList.remove("intro-open");
    if (window.DSHGL) { try { window.DSHGL.stopIntro(); } catch (e) {} }
    if (intro) {
      intro.classList.add("is-hide");
      setTimeout(function () { if (intro.parentNode) intro.parentNode.removeChild(intro); }, instant ? 80 : 850);
    }
    startReveal();
    // 带锚点进入时，开场结束后再定位（避免被 overflow:hidden 截住）
    if (location.hash) {
      var target = null;
      try { target = document.querySelector(location.hash); } catch (e) {}
      if (target) {
        setTimeout(function () {
          var y = target.getBoundingClientRect().top + window.pageYOffset - 84;
          window.scrollTo({ top: y, behavior: "auto" });
        }, instant ? 0 : 60);
      }
    }
  }

  function initIntro() {
    if (window.DSHGL && window.DSHGL.initIntroMark) {
      try { window.DSHGL.initIntroMark(); } catch (e) {}
    }
    var load = $("#introLoad");
    if (load) {
      var loadStart = performance.now();
      (function tickLoad() {
        if (introDone) return;
        var p = Math.min(100, Math.round((performance.now() - loadStart) / 18));
        load.textContent = p < 10 ? "00" + p : (p < 100 ? "0" + p : "100");
        if (p < 100) requestAnimationFrame(tickLoad);
      })();
    }
    var skip = $("#introSkip");
    if (skip) skip.addEventListener("click", function () { hideIntro(false); });
    // 开场约 2.6 秒：进度条走满 + 文字落位后淡出
    introTimer = setTimeout(function () { hideIntro(reduceMotion); }, reduceMotion ? 300 : 2600);
    document.addEventListener("keydown", function (e) {
      if (!introDone && (e.key === "Escape" || e.key === "Enter" || e.key === " ")) hideIntro(false);
    });
  }

  /* ------------------------------------------------------------
     主题
  ------------------------------------------------------------ */
  var SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>';

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    var btn = $("#themeToggle");
    if (btn) {
      btn.innerHTML = theme === "dark" ? SUN : MOON;
      btn.setAttribute("aria-label", theme === "dark" ? "切换到浅色模式" : "切换到深色模式");
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#070809" : "#f2ecdf");
    if (window.setSkyTheme) window.setSkyTheme(theme);
  }

  function initTheme() {
    /* 进入页面默认深色；只有主动点击切换才进入浅色 */
    applyTheme("dark");
    var btn = $("#themeToggle");
    if (btn) {
      btn.addEventListener("click", function () {
        var next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        applyTheme(next);
      });
    }
  }

  /* ------------------------------------------------------------
     导航 / 滚动（进度条 · 视差 · 高亮 · 返回顶部）
  ------------------------------------------------------------ */
  var sections = [];
  var navLinks = [];

  function initNav() {
    sections = $$("main section[id]").filter(function (sec) { return sec.id !== "journey"; });
    navLinks = $$("#navLinks a").map(function (a) {
      return { a: a, id: a.getAttribute("href").slice(1) };
    });

    var burger = $("#navBurger");
    var links = $("#navLinks");
    if (burger && links) {
      var burgerIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="3" y1="7" x2="21" y2="7"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="17" x2="21" y2="17"/></svg>';
      var closeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
      function setMenu(open) {
        links.classList.toggle("open", open);
        burger.setAttribute("aria-expanded", String(open));
        burger.setAttribute("aria-label", open ? "关闭菜单" : "打开菜单");
        burger.innerHTML = open ? closeIcon : burgerIcon;
        document.body.classList.toggle("nav-open", open);
      }
      burger.addEventListener("click", function () {
        setMenu(!links.classList.contains("open"));
      });
      links.addEventListener("click", function (e) {
        if (e.target.tagName === "A") setMenu(false);
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && links.classList.contains("open")) setMenu(false);
      });
      window.addEventListener("resize", function () {
        if (window.innerWidth > 1100 && links.classList.contains("open")) setMenu(false);
      });
    }

    var backTop = $("#backTop");
    if (backTop) {
      backTop.addEventListener("click", function () { window.scrollTo({ top: 0, behavior: "smooth" }); });
    }
  }

  function updateScrollUI() {
    var y = window.pageYOffset || document.documentElement.scrollTop;
    var nav = $(".nav");
    if (nav) nav.classList.toggle("scrolled", y > 12);
    var backTop = $("#backTop");
    if (backTop) backTop.classList.toggle("show", y > 560);

    var bar = $("#scrollBar");
    if (bar) {
      var max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      bar.style.width = Math.min(y / max, 1) * 100 + "%";
    }

    // 当前区块高亮
    var probe = y + window.innerHeight * 0.35;
    var currentId = "";
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].offsetTop <= probe) currentId = sections[i].id;
    }
    if (currentId) {
      for (var k = 0; k < navLinks.length; k++) {
        navLinks[k].a.classList.toggle("active", navLinks[k].id === currentId);
      }
    }
  }

  /* 滚动视差：数值越大，滚动时漂移越明显 */
  function initParallax() {
    if (reduceMotion) return;
    var layers = $$("[data-para-layer]");
    if (!layers.length) return;
    var ticking = false;

    function apply() {
      ticking = false;
      var y = window.pageYOffset || document.documentElement.scrollTop;
      var f = window.innerWidth < 760 ? 0.62 : 1;
      for (var i = 0; i < layers.length; i++) {
        var el = layers[i];
        var sp = parseFloat(el.getAttribute("data-para-layer")) || 10;
        var dx = el.getAttribute("data-dx") ? parseFloat(el.getAttribute("data-dx")) : 0;
        var mx = dx + y * sp * 0.016 * f;
        var my = y * sp * 0.011 * f;
        el.style.transform = "translate3d(" + mx.toFixed(2) + "px," + my.toFixed(2) + "px,0)";
      }
    }

    window.addEventListener("scroll", function () {
      if (!ticking) { ticking = true; requestAnimationFrame(apply); }
    }, { passive: true });
    window.addEventListener("resize", apply);
    apply();
  }

  /* ------------------------------------------------------------
     常驻星空 / 粒子（canvas，滚动产生背景层次视差）
  ------------------------------------------------------------ */
  function initSky() {
    var cv = $("#skyCanvas");
    if (!cv) return;
    // 优先使用 Three.js GPU 星场；失败时保留原有 2D canvas 作为兜底
    if (window.DSHGL && window.DSHGL.initSky) {
      try { if (window.DSHGL.initSky(cv)) return; } catch (e) {}
    }
    var ctx = cv.getContext("2d");
    var W = 0, H = 0, stars = [], parts = [], dpr = 1, raf = 0, last = 0;
    var theme = document.documentElement.dataset.theme || "dark";
    var PAL = {
      dark: { star: "237,232,220", warm: "255,138,71", green: "61,220,151", blue: "79,157,255" },
      light: { star: "40,36,28", warm: "180,70,5", green: "11,122,76", blue: "30,99,216" }
    };
    window.setSkyTheme = function (t) { theme = t; };

    function rand(a, b) { return a + Math.random() * (b - a); }

    function build() {
      stars = [];
      parts = [];
      var n = Math.max(90, Math.min(190, Math.round(W / 8)));
      for (var i = 0; i < n; i++) {
        stars.push({
          x: Math.random() * W, y: Math.random() * H,
          z: rand(.15, 1), r: rand(.35, 1.35),
          ph: rand(0, 6.28), sp: rand(.6, 1.8),
          warm: Math.random() < .14,
          blue: Math.random() < .16
        });
      }
      var pn = W < 600 ? 10 : 18;
      for (var j = 0; j < pn; j++) {
        parts.push({
          x: Math.random() * W, y: Math.random() * H,
          z: rand(.2, .9), r: rand(1.2, 3.2),
          ph: rand(0, 6.28), sp: rand(.15, .5),
          kind: Math.random()
        });
      }
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth; H = window.innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      cv.style.width = W + "px"; cv.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
    }

    function frame(now) {
      if (!reduceMotion) raf = requestAnimationFrame(frame);
      var dt = Math.min((now - (last || now)) / 1000, .06);
      last = now;
      var P = PAL[theme] || PAL.dark;
      var y = window.pageYOffset || 0;
      ctx.clearRect(0, 0, W, H);

      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var sy = s.y + y * s.z * 0.03;
        sy = ((sy % (H + 40)) + H + 40) % (H + 40) - 20;
        var a = .22 + .62 * Math.abs(Math.sin(now * .001 * s.sp + s.ph));
        ctx.globalAlpha = a * .78;
        var starC = s.blue ? P.blue : (s.warm ? P.warm : P.star);
        ctx.fillStyle = "rgb(" + starC + ")";
        ctx.beginPath();
        ctx.arc(s.x, sy, s.r, 0, 6.283);
        ctx.fill();
        if (s.r > 1.15) {
          ctx.globalAlpha = a * .25;
          ctx.strokeStyle = "rgb(" + starC + ")";
          ctx.lineWidth = .6;
          ctx.beginPath();
          ctx.moveTo(s.x - 3, sy); ctx.lineTo(s.x + 3, sy);
          ctx.moveTo(s.x, sy - 3); ctx.lineTo(s.x, sy + 3);
          ctx.stroke();
        }
      }

      for (var j = 0; j < parts.length; j++) {
        var p = parts[j];
        p.y -= p.sp * dt * 16;
        if (p.y < -30) { p.y = H + 30; p.x = Math.random() * W; }
        var py = p.y + y * p.z * 0.022;
        py = ((py % (H + 80)) + H + 80) % (H + 80) - 40;
        var tw = .3 + .55 * Math.abs(Math.sin(now * .0008 + p.ph));
        var col = p.kind < .52 ? P.warm : (p.kind < .8 ? P.green : P.blue);
        var g = ctx.createRadialGradient(p.x, py, 0, p.x, py, p.r * 4.2);
        g.addColorStop(0, "rgba(" + col + "," + (.55 * tw) + ")");
        g.addColorStop(1, "rgba(" + col + ",0)");
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, py, p.r * 4.2, 0, 6.283); ctx.fill();
        ctx.globalAlpha = .75;
        ctx.fillStyle = "rgba(" + col + "," + (.85 * tw) + ")";
        ctx.beginPath(); ctx.arc(p.x, py, p.r * .75, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    resize();
    window.addEventListener("resize", resize);
    frame(performance.now());
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        cancelAnimationFrame(raf); raf = 0;
      } else if (!raf && !reduceMotion) {
        last = 0; raf = requestAnimationFrame(frame);
      }
    });
  }

  /* ------------------------------------------------------------
     结尾 · 破晓粒子 + 逐字出现
  ------------------------------------------------------------ */
  function initDawn() {
    var dawn = $("#journey");
    var text = $("#journeyText");
    if (!dawn || !text) return;
    if (window.DSHGL) { try { window.DSHGL.initDawn(); } catch (e) {} }
    var msg = (text.textContent || "").trim() || "前路漫漫，愿与同路人结伴而行";
    var html = "";
    for (var i = 0; i < msg.length; i++) {
      html += '<span class="jt-ch" style="--i:' + i + '">' + msg[i] + "</span>";
    }
    text.innerHTML = html;

    var twinkle = $("#dawnTwinkle");
    if (twinkle) {
      var th = "";
      var tn = window.innerWidth < 600 ? 18 : 34;
      for (var j = 0; j < tn; j++) {
        th += '<i style="--x:' + (Math.random() * 100).toFixed(2) + "%;--y:" +
          (Math.random() * 56).toFixed(2) + "%;--sz:" + (1 + Math.random() * 1.8).toFixed(1) +
          "px;--dur:" + (3 + Math.random() * 4).toFixed(1) + "s;--delay:" +
          (-Math.random() * 4).toFixed(1) + 's"></i>';
      }
      twinkle.innerHTML = th;
    }

    var box = $("#dawnParticles");
    if (box) {
      var ph = "";
      var pn = window.innerWidth < 600 ? 20 : 36;
      for (var k = 0; k < pn; k++) {
        var color = Math.random() < .6 ? "#ffb27a" : "#ff6b4a";
        ph += '<span style="--x:' + (Math.random() * 100).toFixed(2) + "%;--y:" +
          (8 + Math.random() * 18).toFixed(1) + "%;--sz:" + (2 + Math.random() * 3).toFixed(1) +
          "px;--c:" + color + ";--dur:" + (5 + Math.random() * 5).toFixed(1) +
          "s;--delay:" + (-Math.random() * 8).toFixed(1) + "s;--drift:" +
          (Math.random() * 80 - 40).toFixed(0) + 'px"></span>';
      }
      box.innerHTML = ph;
    }

    if (reduceMotion) { dawn.classList.add("play"); return; }
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            dawn.classList.add("play");
            io.disconnect();
          }
        });
      }, { threshold: .16 });
      io.observe(dawn);
    } else {
      dawn.classList.add("play");
    }
  }

  /* ------------------------------------------------------------
     结尾 · 风涌（顺着地平线向上抬起的风带）
  ------------------------------------------------------------ */
  function initDawnWind() {
    var cv = $("#dawnWindCanvas");
    var dawn = $("#journey");
    if (!cv || !dawn) return;
    var ctx = cv.getContext("2d");
    if (!ctx) return;
    var W = 0, H = 0, dpr = 1, lines = [], raf = 0, last = 0, running = false;

    function rand(a, b) { return a + Math.random() * (b - a); }

    function drawLine(l, t) {
      var light = document.documentElement.dataset.theme === "light";
      var warm = light ? "176,96,58" : "255,226,198";
      var cool = light ? "66,98,138" : "160,202,255";
      var col = l.cool ? cool : warm;
      var wave = Math.sin(t * .55 + l.phase) * l.len * .065;
      var dx = l.len * .68, dy = -l.len * .68;
      var x1 = l.x, y1 = l.y, x2 = l.x + dx, y2 = l.y + dy;
      var cx = l.x + dx * .42 + wave, cy = l.y + dy * .34 - wave * .35;
      var g = ctx.createLinearGradient(x1, y1, x2, y2);
      g.addColorStop(0, "rgba(" + col + ",0)");
      g.addColorStop(.42, "rgba(" + col + "," + l.alpha + ")");
      g.addColorStop(1, "rgba(" + col + ",0)");
      ctx.strokeStyle = g;
      ctx.lineWidth = l.thick;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();
    }

    function drawStatic() {
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      lines.forEach(function (l) { drawLine(l, 0); });
    }

    function build() {
      lines = [];
      var n = W < 600 ? 14 : 26;
      for (var i = 0; i < n; i++) {
        var len = rand(W * .045, W * .15);
        var band = i % 5 === 0;
        lines.push({
          x: rand(-W * .22, W * 1.08),
          y: rand(H * .18, H * 1.02),
          len: band ? len * 1.15 : len,
          speed: rand(18, 54),
          thick: band ? rand(1.8, 3.2) : rand(.55, 1.55),
          alpha: band ? rand(.07, .13) : rand(.13, .32),
          phase: rand(0, 6.28),
          drift: rand(-.32, .46),
          cool: Math.random() < .14,
          band: band
        });
      }
    }

    function resize() {
      var r = dawn.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width));
      H = Math.max(1, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = W * dpr;
      cv.height = H * dpr;
      cv.style.width = W + "px";
      cv.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      build();
      if (reduceMotion) drawStatic();
    }

    function frame(now) {
      if (!running) return;
      var dt = Math.min((now - (last || now)) / 1000, .05);
      last = now;
      var t = now * .001;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      for (var i = 0; i < lines.length; i++) {
        var l = lines[i];
        l.y -= l.speed * dt;
        l.x += l.speed * dt * l.drift;
        if (l.y + l.len < -24 || l.x > W + l.len) {
          l.x = rand(-W * .35, W * .85);
          l.y = H + rand(20, H * .35);
          l.phase = rand(0, 6.28);
        }
        drawLine(l, t);
      }
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (reduceMotion || running) { if (reduceMotion) drawStatic(); return; }
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }

    resize();
    window.addEventListener("resize", function () {
      resize();
      if (running) { stop(); start(); }
    });

    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) start();
          else stop();
        });
      }, { threshold: .04 });
      io.observe(dawn);
    } else {
      start();
    }
  }

  /* ------------------------------------------------------------
     结尾 · “能源报国，强国有我”背景字 + 环绕粒子
  ------------------------------------------------------------ */
  function initDawnMotto() {
    var cv = $("#dawnMottoCanvas");
    var dawn = $("#journey");
    var motto = $("#dawnMotto");
    if (!cv || !dawn || !motto) return;
    var ctx = cv.getContext("2d");
    if (!ctx) return;
    var W = 0, H = 0, dpr = 1, cx = 0, cy = 0, rx = 0, ry = 0;
    var parts = [], raf = 0, last = 0, running = false;

    function rand(a, b) { return a + Math.random() * (b - a); }

    function geometry() {
      var r = dawn.getBoundingClientRect();
      var m = motto.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width));
      H = Math.max(1, Math.round(r.height));
      cx = m.left - r.left + m.width / 2;
      cy = m.top - r.top + m.height / 2;
      rx = Math.max(W * .20, m.width * .52);
      ry = Math.max(H * .05, m.height * .95);
    }

    function build() {
      parts = [];
      var n = W < 600 ? 16 : 28;
      for (var i = 0; i < n; i++) {
        parts.push({
          angle: rand(0, 6.28),
          speed: rand(.10, .30) * (Math.random() < .18 ? -1 : 1),
          orbit: rand(.86, 1.16),
          size: rand(1.2, 3.2),
          phase: rand(0, 6.28),
          cool: Math.random() < .18
        });
      }
    }

    function resize() {
      var r = dawn.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width));
      H = Math.max(1, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = W * dpr;
      cv.height = H * dpr;
      cv.style.width = W + "px";
      cv.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      geometry();
      build();
      if (reduceMotion) drawStatic();
    }

    function particle(p, t) {
      var light = document.documentElement.dataset.theme === "light";
      var warm = light ? "186,96,54" : "255,198,152";
      var cool = light ? "62,102,148" : "154,204,255";
      var col = p.cool ? cool : warm;
      var x = cx + Math.cos(p.angle) * rx * p.orbit;
      var y = cy + Math.sin(p.angle) * ry * p.orbit;
      var a = .20 + .46 * Math.abs(Math.sin(t * .55 + p.phase));
      var g = ctx.createRadialGradient(x, y, 0, x, y, p.size * 6);
      g.addColorStop(0, "rgba(" + col + "," + (a * .75) + ")");
      g.addColorStop(.35, "rgba(" + col + "," + (a * .24) + ")");
      g.addColorStop(1, "rgba(" + col + ",0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, p.size * 6, 0, 6.283);
      ctx.fill();
      ctx.fillStyle = "rgba(" + col + "," + (a * .9) + ")";
      ctx.beginPath();
      ctx.arc(x, y, p.size * .62, 0, 6.283);
      ctx.fill();
    }

    function drawStatic() {
      ctx.clearRect(0, 0, W, H);
      var t = 1.6;
      for (var i = 0; i < parts.length; i++) particle(parts[i], t);
    }

    function frame(now) {
      if (!running) return;
      var dt = Math.min((now - (last || now)) / 1000, .05);
      last = now;
      var t = now * .001;
      ctx.clearRect(0, 0, W, H);
      var light = document.documentElement.dataset.theme === "light";
      ctx.strokeStyle = light ? "rgba(130,72,42,.08)" : "rgba(255,205,165,.10)";
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * (1 + .012 * Math.sin(t * .45)), ry * (1 + .012 * Math.sin(t * .45)), 0, 0, 6.283);
      ctx.stroke();
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.angle += p.speed * dt;
        particle(p, t);
      }
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (reduceMotion || running) { if (reduceMotion) drawStatic(); return; }
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }

    resize();
    window.addEventListener("resize", function () {
      resize();
      if (running) { stop(); start(); }
    });
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) start();
          else stop();
        });
      }, { threshold: .04 });
      io.observe(dawn);
    } else {
      start();
    }
  }

  /* ------------------------------------------------------------
     滚动浮现
  ------------------------------------------------------------ */
  var revealObserver = null;
  function startReveal() {
    var items = $$(".reveal");
    // 主标题逐字浮现：先让容器进场，再按 康 → 健 → 慧 的顺序亮起
    var mark = $(".wordmark");
    if (mark && !mark.classList.contains("name-seq")) {
      if (reduceMotion) mark.classList.add("name-seq");
      else setTimeout(function () { mark.classList.add("name-seq"); }, 260);
    }
    if (!("IntersectionObserver" in window) || reduceMotion) {
      items.forEach(function (el) { el.classList.add("in"); });
      return;
    }
    if (!revealObserver) {
      revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            revealObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.08, rootMargin: "0px 0px -30px 0px" });
    }
    // 首屏元素直接进场（避免某些环境下 IntersectionObserver 延迟导致空白）
    var vh = window.innerHeight || 800;
    items.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < vh * 0.95 && r.bottom > 0) {
        requestAnimationFrame(function () { el.classList.add("in"); });
      } else {
        revealObserver.observe(el);
      }
    });
  }

  /* ------------------------------------------------------------
     普通荣誉：先露出前 10 张，保留“展开全部”
  ------------------------------------------------------------ */
  function initHonors() {
    var grid = $("#honorMinor");
    var btn = $("#honorToggle");
    if (!grid || !btn) return;
    grid.classList.add("is-collapsed");
    btn.addEventListener("click", function () {
      var collapsed = grid.classList.toggle("is-collapsed");
      var expanded = !collapsed;
      btn.setAttribute("aria-expanded", expanded ? "true" : "false");
      var label = btn.querySelector("span");
      if (label) label.textContent = expanded ? "收起普通荣誉" : "展开全部 15 张";
    });
  }

  /* ------------------------------------------------------------
     灯箱
  ------------------------------------------------------------ */
  function initLightbox() {
    var lightbox = $("#lightbox");
    var img = $("#lightboxImg");
    var cap = $("#lightboxCap");
    var close = $("#lightboxClose");
    var lastTrigger = null;
    if (!lightbox || !img) return;

    function open(src, caption, trigger) {
      lastTrigger = trigger || null;
      img.src = src;
      img.alt = caption || "图片预览";
      cap.textContent = caption || "";
      lightbox.classList.add("open");
      document.body.classList.add("lb-open");
      close.focus({ preventScroll: true });
    }
    function closeLb() {
      lightbox.classList.remove("open");
      document.body.classList.remove("lb-open");
      if (lastTrigger && lastTrigger.focus) lastTrigger.focus({ preventScroll: true });
      lastTrigger = null;
    }

    // 非 button 的可点击图片（figure）补键盘可达性
    $$("[data-lightbox]").forEach(function (el) {
      if (el.tagName !== "BUTTON") {
        el.setAttribute("tabindex", "0");
        el.setAttribute("role", "button");
        el.setAttribute("aria-label", (el.getAttribute("data-caption") || "查看图片") + "，点击放大");
        el.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open(el.getAttribute("data-lightbox"), el.getAttribute("data-caption"), el);
          }
        });
      }
    });

    document.addEventListener("click", function (e) {
      var trigger = e.target.closest ? e.target.closest("[data-lightbox]") : null;
      if (trigger) {
        e.preventDefault();
        open(trigger.getAttribute("data-lightbox"), trigger.getAttribute("data-caption"), trigger);
      }
    });

    if (close) close.addEventListener("click", closeLb);
    lightbox.addEventListener("click", function (e) { if (e.target === lightbox) closeLb(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeLb(); });
  }

  /* ------------------------------------------------------------
     复制邮箱 / 打印
  ------------------------------------------------------------ */
  var toastTimer = null;
  function toast(msg) {
    var box = $("#toast");
    if (!box) return;
    box.textContent = msg;
    box.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.classList.remove("show"); }, 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast("邮箱已复制：" + text);
      }).catch(function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast("邮箱已复制：" + text);
    } catch (e) {
      toast("复制失败，请手动输入：" + text);
    }
    document.body.removeChild(ta);
  }

  function initActions() {
    $$("[data-copy-email]").forEach(function (btn) {
      btn.addEventListener("click", function () { copyText(btn.getAttribute("data-copy-email")); });
    });
    $$(".js-print").forEach(function (btn) {
      btn.addEventListener("click", function () { window.print(); });
    });
    var year = $("#year");
    if (year) year.textContent = String(new Date().getFullYear());
  }

  /* ------------------------------------------------------------
     启动
  ------------------------------------------------------------ */
  function init() {
    initTheme();
    initNav();
    initParallax();
    initSky();
    initDawn();
    initDawnWind();
    initDawnMotto();
    initHonors();
    initLightbox();
    initActions();
    initIntro();

    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; updateScrollUI(); });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", updateScrollUI);
    updateScrollUI();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

