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
//    털과 얼굴을 따로 그려서 얼굴(눈·코·볼)에 입자를 더 많이 모아 또렷하게 보이게 함
function sheep(N) {
  const wool = [[256, 112, 54], [194, 132, 48], [318, 132, 48], [146, 184, 46], [366, 184, 46], [130, 252, 44],
    [382, 252, 44], [150, 320, 44], [362, 320, 44], [204, 366, 46], [308, 366, 46], [256, 380, 46], [224, 98, 42], [288, 98, 42]];
  const drawWool = (ctx) => {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // 털 뭉치: 가장자리는 푸른빛, 안쪽은 흰색 → 몽글몽글한 입체감
    wool.forEach(([x, y, r]) => { ctx.fillStyle = '#9fb6ff'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); });
    wool.forEach(([x, y, r]) => { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x - 4, y - 5, r * 0.72, 0, TAU); ctx.fill(); });
    // 동그랗게 말린 뿔 (금빛)
    ctx.strokeStyle = '#ffc861'; ctx.lineWidth = 18;
    [-1, 1].forEach((sg) => {
      ctx.beginPath();
      for (let a = 0; a <= TAU * 1.15; a += 0.08) {
        const r = 40 - a * 4.8;
        const x = 256 + sg * (138 + Math.cos(a + Math.PI / 2) * r), y = 150 + Math.sin(a + Math.PI / 2) * r;
        a === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
  };
  const drawFace = (ctx) => {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // 귀
    [-1, 1].forEach((sg) => {
      ctx.save(); ctx.translate(256 + sg * 122, 236); ctx.rotate(sg * 0.45);
      ctx.fillStyle = '#e6a36e'; ctx.beginPath(); ctx.ellipse(0, 0, 46, 21, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff8fa3'; ctx.beginPath(); ctx.ellipse(sg * 6, 0, 28, 10, 0, 0, TAU); ctx.fill();
      ctx.restore();
    });
    // 얼굴 (따뜻한 살구색 + 진한 테두리)
    ctx.fillStyle = '#f0b07c'; ctx.beginPath(); ctx.ellipse(256, 266, 82, 98, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#b0683c'; ctx.lineWidth = 6; ctx.stroke();
    // 앞머리 털
    [[222, 178, 30], [256, 168, 33], [290, 178, 30]].forEach(([x, y, r]) => {
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    });
    // 큰 눈 + 반짝임
    [-1, 1].forEach((sg) => {
      ctx.fillStyle = '#141016'; ctx.beginPath(); ctx.ellipse(256 + sg * 34, 258, 16, 20, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(256 + sg * 34 + 5, 250, 6, 0, TAU); ctx.fill();
    });
    // 볼터치
    ctx.fillStyle = '#ff5f86';
    [-1, 1].forEach((sg) => { ctx.beginPath(); ctx.ellipse(256 + sg * 56, 300, 17, 10, 0, 0, TAU); ctx.fill(); });
    // 코와 웃는 입
    ctx.fillStyle = '#8a4a2c'; ctx.beginPath(); ctx.ellipse(256, 306, 16, 10, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#6e3a22'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(256, 315); ctx.lineTo(256, 326);
    ctx.moveTo(256, 326); ctx.arc(243, 326, 13, 0, Math.PI * 0.85);
    ctx.moveTo(256, 326); ctx.arc(269, 326, 13, Math.PI, Math.PI * 0.15, true); ctx.stroke();
    // 새해 리본
    ctx.fillStyle = '#ff2d55';
    ctx.beginPath(); ctx.moveTo(256, 408); ctx.lineTo(200, 382); ctx.lineTo(200, 434); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(256, 408); ctx.lineTo(312, 382); ctx.lineTo(312, 434); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.arc(256, 408, 13, 0, TAU); ctx.fill();
  };
  const bulge = (x, y, R, k) => {
    const d = 1 - Math.min(1, Math.hypot(x / R, (y - 0.05) / R));
    return Math.sqrt(Math.max(0, d)) * k;
  };
  const key = centerOut(0, 0.05, 1.1);
  return {
    ...compose(N, [
      { w: 42, make: (n) => fromCanvas(n, drawWool, { worldW: 2.5, cy: 0.05, key, vary: 0.12,
        depth: (x, y) => bulge(x, y, 0.9, 0.22) + rand(-0.03, 0.03) }) },
      { w: 58, order: 0.3, make: (n) => fromCanvas(n, drawFace, { worldW: 2.5, cy: 0.05, key, vary: 0.08,
        depth: (x, y) => 0.12 + bulge(x, y, 0.7, 0.18) + rand(-0.01, 0.01) }) },
    ]),
    rot: (t) => ({ yaw: Math.sin(t * 0.5) * 0.2, pitch: 0, roll: Math.sin(t * 0.9) * 0.04 }),
    center: [0, 0, 0], scale: 1.05,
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

// 마지막 장면 뒤에서 쉬지 않고 터지는 불꽃 (모양이 고정이 아니라 매 프레임 위치가 바뀜)
const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const FW_COLORS = [['#ffd35a', '#fff1b8'], ['#ff4d8d', '#ffc2d9'], ['#46d4ff', '#c9f3ff'], ['#b98bff', '#ece0ff'],
  ['#5dffa8', '#d4ffe8'], ['#ff8a3d', '#ffd9b8']].map(([a, b]) => [rgb(a), rgb(b)]);
// 끝없이 반복되는 불꽃놀이. spot(shell, cycle) → [x, 터지는 높이, 반지름]
function fireworkLoop(N, spot, { SHELLS = 8, PERIOD = 3.4, RISE = 0.24, RAYS = 42, Z = 0, BOTTOM = -1.5 } = {}) {
  // 입자별 고정값: 소속 불꽃, 방향, 빛줄기 위의 위치
  const shell = new Uint8Array(N), dir = new Float32Array(N * 3), along = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    shell[i] = i % SHELLS;
    const ray = (i / SHELLS | 0) % RAYS;
    const u = 1 - (2 * (ray + 0.5)) / RAYS, th = ray * 2.399963 + shell[i];
    const sq = Math.sqrt(1 - u * u);
    dir[i * 3] = sq * Math.cos(th); dir[i * 3 + 1] = u; dir[i * 3 + 2] = sq * Math.sin(th) * 0.5;
    along[i] = Math.pow(Math.random(), 0.6);
  }
  function dyn(i, t, o) {
    const sh = shell[i];
    const tt = t + (sh * PERIOD) / SHELLS;
    const cyc = Math.floor(tt / PERIOD), u = tt / PERIOD - cyc;
    // 발마다 위치·높이·크기·색을 새로 뽑음
    const [x0, y1, R] = spot(sh, cyc);
    const pal = FW_COLORS[(hash(sh + 31, cyc) * FW_COLORS.length) | 0];
    const a = along[i];
    if (u < RISE) { // 솟아오르는 꼬리
      const k = u / RISE, e = 1 - (1 - k) * (1 - k);
      const y = BOTTOM + (y1 - BOTTOM) * e - a * 0.28 * (1 - k * 0.5);
      o[0] = x0 + Math.sin(k * 9 + sh) * 0.01 + (a - 0.5) * 0.012; o[1] = y; o[2] = Z;
      const br = (1 - a) * 0.9 + 0.1;
      o[3] = br; o[4] = br * 0.9; o[5] = br * 0.7; o[6] = 0.55 + (1 - a) * 0.5;
      return;
    }
    const k = (u - RISE) / (1 - RISE);           // 0 → 1 (터진 뒤)
    const ex = 1 - Math.pow(1 - Math.min(1, k * 1.6), 3); // 빠르게 퍼지고 느려짐
    const r = R * ex * (0.15 + 0.85 * a);
    const fall = k * k * 0.35;                   // 중력
    o[0] = x0 + dir[i * 3] * r; o[1] = y1 + dir[i * 3 + 1] * r - fall; o[2] = Z + dir[i * 3 + 2] * r;
    const fade = Math.pow(1 - k, 1.6) * (k < 0.06 ? 1.6 : 1); // 터지는 순간 번쩍
    const c = pal[a > 0.85 ? 1 : 0];
    o[3] = Math.min(1, c[0] * fade); o[4] = Math.min(1, c[1] * fade); o[5] = Math.min(1, c[2] * fade);
    o[6] = 0.4 + fade * 0.9;
  }
  return dyn;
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
    fit(ctx, message.title, '"Great Vibes", "Snell Roundhand", cursive', 400, 100, W * 0.72, 40);
    ctx.strokeStyle = '#ffd65a'; ctx.lineWidth = 4; ctx.strokeText(message.title, W / 2, 66);
    ctx.fillStyle = '#ffe07a'; ctx.fillText(message.title, W / 2, 66);
  };
  const yearDraw = (ctx) => {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '400 170px "Jua", "Apple SD Gothic Neo", sans-serif';
    const g = ctx.createLinearGradient(0, 150, 0, 300);
    g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, '#ffd04a'); g.addColorStop(1, '#ff9a3c');
    ctx.fillStyle = g; ctx.fillText(message.year, W / 2, 222);
  };
  // 메시지는 최대 세 줄 (긴 한 줄은 두 줄로 자동 줄바꿈)
  const subDraw = (ctx) => {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
    const fam = '"Jua", "Apple SD Gothic Neo", sans-serif';
    const text = message.subtitle.trim();
    const y0 = 520; // 메시지 블록 중심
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
    fit(ctx, longest, fam, 400, lines.length > 2 ? 64 : lines.length > 1 ? 72 : 80, W * 0.94, 22);
    const fs = parseInt(ctx.font.match(/(\d+)px/)[1], 10);
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y0 + (i - (lines.length - 1) / 2) * fs * 1.38));
  };
  const opts = { w: W, h: H, worldW, depth: () => rand(-0.01, 0.01) };
  const layers = [
    { w: 16, order: 1, make: (n) => fromCanvas(n, titleDraw, { ...opts, size: 0.7, key: (x) => (x + 1.8) / 3.6, vary: 0.06 }) },
    { w: 20, order: 2, make: (n) => fromCanvas(n, yearDraw, { ...opts, size: 0.85, key: (x) => (x + 1.8) / 3.6, vary: 0.05 }) },
  ];
  if (message.subtitle) layers.push({ w: 57, order: 4, make: (n) => fromCanvas(n, subDraw, { ...opts, size: 0.5, depth: () => 0, key: (x) => (x + 1.8) / 3.6, vary: 0.04 }) });
  // 입자가 다 모인 뒤 같은 자리에 선명한 글자를 살짝 겹쳐서 한글이 또렷하게 읽히게 함
  let overlay = null;
  if (message.subtitle) {
    overlay = document.createElement('canvas');
    overlay.width = W * 2; overlay.height = H * 2;
    const octx = overlay.getContext('2d');
    octx.scale(2, 2);
    octx.shadowColor = 'rgba(255,255,255,.4)'; octx.shadowBlur = 6;
    subDraw(octx);
  }
  // 입자를 나눠서: 앞쪽 F개는 끝없이 터지는 불꽃, 나머지는 글자
  //  불꽃은 글자를 가리지 않게 양옆과 위쪽에서만 터짐
  const F = Math.round(N * 0.24);
  const text = compose(N - F, layers);
  const msgTop = -(470 - H / 2) * sc; // 메시지 윗부분 높이(월드 좌표)
  const loop = fireworkLoop(F, (sh, cyc) => {
    const side = sh % 2 ? 1 : -1;
    if (sh % 4 === 3) { // 위쪽 하늘
      return [(hash(sh, cyc) - 0.5) * 3.0, 0.95 + hash(sh + 9, cyc) * 0.25, 0.34 + hash(sh + 17, cyc) * 0.2];
    }
    return [side * (1.35 + hash(sh, cyc) * 0.45), msgTop + 0.15 + hash(sh + 9, cyc) * 0.9, 0.38 + hash(sh + 17, cyc) * 0.25];
  }, { SHELLS: 10, PERIOD: 3.0, Z: -0.35, BOTTOM: -1.4 });
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
  const o = new Float32Array(7);
  for (let i = 0; i < F; i++) { loop(i, 0, o); pos.set([o[0], o[1], o[2]], i * 3); col.set([o[3], o[4], o[5]], i * 3); size[i] = o[6]; }
  pos.set(text.pos, F * 3); col.set(text.col, F * 3); size.set(text.size, F);
  const dyn = (i, t, out) => {
    if (i < F) return loop(i, t, out);
    const i3 = i * 3;
    out[0] = pos[i3]; out[1] = pos[i3 + 1]; out[2] = pos[i3 + 2];
    out[3] = col[i3]; out[4] = col[i3 + 1]; out[5] = col[i3 + 2]; out[6] = size[i];
  };
  return {
    pos, col, size, dyn,
    rot: (t) => ({ yaw: Math.sin(t * 0.4) * 0.06, pitch: 0, bob: Math.sin(t * 1.4) * 0.02 }),
    center: [0, 0.05, 0], scale: 1, wide: true,
    overlay, overlaySize: [worldW, H * sc],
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
