"use client";

// Büyüyen ağaç. Gövde, dallar ve yapraklar emekle (growth 0–1); çiçekler deneme puanı hedefe yaklaştıkça açar.
// Ağaç hiç küçülmez, çiçekler hiç solmaz. Çizim belirlenimlidir: aynı değerler her zaman aynı ağacı verir.

const W = 320, H = 240, BASE_X = 160, GROUND = 214;

type Branch = { from: [number, number]; to: [number, number]; at: number };

// Tam ağacın dalları; "at": dalın göründüğü büyüme eşiği
const BRANCHES: Branch[] = [
  { from: [160, 178], to: [112, 146], at: 0.18 },
  { from: [160, 170], to: [212, 136], at: 0.26 },
  { from: [160, 152], to: [102, 110], at: 0.36 },
  { from: [160, 146], to: [224, 102], at: 0.46 },
  { from: [160, 132], to: [128, 78], at: 0.58 },
  { from: [160, 128], to: [198, 72], at: 0.7 },
  { from: [160, 122], to: [160, 56], at: 0.82 },
];

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Spot = { x: number; y: number; r: number; tone: number; at: number };

// Yaprak noktaları: her dalın ucunda bir küme, dal sırasıyla açılır
const SPOTS: Spot[] = (() => {
  const r = rng(42);
  const out: Spot[] = [];
  // Gövdenin tepesindeki taç: ağaç küçükken de yapraklı görünsün
  for (let i = 0; i < 8; i++) {
    const ang = r() * Math.PI * 2, dist = 4 + r() * 14;
    out.push({ x: 160 + Math.cos(ang) * dist * 1.2, y: 110 + Math.sin(ang) * dist * 0.7, r: 9 + r() * 6, tone: Math.floor(r() * 3), at: 0.03 + (i / 8) * 0.14 });
  }
  BRANCHES.forEach((b, bi) => {
    const n = bi === BRANCHES.length - 1 ? 9 : 8;
    for (let i = 0; i < n; i++) {
      const ang = r() * Math.PI * 2, dist = 6 + r() * 20;
      out.push({ x: b.to[0] + Math.cos(ang) * dist, y: b.to[1] + Math.sin(ang) * dist * 0.75, r: 9 + r() * 7, tone: Math.floor(r() * 3), at: b.at + (i / n) * 0.1 });
    }
  });
  return out.sort((a, b) => a.at - b.at);
})();

const LEAF = ["#2a9a77", "#45b48e", "#7fcfae"];

export function GrowingTree({ growth, flowers, className = "" }: { growth: number; flowers: number; className?: string }) {
  const g = Math.max(0, Math.min(1, growth));
  // Küçük ağaca yakından bakılır; ağaç büyüdükçe görüş alanı genişler (boş alan kalmasın)
  const z = 0.5 + 0.5 * g;
  const vw = W * z, vh = H * z;
  const viewBox = `${BASE_X - vw / 2} ${GROUND + 22 - vh} ${vw} ${vh}`;

  if (g === 0) {
    // Tohum: toprakta küçük bir filiz
    return (
      <svg viewBox={viewBox} className={`h-auto w-full ${className}`} role="img" aria-label="Toprağa yeni ekilmiş bir tohum">
        <Ground />
        <path d={`M${BASE_X},${GROUND} q2,-14 0,-22`} stroke="#5b8f62" strokeWidth="4" fill="none" strokeLinecap="round" />
        <ellipse cx={BASE_X - 8} cy={GROUND - 22} rx="9" ry="5" fill={LEAF[1]} transform={`rotate(-25 ${BASE_X - 8} ${GROUND - 22})`} />
        <ellipse cx={BASE_X + 8} cy={GROUND - 24} rx="9" ry="5" fill={LEAF[0]} transform={`rotate(25 ${BASE_X + 8} ${GROUND - 24})`} />
      </svg>
    );
  }

  const s = 0.42 + 0.58 * g;
  const visibleBranches = BRANCHES.filter((b) => g >= b.at);
  const visibleSpots = SPOTS.filter((sp) => g >= sp.at);
  // Henüz dal yokken bile filizin birkaç yaprağı olsun
  const sproutLeaves = visibleSpots.length === 0;
  const trunkTop = 120;
  const n = Math.min(flowers, visibleSpots.length);
  // Çiçekler görünen yapraklara eşit aralıkla dağılır
  const flowerSpots = Array.from({ length: n }, (_, k) => visibleSpots[Math.floor(((k + 0.5) * visibleSpots.length) / n)]!);
  // Çiçek açılacak yer yoksa (ağaç küçükken) çiçekler gövdenin tepesine toplanır
  const extraFlowers = Math.max(0, flowers - flowerSpots.length);

  return (
    <svg viewBox={viewBox} className={`h-auto w-full ${className}`} role="img"
      aria-label={`Büyüyen ağaç: büyüme yüzde ${Math.round(g * 100)}, ${flowers} çiçek`}>
      <Ground />
      <g transform={`translate(${BASE_X} ${GROUND}) scale(${s}) translate(${-BASE_X} ${-GROUND})`}>
        {/* Gövde */}
        <path d={`M${BASE_X - 9},${GROUND} C${BASE_X - 6},${GROUND - 40} ${BASE_X - 5},${trunkTop + 30} ${BASE_X - 3},${trunkTop}
                  L${BASE_X + 3},${trunkTop} C${BASE_X + 5},${trunkTop + 30} ${BASE_X + 6},${GROUND - 40} ${BASE_X + 9},${GROUND} Z`}
          fill="#8a6a4f" />
        {visibleBranches.map((b, i) => (
          <path key={i} d={`M${b.from[0]},${b.from[1]} Q${(b.from[0] + b.to[0]) / 2},${b.from[1] - 6} ${b.to[0]},${b.to[1]}`}
            stroke="#8a6a4f" strokeWidth={i === BRANCHES.length - 1 ? 5 : 4} fill="none" strokeLinecap="round" />
        ))}
        {sproutLeaves && (
          <>
            <ellipse cx={BASE_X - 14} cy={trunkTop + 4} rx="16" ry="9" fill={LEAF[1]} transform={`rotate(-25 ${BASE_X - 14} ${trunkTop + 4})`} />
            <ellipse cx={BASE_X + 14} cy={trunkTop} rx="16" ry="9" fill={LEAF[0]} transform={`rotate(25 ${BASE_X + 14} ${trunkTop})`} />
          </>
        )}
        {visibleSpots.map((sp, i) => <circle key={i} cx={sp.x} cy={sp.y} r={sp.r} fill={LEAF[sp.tone]} opacity="0.95" />)}
        {flowerSpots.map((sp, i) => <Flower key={i} x={sp.x} y={sp.y} />)}
        {Array.from({ length: extraFlowers }, (_, i) => <Flower key={`e${i}`} x={BASE_X - (extraFlowers - 1) * 9 + i * 18} y={trunkTop - 14} />)}
      </g>
    </svg>
  );
}

function Flower({ x, y }: { x: number; y: number }) {
  return (
    <g>
      {[0, 72, 144, 216, 288].map((a) => (
        <circle key={a} cx={x + Math.cos((a * Math.PI) / 180) * 4.5} cy={y + Math.sin((a * Math.PI) / 180) * 4.5} r="3.6" fill="#ffffff" />
      ))}
      <circle cx={x} cy={y} r="3.4" fill="var(--color-sun)" />
    </g>
  );
}

function Ground() {
  return <ellipse cx={BASE_X} cy={GROUND + 6} rx="120" ry="14" fill="#e3dccd" />;
}
