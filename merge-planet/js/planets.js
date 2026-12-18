/*
 * Merge Planet · planet artwork
 * Every planet is drawn procedurally with Canvas 2D and pre-rendered as a sprite,
 * so no external images are needed.
 */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var SPRITE_SIZE = 512;
  var SPRITE_R = 218;
  var RADII = [16, 20, 25, 31, 38, 46, 55, 65, 76, 88, 101];
  var INFO = [
    { name: 'Stardust', glow: '#8d7dff', sparks: ['#cdefff', '#a899ff', '#ffffff'] },
    { name: 'Meteor', glow: '#ff8a3a', sparks: ['#ffe2a6', '#ff9a45', '#ffd36b'] },
    { name: 'Moon', glow: '#9fe4ff', sparks: ['#e8fbff', '#a4e6ff', '#78c7ef'] },
    { name: 'Mercury', glow: '#c9a58f', sparks: ['#ffeede', '#d8b7a0', '#b08d7e'] },
    { name: 'Mars', glow: '#ff7c54', sparks: ['#ffd0a4', '#ff8a5a', '#e45738'] },
    { name: 'Earth', glow: '#5bc8ff', sparks: ['#d5f6ff', '#7fd8ff', '#54c68c'] },
    { name: 'Neptune', glow: '#4e97ff', sparks: ['#c4ebff', '#6ab4ff', '#3d7dff'] },
    { name: 'Saturn', glow: '#f3d18e', sparks: ['#fff0c9', '#f2d08d', '#d5a35c'] },
    { name: 'Jupiter', glow: '#f0b07c', sparks: ['#ffe8c9', '#e8b585', '#c98457'] },
    { name: 'Sun', glow: '#ffb62e', sparks: ['#fff6c2', '#ffd15c', '#ff9b27'] },
    { name: 'Galaxy', glow: '#8f7bff', sparks: ['#f4eaff', '#bba7ff', '#7bc8ff', '#ff92d1'] }
  ];

  /* ------------------------------------------------------------------ */
  /* Basic helpers                                                       */
  /* ------------------------------------------------------------------ */

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexA(hex, alpha) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255;
    var g = (n >> 8) & 255;
    var b = n & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function circlePath(ctx, r) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
  }

  function drawGlow(ctx, R, color, alpha, inner, outer) {
    var g = ctx.createRadialGradient(0, 0, R * (inner || 0.8), 0, 0, R * (outer || 1.14));
    g.addColorStop(0, hexA(color, alpha));
    g.addColorStop(0.42, hexA(color, alpha * 0.48));
    g.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R * (outer || 1.14), 0, TAU);
    ctx.fill();
  }

  function sphereBase(ctx, R, stops) {
    var g = ctx.createRadialGradient(-R * 0.36, -R * 0.42, R * 0.03, -R * 0.02, -R * 0.02, R * 1.1);
    g.addColorStop(0, stops[0]);
    g.addColorStop(0.36, stops[1]);
    g.addColorStop(0.74, stops[2]);
    g.addColorStop(1, stops[3]);
    ctx.save();
    circlePath(ctx, R);
    ctx.clip();
    ctx.fillStyle = g;
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();
  }

  function sphereShade(ctx, R) {
    ctx.save();
    circlePath(ctx, R);
    ctx.clip();

    // Shadow on the lower-right side
    var g = ctx.createLinearGradient(-R * 0.7, -R * 0.85, R * 0.75, R * 0.95);
    g.addColorStop(0, 'rgba(255,255,255,0.10)');
    g.addColorStop(0.36, 'rgba(255,255,255,0)');
    g.addColorStop(0.64, 'rgba(4,7,32,0.16)');
    g.addColorStop(1, 'rgba(2,4,24,0.64)');
    ctx.fillStyle = g;
    ctx.fillRect(-R, -R, R * 2, R * 2);

    // Darken the limb to add volume
    g = ctx.createRadialGradient(-R * 0.24, -R * 0.32, R * 0.22, 0, 0, R * 1.02);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.7, 'rgba(0,0,12,0)');
    g.addColorStop(1, 'rgba(0,2,24,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(-R, -R, R * 2, R * 2);

    // Soft diffuse highlight on the upper-left
    g = ctx.createRadialGradient(-R * 0.4, -R * 0.46, 0, -R * 0.4, -R * 0.46, R * 0.7);
    g.addColorStop(0, 'rgba(255,255,255,0.22)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.045)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();
  }

  function drawRim(ctx, R, color, alpha) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.975, Math.PI * 1.02, Math.PI * 1.75);
    ctx.strokeStyle = hexA(color, alpha === undefined ? 0.6 : alpha);
    ctx.lineWidth = R * 0.034;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function drawOutline(ctx, R, alpha) {
    ctx.save();
    circlePath(ctx, R);
    ctx.strokeStyle = 'rgba(2,4,22,' + (alpha === undefined ? 0.55 : alpha) + ')';
    ctx.lineWidth = R * 0.032;
    ctx.stroke();
    ctx.restore();
  }

  function finishSphere(ctx, R, rimColor, rimAlpha) {
    sphereShade(ctx, R);
    drawOutline(ctx, R);
    drawRim(ctx, R, rimColor, rimAlpha);
  }

  function clipCircle(ctx, R, fn) {
    ctx.save();
    circlePath(ctx, R);
    ctx.clip();
    fn();
    ctx.restore();
  }

  function randomPointInCircle(rand, R, margin) {
    var a = rand() * TAU;
    var rr = Math.sqrt(rand()) * R * (margin === undefined ? 1 : margin);
    return { x: Math.cos(a) * rr, y: Math.sin(a) * rr };
  }

  /* ------------------------------------------------------------------ */
  /* Shared textures                                                     */
  /* ------------------------------------------------------------------ */

  function drawStar4(ctx, x, y, size, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha *= alpha === undefined ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var rr = i % 2 === 0 ? size : size * 0.22;
      var a = -Math.PI / 2 + (i * Math.PI) / 4;
      var px = Math.cos(a) * rr;
      var py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function dot(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  function drawCrater(ctx, x, y, r, rot, dark, light) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    // Bright outer rim
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.1, r * 0.78, 0, 0, TAU);
    ctx.fill();
    // Depression
    var g = ctx.createRadialGradient(-r * 0.25, -r * 0.2, r * 0.05, 0, 0, r * 1.05);
    g.addColorStop(0, dark[0]);
    g.addColorStop(0.72, dark[1]);
    g.addColorStop(1, dark[2]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.04, r, r * 0.68, 0, 0, TAU);
    ctx.fill();
    // A touch of bounce light on the crater floor
    ctx.fillStyle = light;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.ellipse(r * 0.26, r * 0.12, r * 0.42, r * 0.25, -0.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawCraters(ctx, R, seed, count, opts) {
    var rand = mulberry32(seed);
    var dark = opts.dark;
    var light = opts.light;
    var maxSize = opts.maxSize || 0.15;
    var minSize = opts.minSize || 0.045;
    for (var i = 0; i < count; i++) {
      var p = randomPointInCircle(rand, R, 0.82);
      var size = R * (minSize + rand() * (maxSize - minSize));
      drawCrater(ctx, p.x, p.y, size, (rand() - 0.5) * 1.2, dark, light);
    }
  }

  function wavyBand(ctx, R, y, thickness, amp, freq, phase, color) {
    var x;
    ctx.beginPath();
    for (x = -R - 16; x <= R + 16; x += 8) {
      var yy = y + Math.sin((x / R) * freq + phase) * amp;
      if (x === -R - 16) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    for (x = R + 16; x >= -R - 16; x -= 8) {
      ctx.lineTo(x, y + thickness + Math.sin((x / R) * freq + phase + 0.6) * amp);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function wavyLine(ctx, R, y, amp, freq, phase, color, width) {
    var x;
    ctx.beginPath();
    for (x = -R; x <= R; x += 8) {
      var yy = y + Math.sin((x / R) * freq + phase) * amp;
      if (x === -R) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  function drawBlob(ctx, cx, cy, radius, seed, fill, squash) {
    var rand = mulberry32(seed);
    var n = 9;
    var pts = [];
    var i;
    for (i = 0; i < n; i++) {
      var a = (i / n) * TAU;
      var rr = radius * (0.68 + rand() * 0.52);
      pts.push({
        x: cx + Math.cos(a) * rr,
        y: cy + Math.sin(a) * rr * (squash || 1)
      });
    }
    ctx.beginPath();
    var mid = function (a, b) {
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    var m = mid(pts[0], pts[1]);
    ctx.moveTo(m.x, m.y);
    for (i = 1; i <= n; i++) {
      var p = pts[i % n];
      var next = pts[(i + 1) % n];
      m = mid(p, next);
      ctx.quadraticCurveTo(p.x, p.y, m.x, m.y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function cloudBand(ctx, R, y, length, amp, phase, color, width) {
    var x;
    ctx.beginPath();
    ctx.moveTo(-R * length, y);
    for (x = -R * length; x <= R * length; x += 12) {
      ctx.lineTo(x, y + Math.sin((x / R) * 4.2 + phase) * amp);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  function drawCloudSwirl(ctx, x, y, rx, ry, rot, color, width) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0.2, Math.PI * 1.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(rx * 0.25, ry * 0.1, rx * 0.55, ry * 0.55, 0, -0.2, Math.PI * 1.1);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* The 11 planets                                                      */
  /* ------------------------------------------------------------------ */

  function drawStardust(ctx, R) {
    var rand = mulberry32(7);
    drawGlow(ctx, R, '#7d6cff', 0.42, 0.78, 1.15);
    sphereBase(ctx, R, ['#f3efff', '#6d5dd9', '#302685', '#080a2e']);

    clipCircle(ctx, R, function () {
      var i;
      // Nebula color clouds
      var g = ctx.createRadialGradient(-R * 0.3, R * 0.22, 0, -R * 0.3, R * 0.22, R * 0.75);
      g.addColorStop(0, 'rgba(255,126,224,0.34)');
      g.addColorStop(1, 'rgba(255,126,224,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-R, -R, R * 2, R * 2);
      g = ctx.createRadialGradient(R * 0.38, -R * 0.24, 0, R * 0.38, -R * 0.24, R * 0.72);
      g.addColorStop(0, 'rgba(88,220,255,0.34)');
      g.addColorStop(1, 'rgba(88,220,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-R, -R, R * 2, R * 2);

      // Tiny orbits
      ctx.strokeStyle = 'rgba(195,226,255,0.3)';
      ctx.lineWidth = R * 0.013;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.72, R * 0.32, -0.48, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.42, R * 0.7, 0.42, 0, TAU);
      ctx.stroke();

      // Star dust
      for (i = 0; i < 46; i++) {
        var p = randomPointInCircle(rand, R, 0.92);
        var s = R * (0.008 + rand() * 0.017);
        var bright = rand() > 0.55;
        dot(ctx, p.x, p.y, s, bright ? 'rgba(255,255,255,0.95)' : 'rgba(170,224,255,0.62)');
        if (rand() > 0.88) drawStar4(ctx, p.x, p.y, R * 0.045, '#ffffff', 0.8);
      }

      // Central starburst
      g = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.55);
      g.addColorStop(0, 'rgba(255,255,255,0.88)');
      g.addColorStop(0.28, 'rgba(186,230,255,0.45)');
      g.addColorStop(1, 'rgba(150,140,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.55, 0, TAU);
      ctx.fill();
      drawStar4(ctx, 0, 0, R * 0.52, '#dff5ff', 0.95);
      drawStar4(ctx, 0, 0, R * 0.3, '#ffffff', 1);

      // Two brighter mini stars
      drawStar4(ctx, -R * 0.34, -R * 0.4, R * 0.085, '#ffffff', 0.9);
      drawStar4(ctx, R * 0.46, R * 0.28, R * 0.065, '#bfe8ff', 0.85);
    });

    finishSphere(ctx, R, '#d7ccff', 0.65);
  }

  function drawMeteor(ctx, R) {
    var rand = mulberry32(23);
    drawGlow(ctx, R, '#ff7a2f', 0.5, 0.76, 1.15);
    sphereBase(ctx, R, ['#ffe4a4', '#ff8337', '#ad2a19', '#340b16']);

    clipCircle(ctx, R, function () {
      // Dark cooled fusion crust
      drawBlob(ctx, -R * 0.3, -R * 0.34, R * 0.4, 31, 'rgba(61,22,26,0.36)', 0.78);
      drawBlob(ctx, R * 0.36, R * 0.3, R * 0.34, 32, 'rgba(48,14,27,0.34)', 1.05);

      // Lava cracks
      var cracks = [];
      for (var c = 0; c < 4; c++) {
        var start = randomPointInCircle(rand, R, 0.7);
        var pts = [start];
        var ang = rand() * TAU;
        var cur = start;
        for (var k = 0; k < 5; k++) {
          ang += (rand() - 0.5) * 1.5;
          cur = {
            x: cur.x + Math.cos(ang) * R * (0.16 + rand() * 0.12),
            y: cur.y + Math.sin(ang) * R * (0.16 + rand() * 0.12)
          };
          pts.push(cur);
        }
        cracks.push(pts);
      }
      ctx.save();
      ctx.shadowColor = '#ffba58';
      ctx.shadowBlur = R * 0.06;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      cracks.forEach(function (pts) {
        ctx.beginPath();
        pts.forEach(function (p, i) {
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = 'rgba(255,176,74,0.9)';
        ctx.lineWidth = R * 0.036;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,246,205,0.95)';
        ctx.lineWidth = R * 0.012;
        ctx.stroke();
      });
      ctx.restore();

      // Impact craters
      drawCraters(ctx, R, 81, 6, {
        dark: ['rgba(80,27,22,0.32)', 'rgba(49,14,20,0.5)', 'rgba(31,8,18,0.6)'],
        light: 'rgba(255,196,116,0.36)',
        maxSize: 0.14
      });

      // Hot core
      var g = ctx.createRadialGradient(R * 0.1, R * 0.06, 0, R * 0.1, R * 0.06, R * 0.36);
      g.addColorStop(0, 'rgba(255,246,210,0.62)');
      g.addColorStop(1, 'rgba(255,170,70,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(R * 0.1, R * 0.06, R * 0.36, 0, TAU);
      ctx.fill();
    });

    finishSphere(ctx, R, '#ffd28b', 0.68);
  }

  function drawMoon(ctx, R) {
    var rand = mulberry32(37);
    drawGlow(ctx, R, '#9fe4ff', 0.38, 0.84, 1.14);
    sphereBase(ctx, R, ['#fbffff', '#cff2fb', '#6faacb', '#1e3d5b']);

    clipCircle(ctx, R, function () {
      // Icy-blue lunar seas
      drawBlob(ctx, R * 0.28, -R * 0.3, R * 0.33, 41, 'rgba(90,151,188,0.25)', 0.8);
      drawBlob(ctx, -R * 0.4, R * 0.24, R * 0.3, 42, 'rgba(112,170,203,0.22)', 1);

      // Ice cracks
      ctx.save();
      ctx.lineCap = 'round';
      for (var i = 0; i < 5; i++) {
        var start = randomPointInCircle(rand, R, 0.68);
        var ang = rand() * TAU;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        for (var k = 0; k < 4; k++) {
          ang += (rand() - 0.5) * 0.9;
          start.x += Math.cos(ang) * R * (0.12 + rand() * 0.08);
          start.y += Math.sin(ang) * R * (0.12 + rand() * 0.08);
          ctx.lineTo(start.x, start.y);
        }
        ctx.strokeStyle = 'rgba(246,255,255,0.38)';
        ctx.lineWidth = R * 0.018;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(51,112,154,0.2)';
        ctx.lineWidth = R * 0.007;
        ctx.stroke();
      }
      ctx.restore();

      drawCraters(ctx, R, 57, 9, {
        dark: ['rgba(111,158,186,0.25)', 'rgba(60,108,142,0.42)', 'rgba(32,70,103,0.55)'],
        light: 'rgba(255,255,255,0.5)',
        maxSize: 0.18
      });
      // Two larger craters
      drawCrater(ctx, -R * 0.34, -R * 0.18, R * 0.2, -0.4,
        ['rgba(130,185,212,0.3)', 'rgba(77,126,160,0.45)', 'rgba(38,77,111,0.55)'],
        'rgba(255,255,255,0.5)');
      drawCrater(ctx, R * 0.38, R * 0.42, R * 0.13, 0.3,
        ['rgba(130,185,212,0.3)', 'rgba(77,126,160,0.45)', 'rgba(38,77,111,0.55)'],
        'rgba(255,255,255,0.45)');
    });

    finishSphere(ctx, R, '#e2fcff', 0.72);
  }

  function drawMercury(ctx, R) {
    var rand = mulberry32(53);
    drawGlow(ctx, R, '#c9a58f', 0.3, 0.86, 1.12);
    sphereBase(ctx, R, ['#fff0df', '#c6a794', '#80635c', '#2b212c']);

    clipCircle(ctx, R, function () {
      // Patchy light and dark terrain
      drawBlob(ctx, -R * 0.14, R * 0.28, R * 0.4, 61, 'rgba(95,72,78,0.28)', 0.72);
      drawBlob(ctx, R * 0.42, -R * 0.26, R * 0.28, 62, 'rgba(232,204,178,0.2)', 1);

      // Ray system
      var cx = -R * 0.22;
      var cy = -R * 0.3;
      ctx.save();
      ctx.translate(cx, cy);
      for (var i = 0; i < 11; i++) {
        var a = (i / 11) * TAU + rand() * 0.25;
        var len = R * (0.42 + rand() * 0.32);
        ctx.strokeStyle = 'rgba(255,234,212,' + (0.1 + rand() * 0.1) + ')';
        ctx.lineWidth = R * (0.014 + rand() * 0.018);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * R * 0.08, Math.sin(a) * R * 0.08);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.stroke();
      }
      ctx.restore();

      drawCraters(ctx, R, 71, 17, {
        dark: ['rgba(140,115,112,0.3)', 'rgba(84,63,66,0.46)', 'rgba(38,27,38,0.6)'],
        light: 'rgba(255,235,214,0.46)',
        minSize: 0.035,
        maxSize: 0.16
      });
      drawCrater(ctx, cx, cy, R * 0.12, 0.2,
        ['rgba(144,120,117,0.32)', 'rgba(80,58,63,0.5)', 'rgba(37,26,37,0.62)'],
        'rgba(255,238,220,0.55)');
    });

    finishSphere(ctx, R, '#ffe9d4', 0.62);
  }

  function drawMars(ctx, R) {
    var rand = mulberry32(73);
    drawGlow(ctx, R, '#ff7c54', 0.42, 0.8, 1.14);
    sphereBase(ctx, R, ['#ffd4a9', '#e77945', '#a43824', '#3f141c']);

    clipCircle(ctx, R, function () {
      // Dark highlands
      drawBlob(ctx, -R * 0.32, -R * 0.06, R * 0.36, 81, 'rgba(88,30,28,0.34)', 0.72);
      drawBlob(ctx, R * 0.35, R * 0.34, R * 0.32, 82, 'rgba(91,31,27,0.28)', 1.1);
      drawBlob(ctx, R * 0.34, -R * 0.36, R * 0.2, 83, 'rgba(255,196,142,0.22)', 0.9);

      // Valles Marineris
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(78,24,27,0.5)';
      ctx.lineWidth = R * 0.05;
      ctx.beginPath();
      ctx.moveTo(-R * 0.52, -R * 0.06);
      ctx.bezierCurveTo(-R * 0.22, -R * 0.16, R * 0.14, R * 0.01, R * 0.44, R * 0.06);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,184,128,0.22)';
      ctx.lineWidth = R * 0.014;
      ctx.beginPath();
      ctx.moveTo(-R * 0.5, R * 0.0);
      ctx.bezierCurveTo(-R * 0.22, -R * 0.1, R * 0.14, R * 0.07, R * 0.43, R * 0.12);
      ctx.stroke();
      ctx.restore();

      // Polar cap
      ctx.save();
      ctx.translate(R * 0.01, -R * 0.86);
      ctx.rotate(0.08);
      var g = ctx.createLinearGradient(0, -R * 0.16, 0, R * 0.14);
      g.addColorStop(0, 'rgba(255,255,255,0.96)');
      g.addColorStop(0.7, 'rgba(240,247,255,0.8)');
      g.addColorStop(1, 'rgba(230,240,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.42, R * 0.16, 0, 0, TAU);
      ctx.fill();
      ctx.restore();

      drawCraters(ctx, R, 91, 7, {
        dark: ['rgba(107,41,34,0.25)', 'rgba(79,27,29,0.42)', 'rgba(42,12,24,0.55)'],
        light: 'rgba(255,204,158,0.38)',
        maxSize: 0.12
      });
    });

    finishSphere(ctx, R, '#ffdec0', 0.65);
  }

  function drawEarth(ctx, R) {
    drawGlow(ctx, R, '#5bc8ff', 0.45, 0.82, 1.15);
    sphereBase(ctx, R, ['#c9f6ff', '#2f84e7', '#14408f', '#06133b']);

    clipCircle(ctx, R, function () {
      // Continents
      drawBlob(ctx, -R * 0.34, -R * 0.24, R * 0.3, 101, 'rgba(74,155,98,0.95)', 0.8);
      drawBlob(ctx, -R * 0.5, R * 0.1, R * 0.2, 102, 'rgba(93,168,106,0.95)', 1.1);
      drawBlob(ctx, R * 0.24, -R * 0.4, R * 0.22, 103, 'rgba(88,162,107,0.94)', 0.85);
      drawBlob(ctx, R * 0.2, R * 0.26, R * 0.3, 104, 'rgba(82,153,101,0.95)', 0.82);
      drawBlob(ctx, R * 0.52, R * 0.1, R * 0.16, 105, 'rgba(105,174,111,0.9)', 1);
      drawBlob(ctx, -R * 0.2, R * 0.5, R * 0.14, 106, 'rgba(101,166,106,0.9)', 1);

      // Sandy and deep-green interior tones
      drawBlob(ctx, -R * 0.3, R * 0.06, R * 0.1, 107, 'rgba(203,177,110,0.75)', 0.75);
      drawBlob(ctx, R * 0.16, R * 0.34, R * 0.12, 108, 'rgba(58,126,82,0.8)', 0.9);
      drawBlob(ctx, R * 0.27, -R * 0.42, R * 0.07, 109, 'rgba(214,192,133,0.65)', 1);

      // Cloud bands
      cloudBand(ctx, R, -R * 0.6, 0.8, R * 0.03, 0.4, 'rgba(255,255,255,0.34)', R * 0.06);
      cloudBand(ctx, R, -R * 0.12, 0.95, R * 0.035, 2.1, 'rgba(255,255,255,0.36)', R * 0.075);
      cloudBand(ctx, R, R * 0.5, 0.8, R * 0.035, 4.2, 'rgba(255,255,255,0.28)', R * 0.055);
      drawCloudSwirl(ctx, R * 0.12, -R * 0.2, R * 0.3, R * 0.11, -0.38, 'rgba(255,255,255,0.3)', R * 0.045);
      drawCloudSwirl(ctx, -R * 0.32, R * 0.36, R * 0.22, R * 0.08, 0.3, 'rgba(255,255,255,0.24)', R * 0.04);

      // Polar ice cap
      ctx.fillStyle = 'rgba(245,252,255,0.65)';
      ctx.beginPath();
      ctx.ellipse(0, -R * 0.98, R * 0.5, R * 0.14, 0, 0, TAU);
      ctx.fill();
    });

    finishSphere(ctx, R, '#d6f5ff', 0.78);
  }

  function drawNeptune(ctx, R) {
    drawGlow(ctx, R, '#4e97ff', 0.46, 0.82, 1.15);
    sphereBase(ctx, R, ['#b6efff', '#2e7bf0', '#163da0', '#050e3b']);

    clipCircle(ctx, R, function () {
      // Wind bands
      wavyBand(ctx, R, -R * 0.72, R * 0.16, R * 0.018, 2.2, 0.2, 'rgba(91,168,255,0.26)');
      wavyBand(ctx, R, -R * 0.49, R * 0.09, R * 0.02, 2.7, 1.3, 'rgba(190,235,255,0.25)');
      wavyBand(ctx, R, -R * 0.28, R * 0.14, R * 0.022, 2.4, 2.4, 'rgba(20,58,163,0.32)');
      wavyBand(ctx, R, -R * 0.03, R * 0.08, R * 0.018, 2.1, 0.7, 'rgba(135,207,255,0.24)');
      wavyBand(ctx, R, R * 0.14, R * 0.13, R * 0.025, 2.8, 1.8, 'rgba(16,48,148,0.36)');
      wavyBand(ctx, R, R * 0.42, R * 0.08, R * 0.018, 2.4, 3.2, 'rgba(145,214,255,0.2)');
      wavyBand(ctx, R, R * 0.57, R * 0.17, R * 0.02, 2.2, 0.4, 'rgba(13,41,134,0.35)');

      // Thin high-altitude clouds
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(225,247,255,0.5)';
      ctx.lineWidth = R * 0.025;
      ctx.beginPath();
      ctx.moveTo(-R * 0.56, -R * 0.32);
      ctx.bezierCurveTo(-R * 0.2, -R * 0.4, R * 0.08, -R * 0.28, R * 0.42, -R * 0.36);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(225,247,255,0.38)';
      ctx.lineWidth = R * 0.018;
      ctx.beginPath();
      ctx.moveTo(R * 0.2, -R * 0.05);
      ctx.bezierCurveTo(R * 0.4, -R * 0.12, R * 0.58, -R * 0.08, R * 0.74, -R * 0.17);
      ctx.stroke();
      ctx.restore();

      // Great Dark Spot
      ctx.save();
      ctx.translate(-R * 0.16, R * 0.23);
      ctx.rotate(-0.18);
      var g = ctx.createRadialGradient(-R * 0.05, -R * 0.03, 0, 0, 0, R * 0.3);
      g.addColorStop(0, 'rgba(7,22,95,0.78)');
      g.addColorStop(0.72, 'rgba(11,36,125,0.6)');
      g.addColorStop(1, 'rgba(33,82,175,0.05)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.27, R * 0.14, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(168,225,255,0.34)';
      ctx.lineWidth = R * 0.02;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.2, R * 0.085, 0, 0.2, Math.PI * 1.5);
      ctx.stroke();
      ctx.restore();

      // Small storm
      ctx.fillStyle = 'rgba(225,247,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(R * 0.36, R * 0.48, R * 0.07, R * 0.035, -0.3, 0, TAU);
      ctx.fill();
    });

    finishSphere(ctx, R, '#c6ebff', 0.78);
  }

  function drawSaturnRing(ctx, R, front) {
    ctx.save();
    ctx.rotate(-0.36);
    var rx = R * 0.995;
    var ry = R * 0.235;
    var bands = [
      { rx: 0.995, ry: 0.235, w: 0.085, color: 'rgba(246,224,184,0.96)' },
      { rx: 0.935, ry: 0.221, w: 0.055, color: 'rgba(208,164,104,0.96)' },
      { rx: 0.872, ry: 0.205, w: 0.035, color: 'rgba(255,240,207,0.85)' },
      { rx: 0.825, ry: 0.192, w: 0.018, color: 'rgba(99,64,56,0.55)' }
    ];
    bands.forEach(function (b) {
      ctx.beginPath();
      if (front) ctx.ellipse(0, 0, rx * b.rx, ry * b.ry, 0, 0, Math.PI);
      else ctx.ellipse(0, 0, rx * b.rx, ry * b.ry, 0, 0, TAU);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = R * b.w;
      ctx.stroke();
    });
    // A gleam on the front of the ring
    if (front) {
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.985, ry * 0.232, 0, Math.PI * 0.18, Math.PI * 0.6);
      ctx.strokeStyle = 'rgba(255,251,230,0.55)';
      ctx.lineWidth = R * 0.018;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSaturn(ctx, R) {
    drawGlow(ctx, R, '#f3d18e', 0.4, 0.78, 1.15);
    drawSaturnRing(ctx, R, false);

    var B = R * 0.78;
    sphereBase(ctx, B, ['#fff6db', '#ebc791', '#b28351', '#482a34']);
    clipCircle(ctx, B, function () {
      wavyBand(ctx, B, -B * 0.78, B * 0.24, B * 0.018, 3.2, 0.4, 'rgba(255,246,218,0.4)');
      wavyBand(ctx, B, -B * 0.46, B * 0.16, B * 0.02, 3.6, 1.2, 'rgba(203,155,99,0.26)');
      wavyBand(ctx, B, -B * 0.2, B * 0.2, B * 0.018, 3.2, 2.6, 'rgba(255,243,213,0.34)');
      wavyBand(ctx, B, B * 0.14, B * 0.15, B * 0.02, 3.5, 0.2, 'rgba(197,147,91,0.3)');
      wavyBand(ctx, B, B * 0.37, B * 0.22, B * 0.018, 3.2, 1.7, 'rgba(255,240,207,0.3)');
      wavyBand(ctx, B, B * 0.7, B * 0.22, B * 0.018, 3.4, 2.7, 'rgba(152,104,68,0.28)');
      // Hint of the north-polar hexagon
      ctx.strokeStyle = 'rgba(255,248,226,0.22)';
      ctx.lineWidth = B * 0.025;
      ctx.beginPath();
      ctx.ellipse(0, -B * 0.84, B * 0.3, B * 0.12, 0, 0, TAU);
      ctx.stroke();
    });
    sphereShade(ctx, B);
    drawOutline(ctx, B, 0.55);
    drawRim(ctx, B, '#fff1cc', 0.62);
    drawSaturnRing(ctx, R, true);
  }

  function drawJupiter(ctx, R) {
    var rand = mulberry32(87);
    drawGlow(ctx, R, '#f0b07c', 0.42, 0.82, 1.15);
    sphereBase(ctx, R, ['#ffe8c9', '#ddae80', '#a96c47', '#48252a']);

    clipCircle(ctx, R, function () {
      wavyBand(ctx, R, -R * 0.84, R * 0.18, R * 0.02, 3.0, 0.2, 'rgba(247,222,188,0.72)');
      wavyBand(ctx, R, -R * 0.66, R * 0.14, R * 0.018, 3.4, 1.1, 'rgba(185,122,81,0.64)');
      wavyBand(ctx, R, -R * 0.5, R * 0.16, R * 0.02, 3.2, 2.4, 'rgba(247,228,198,0.7)');
      wavyBand(ctx, R, -R * 0.32, R * 0.12, R * 0.02, 3.6, 0.7, 'rgba(192,126,83,0.62)');
      wavyBand(ctx, R, -R * 0.18, R * 0.17, R * 0.018, 3.1, 1.7, 'rgba(255,237,205,0.72)');
      wavyBand(ctx, R, R * 0.02, R * 0.13, R * 0.02, 3.4, 2.9, 'rgba(181,115,75,0.62)');
      wavyBand(ctx, R, R * 0.18, R * 0.17, R * 0.02, 3.3, 0.2, 'rgba(244,216,180,0.68)');
      wavyBand(ctx, R, R * 0.39, R * 0.12, R * 0.02, 3.6, 1.4, 'rgba(197,130,87,0.6)');
      wavyBand(ctx, R, R * 0.54, R * 0.17, R * 0.018, 3.2, 2.4, 'rgba(224,186,144,0.62)');
      wavyBand(ctx, R, R * 0.76, R * 0.19, R * 0.02, 3.5, 0.8, 'rgba(184,117,76,0.58)');

      // Fine turbulence lines
      wavyLine(ctx, R, -R * 0.58, R * 0.018, 5.2, 0.3, 'rgba(255,248,226,0.28)', R * 0.014);
      wavyLine(ctx, R, -R * 0.24, R * 0.018, 5.6, 1.7, 'rgba(255,248,226,0.26)', R * 0.014);
      wavyLine(ctx, R, R * 0.12, R * 0.018, 5.1, 2.7, 'rgba(255,248,226,0.24)', R * 0.014);
      wavyLine(ctx, R, R * 0.48, R * 0.018, 5.4, 0.9, 'rgba(255,240,214,0.26)', R * 0.014);

      // Great Red Spot
      ctx.save();
      ctx.translate(R * 0.18, R * 0.34);
      ctx.rotate(0.05);
      var g = ctx.createRadialGradient(-R * 0.04, -R * 0.02, 0, 0, 0, R * 0.26);
      g.addColorStop(0, 'rgba(232,121,83,0.95)');
      g.addColorStop(0.55, 'rgba(191,74,51,0.95)');
      g.addColorStop(1, 'rgba(130,48,42,0.8)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.255, R * 0.14, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,225,194,0.55)';
      ctx.lineWidth = R * 0.022;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 0.225, R * 0.112, 0, 0.1, Math.PI * 1.75);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,182,147,0.45)';
      ctx.lineWidth = R * 0.018;
      ctx.beginPath();
      ctx.ellipse(R * 0.015, 0, R * 0.12, R * 0.06, 0, 0.5, Math.PI * 1.5);
      ctx.stroke();
      ctx.restore();

      // White oval storms
      for (var i = 0; i < 4; i++) {
        var p = randomPointInCircle(rand, R, 0.8);
        ctx.fillStyle = 'rgba(255,244,222,0.4)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, R * 0.055, R * 0.027, 0, 0, TAU);
        ctx.fill();
      }
    });

    finishSphere(ctx, R, '#fff0d4', 0.72);
  }

  function drawSun(ctx, R) {
    var rand = mulberry32(97);
    var B = R * 0.925;

    // Corona
    var halo = ctx.createRadialGradient(0, 0, B * 0.84, 0, 0, R * 1.15);
    halo.addColorStop(0, 'rgba(255,224,110,0.75)');
    halo.addColorStop(0.35, 'rgba(255,170,52,0.34)');
    halo.addColorStop(1, 'rgba(255,120,25,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.15, 0, TAU);
    ctx.fill();

    // Prominences
    ctx.save();
    ctx.lineCap = 'round';
    for (var j = 0; j < 13; j++) {
      var a = rand() * TAU;
      var spread = 0.08 + rand() * 0.16;
      var lift = R * (0.035 + rand() * 0.06);
      var x1 = Math.cos(a - spread) * B * 0.985;
      var y1 = Math.sin(a - spread) * B * 0.985;
      var x2 = Math.cos(a + spread) * B * 0.985;
      var y2 = Math.sin(a + spread) * B * 0.985;
      var cx = Math.cos(a) * (B + lift * 2.2);
      var cy = Math.sin(a) * (B + lift * 2.2);
      ctx.strokeStyle = j % 3 === 0 ? 'rgba(255,244,190,0.55)' : 'rgba(255,154,42,0.55)';
      ctx.lineWidth = B * (0.025 + rand() * 0.02);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();
    }
    ctx.restore();

    drawGlow(ctx, B, '#ffb62e', 0.55, 0.9, 1.2);
    sphereBase(ctx, B, ['#fffde8', '#ffe36f', '#ff9a27', '#b63b08']);

    clipCircle(ctx, B, function () {
      // Granulation
      for (var i = 0; i < 110; i++) {
        var p = randomPointInCircle(rand, B, 0.92);
        var rr = B * (0.025 + rand() * 0.055);
        var light = rand() > 0.45;
        ctx.fillStyle = light
          ? 'rgba(255,250,214,' + (0.06 + rand() * 0.12) + ')'
          : 'rgba(168,55,8,' + (0.05 + rand() * 0.11) + ')';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rr, rr * (0.6 + rand() * 0.4), rand() * 3, 0, TAU);
        ctx.fill();
      }

      // Sunspots
      var spots = [
        { x: -B * 0.3, y: -B * 0.16, r: B * 0.07 },
        { x: -B * 0.19, y: -B * 0.08, r: B * 0.035 },
        { x: B * 0.35, y: B * 0.28, r: B * 0.05 }
      ];
      spots.forEach(function (s) {
        ctx.fillStyle = 'rgba(132,35,5,0.35)';
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.r * 1.7, s.r * 1.15, -0.25, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(78,17,4,0.82)';
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.r, s.r * 0.66, -0.25, 0, TAU);
        ctx.fill();
      });

      // Bright plage regions
      ctx.save();
      ctx.strokeStyle = 'rgba(255,250,224,0.4)';
      ctx.lineWidth = B * 0.022;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, B * 0.58, 0.2, 1.15);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,250,224,0.25)';
      ctx.lineWidth = B * 0.018;
      ctx.beginPath();
      ctx.arc(0, 0, B * 0.44, 2.2, 3.1);
      ctx.stroke();
      ctx.restore();
    });

    finishSphere(ctx, B, '#fff9cf', 0.85);
  }

  function drawGalaxy(ctx, R) {
    var rand = mulberry32(113);
    drawGlow(ctx, R, '#8f7bff', 0.44, 0.8, 1.16);
    sphereBase(ctx, R, ['#e9e1ff', '#5945c8', '#251b6d', '#05061c']);

    clipCircle(ctx, R, function () {
      // Nebula base
      var g = ctx.createRadialGradient(-R * 0.2, R * 0.1, 0, 0, 0, R * 0.95);
      g.addColorStop(0, 'rgba(255,118,222,0.2)');
      g.addColorStop(0.45, 'rgba(82,82,255,0.18)');
      g.addColorStop(1, 'rgba(3,5,32,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-R, -R, R * 2, R * 2);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Spiral arms
      var palette = ['#ffffff', '#c5efff', '#bba7ff', '#ff9bd6', '#7cbcff', '#fff3c4'];
      var armCount = 3;
      for (var arm = 0; arm < armCount; arm++) {
        var armOffset = (arm / armCount) * TAU + 0.4;
        for (var i = 0; i < 210; i++) {
          var t = i / 210;
          var rr = R * (0.055 + Math.pow(t, 0.82) * 0.86);
          var ang = armOffset + t * 4.55 * Math.PI + (rand() - 0.5) * 0.45;
          var jitter = (rand() - 0.5) * R * 0.09 * (0.4 + t);
          var x = Math.cos(ang) * rr + Math.cos(ang + Math.PI / 2) * jitter;
          var y = Math.sin(ang) * rr * 0.9 + Math.sin(ang + Math.PI / 2) * jitter * 0.9;
          if (x * x + y * y > R * R * 0.94) continue;
          var size = R * (0.005 + Math.pow(rand(), 2.2) * 0.02) * (0.65 + (1 - t) * 0.6);
          var color = palette[Math.floor(rand() * palette.length)];
          ctx.globalAlpha = 0.35 + (1 - t) * 0.45 + rand() * 0.2;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x, y, size, 0, TAU);
          ctx.fill();
        }
      }

      // Diffuse glow along the arms
      for (var arm2 = 0; arm2 < armCount; arm2++) {
        var offset = (arm2 / armCount) * TAU + 0.4;
        ctx.beginPath();
        for (var k = 0; k <= 30; k++) {
          var t2 = k / 30;
          var r2 = R * (0.07 + Math.pow(t2, 0.82) * 0.86);
          var a2 = offset + t2 * 4.55 * Math.PI;
          var px = Math.cos(a2) * r2;
          var py = Math.sin(a2) * r2 * 0.9;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(139,116,255,0.085)';
        ctx.lineWidth = R * 0.16;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Bright core
      g = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.36);
      g.addColorStop(0, 'rgba(255,255,255,0.98)');
      g.addColorStop(0.16, 'rgba(255,231,255,0.88)');
      g.addColorStop(0.4, 'rgba(255,153,236,0.5)');
      g.addColorStop(0.75, 'rgba(123,99,255,0.15)');
      g.addColorStop(1, 'rgba(90,60,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.36, 0, TAU);
      ctx.fill();

      // Core starburst
      drawStar4(ctx, 0, 0, R * 0.37, '#ffffff', 0.9);
      drawStar4(ctx, 0, 0, R * 0.18, '#ffe7ff', 1);

      // Scattered stars
      for (var s = 0; s < 60; s++) {
        var p = randomPointInCircle(rand, R, 0.92);
        var size2 = R * (0.004 + rand() * 0.012);
        ctx.globalAlpha = 0.45 + rand() * 0.5;
        ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#a8d8ff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, size2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      // Glassy spherical sheen
      var sheen = ctx.createLinearGradient(-R * 0.8, -R * 0.9, R * 0.4, R * 0.6);
      sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
      sheen.addColorStop(0.35, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(-R, -R, R * 2, R * 2);
    });

    finishSphere(ctx, R, '#e0d6ff', 0.8);
  }

  var DRAWERS = [
    drawStardust,
    drawMeteor,
    drawMoon,
    drawMercury,
    drawMars,
    drawEarth,
    drawNeptune,
    drawSaturn,
    drawJupiter,
    drawSun,
    drawGalaxy
  ];

  /* ------------------------------------------------------------------ */
  /* Sprite management                                                   */
  /* ------------------------------------------------------------------ */

  function PlanetArt() {
    this._sprites = [];
  }

  PlanetArt.prototype.sprite = function (tier) {
    var idx = Math.max(0, Math.min(DRAWERS.length - 1, tier | 0));
    if (!this._sprites[idx]) {
      var canvas = document.createElement('canvas');
      canvas.width = SPRITE_SIZE;
      canvas.height = SPRITE_SIZE;
      var ctx = canvas.getContext('2d');
      ctx.translate(SPRITE_SIZE / 2, SPRITE_SIZE / 2);
      DRAWERS[idx](ctx, SPRITE_R);
      this._sprites[idx] = canvas;
    }
    return this._sprites[idx];
  };

  PlanetArt.prototype.warmup = function () {
    for (var i = 0; i < DRAWERS.length; i++) this.sprite(i);
  };

  /**
   * Draw a planet on the game canvas.
   * radius is the physics radius; the sprite keeps transparent padding for its glow.
   */
  PlanetArt.prototype.draw = function (ctx, tier, x, y, radius, rotation, alpha, scale) {
    var sprite = this.sprite(tier);
    var side = (radius * SPRITE_SIZE) / SPRITE_R;
    ctx.save();
    ctx.translate(x, y);
    if (rotation) ctx.rotate(rotation);
    if (scale !== undefined && scale !== 1) ctx.scale(scale, scale);
    if (alpha !== undefined && alpha !== 1) ctx.globalAlpha *= alpha;
    ctx.drawImage(sprite, -side / 2, -side / 2, side, side);
    ctx.restore();
  };

  /**
   * Paint into a standalone mini canvas (star map, preview, result screen).
   * ratio is the planet's physics radius as a fraction of the canvas short edge.
   */
  PlanetArt.prototype.paintPortrait = function (canvas, tier, ratio, rotation) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    var r = (Math.min(w, h) / 2) * (ratio === undefined ? 0.84 : ratio);
    var side = (r * SPRITE_SIZE) / SPRITE_R;
    if (rotation) ctx.rotate(rotation);
    ctx.drawImage(this.sprite(tier), -side / 2, -side / 2, side, side);
    ctx.restore();
  };

  window.PlanetArt = PlanetArt;
  window.PLANET_RADII = RADII;
  window.PLANET_INFO = INFO;
})();
