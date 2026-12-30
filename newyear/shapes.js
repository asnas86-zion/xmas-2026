// 각 장면을 "입자 목표 위치 + 색" 목록으로 만드는 곳.
// 모든 장면은 그려지는 순서대로 정렬되어 있어서, 혜성 꼬리가 앞에서부터 차례로 모양을 채웁니다.

const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

// 점 하나: {x,y,z,r,g,b,k}  (k = 그려지는 순서 키)
function pt(x, y, z, col, k, vary = 0.22) {
  const m = 1 - Math.random() * vary;
  return { x, y, z, r: col[0] * m, g: col[1] * m, b: col[2] * m, k };
}

// ── 기본 도형 ──────────────────────────────────────────────

function sphereSurface(n, cx, cy, cz, r, colorFn, keyFn) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = rand(-1, 1), th = rand(0, TAU), s = Math.sqrt(1 - u * u);
    // 표면 근처에 살짝 두께
    const rr = r * (1 - Math.random() * Math.random() * 0.12);
    const x = s * Math.cos(th), y = u, z = s * Math.sin(th);
    out.push(pt(cx + x * rr, cy + y * rr, cz + z * rr, colorFn(x, y, z), keyFn(x, y, z)));
  }
  return out;
}

function polyline(n, pts, width, col, k0 = 0, k1 = 1) {
  // pts: [[x,y,z],...]  길이에 비례해 점을 뿌림
  const seg = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    seg.push([a, b, L, total]);
    total += L;
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = Math.random() * total;
    const s = seg.find((q) => d <= q[3] + q[2]) || seg[seg.length - 1];
    const t = (d - s[3]) / s[2];
    const [a, b] = s;
    out.push(pt(
      a[0] + (b[0] - a[0]) * t + rand(-width, width),
      a[1] + (b[1] - a[1]) * t + rand(-width, width),
      a[2] + (b[2] - a[2]) * t + rand(-width, width),
      col, k0 + (k1 - k0) * (d / total)));
  }
  return out;
}

// 캔버스에 그린 그림에서 점을 뽑음 (색은 픽셀 색 그대로)
// opts: {w,h, worldW, cx, cy, depth(x,y)->z, key(x,y)->k, vary}
function fromCanvas(n, draw, opts) {
  const w = opts.w || 512, h = opts.h || 512;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  draw(ctx, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const idx = [];
  for (let i = 0, p = 0; i < data.length; i += 4, p++) if (data[i + 3] > 140) idx.push(p);
  const out = [];
  if (!idx.length) return out;
  const sc = opts.worldW / w;
  for (let i = 0; i < n; i++) {
    const p = idx[(Math.random() * idx.length) | 0];
    const px = (p % w) + Math.random(), py = ((p / w) | 0) + Math.random();
    const o = (p * 4);
    const x = (px - w / 2) * sc + (opts.cx || 0);
    const y = -(py - h / 2) * sc + (opts.cy || 0);
    const z = opts.depth ? opts.depth(x, y) : rand(-0.04, 0.04);
    const col = [data[o] / 255, data[o + 1] / 255, data[o + 2] / 255];
    const q = pt(x, y, z, col, opts.key ? opts.key(x, y, col) : Math.random(), opts.vary ?? 0.25);
    if (opts.size) q.s = opts.size;
    out.push(q);
  }
  return out;
}

// 레이어 묶기: [{w:가중치, make:(n)=>points, order: 0..}] → 정확히 N개, 그리는 순서대로
function compose(N, layers) {
  const sumW = layers.reduce((s, l) => s + l.w, 0);
  let all = [];
  layers.forEach((l, li) => {
    const n = Math.max(1, Math.round((l.w / sumW) * N));
    const pts = l.make(n);
    const base = l.order ?? li;
    pts.forEach((p) => { p.k = base + Math.min(0.999, Math.max(0, p.k)) * (l.span ?? 1); });
    all = all.concat(pts);
  });
  all.sort((a, b) => a.k - b.k);
  // 정확히 N개로 맞춤 (순서 유지)
  const M = all.length;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
  for (let j = 0; j < N; j++) {
    const p = all[Math.min(M - 1, Math.floor((j * M) / N))];
    size[j] = p.s ?? 1;
    pos[j * 3] = p.x; pos[j * 3 + 1] = p.y; pos[j * 3 + 2] = p.z;
    col[j * 3] = p.r; col[j * 3 + 1] = p.g; col[j * 3 + 2] = p.b;
  }
  return { pos, col, size };
}

const sweepKey = (x, y) => (Math.atan2(x, y) + Math.PI) / TAU; // 12시 방향부터 한 바퀴

// ── 새해 장면들 ───────────────────────────────────────────

// 위에서 아래로 그려지는 순서 키
const topDown = (x, y) => 0.8 * ((1.4 - y) / 2.8) + 0.2 * Math.random();
// 가운데에서 바깥으로
const centerOut = (cx, cy, R) => (x, y) => Math.min(1, Math.hypot(x - cx, y - cy) / R) * 0.85 + Math.random() * 0.15;

// 1. 해돋이: 산 너머로 떠오르는 붉은 해와 바다 위 금빛 물결
function sunrise(N) {
  const draw = (ctx) => {
    // 햇살
    ctx.save(); ctx.translate(256, 250);
    for (let i = 0; i < 15; i++) {
      const a = Math.PI + (i + 0.5) * (Math.PI / 15);
      ctx.strokeStyle = i % 2 ? '#ffb347' : '#ffd86b'; ctx.lineWidth = i % 2 ? 5 : 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 128, Math.sin(a) * 128);
      ctx.lineTo(Math.cos(a) * (i % 2 ? 175 : 200), Math.sin(a) * (i % 2 ? 175 : 200)); ctx.stroke();
    }
    ctx.restore();
    // 해 (위는 노랑, 아래는 주황빛)
    const g = ctx.createLinearGradient(0, 150, 0, 260);
    g.addColorStop(0, '#ffe36e'); g.addColorStop(0.55, '#ffa53d'); g.addColorStop(1, '#ff5a3c');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(256, 250, 108, Math.PI, 0); ctx.fill();
    // 뒤쪽 산
    ctx.fillStyle = '#6f86ff';
    ctx.beginPath(); ctx.moveTo(20, 300); ctx.lineTo(120, 205); ctx.lineTo(190, 260); ctx.lineTo(260, 228);
    ctx.lineTo(330, 270); ctx.lineTo(410, 195); ctx.lineTo(492, 300); ctx.closePath(); ctx.fill();
    // 앞쪽 산
    ctx.fillStyle = '#4a5fd6';
    ctx.beginPath(); ctx.moveTo(20, 318); ctx.lineTo(90, 262); ctx.lineTo(150, 300); ctx.lineTo(230, 248);
    ctx.lineTo(300, 300); ctx.lineTo(370, 258); ctx.lineTo(492, 318); ctx.closePath(); ctx.fill();
    // 눈 덮인 봉우리
    ctx.fillStyle = '#eef3ff';
    [[120, 205, 22], [410, 195, 24], [230, 248, 16]].forEach(([x, y, w]) => {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - w, y + w * 0.9); ctx.lineTo(x + w, y + w * 0.9); ctx.fill();
    });
    // 바다 위 금빛 물결
    for (let i = 0; i < 7; i++) {
      const y = 340 + i * 22, hw = 120 - i * 10 + (i % 2) * 20;
      ctx.strokeStyle = i < 3 ? '#ffc94d' : '#ff9e4a'; ctx.lineWidth = 7 - i * 0.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(256 - hw, y); ctx.lineTo(256 - hw * 0.25, y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(256 + hw * 0.15, y); ctx.lineTo(256 + hw, y); ctx.stroke();
    }
    // 수평선
    ctx.strokeStyle = '#8fb0ff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(30, 326); ctx.lineTo(482, 326); ctx.stroke();
  };
  return {
    ...compose(N, [{ w: 1, make: (n) => fromCanvas(n, draw, {
      worldW: 2.7, cy: 0.1, depth: (x, y) => (y < -0.15 ? rand(-0.08, 0.08) : rand(-0.03, 0.03)),
      key: (x, y) => 0.8 * ((y + 1.3) / 2.6) + 0.2 * Math.random(), // 아래(바다)에서 위(해)로
    }) }]),
    rot: (t) => ({ yaw: Math.sin(t * 0.4) * 0.2, pitch: 0.05 }),
    center: [0, 0, 0], scale: 1,
  };
}

// 2. 복주머니
function pouch(N) {
  const draw = (ctx) => {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // 주머니 몸통
    const g = ctx.createRadialGradient(220, 280, 30, 256, 320, 190);
    g.addColorStop(0, '#ff5c7a'); g.addColorStop(0.6, '#e8233a'); g.addColorStop(1, '#b8102c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(200, 170);
    ctx.bezierCurveTo(110, 220, 70, 330, 110, 400);
    ctx.bezierCurveTo(150, 470, 362, 470, 402, 400);
    ctx.bezierCurveTo(442, 330, 402, 220, 312, 170);
    ctx.closePath(); ctx.fill();
    // 위쪽 주름 (입구)
    ctx.fillStyle = '#ff4d6a';
    ctx.beginPath(); ctx.moveTo(196, 172);
    for (let i = 0; i <= 8; i++) { const x = 180 + i * 19; ctx.quadraticCurveTo(x + 9, i % 2 ? 100 : 118, x + 19, 172 - (i % 2) * 4); }
    ctx.lineTo(320, 178); ctx.closePath(); ctx.fill();
    // 금색 테두리 띠
    ctx.strokeStyle = '#ffd35a'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(122, 392); ctx.bezierCurveTo(170, 440, 342, 440, 390, 392); ctx.stroke();
    // 끈
    ctx.lineWidth = 12; ctx.strokeStyle = '#ffcf3a';
    ctx.beginPath(); ctx.moveTo(190, 182); ctx.quadraticCurveTo(256, 205, 322, 182); ctx.stroke();
    // 매듭과 늘어진 끈 + 술
    ctx.fillStyle = '#ffcf3a'; ctx.beginPath(); ctx.arc(256, 196, 16, 0, TAU); ctx.fill();
    ctx.lineWidth = 7;
    [[-1, 150], [1, 165]].forEach(([s, len]) => {
      ctx.beginPath(); ctx.moveTo(256, 200); ctx.quadraticCurveTo(256 + s * 40, 230, 256 + s * 55, 200 + len * 0.6); ctx.stroke();
      ctx.fillStyle = '#ff9f2e';
      ctx.beginPath(); ctx.moveTo(256 + s * 55 - 10, 200 + len * 0.6); ctx.lineTo(256 + s * 55 + 10, 200 + len * 0.6);
      ctx.lineTo(256 + s * 55 + 14, 245 + len * 0.6); ctx.lineTo(256 + s * 55 - 14, 245 + len * 0.6); ctx.fill();
    });
    // 福 원판
    ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.arc(256, 318, 64, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c4142f'; ctx.beginPath(); ctx.arc(256, 318, 54, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffe07a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 78px "Noto Serif KR", "Noto Serif CJK KR", "Apple SD Gothic Neo", serif';
    ctx.fillText('福', 256, 322);
    // 작은 꽃무늬
    ctx.fillStyle = '#ffd35a';
    [[160, 300], [352, 300], [190, 380], [322, 380]].forEach(([x, y]) => {
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 6, 0, TAU); ctx.fill(); }
    });
  };
  const depth = (x, y) => {
    const d = 1 - Math.min(1, Math.hypot(x / 0.75, (y + 0.15) / 0.7));
    return Math.sqrt(Math.max(0, d)) * 0.32 + rand(-0.03, 0.03);
  };
  return {
    ...compose(N, [{ w: 1, make: (n) => fromCanvas(n, draw, { worldW: 2.5, cy: 0.12, depth, key: topDown }) }]),
    rot: (t) => ({ yaw: Math.sin(t * 0.5) * 0.25, pitch: 0, roll: Math.sin(t * 1.1) * 0.05 }),
    center: [0, 0, 0], scale: 1,
  };
}

// 3. 양 (2027 정미년, 양의 해)
function sheep(N) {
  const draw = (ctx) => {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // 몽실몽실 털 (머리 둘레)
    const wool = [[256, 120, 52], [196, 140, 46], [316, 140, 46], [150, 190, 44], [362, 190, 44], [140, 255, 42],
      [372, 255, 42], [160, 318, 42], [352, 318, 42], [210, 360, 44], [302, 360, 44], [256, 372, 44], [226, 104, 40], [286, 104, 40]];
    wool.forEach(([x, y, r], i) => {
      ctx.fillStyle = i % 3 ? '#f6f9ff' : '#dfe8ff';
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    });
    // 뿔 (동그랗게 말린)
    ctx.strokeStyle = '#e0b77a'; ctx.lineWidth = 16;
    [-1, 1].forEach((s) => {
      ctx.beginPath();
      for (let a = 0; a <= TAU * 1.2; a += 0.1) {
        const r = 36 - a * 4.2;
        const x = 256 + s * (118 + Math.cos(a + Math.PI / 2) * r * s), y = 150 + Math.sin(a + Math.PI / 2) * r;
        a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
    // 귀
    [-1, 1].forEach((s) => {
      ctx.save(); ctx.translate(256 + s * 120, 232); ctx.rotate(s * 0.5);
      ctx.fillStyle = '#f2d2b4'; ctx.beginPath(); ctx.ellipse(0, 0, 44, 20, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffa7b6'; ctx.beginPath(); ctx.ellipse(s * 6, 0, 26, 9, 0, 0, TAU); ctx.fill();
      ctx.restore();
    });
    // 얼굴
    ctx.fillStyle = '#f0c49c'; ctx.beginPath(); ctx.ellipse(256, 262, 80, 96, 0, 0, TAU); ctx.fill();
    // 앞머리 털
    [[226, 176, 30], [256, 166, 32], [286, 176, 30]].forEach(([x, y, r]) => {
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    });
    // 눈 (반짝)
    [-1, 1].forEach((s) => {
      ctx.fillStyle = '#121216'; ctx.beginPath(); ctx.ellipse(256 + s * 32, 252, 12, 15, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(256 + s * 32 + 4, 246, 4.5, 0, TAU); ctx.fill();
    });
    // 볼터치
    ctx.fillStyle = '#ff8fa3';
    [-1, 1].forEach((s) => { ctx.beginPath(); ctx.ellipse(256 + s * 52, 292, 15, 9, 0, 0, TAU); ctx.fill(); });
    // 코와 입
    ctx.fillStyle = '#c98a6a'; ctx.beginPath(); ctx.ellipse(256, 300, 14, 9, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#8a5338'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(256, 308); ctx.lineTo(256, 318);
    ctx.arc(244, 318, 12, 0, Math.PI * 0.85); ctx.moveTo(256, 318); ctx.arc(268, 318, 12, Math.PI, Math.PI * 0.15, true); ctx.stroke();
    // 새해 리본 (빨강)
    ctx.fillStyle = '#ff3355';
    ctx.beginPath(); ctx.moveTo(256, 400); ctx.lineTo(206, 378); ctx.lineTo(206, 424); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(256, 400); ctx.lineTo(306, 378); ctx.lineTo(306, 424); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.arc(256, 400, 12, 0, TAU); ctx.fill();
  };
  const depth = (x, y) => {
    const d = 1 - Math.min(1, Math.hypot(x / 0.8, (y - 0.05) / 0.8));
    return Math.sqrt(Math.max(0, d)) * 0.3 + rand(-0.03, 0.03);
  };
  return {
    ...compose(N, [{ w: 1, make: (n) => fromCanvas(n, draw, { worldW: 2.5, cy: 0.05, depth, key: centerOut(0, 0.05, 1.1) }) }]),
    rot: (t) => ({ yaw: Math.sin(t * 0.5) * 0.22, pitch: 0, roll: Math.sin(t * 0.9) * 0.04 }),
    center: [0, 0, 0], scale: 1,
  };
}

// 4. 샴페인 건배
function toast(N) {
  const glass = (ctx, cx, ang) => {
    ctx.save(); ctx.translate(cx, 300); ctx.rotate(ang);
    // 잔 (유리 테두리)
    ctx.strokeStyle = '#dff1ff'; ctx.lineWidth = 6; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-46, -170); ctx.lineTo(-38, -40); ctx.quadraticCurveTo(0, 10, 38, -40); ctx.lineTo(46, -170); ctx.stroke();
    // 샴페인
    const g = ctx.createLinearGradient(0, -130, 0, 0);
    g.addColorStop(0, '#ffe58a'); g.addColorStop(1, '#ffb43a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-42, -125); ctx.lineTo(-36, -44); ctx.quadraticCurveTo(0, 2, 36, -44); ctx.lineTo(42, -125); ctx.closePath(); ctx.fill();
    // 거품
    ctx.fillStyle = '#fff6d6';
    for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(-38 + i * 9.5, -127 + (i % 2) * 3, 7, 0, TAU); ctx.fill(); }
    // 기포
    ctx.fillStyle = '#fffbe8';
    [[-12, -60], [10, -80], [-4, -100], [16, -50], [-20, -90], [4, -112]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill(); });
    // 다리와 받침
    ctx.strokeStyle = '#dff1ff'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, 110); ctx.stroke();
    ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(0, 112, 44, 9, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  };
  const draw = (ctx) => {
    glass(ctx, 190, 0.28);
    glass(ctx, 322, -0.28);
    // 부딪히는 곳의 반짝임
    ctx.fillStyle = '#fff3b0';
    ctx.save(); ctx.translate(256, 112);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) { const r = i % 2 ? 10 : 34, a = (i * Math.PI) / 8; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#ffd35a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    [[-70, -20], [-60, -55], [70, -20], [60, -55], [0, -70]].forEach(([dx, dy]) => {
      const l = Math.hypot(dx, dy);
      ctx.beginPath(); ctx.moveTo(256 + dx * 0.62, 112 + dy * 0.62); ctx.lineTo(256 + dx, 112 + dy); ctx.stroke();
    });
    // 튀는 방울
    ctx.fillStyle = '#ffe58a';
    [[214, 78, 6], [300, 70, 5], [236, 52, 4], [282, 40, 5], [256, 30, 4]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
  };
  return {
    ...compose(N, [{ w: 1, make: (n) => fromCanvas(n, draw, {
      worldW: 2.6, cy: 0.05, depth: () => rand(-0.06, 0.06),
      key: (x, y) => 0.8 * ((y + 1.3) / 2.6) + 0.2 * Math.random(), // 받침부터 위로
    }) }]),
    rot: (t) => ({ yaw: Math.sin(t * 0.45) * 0.3, pitch: 0, bob: Math.sin(t * 1.4) * 0.02 }),
    center: [0, 0, 0], scale: 1,
  };
}

// 불꽃 하나: 중심에서 사방으로 뻗는 빛줄기 (3D)
function burst(n, cx, cy, cz, R, colors, rays = 46) {
  const out = [];
  const dirs = [];
  for (let i = 0; i < rays; i++) { // 구 위에 고르게
    const u = 1 - (2 * (i + 0.5)) / rays, th = i * 2.399963;
    const s = Math.sqrt(1 - u * u);
    dirs.push([s * Math.cos(th), u, s * Math.sin(th) * 0.55]);
  }
  for (let i = 0; i < n; i++) {
    const d = dirs[i % rays];
    const t = Math.pow(Math.random(), 0.7); // 바깥쪽에 조금 더 많이
    const r = R * (0.12 + 0.88 * t);
    const sag = t * t * R * 0.12; // 끝이 살짝 아래로 처짐
    const c = colors[t > 0.82 ? 1 : 0];
    out.push(pt(cx + d[0] * r + rand(-0.008, 0.008), cy + d[1] * r - sag + rand(-0.008, 0.008), cz + d[2] * r,
      c, t * 0.9 + Math.random() * 0.1, 0.25));
  }
  // 터지는 중심의 밝은 점
  for (let i = 0; i < n * 0.04; i++) out.push(pt(cx + rand(-0.03, 0.03), cy + rand(-0.03, 0.03), cz, [1, 0.97, 0.88], 0, 0.1));
  return out;
}

// 5. 불꽃놀이
function firework(N) {
  return {
    ...compose(N, [
      { w: 46, make: (n) => burst(n, 0, 0.2, 0, 0.95, [rgb('#ffd35a'), rgb('#fff1b8')], 60) },
      { w: 26, order: 0.35, make: (n) => burst(n, -0.85, -0.45, -0.1, 0.55, [rgb('#ff4d8d'), rgb('#ffc2d9')], 40) },
      { w: 26, order: 0.6, make: (n) => burst(n, 0.85, -0.35, 0.1, 0.55, [rgb('#46d4ff'), rgb('#c9f3ff')], 40) },
    ]),
    rot: (t) => ({ yaw: Math.sin(t * 0.35) * 0.3, pitch: 0, roll: t * 0.05 }),
    center: [0, 0, 0], scale: 1,
  };
}

// 6. 마지막 장면: Happy New Year + 2027 + 메시지 + 작은 불꽃들
function finale(N, message) {
  const W = 1024, H = 720, worldW = 3.6;
  const sc = worldW / W;
  const toWorld = (px, py) => [(px - W / 2) * sc, -(py - H / 2) * sc];
  const fit = (ctx, text, family, weight, start, maxW, min) => {
    let fs = start;
    do { ctx.font = `${weight} ${fs}px ${family}`; fs -= 2; } while (ctx.measureText(text).width > maxW && fs > min);
  };
  const titleDraw = (ctx) => {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    fit(ctx, message.title, '"Great Vibes", "Snell Roundhand", cursive', 400, 118, W * 0.8, 40);
    ctx.strokeStyle = '#ffd65a'; ctx.lineWidth = 4; ctx.strokeText(message.title, W / 2, 80);
    ctx.fillStyle = '#ffe07a'; ctx.fillText(message.title, W / 2, 80);
  };
  const yearDraw = (ctx) => {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '400 210px "Jua", "Apple SD Gothic Neo", sans-serif';
    const g = ctx.createLinearGradient(0, 180, 0, 360);
    g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, '#ffd04a'); g.addColorStop(1, '#ff9a3c');
    ctx.fillStyle = g; ctx.fillText(message.year, W / 2, 272);
  };
  const toDraw = (ctx) => {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fit(ctx, `To. ${message.to}`, '"Jua", "Apple SD Gothic Neo", sans-serif', 400, 50, W * 0.6, 24);
    ctx.fillStyle = '#ffcf4a'; ctx.fillText(`To. ${message.to}`, W / 2, 438);
  };
  // 메시지는 최대 두 줄로 자동 줄바꿈
  const subDraw = (ctx) => {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#f4f8ff';
    const fam = '"Jua", "Apple SD Gothic Neo", sans-serif';
    const text = message.subtitle.trim();
    const y0 = message.to ? 568 : 520;
    let lines = text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3);
    ctx.font = `400 64px ${fam}`;
    if (lines.length === 1 && ctx.measureText(text).width > W * 0.92) {
      const words = text.split(' ');
      let best = 1, bestDiff = Infinity;
      for (let i = 1; i < words.length; i++) {
        const d = Math.abs(ctx.measureText(words.slice(0, i).join(' ')).width - ctx.measureText(words.slice(i).join(' ')).width);
        if (d < bestDiff) { bestDiff = d; best = i; }
      }
      lines = words.length > 1 ? [words.slice(0, best).join(' '), words.slice(best).join(' ')] : [text];
    }
    const longest = lines.reduce((a, b) => (ctx.measureText(a).width > ctx.measureText(b).width ? a : b));
    fit(ctx, longest, fam, 400, lines.length > 2 ? 46 : lines.length > 1 ? 56 : 64, W * 0.92, 18);
    const fs = parseInt(ctx.font.match(/(\d+)px/)[1], 10);
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y0 + (i - (lines.length - 1) / 2) * fs * 1.45 + (lines.length > 1 ? fs * 0.35 : 0)));
  };
  const opts = { w: W, h: H, worldW, depth: () => rand(-0.01, 0.01) };
  const [lx, ly] = toWorld(130, 250), [rx, ry] = toWorld(894, 230);
  const layers = [
    { w: 9, make: (n) => [
      ...burst(n * 0.5, lx, ly, -0.2, 0.42, [rgb('#ff4d8d'), rgb('#ffc2d9')], 34),
      ...burst(n * 0.5, rx, ry, -0.2, 0.42, [rgb('#46d4ff'), rgb('#c9f3ff')], 34),
    ] },
    { w: 24, order: 1, make: (n) => fromCanvas(n, titleDraw, { ...opts, size: 0.7, key: (x) => (x + 1.8) / 3.6, vary: 0.06 }) },
    { w: 28, order: 2, make: (n) => fromCanvas(n, yearDraw, { ...opts, size: 0.85, key: (x) => (x + 1.8) / 3.6, vary: 0.05 }) },
  ];
  if (message.to) layers.push({ w: 8, order: 3, make: (n) => fromCanvas(n, toDraw, { ...opts, size: 0.6, key: (x) => (x + 1.8) / 3.6, vary: 0.04 }) });
  if (message.subtitle) layers.push({ w: 36, order: 4, make: (n) => fromCanvas(n, subDraw, { ...opts, size: 0.55, key: (x) => (x + 1.8) / 3.6, vary: 0.04 }) });
  return {
    ...compose(N, layers),
    rot: (t) => ({ yaw: Math.sin(t * 0.4) * 0.06, pitch: 0, bob: Math.sin(t * 1.4) * 0.02 }),
    center: [0, 0.05, 0], scale: 1, wide: true,
  };
}

export function buildShapes(N, message) {
  return {
    sunrise: sunrise(N),
    pouch: pouch(N),
    sheep: sheep(N),
    toast: toast(N),
    firework: firework(N),
    finale: finale(N, message),
  };
}
