// Tìm logo ngôi sao Gemini và nhãn "AI" ở góc dưới phải rồi tính ngược phép trộn màu để trả lại màu gốc.
// Logo là màu trắng đè lên ảnh:  ảnh_có_logo = a*255 + (1-a)*ảnh_gốc
// nên                            ảnh_gốc = (ảnh_có_logo - a*255) / (1-a)
// Không có thư viện ngoài, không gửi ảnh đi đâu.
globalThis.XoaLogoGemini ??= (() => {
  // Hình ngôi sao: 4 cung lõm |C-x|^P + |C-y|^P = R^P. Số đo khớp từ ảnh Flow thật (nửa bề rộng logo = 1).
  const ARC_CENTER = 1.579, ARC_RADIUS = 1.6264, ARC_POWER = 2.275;
  const SOFT = 1.2; // độ nhòe của viền logo, tính bằng điểm ảnh
  const FLOW_STRENGTH = 0.3; // độ đậm đo được trên ảnh Flow
  const SEARCH = 0.26;      // chỉ tìm trong ô vuông góc dưới phải, cạnh = 26% cạnh ngắn của ảnh
  const WORK = 150;         // cỡ ô khi dò thô
  const MIN_SCORE = 0.75;   // độ khớp tối thiểu ở vị trí bất kỳ
  const MIN_SCORE_KNOWN = 0.6; // ở đúng vị trí Gemini/Flow hay đặt thì chấp nhận khớp yếu hơn

  const RADIUS_POW = Math.pow(ARC_RADIUS, ARC_POWER);
  const inside = (x, y) => {
    x = Math.abs(x); y = Math.abs(y);
    if (x >= 1 || y >= 1) return false;
    return Math.pow(ARC_CENTER - x, ARC_POWER) + Math.pow(ARC_CENTER - y, ARC_POWER) >= RADIUS_POW;
  };

  // Độ phủ 0..1 của ngôi sao trên lưới n x n, tâm (cx, cy), nửa bề rộng r. soft: độ nhòe của viền.
  function coverage(n, cx, cy, r, soft = SOFT) {
    const out = new Float32Array(n * n), SUB = 5;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (Math.abs(x - cx) > r + soft || Math.abs(y - cy) > r + soft) continue;
        let hit = 0;
        for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
          const ox = ((i + 0.5) / SUB - 0.5) * soft, oy = ((j + 0.5) / SUB - 0.5) * soft;
          if (inside((x + ox - cx) / r, (y + oy - cy) / r)) hit++;
        }
        out[y * n + x] = hit / (SUB * SUB);
      }
    }
    return out;
  }

  // Các điểm nằm trên viền sao cùng hướng dốc của viền tại đó.
  function outline(r, fx = 0, fy = 0) {
    const c = Math.ceil(r) + 3, n = 2 * c + 1;
    // Độ phủ tính nhanh theo khoảng cách tới cung tròn; đủ chính xác để dò vị trí.
    const t = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const X = Math.abs(x - c - fx) / r, Y = Math.abs(y - c - fy) / r;
      if (X + Y > 1.3 || X >= ARC_CENTER || Y >= ARC_CENTER) continue;
      if (X + Y < 0.55) { t[y * n + x] = 1; continue; }
      const d = (Math.pow(Math.pow(ARC_CENTER - X, ARC_POWER) + Math.pow(ARC_CENTER - Y, ARC_POWER), 1 / ARC_POWER) - ARC_RADIUS) * r;
      const v = Math.min(d, (1 - Math.max(X, Y)) * r) + 0.5;
      t[y * n + x] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
    const pts = [];
    let sum = 0;
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const i = y * n + x, gx = t[i + 1] - t[i - 1], gy = t[i + n] - t[i - n];
      if (gx * gx + gy * gy < 0.02) continue;
      pts.push(x - c, y - c, gx, gy);
      sum += gx * gx + gy * gy;
    }
    return { pts: Float32Array.from(pts), sum, c };
  }

  function gradients(lum, w, h) {
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      gx[i] = lum[i + 1] - lum[i - 1];
      gy[i] = lum[i + w] - lum[i - w];
    }
    return { gx, gy, w, h };
  }

  function scoreAt(g, o, x, y) {
    let dot = 0, energy = 0;
    const p = o.pts;
    for (let k = 0; k < p.length; k += 4) {
      const i = (y + p[k + 1]) * g.w + x + p[k], a = g.gx[i], b = g.gy[i];
      dot += a * p[k + 2] + b * p[k + 3];
      energy += a * a + b * b;
    }
    // Cộng thêm chút năng lượng để nhiễu trên nền phẳng không bị coi là logo.
    return dot / Math.sqrt((energy + p.length / 4 * 2) * o.sum);
  }

  function luminance(px) {
    const lum = new Float32Array(px.width * px.height), d = px.data;
    for (let i = 0; i < lum.length; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return lum;
  }

  function shrink(lum, w, h, f) {
    if (f === 1) return { lum, w, h };
    const W = Math.floor(w / f), H = Math.floor(h / f), out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0;
      for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += lum[(y * f + j) * w + x * f + i];
      out[y * W + x] = s / (f * f);
    }
    return { lum: out, w: W, h: H };
  }

  // Tâm logo cách mép phải và mép dưới bằng nhau trong mọi kiểu đặt đã biết.
  const atKnownSpot = (right, bottom, r) => {
    if (Math.abs(right - bottom) > Math.max(3, r * 0.12)) return false;
    const gap = (right - r) / (2 * r); // khoảng cách tới mép, tính theo bề rộng logo
    return [2 / 3, 2, 8 / 3].some((k) => Math.abs(gap - k) < 0.2);
  };

  // px: ô vuông góc dưới phải {width, height, data}. short: cạnh ngắn của ảnh.
  function find(px, short) {
    const { width: w, height: h } = px, full = luminance(px);
    const f = Math.max(1, Math.round(w / WORK));
    const small = shrink(full, w, h, f), g = gradients(small.lum, small.w, small.h);
    const top = [];
    for (let r = Math.max(7, short * 0.011 / f); r <= short * 0.052 / f; r *= 1.07) {
      const o = outline(r), step = r > 10 ? 2 : 1;
      let best = null;
      for (let y = o.c; y < small.h - o.c; y += step) for (let x = o.c; x < small.w - o.c; x += step) {
        const raw = scoreAt(g, o, x, y);
        if (raw < 0.2) continue;
        const known = atKnownSpot(small.w - x - 0.5, small.h - y - 0.5, r);
        const rank = raw + (known ? 0.15 : 0);
        if (!best || rank > best.rank) best = { x, y, r, rank };
      }
      if (best) top.push(best);
    }
    if (!top.length) return null;
    top.sort((a, b) => b.rank - a.rank);

    // Dò lại ở độ phân giải gốc, chính xác tới phần tư điểm ảnh.
    const G = gradients(full, w, h);
    let best = null;
    for (const t of top.slice(0, 3)) {
      let cur = { x: (t.x + 0.5) * f - 0.5, y: (t.y + 0.5) * f - 0.5, r: t.r * f, s: -1 };
      const start = 2 * f;
      for (let d = start; d >= 0.25; d /= 2) {
        for (let moved = true, n = 0; moved && n < 6; n++) {
          moved = false;
          const c = cur;
          for (const dr of [-d, 0, d]) for (const dy of [-d, 0, d]) for (const dx of [-d, 0, d]) {
            const x = c.x + dx, y = c.y + dy, r = c.r + dr;
            const ix = Math.round(x), iy = Math.round(y), m = Math.ceil(r) + 4;
            if (r < 6 || ix < m || iy < m || ix >= w - m || iy >= h - m) continue;
            const s = scoreAt(G, outline(r, x - ix, y - iy), ix, iy);
            if (s > cur.s + 1e-5) { cur = { x, y, r, s }; moved = true; }
          }
        }
      }
      cur.known = atKnownSpot(w - cur.x - 0.5, h - cur.y - 0.5, cur.r);
      const rank = cur.s + (cur.known ? 0.15 : 0);
      if (!best || rank > best.rank) best = { ...cur, rank };
    }
    return best;
  }

  // Đọc màu tại vị trí lẻ (nội suy).
  function sample(d, w, x, y, k) {
    const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, i = (y0 * w + x0) * 4 + k;
    return (d[i] * (1 - u) + d[i + 4] * u) * (1 - v) + (d[i + w * 4] * (1 - u) + d[i + w * 4 + 4] * u) * v;
  }

  // Các điểm trong dải hẹp quanh viền ngôi sao, kèm hướng vuông góc với viền (chỉ vào trong).
  function border(spot, m) {
    const n = 2 * m + 1, x0 = Math.round(spot.x) - m, y0 = Math.round(spot.y) - m;
    const wide = coverage(n, spot.x - x0, spot.y - y0, spot.r, SOFT + 2);
    const pts = [];
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const i = y * n + x, v = wide[i];
      if (v <= 0.02 || v >= 0.98) continue;
      const gx = wide[i + 1] - wide[i - 1], gy = wide[i + n] - wide[i - n], l = Math.hypot(gx, gy);
      if (l >= 0.02) pts.push({ x: x + x0, y: y + y0, gx: gx / l, gy: gy / l, mid: Math.abs(v - 0.5) < 0.2 });
    }
    return pts;
  }

  // Độ đậm của logo: so màu ngay bên trong với ngay bên ngoài viền. Lấy trung vị có trọng số
  // của cả vòng viền, để vân ảnh và vật thể nằm sát logo không kéo lệch kết quả.
  function strength(px, pts, spot) {
    const { width: w, data: d } = px, votes = [];
    let total = 0;
    for (const p of pts) {
      if (!p.mid) continue;
      const ix = p.x + p.gx * 2.5, iy = p.y + p.gy * 2.5, r = spot.r - 1;
      if (!inside((Math.abs(ix - spot.x) + 1) / r, (Math.abs(iy - spot.y) + 1) / r)) continue; // đầu nhọn quá hẹp
      for (let k = 0; k < 3; k++) {
        const out = sample(d, w, p.x - p.gx * 2.5, p.y - p.gy * 2.5, k), room = 255 - out;
        if (room < 8) continue;
        votes.push([(sample(d, w, ix, iy, k) - out) / room, room * room]);
        total += room * room;
      }
    }
    if (votes.length < 30) return 0;
    votes.sort((p, q) => p[0] - q[0]);
    // Trung bình của nửa ở giữa.
    let seen = 0, sum = 0, weight = 0;
    for (const [v, q] of votes) {
      const mid = seen + q / 2;
      seen += q;
      if (mid > total * 0.25 && mid < total * 0.75) { sum += v * q; weight += q; }
    }
    const a = weight ? sum / weight : 0;
    return Math.abs(a - FLOW_STRENGTH) < 0.035 ? FLOW_STRENGTH : a;
  }
  // Sửa trực tiếp px.data. Trả về thông tin logo, hoặc null nếu ảnh không có logo.
  function clean(px, short) {
    const spot = find(px, short);
    if (!spot || spot.s < (spot.known ? MIN_SCORE_KNOWN : MIN_SCORE)) return null;
    const { width: w, height: h, data: d } = px;
    const m = Math.ceil(spot.r) + 4, n = 2 * m + 1, x0 = Math.round(spot.x) - m, y0 = Math.round(spot.y) - m;
    const pts = border(spot, m).filter((p) => p.x > 4 && p.y > 4 && p.x < w - 6 && p.y < h - 6);
    const a = strength(px, pts, spot);
    if (!(a >= 0.15 && a <= 0.75)) return null;
    const t = coverage(n, spot.x - x0, spot.y - y0, spot.r);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const b = a * t[y * n + x];
      if (!b) continue;
      const i = ((y + y0) * w + x + x0) * 4;
      for (let k = 0; k < 3; k++) d[i + k] = (d[i + k] - 255 * b) / (1 - b); // mảng tự làm tròn và giới hạn 0..255
    }
    // Vệt mờ còn sót ở viền: không cho màu vượt ra ngoài khoảng màu ở hai bên viền.
    const src = d.slice();
    for (const p of pts) for (let k = 0; k < 3; k++) {
      let lo = 255, hi = 0;
      for (const s of [2.5, 3.5, -2.5, -3.5]) {
        const v = sample(src, w, p.x + p.gx * s, p.y + p.gy * s, k);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      const i = (p.y * w + p.x) * 4 + k;
      d[i] = Math.max(lo, Math.min(hi, src[i]));
    }
    return { ...spot, a };
  }
  // ---------- Nhãn "AI" ----------
  // Viên thuốc trắng có chữ AI đen, mờ 50%, cách mép phải và mép dưới 32 điểm ảnh trên ảnh 2K (cạnh ngắn 1536).
  // Số đo khớp từ ảnh Flow thật, tính từ tâm nhãn, đơn vị là điểm ảnh trên ảnh 2K.
  const LABEL = {
    base: 1536, right: 56, bottom: 49.5, halfW: 24, radius: 17.5, opacity: 0.5, white: 252.5, black: 17,
    top: -8.4, foot: 8.55, // chữ
    a: { left: -5.74, right: -2.84, outL: -11.96, inL: -8.98, inR: 0.48, outR: 3.48, apex: -4.82, bar0: 2.3, bar1: 4.58 },
    i: [5.82, 8.75],
  };
  function inLetters(u, v) {
    const { top, foot, a, i } = LABEL;
    if (v < top || v > foot) return false;
    if (u >= i[0] && u <= i[1]) return true;
    const q = (v - top) / (foot - top);
    if (u < a.left + (a.outL - a.left) * q || u > a.right + (a.outR - a.right) * q) return false;
    if (v <= a.apex || (v >= a.bar0 && v <= a.bar1)) return true;
    const z = (v - a.apex) / (foot - a.apex), mid = (a.left + a.right) / 2;
    return u <= mid + (a.inL - mid) * z || u >= mid + (a.inR - mid) * z;
  }

  // plate: độ phủ của viên thuốc, text: độ phủ của chữ. s: tỉ lệ so với ảnh 2K; (fx, fy): phần lẻ của tâm.
  function labelMaps(s, fx = 0, fy = 0) {
    const cx = Math.ceil(LABEL.halfW * s) + 4, cy = Math.ceil(LABEL.radius * s) + 4, w = 2 * cx + 1, h = 2 * cy + 1, SUB = 4;
    const plate = new Float32Array(w * h), text = new Float32Array(w * h), core = LABEL.halfW - LABEL.radius;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let c = 0, t = 0;
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
        const u = (x - cx - fx + (i + 0.5) / SUB - 0.5) / s, v = (y - cy - fy + (j + 0.5) / SUB - 0.5) / s;
        const dx = Math.max(0, Math.abs(u) - core);
        if (dx * dx + v * v < LABEL.radius * LABEL.radius) { c++; if (inLetters(u, v)) t++; }
      }
      plate[y * w + x] = c / (SUB * SUB);
      text[y * w + x] = t / (SUB * SUB);
    }
    return { plate, text, cx, cy, w, h };
  }

  const labelInk = (t) => LABEL.white * (1 - t) + LABEL.black * t;

  // Vết mà nhãn để lại trên nền có độ sáng `ground`.
  function labelOutline(maps, ground) {
    const { plate, text, cx, cy, w, h } = maps, mark = plate.map((c, i) => c * (labelInk(text[i]) - ground) / 128);
    const pts = [];
    let sum = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, gx = mark[i + 1] - mark[i - 1], gy = mark[i + w] - mark[i - w], e = gx * gx + gy * gy;
      if (e < 0.02) continue;
      pts.push(x - cx, y - cy, gx, gy);
      sum += e;
    }
    return { pts: Float32Array.from(pts), sum };
  }

  function findLabel(px, short) {
    const { width: w, height: h } = px, lum = luminance(px), g = gradients(lum, w, h);
    const around = (s) => { // độ sáng trung bình của nền ngay quanh nhãn
      let sum = 0, n = 0;
      const x0 = w - 0.5 - LABEL.right * s, y0 = h - 0.5 - LABEL.bottom * s;
      for (let k = 0; k < 64; k++) {
        const x = Math.round(x0 + Math.cos(k * Math.PI / 32) * 28 * s), y = Math.round(y0 + Math.sin(k * Math.PI / 32) * 22 * s);
        if (x >= 0 && y >= 0 && x < w && y < h) { sum += lum[y * w + x]; n++; }
      }
      return n ? sum / n : 128;
    };
    const test = (s, x, y, ground) => {
      const ix = Math.round(x), iy = Math.round(y), m = labelMaps(s, x - ix, y - iy);
      if (ix < m.cx || iy < m.cy || ix >= w - m.cx || iy >= h - m.cy) return -1;
      return scoreAt(g, labelOutline(m, ground), ix, iy);
    };
    // Cỡ theo ảnh gốc 1K/2K/4K, và các cỡ khác phòng khi ảnh đã bị thu phóng.
    const sizes = [short / LABEL.base];
    for (let s = 0.4; s < 2.2; s *= 1.06) if (LABEL.right * s + 30 * s < w) sizes.push(s);
    let best = null;
    for (const s of sizes) {
      const m = labelMaps(s), ground = around(s), o = labelOutline(m, ground);
      const x0 = Math.round(w - 0.5 - LABEL.right * s), y0 = Math.round(h - 0.5 - LABEL.bottom * s), d = Math.ceil(2 * s);
      for (let y = y0 - d; y <= y0 + d; y++) for (let x = x0 - d; x <= x0 + d; x++) {
        if (x < m.cx || y < m.cy || x >= w - m.cx || y >= h - m.cy) continue;
        const score = scoreAt(g, o, x, y);
        if (!best || score > best.score) best = { s, x, y, score, ground };
      }
    }
    if (!best || best.score < 0.3) return null;
    for (let d = 0.5, ds = 0.03; d >= 0.12; d /= 2, ds /= 2) for (let moved = true, n = 0; moved && n < 5; n++) {
      moved = false;
      const c = best;
      for (const k of [-ds, 0, ds]) for (const dy of [-d, 0, d]) for (const dx of [-d, 0, d]) {
        const s = c.s * (1 + k), x = c.x + dx, y = c.y + dy, score = test(s, x, y, c.ground);
        if (score > best.score + 1e-5) { best = { s, x, y, score, ground: c.ground }; moved = true; }
      }
    }
    return best;
  }

  const MIN_LABEL_SCORE = 0.6;
  function cleanLabel(px, short) {
    const spot = findLabel(px, short);
    if (!spot || spot.score < MIN_LABEL_SCORE) return null;
    const { width: W, data: d } = px, ix = Math.round(spot.x), iy = Math.round(spot.y);
    const { plate, text, cx, cy, w, h } = labelMaps(spot.s, spot.x - ix, spot.y - iy), x0 = ix - cx, y0 = iy - cy;
    const before = d.slice(), edge = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, b = LABEL.opacity * plate[i];
      // Nén JPG làm viền lem ra ngoài khoảng 2 điểm ảnh.
      if (x > 1 && y > 1 && x < w - 2 && y < h - 2) {
        const near = [i, i - 1, i + 1, i - w, i + w, i - 2, i + 2, i - 2 * w, i + 2 * w, i - w - 1, i - w + 1, i + w - 1, i + w + 1];
        edge[i] = near.some((j) => text[j] > 0.02) || near.slice(0, 5).some((j) => plate[j] > 0.05 && plate[j] < 0.95) ? 1 : 0;
      }
      if (!b) continue;
      const p = ((y + y0) * W + x + x0) * 4, ink = labelInk(text[i] / plate[i]);
      for (let k = 0; k < 3; k++) d[p + k] = (d[p + k] - b * ink) / (1 - b);
    }
    // Viền chữ và viền nhãn chỉ bị phủ một phần nên tính ngược kém chính xác: lấy theo các điểm sát bên
    // đã tính chắc chắn (ngoài nhãn, giữa nhãn, giữa nét chữ), điểm càng gần càng có trọng số lớn.
    const partial = (i) => (text[i] > 0.03 && [i, i - 1, i + 1, i - w, i + w].some((j) => text[j] < (j === i ? 0.97 : 0.5) * plate[i]))
      || (plate[i] > 0.03 && plate[i] < 0.97);
    const src = d.slice(), R = Math.max(2, Math.ceil(2 * spot.s));
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
      const at = y * w + x;
      if (!edge[at]) continue;
      const mix = partial(at) ? 1 : 0.5; // điểm lem nhẹ cạnh viền: chỉ sửa một nửa
      const sum = [0, 0, 0];
      let total = 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        if (partial(at + j * w + i)) continue;
        const q = Math.exp(-(i * i + j * j) / (R * 0.75)), p = ((y + j + y0) * W + x + i + x0) * 4;
        for (let k = 0; k < 3; k++) sum[k] += q * src[p + k];
        total += q;
      }
      if (total < 0.05) continue;
      const p = ((y + y0) * W + x + x0) * 4;
      for (let k = 0; k < 3; k++) d[p + k] = src[p + k] * (1 - mix) + mix * sum[k] / total;
    }
    // Nếu trừ xong mà vết nhãn vẫn còn hoặc bị lật ngược thì đó không phải nhãn: trả lại như cũ.
    const maps = { plate, text, cx, cy, w, h }, after = scoreAt(gradients(luminance(px), W, px.height), labelOutline(maps, spot.ground), ix, iy);
    if (Math.abs(after) > 0.35) { d.set(before); return null; }
    return { ...spot, after };
  }

  async function sniff(blob) {
    const b = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
    if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
    if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
    return null; // GIF, HEIC, video...: để nguyên
  }

  // Trả về { blob, spot }. Không thấy logo thì blob chính là file gốc, không bị nén lại.
  async function cleanBlob(blob) {
    const type = await sniff(blob);
    if (!type) return { blob, spot: null };
    const image = await createImageBitmap(blob);
    try {
      const { width, height } = image, short = Math.min(width, height);
      if (short < 200) return { blob, spot: null };
      const side = Math.round(short * SEARCH), sx = width - side, sy = height - side;
      const corner = new OffscreenCanvas(side, side).getContext('2d', { willReadFrequently: true });
      corner.drawImage(image, sx, sy, side, side, 0, 0, side, side);
      const px = corner.getImageData(0, 0, side, side);
      const star = clean(px, short), label = cleanLabel(px, short), spot = star || label;
      if (!spot) return { blob, spot: null };
      const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      ctx.putImageData(px, sx, sy);
      const out = await canvas.convertToBlob({ type, quality: type === 'image/png' ? undefined : 0.97 });
      return { blob: out, spot };
    } finally {
      image.close();
    }
  }

  async function cleanFile(file) {
    const { blob, spot } = await cleanBlob(file);
    if (!spot) return { file, spot: null };
    return { file: new File([blob], file.name, { type: blob.type, lastModified: file.lastModified }), spot };
  }

  return { cleanBlob, cleanFile, clean, cleanLabel, findLabel, find, coverage, sniff };
})();
