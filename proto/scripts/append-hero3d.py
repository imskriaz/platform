#!/usr/bin/env python3
"""Append HeroConstellation3D to visuals.tsx and export it."""
import io

path = "/home/z/my-project/src/proto/visuals.tsx"
src = io.open(path, encoding="utf-8").read()

block = '''
/* ============================================================
   ============  THREE.JS — hero network constellation ============
   A mesmerising alumni-network field: layered particle shells,
   shimmering connection web, pulsing member hubs and flowing
   opportunity arcs. Mouse parallax, slow spin, theme-reactive.
   ============================================================ */

export function HeroConstellation3D({
  height = 420, className, ariaLabel = "Animated 3D constellation of the alumni network",
}: { height?: number | string; className?: string; ariaLabel?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => (typeof window !== "undefined" ? !webglAvailable() : false));
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;

    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { queueMicrotask(() => setFailed(true)); return undefined; }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.position = "absolute";
    renderer.domElement.style.inset = "0";
    renderer.domElement.style.pointerEvents = "none";
    wrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0.2, 8.4);
    camera.lookAt(0, 0, 0);

    const accent = new THREE.Color(cssVar("--st-accent", "#0d9488"));
    const accentStrong = new THREE.Color(cssVar("--st-accent-strong", "#0f766e"));
    const ink = new THREE.Color(cssVar("--st-text-2", "#475569"));

    const world = new THREE.Group();
    world.rotation.y = -0.35;
    world.rotation.x = 0.08;
    scene.add(world);

    /* --- particle shells: fibonacci sphere + jitter + inner swirl --- */
    const N = 950;
    const pos = new Float32Array(N * 3);
    const seedOf = (i: number) => {
      const t = (i * 2654435761) % 100003 / 100003;
      return t;
    };
    for (let i = 0; i < N; i++) {
      const shell = i % 5 === 0 ? 1.35 : i % 3 === 0 ? 2.5 : 2.05; /* sparse outer halo, dense mid shell */
      const y = 1 - (i / (N - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = i * 2.399963 + seedOf(i) * 0.6;
      const jitter = 0.82 + seedOf(i * 7 + 3) * 0.3;
      pos[i * 3] = Math.cos(theta) * rad * shell * jitter;
      pos[i * 3 + 1] = y * shell * jitter * 0.72;
      pos[i * 3 + 2] = Math.sin(theta) * rad * shell * jitter;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pMat = new THREE.PointsMaterial({ color: ink, size: 0.05, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false });
    world.add(new THREE.Points(pGeo, pMat));

    /* --- glowing accent subset (constellation stars) --- */
    const NA = 150;
    const aPos = new Float32Array(NA * 3);
    for (let i = 0; i < NA; i++) {
      aPos[i * 3] = pos[i * 11 * 3 % (N * 3)];
      aPos[i * 3 + 1] = pos[(i * 11 * 3 + 1) % (N * 3)];
      aPos[i * 3 + 2] = pos[(i * 11 * 3 + 2) % (N * 3)];
    }
    const aGeo = new THREE.BufferGeometry();
    aGeo.setAttribute("position", new THREE.BufferAttribute(aPos, 3));
    const aMat = new THREE.PointsMaterial({ color: accent, size: 0.085, sizeAttenuation: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    world.add(new THREE.Points(aGeo, aMat));

    /* --- connection web between near neighbours --- */
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < N; i += 4) pts.push(new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
    const segs: number[] = [];
    const maxD = 1.05;
    for (let i = 0; i < pts.length; i++) {
      let linked = 0;
      for (let j = i + 1; j < pts.length && linked < 3; j++) {
        if (pts[i].distanceTo(pts[j]) < maxD) {
          segs.push(pts[i].x, pts[i].y, pts[i].z, pts[j].x, pts[j].y, pts[j].z);
          linked++;
        }
      }
    }
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute("position", new THREE.Float32BufferAttribute(segs, 3));
    const wMat = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
    world.add(new THREE.LineSegments(wGeo, wMat));

    /* --- hub nodes (member hubs) that pulse --- */
    const hubs: THREE.Mesh[] = [];
    const hubGeo = new THREE.SphereGeometry(0.075, 12, 10);
    const hubMat = new THREE.MeshBasicMaterial({ color: accentStrong, transparent: true, opacity: 0.9 });
    const hubGlowMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.14, side: THREE.BackSide, depthWrite: false });
    const hubPts: THREE.Vector3[] = [];
    for (let i = 0; i < 14; i++) {
      const idx = Math.floor((i * 67 + 29) % pts.length);
      const p = pts[idx];
      const m = new THREE.Mesh(hubGeo, hubMat);
      m.position.copy(p);
      m.userData.phase = i * 1.7;
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), hubGlowMat);
      glow.position.copy(p);
      world.add(glow);
      m.userData.glow = glow;
      world.add(m);
      hubs.push(m);
      hubPts.push(p);
    }

    /* --- flowing arcs between hubs (dashed = energy flow) --- */
    const arcMats: THREE.LineDashedMaterial[] = [];
    const arcLines: THREE.Line[] = [];
    for (let i = 0; i < hubPts.length; i++) {
      const a = hubPts[i];
      const b = hubPts[(i * 5 + 3) % hubPts.length];
      if (a.equals(b)) continue;
      const mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(Math.max(a.length(), b.length()) * 1.42);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48));
      const mat = new THREE.LineDashedMaterial({ color: accent, transparent: true, opacity: 0.42, dashSize: 0.22, gapSize: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.computeLineDistances();
      world.add(line);
      arcMats.push(mat);
      arcLines.push(line);
    }

    /* --- mouse parallax --- */
    let targetX = 0, targetY = 0, curX = 0, curY = 0;
    const onPointer = (e: PointerEvent) => {
      const r = wrap.getBoundingClientRect();
      targetY = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 0.34;
      targetX = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 0.2;
    };
    const host = wrap.parentElement ?? wrap;
    host.addEventListener("pointermove", onPointer);

    /* --- resize --- */
    const resize = () => {
      const w = wrap.clientWidth || 640, h = wrap.clientHeight || Number(height) || 420;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    /* --- visibility + theme --- */
    let visible = true;
    const io = new IntersectionObserver((en) => { visible = en[0]?.isIntersecting ?? true; }, { threshold: 0.05 });
    io.observe(wrap);
    const themeObs = new MutationObserver(() => {
      accent.set(cssVar("--st-accent", "#0d9488"));
      accentStrong.set(cssVar("--st-accent-strong", "#0f766e"));
      ink.set(cssVar("--st-text-2", "#475569"));
      pMat.color.copy(ink);
      aMat.color.copy(accent);
      wMat.color.copy(accent);
      hubMat.color.copy(accentStrong);
      hubGlowMat.color.copy(accent);
      arcMats.forEach((m) => m.color.copy(accent));
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });

    /* --- loop --- */
    let raf = 0; let last = performance.now(); let t = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(48, now - last); last = now;
      if (!visible) return;
      t += dt / 1000;
      if (!reduce) world.rotation.y += 0.0016 * (dt / 16.7);
      /* parallax easing */
      curX += (targetX - curX) * 0.045;
      curY += (targetY - curY) * 0.045;
      camera.position.x = curY * 1.6;
      camera.position.y = 0.2 - curX * 1.6;
      camera.lookAt(0, 0, 0);
      /* hub pulse + glow breathe */
      hubs.forEach((m) => {
        const p = 1 + Math.sin(t * 1.8 + (m.userData.phase as number)) * 0.3;
        m.scale.setScalar(p);
        const g = m.userData.glow as THREE.Mesh;
        if (g) g.scale.setScalar(1 + p * 0.45);
      });
      /* flowing arcs */
      if (!reduce) arcMats.forEach((m) => { m.dashOffset -= 0.006 * (dt / 16.7); });
      /* web shimmer */
      wMat.opacity = 0.13 + Math.sin(t * 0.9) * 0.05;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);
    queueMicrotask(() => setReady(true));

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect(); themeObs.disconnect();
      host.removeEventListener("pointermove", onPointer);
      pGeo.dispose(); pMat.dispose(); aGeo.dispose(); aMat.dispose();
      wGeo.dispose(); wMat.dispose();
      hubs.forEach((m) => { const g = m.userData.glow as THREE.Mesh | undefined; if (g) { g.geometry.dispose(); (g.material as THREE.Material).dispose(); } });
      hubGeo.dispose(); hubMat.dispose(); hubGlowMat.dispose();
      arcLines.forEach((l) => l.geometry.dispose());
      arcMats.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
      setReady(false);
    };
  }, [height]);

  if (failed) return null;

  return (
    <div ref={wrapRef} className={cx("absolute inset-0 overflow-hidden", className)} style={{ height }} role="img" aria-label={ariaLabel}>
      {!ready && <div className="absolute inset-0 grid place-items-center"><span className="anim-ping h-10 w-10 rounded-full border-2" style={{ borderColor: "var(--st-accent)" }} /></div>}
    </div>
  );
}
'''

src = src.rstrip() + "\n" + block
io.open(path, "w", encoding="utf-8").write(src)
print("HeroConstellation3D appended")
