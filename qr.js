/* qr.js — Minimal QR Code generator (byte mode, EC level L, versions 1-10).
 * No dependencies. Renders to canvas. Exposes window.qrDataURL(text, size).
 * Based on ISO/IEC 18004. Supports byte-mode data up to ~271 bytes. */
(function (global) {
  'use strict';

  var EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x; LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function mul(a, b) { return (a && b) ? EXP[LOG[a] + LOG[b]] : 0; }

  function rsGen(deg) {
    var poly = new Uint8Array(deg);
    poly[deg - 1] = 1;
    var root = 1;
    for (var i = 0; i < deg; i++) {
      for (var j = 0; j < deg; j++) {
        poly[j] = mul(poly[j], root);
        if (j + 1 < deg) poly[j] ^= poly[j + 1];
      }
      root = mul(root, 2);
    }
    return poly;
  }

  function rsEval(data, gen) {
    var deg = gen.length, res = new Uint8Array(deg);
    for (var i = 0; i < data.length; i++) {
      var f = data[i] ^ res[0];
      res.copyWithin(0, 1);
      res[deg - 1] = 0;
      for (var j = 0; j < deg; j++) res[j] ^= mul(gen[j], f);
    }
    return res;
  }

  /* Version table for EC level L: [totalCodewords, ecPerBlock, group1Blocks, group1Data, group2Blocks, group2Data] */
  var VERSIONS = {
    1:  [26, 7, 1, 19, 0, 0],
    2:  [44, 10, 1, 34, 0, 0],
    3:  [70, 15, 1, 55, 0, 0],
    4:  [100, 20, 1, 80, 0, 0],
    5:  [134, 26, 1, 108, 0, 0],
    6:  [172, 18, 2, 68, 0, 0],
    7:  [196, 20, 2, 78, 0, 0],
    8:  [242, 24, 2, 97, 0, 0],
    9:  [292, 30, 2, 116, 0, 0],
    10: [346, 18, 2, 68, 2, 69],
  };

  function dataCapacity(ver) {
    var v = VERSIONS[ver];
    return v[2] * v[3] + v[4] * v[5];
  }

  function pickVersion(len) {
    for (var v = 1; v <= 10; v++) {
      if (dataCapacity(v) >= len + 2) return v; /* +2 for mode+length indicator */
    }
    return -1;
  }

  function utf8Bytes(str) {
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
      else if (c < 0xd800 || c >= 0xe000) { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
      else {
        i++;
        var c2 = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
        out.push(0xf0 | (c2 >> 18), 0x80 | ((c2 >> 12) & 0x3f), 0x80 | ((c2 >> 6) & 0x3f), 0x80 | (c2 & 0x3f));
      }
    }
    return out;
  }

  function buildData(bytes, ver) {
    var v = VERSIONS[ver];
    var cap = dataCapacity(ver);
    var bits = [];
    function push(val, n) { for (var i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); }

    push(4, 4); /* byte mode */
    push(bytes.length, ver < 10 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) push(bytes[i], 8);

    var totalBits = cap * 8;
    for (var i = bits.length; i < totalBits; i++) bits.push(0);

    var data = new Uint8Array(cap);
    for (var i = 0; i < cap; i++) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
      data[i] = b;
    }

    /* Pad bytes */
    var padBytes = [0xec, 0x11];
    var padIdx = 0;
    for (var i = bytes.length + (ver < 10 ? 2 : 3); i < cap; i++) {
      data[i] = padBytes[padIdx++ % 2];
    }
    return data;
  }

  function interleave(data, ver) {
    var v = VERSIONS[ver];
    var ecPer = v[1], g1b = v[2], g1d = v[3], g2b = v[4], g2d = v[5];
    var gen = rsGen(ecPer);
    var blocks = [], offset = 0, i, j;

    for (i = 0; i < g1b; i++) {
      var d = data.slice(offset, offset + g1d);
      offset += g1d;
      blocks.push({ data: d, ec: rsEval(d, gen) });
    }
    for (i = 0; i < g2b; i++) {
      var d = data.slice(offset, offset + g2d);
      offset += g2d;
      blocks.push({ data: d, ec: rsEval(d, gen) });
    }

    var maxData = Math.max(g1d, g2d || 0);
    var result = [];
    for (j = 0; j < maxData; j++) {
      for (i = 0; i < blocks.length; i++) {
        if (j < blocks[i].data.length) result.push(blocks[i].data[j]);
      }
    }
    for (j = 0; j < ecPer; j++) {
      for (i = 0; i < blocks.length; i++) result.push(blocks[i].ec[j]);
    }
    return result;
  }

  function makeMatrix(ver) {
    var size = ver * 4 + 17;
    var m = [];
    for (var i = 0; i < size; i++) { m[i] = []; for (var j = 0; j < size; j++) m[i][j] = 0; }
    return { m: m, size: size };
  }

  function placeFinder(m, r, c) {
    for (var dr = -1; dr <= 7; dr++) {
      for (var dc = -1; dc <= 7; dc++) {
        var rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= m.length || cc < 0 || cc >= m.length) continue;
        var on = (dr >= 0 && dr <= 6 && (dc === 0 || dc === 6)) ||
                 (dc >= 0 && dc <= 6 && (dr === 0 || dr === 6)) ||
                 (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
        m[rr][cc] = on ? 1 : -1; /* -1 = reserved */
      }
    }
  }

  function placeAlignment(m, ver) {
    var pos = alignmentPositions(ver);
    for (var i = 0; i < pos.length; i++) {
      for (var j = 0; j < pos.length; j++) {
        if (pos[i] === 6 && pos[j] === 6) continue;
        if (pos[i] === 6 && pos[j] === (ver * 4 + 10)) continue;
        if (pos[j] === 6 && pos[i] === (ver * 4 + 10)) continue;
        placeAlign(m, pos[i], pos[j]);
      }
    }
  }

  function alignmentPositions(ver) {
    if (ver === 1) return [];
    var size = ver * 4 + 17;
    var num = Math.floor(ver / 7) + 2;
    var step = (ver === 32) ? 26 : Math.ceil((size - 13) / (num * 2 - 2)) * 2;
    var result = [6];
    for (var pos = size - 7; result.length < num; pos -= step) result.splice(1, 0, pos);
    return result;
  }

  function placeAlign(m, r, c) {
    for (var dr = -2; dr <= 2; dr++) {
      for (var dc = -2; dc <= 2; dc++) {
        m[r + dr][c + dc] = (Math.max(Math.abs(dr), Math.abs(dc)) !== 1) ? 1 : -1;
      }
    }
  }

  function placeTiming(m) {
    for (var i = 8; i < m.length - 8; i++) {
      if (m[6][i] === 0) m[6][i] = (i % 2 === 0) ? 1 : 0;
      if (m[i][6] === 0) m[i][6] = (i % 2 === 0) ? 1 : 0;
    }
  }

  function placeFormat(m, mask) {
    var data = (mask << 3) | 0; /* EC level L = 01, but format uses (ecBits<<3)|mask */
    /* EC level L format bits = 01 */
    data = (1 << 3) | mask;
    var bits = [];
    var d = data;
    for (var i = 0; i < 10; i++) { bits.push(d & 1); d >>= 1; }
    /* BCH error correction */
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    var fmt = ((data << 10) | rem) ^ 0x5412;
    var fmtBits = [];
    for (var i = 14; i >= 0; i--) fmtBits.push((fmt >> i) & 1);

    /* First copy */
    for (var i = 0; i <= 5; i++) m[i][8] = fmtBits[i] ? 1 : 0;
    m[7][8] = fmtBits[6] ? 1 : 0;
    m[8][8] = fmtBits[7] ? 1 : 0;
    m[8][7] = fmtBits[8] ? 1 : 0;
    for (var i = 9; i < 15; i++) m[8][14 - i] = fmtBits[i] ? 1 : 0;

    /* Second copy */
    for (var i = 0; i < 8; i++) m[m.length - 1 - i][8] = fmtBits[i] ? 1 : 0;
    for (var i = 8; i < 15; i++) m[8][m.length - 15 + i] = fmtBits[i] ? 1 : 0;
    m[m.length - 8][8] = 1; /* always dark */
  }

  function placeVersion(m, ver) {
    if (ver < 7) return;
    var rem = ver;
    for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    var bits = ((ver << 12) | rem);
    for (var i = 0; i < 18; i++) {
      var bit = ((bits >> i) & 1) ? 1 : 0;
      var a = m.length - 11 + i % 3, b = Math.floor(i / 3);
      m[a][b] = bit;
      m[b][a] = bit;
    }
  }

  function placeData(m, data) {
    var size = m.length;
    var inc = -1, row = size - 1, bitIdx = 0;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (var i = 0; i < size; i++) {
        var r = row;
        if (m[r][col] === 0 || m[r][col] === 1) {
          var bit = bitIdx < data.length * 8 ? ((data[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) : 0;
          if (m[r][col] === 0) m[r][col] = bit;
          if (m[r][col + 1] === 0) m[r][col + 1] = bit;
          bitIdx++;
        }
      }
      row += inc;
      if (row < 0 || row >= size) { row -= inc; inc = -inc; }
    }
  }

  function applyMask(m, mask) {
    for (var r = 0; r < m.length; r++) {
      for (var c = 0; c < m.length; c++) {
        if (m[r][c] === -1) { m[r][c] = 0; continue; }
        var invert = false;
        switch (mask) {
          case 0: invert = (r + c) % 2 === 0; break;
          case 1: invert = r % 2 === 0; break;
          case 2: invert = c % 3 === 0; break;
          case 3: invert = (r + c) % 3 === 0; break;
          case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: invert = ((r * c) % 2 + (r * c) % 3) === 0; break;
          case 6: invert = (((r * c) % 2 + (r * c) % 3) % 2) === 0; break;
          case 7: invert = (((r + c) % 2 + (r * c) % 3) % 2) === 0; break;
        }
        if (invert) m[r][c] ^= 1;
      }
    }
  }

  function penalty(m) {
    var size = m.length, score = 0, i, j, r, c;
    /* Rule 1: consecutive same-color in row/col */
    for (i = 0; i < size; i++) {
      for (j = 0; j < size - 1; j++) {
        if (m[i][j] === m[i][j + 1]) { score += 3; if (j > 0 && m[i][j] === m[i][j - 1]) score += 3; }
        if (m[j][i] === m[j + 1][i]) { score += 3; if (j > 0 && m[j][i] === m[j - 1][i]) score += 3; }
      }
    }
    /* Rule 2: 2x2 blocks */
    for (r = 0; r < size - 1; r++) {
      for (c = 0; c < size - 1; c++) {
        var v = m[r][c];
        if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
      }
    }
    /* Rule 3: finder-like patterns */
    var pat1 = [1,0,1,1,1,0,1,0,0,0,0], pat2 = [0,0,0,0,1,0,1,1,1,0,1];
    for (i = 0; i < size; i++) {
      for (j = 0; j <= size - 11; j++) {
        var m1 = true, m2 = true;
        for (var k = 0; k < 11; k++) {
          if (m[i][j + k] !== pat1[k]) m1 = false;
          if (m[i][j + k] !== pat2[k]) m2 = false;
        }
        if (m1 || m2) score += 40;
        m1 = m2 = true;
        for (var k = 0; k < 11; k++) {
          if (m[j + k][i] !== pat1[k]) m1 = false;
          if (m[j + k][i] !== pat2[k]) m2 = false;
        }
        if (m1 || m2) score += 40;
      }
    }
    /* Rule 4: dark ratio */
    var dark = 0;
    for (r = 0; r < size; r++) for (c = 0; c < size; c++) if (m[r][c] === 1) dark++;
    var ratio = Math.abs(dark * 100 / (size * size) - 50) / 5;
    score += Math.floor(ratio) * 10;
    return score;
  }

  function generate(text) {
    var bytes = utf8Bytes(text);
    var ver = pickVersion(bytes.length);
    if (ver < 0) return null;

    var data = buildData(bytes, ver);
    var finalData = interleave(data, ver);

    var best = null, bestScore = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      var m = makeMatrix(ver).m;
      placeFinder(m, 0, 0);
      placeFinder(m, 0, m.length - 7);
      placeFinder(m, m.length - 7, 0);
      placeAlignment(m, ver);
      placeTiming(m);
      placeVersion(m, ver);
      placeFormat(m, mask);
      placeData(m, finalData);
      applyMask(m, mask);
      /* Re-place format after mask (format area is not masked) */
      placeFormat(m, mask);
      var p = penalty(m);
      if (p < bestScore) { bestScore = p; best = m; }
    }
    return { m: best, size: best.length };
  }

  function render(canvas, text, opts) {
    opts = opts || {};
    var scale = opts.scale || 4;
    var margin = opts.margin != null ? opts.margin : 2;
    var qr = generate(text);
    if (!qr) return false;
    var size = qr.size;
    var total = (size + margin * 2) * scale;
    canvas.width = total;
    canvas.height = total;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, total, total);
    ctx.fillStyle = '#000';
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (qr.m[r][c] === 1) {
          ctx.fillRect((c + margin) * scale, (r + margin) * scale, scale, scale);
        }
      }
    }
    return true;
  }

  global.qrToCanvas = render;
  global.qrDataURL = function (text, size) {
    var canvas = document.createElement('canvas');
    var ok = render(canvas, text, { scale: 4, margin: 2 });
    return ok ? canvas.toDataURL('image/png') : null;
  };
})(typeof window !== 'undefined' ? window : this);