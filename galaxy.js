/* Home page header: a wireframe galaxy that turns in 3D, drawn like a neural network.
   The theme links of the page (.theme) orbit with it. No library. */
(function () {
  var box = document.querySelector('.galaxy');
  var canvas = box && box.querySelector('canvas');
  var ctx = canvas && canvas.getContext && canvas.getContext('2d');
  if (!ctx) return;                       // the themes then stay a plain row of links
  var core = box.querySelector('.core');
  box.classList.add('live');

  var TURN = 160;                         // seconds for a full turn
  var SWAY = 0.18;                        // how far the arms swing, in radians at the rim
  var EYE = 3.2;                          // distance of the eye, in galaxy radii
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Always the same galaxy: random numbers from a fixed seed */
  var seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function gauss() { return (rnd() + rnd() + rnd() + rnd() - 2) * 0.87; }

  /* Points: x and z in the plane of the galaxy, y = height above it */
  var pts = [], i, j;
  function add(r, a, y, size, core) {
    pts.push({ x: r * Math.cos(a), z: r * Math.sin(a), y: y, size: size, core: core, near: [] });
    return pts[pts.length - 1];
  }
  for (i = 0; i < 50; i++) add(Math.abs(gauss()) * 0.24, rnd() * 6.283, gauss() * 0.08, 1 + rnd() * 1.2, true);
  for (i = 0; i < 400; i++) {             // three spiral arms
    var r = 0.14 + 0.9 * Math.pow(rnd(), 0.75);
    var dot = add(r, (i % 3) * 2.094 + r * 4 + gauss() * 0.36, gauss() * 0.09 * (1.2 - r), 0.7 + rnd() * 1.2, false);
    dot.r = r; dot.arm = i % 3;
  }

  /* Themes: the main ones on an inner orbit, the others on an outer one, the small words in between */
  var links = [].slice.call(box.querySelectorAll('.theme'));
  var inner = links.filter(function (e) { return e.classList.contains('main'); });
  var small = links.filter(function (e) { return e.classList.contains('small'); });
  var outer = links.filter(function (e) { return inner.indexOf(e) < 0 && small.indexOf(e) < 0; });
  function orbit(list, r, shift, height) {
    return list.map(function (el, k) {
      var p = add(r, shift + k * 6.283 / list.length, height || 0, list === inner ? 4.5 : height ? 1.8 : 3.2, false);
      p.el = el;
      p.small = !!height;
      p.main = list === inner;           // these words sit on their point: they never touch the outer ones
      return p;
    });
  }
  var themes = orbit(inner, 0.42, 0.5).concat(orbit(outer, 1, 1.02),
    orbit(small.slice(0, 6), 0.7, 0.78, 0.05), orbit(small.slice(6), 0.94, 1.54, -0.05));

  /* Threads: each point is tied to its nearest ones */
  var edges = [], seen = {};
  function tie(a, b) {
    var key = Math.min(a, b) + '-' + Math.max(a, b);
    if (a === b || seen[key]) return;
    seen[key] = true;
    edges.push([pts[a], pts[b]]);
    pts[a].near.push(pts[b]); pts[b].near.push(pts[a]);
  }
  pts.forEach(function (p, a) {
    pts.map(function (q, b) {
      var dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z;
      return [dx * dx + dy * dy + dz * dz, b];
    }).sort(function (u, v) { return u[0] - v[0]; }).slice(1, p.el ? 7 : 4).forEach(function (n) { tie(a, n[1]); });
  });

  /* and to the nearest one closer to the core, so that the whole network holds together */
  pts.forEach(function (p, a) {
    var best = -1, min = 9;
    pts.forEach(function (q, b) {
      var d = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
      if (d < min && Math.hypot(q.x, q.z) < Math.hypot(p.x, p.z)) { min = d; best = b; }
    });
    if (best >= 0) tie(a, best);
  });

  /* Signals running along the threads */
  var pulses = [];
  for (i = 0; i < 34; i++) {
    var from = pts[Math.floor(rnd() * pts.length)];
    pulses.push({ a: from, b: from.near[0], t: rnd(), v: 0.5 + rnd() * 0.7 });
  }

  var W, H, R, cx, cy, tilt, roll, fixed = [];
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = box.clientWidth; H = box.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    /* Large and almost edge-on, centred near the top left corner: the outer part runs out of the
       header. On a phone the main themes leave it too, on the left, each in turn */
    var narrow = W < 640;
    tilt = narrow ? 0.22 : 0.15;
    roll = narrow ? 0 : 0.05;
    cx = narrow ? W * 0.18 : Math.max(240, W * 0.19);
    cy = narrow ? 112 : 70;
    R = narrow ? W * 0.7 : 430;
    if (core) { core.style.left = cx + 'px'; core.style.top = cy + 6 + 'px'; }
    /* Room taken by each word, and by the fixed texts of the header */
    themes.forEach(function (p) { p.w = p.el.offsetWidth - 16; p.h = p.el.offsetHeight - 6; });
    var o = box.getBoundingClientRect();
    fixed = [].slice.call(box.parentNode.querySelectorAll('.lang, p')).map(function (e) {
      var b = e.getBoundingClientRect();
      return { l: b.left - o.left, r: b.right - o.left, t: b.top - o.top, b: b.bottom - o.top };
    });
  }

  var angle = 0.35, speed = 1, clock = 0, lookX = 0, lookY = 0, aimX = 0, aimY = 0;

  function project(p, ca, sa, ct, st, cr, sr) {
    var px = p.x, pz = p.z, h = p.y;
    if (p.r) {                            // the arms swing and ripple, each at its own moment
      var w = SWAY * p.r * Math.sin(clock * 0.32 + p.arm * 2.1 - p.r * 2.5), cw = Math.cos(w), sw = Math.sin(w);
      px = p.x * cw - p.z * sw; pz = p.x * sw + p.z * cw;
      h += 0.04 * p.r * Math.sin(clock * 0.45 + p.arm * 1.7 - p.r * 5);
    }
    var x = px * ca - pz * sa, z = px * sa + pz * ca;
    var y = z * st - h * ct;              // down the screen
    var d = z * ct + h * st;            // towards the eye
    var k = EYE / (EYE - d);
    p.k = k;
    p.sx = cx + (x * cr - y * sr) * k * R;
    p.sy = cy + (x * sr + y * cr) * k * R;
    p.f = Math.max(0, Math.min(1, (d + 1) / 2));   // 0 = far side, 1 = near side
  }

  function draw() {
    var t = tilt + lookY * 0.05 + Math.sin(clock * 0.25) * 0.015, a = angle + lookX * 0.15;
    var ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(t), st = Math.sin(t), cr = Math.cos(roll), sr = Math.sin(roll);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    /* Glow of the core */
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.45);
    g.addColorStop(0, 'rgba(255,214,150,0.34)');
    g.addColorStop(0.35, 'rgba(120,220,180,0.12)');
    g.addColorStop(1, 'rgba(120,220,180,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - R / 2, cy - R / 2, R, R);

    /* Wireframe of the plane: the two orbits and spokes */
    var q = {}, n;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(150,230,200,0.13)';
    ctx.beginPath();
    [0.2, 0.42, 0.7, 1].forEach(function (r) {
      for (n = 0; n <= 72; n++) {
        q.x = r * Math.cos(n * 0.08727); q.z = r * Math.sin(n * 0.08727); q.y = 0;
        project(q, ca, sa, ct, st, cr, sr);
        if (n) ctx.lineTo(q.sx, q.sy); else ctx.moveTo(q.sx, q.sy);
      }
    });
    for (n = 0; n < 12; n++) {
      [0.26, 1].forEach(function (r, m) {
        q.x = r * Math.cos(n * 0.5236); q.z = r * Math.sin(n * 0.5236); q.y = 0;
        project(q, ca, sa, ct, st, cr, sr);
        if (m) ctx.lineTo(q.sx, q.sy); else ctx.moveTo(q.sx, q.sy);
      });
    }
    ctx.stroke();

    pts.forEach(function (p) { project(p, ca, sa, ct, st, cr, sr); });

    edges.forEach(function (e) {
      var p = e[0], o = e[1], lit = (p.el && p.on) || (o.el && o.on);
      ctx.strokeStyle = lit ? 'rgba(255,214,150,0.9)'
        : (p.core && o.core ? 'rgba(255,214,150,' : 'rgba(140,230,198,') + (0.12 + 0.34 * (p.f + o.f) / 2).toFixed(3) + ')';
      ctx.lineWidth = lit ? 1.6 : 0.6 + 0.5 * p.f;
      ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(o.sx, o.sy); ctx.stroke();
    });

    pts.forEach(function (p) {
      var s = p.size * p.k * 0.6;
      if (p.el) {
        ctx.fillStyle = p.on ? 'rgba(255,190,110,0.4)' : 'rgba(140,230,198,0.22)';
        ctx.beginPath(); ctx.arc(p.sx, p.sy, s * 2.6, 0, 6.283); ctx.fill();
      }
      ctx.fillStyle = p.el ? '#fff' : (p.core ? 'rgba(255,226,180,' : 'rgba(190,250,226,') + (0.35 + 0.6 * p.f).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(p.sx, p.sy, s, 0, 6.283); ctx.fill();
    });

    ctx.fillStyle = 'rgba(255,236,205,0.95)';
    pulses.forEach(function (u) {
      ctx.beginPath();
      ctx.arc(u.a.sx + (u.b.sx - u.a.sx) * u.t, u.a.sy + (u.b.sy - u.a.sy) * u.t, 1.2 * u.a.k, 0, 6.283);
      ctx.fill();
    });

    var taken = fixed.slice();
    themes.forEach(function (p) {
      var s = 0.72 + 0.36 * p.f;
      var x = p.sx;
      /* Own layer (will-change in the page) and a tiny rotation: the browser then moves the word by
         fractions of a pixel instead of snapping its letters to whole pixels, which made it shake */
      p.el.style.transform = 'translate(' + x.toFixed(3) + 'px,' + (p.sy + (p.main ? 8 : -3) * p.k).toFixed(3) + 'px) translate(-50%,-100%) rotate(0.02deg) scale(' + s.toFixed(4) + ')';
      var seen = p.main ? Math.max(0, Math.min(1, (x - p.w * s / 2 + 20) / 24)) : Math.max(0, Math.min(1, (p.sx - 25) / 45, (W - 25 - p.sx) / 45));   // fades out at the edges
      /* A small word fades out before it touches a more important one */
      var foot = p.sy + (p.main ? 8 : -3) * p.k - 3 * s;
      var me = { l: x - p.w * s / 2, r: x + p.w * s / 2, t: foot - p.h * s, b: foot };
      if (p.small) taken.forEach(function (o) {
        var gap = Math.max((Math.max(me.l - o.r, o.l - me.r) - 4) / 14, (Math.max(me.t - o.b, o.t - me.b) + 1) / 5);
        seen *= Math.max(0, Math.min(1, gap));
      });
      if (seen > 0.05) taken.push(me);
      if (core && p.f < 0.5) {            // eclipsed while it passes behind the face
        var side = (Math.abs(x - cx) / (core.offsetWidth * 0.33 + p.w * s / 2) - 0.7) / 0.35;
        seen *= Math.max(0.1, Math.min(1, Math.max(side, 1 - (0.5 - p.f) / 0.12)));
      }
      p.el.style.opacity = p.on ? 1 : (seen * (p.small ? 0.4 + 0.4 * p.f : 0.45 + 0.55 * p.f)).toFixed(3);
      p.el.style.visibility = p.on || seen > 0.05 ? 'visible' : 'hidden';
      p.el.style.zIndex = p.on ? 200 : Math.round(p.f * 100);
    });
  }

  function move(dt) {
    var held = themes.some(function (p) { return p.on; });
    speed += ((held ? 0 : 1) - speed) * Math.min(1, dt * 6);   // stops under the mouse, easier to click
    lookX += (aimX - lookX) * Math.min(1, dt * 2) * speed;
    lookY += (aimY - lookY) * Math.min(1, dt * 2) * speed;
    clock += dt * speed;
    angle -= dt * speed * 6.283 / TURN;
    pulses.forEach(function (u) {
      u.t += u.v * dt;
      if (u.t >= 1) { var next = u.b.near; u.a = u.b; u.b = next[Math.floor(Math.random() * next.length)]; u.t = 0; }
    });
  }

  var last = 0, shown = true, asked = 0;
  function frame(now) {
    asked = 0;
    move(Math.min(0.05, (now - last) / 1000 || 0));
    last = now;
    draw();
    run();
  }
  function run() { if (!still && shown && !asked) asked = requestAnimationFrame(frame); }

  themes.forEach(function (p) {
    function set(on) { return function () { p.on = on; if (still) draw(); }; }
    p.el.addEventListener('mouseenter', set(true));
    p.el.addEventListener('mouseleave', set(false));
    p.el.addEventListener('focus', set(true));
    p.el.addEventListener('blur', set(false));
  });
  if (!still) box.addEventListener('mousemove', function (e) {
    var b = box.getBoundingClientRect();
    aimX = (e.clientX - b.left) / b.width * 2 - 1;
    aimY = (e.clientY - b.top) / b.height * 2 - 1;
  });
  window.addEventListener('resize', function () { resize(); draw(); });
  if (window.IntersectionObserver) new IntersectionObserver(function (e) {   // no work when scrolled away
    shown = e[e.length - 1].isIntersecting; run();
  }).observe(box);

  resize(); draw(); run();
})();
