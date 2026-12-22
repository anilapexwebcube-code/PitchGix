"use client";
// 3D globe for the landing hero: example outreach emails travelling between cities.
// Three.js loads only in the browser, after the page is shown. Theme follows html.dark.
import { useEffect, useRef } from "react";

// Earth textures from the three.js examples (MIT), served by jsDelivr.
const TEX = "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/planets/";

const CITIES: Record<string, [number, number]> = {
  london: [51.507, -0.128], newyork: [40.713, -74.006], toronto: [43.653, -79.383], sanfran: [37.775, -122.419],
  berlin: [52.52, 13.405], dubai: [25.205, 55.271], mumbai: [19.076, 72.878], singapore: [1.352, 103.82],
  sydney: [-33.869, 151.209], saopaulo: [-23.55, -46.633], johannesburg: [-26.204, 28.047], tokyo: [35.68, 139.69],
};
const ROUTES = [["mumbai", "london"], ["mumbai", "newyork"], ["mumbai", "sydney"], ["mumbai", "dubai"], ["london", "toronto"], ["london", "berlin"],
  ["newyork", "sanfran"], ["newyork", "saopaulo"], ["dubai", "johannesburg"], ["singapore", "tokyo"], ["mumbai", "singapore"], ["berlin", "newyork"]];

export function Globe() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cleanup = () => {};
    let cancelled = false;

    const begin = async () => {
      if (cancelled) return;
      const THREE = await import("three");
      const { OrbitControls } = await import("three/addons/controls/OrbitControls.js");
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      const stage = canvas.parentElement!;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const isDark = () => document.documentElement.classList.contains("dark");

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      } catch {
        return; // no WebGL: the drawn fallback stays
      }
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
      camera.position.set(0, 0.35, 4.4);

      const controls = new OrbitControls(camera, canvas);
      controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true;
      controls.rotateSpeed = 0.5; controls.autoRotate = !reduce; controls.autoRotateSpeed = 0.55;
      controls.minPolarAngle = Math.PI * 0.25; controls.maxPolarAngle = Math.PI * 0.75;

      const world = new THREE.Group();
      world.rotation.z = 0.32;
      scene.add(world);

      const render = () => renderer.render(scene, camera);
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin("anonymous");
      const dayTex = loader.load(TEX + "earth_atmos_2048.jpg", (t) => { t.colorSpace = THREE.SRGBColorSpace; render(); });
      const nightTex = loader.load(TEX + "earth_lights_2048.png", (t) => { t.colorSpace = THREE.SRGBColorSpace; render(); });
      const specTex = loader.load(TEX + "earth_specular_2048.jpg", () => render());

      const earthMat = new THREE.MeshPhongMaterial({ map: dayTex, specularMap: specTex, shininess: 18 });
      world.add(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 96), earthMat));

      // Soft atmosphere on a slightly larger back-facing sphere.
      const atmoMat = new THREE.ShaderMaterial({
        uniforms: { c1: { value: new THREE.Color("#7b61ff") }, c2: { value: new THREE.Color("#22d3ee") }, strength: { value: 1 } },
        vertexShader: "varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vP = mv.xyz; gl_Position = projectionMatrix * mv; }",
        fragmentShader: `uniform vec3 c1; uniform vec3 c2; uniform float strength; varying vec3 vN; varying vec3 vP;
          void main(){ float d = -dot(vN, normalize(-vP)); float i = pow(smoothstep(0.0, 0.5, d), 3.0); vec3 col = mix(c2, c1, clamp(vN.y*0.5+0.5,0.0,1.0)); gl_FragColor = vec4(col, clamp(i * strength, 0.0, 1.0)); }`,
        side: THREE.BackSide, transparent: true, depthWrite: false,
      });
      scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.08, 64, 64), atmoMat));

      const amb = new THREE.AmbientLight(0xffffff, 0.6);
      const sun = new THREE.DirectionalLight(0xffffff, 2.2);
      sun.position.set(-3, 2, 4);
      scene.add(amb, sun);

      // Lat/lon to a point on the sphere (matches SphereGeometry UVs).
      const ll = (lat: number, lon: number, r = 1) => {
        const phi = (90 - lat) * Math.PI / 180, th = (lon + 180) * Math.PI / 180;
        return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
      };

      // Soft round sprite for city points and travelling dots.
      const c = document.createElement("canvas"); c.width = c.height = 64;
      const g = c.getContext("2d")!, grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.25, "rgba(255,255,255,.9)"); grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
      const dotTex = new THREE.CanvasTexture(c);

      const SEG = 80, TRAIL = 26;
      type Arc = { curve: InstanceType<typeof THREE.QuadraticBezierCurve3>; trail: InstanceType<typeof THREE.Mesh>; head: InstanceType<typeof THREE.Sprite>;
        base: InstanceType<typeof THREE.Mesh>; tMat: InstanceType<typeof THREE.MeshBasicMaterial>; bMat: InstanceType<typeof THREE.MeshBasicMaterial>;
        hMat: InstanceType<typeof THREE.SpriteMaterial>; speed: number; offset: number };
      const arcs: Arc[] = [];
      ROUTES.forEach(([a, b], i) => {
        const p1 = ll(...CITIES[a], 1.003), p2 = ll(...CITIES[b], 1.003);
        const mid = p1.clone().add(p2).multiplyScalar(0.5).normalize().multiplyScalar(1 + p1.distanceTo(p2) * 0.42);
        const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
        const bMat = new THREE.MeshBasicMaterial({ color: "#9b87ff", transparent: true, opacity: 0.3, depthWrite: false });
        const tMat = new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
        const hMat = new THREE.SpriteMaterial({ map: dotTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        const base = new THREE.Mesh(new THREE.TubeGeometry(curve, SEG, 0.0035, 5, false), bMat);
        const trail = new THREE.Mesh(new THREE.TubeGeometry(curve, SEG, 0.007, 6, false), tMat);
        const head = new THREE.Sprite(hMat);
        head.scale.setScalar(0.09);
        world.add(base, trail, head);
        arcs.push({ curve, trail, head, base, tMat, bMat, hMat, speed: 0.18 + (i % 4) * 0.04, offset: i * 0.37 });
      });
      const pointMats: InstanceType<typeof THREE.SpriteMaterial>[] = [];
      for (const k of Object.keys(CITIES)) {
        const m = new THREE.SpriteMaterial({ map: dotTex, color: "#c9bfff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        const s = new THREE.Sprite(m); s.position.copy(ll(...CITIES[k], 1.01)); s.scale.setScalar(0.05);
        pointMats.push(m); world.add(s);
      }
      world.rotation.y = -1.25; // face India and Europe first

      const applyTheme = () => {
        if (isDark()) {
          earthMat.color.set("#7f8fc4"); earthMat.emissiveMap = nightTex; earthMat.emissive.set("#ffd29a"); earthMat.emissiveIntensity = 1.5;
          amb.intensity = 0.4; sun.intensity = 1.5; atmoMat.uniforms.strength.value = 0.38;
          atmoMat.uniforms.c1.value.set("#9aa6ff"); atmoMat.uniforms.c2.value.set("#a5f3fc");
          arcs.forEach((a) => { a.tMat.color.set("#22d3ee"); a.tMat.blending = THREE.AdditiveBlending; a.bMat.color.set("#9b87ff"); a.bMat.opacity = 0.3; a.hMat.color.set("#ffffff"); a.hMat.blending = THREE.AdditiveBlending; });
          pointMats.forEach((m) => { m.color.set("#c9bfff"); m.blending = THREE.AdditiveBlending; });
        } else {
          earthMat.color.set("#ffffff"); earthMat.emissiveMap = null; earthMat.emissive.set("#000000"); earthMat.emissiveIntensity = 0;
          amb.intensity = 1.35; sun.intensity = 1.9; atmoMat.uniforms.strength.value = 0.22;
          atmoMat.uniforms.c1.value.set("#a5b4fc"); atmoMat.uniforms.c2.value.set("#bae6fd");
          arcs.forEach((a) => { a.tMat.color.set("#5b3ff0"); a.tMat.blending = THREE.NormalBlending; a.bMat.color.set("#5b3ff0"); a.bMat.opacity = 0.28; a.hMat.color.set("#5b3ff0"); a.hMat.blending = THREE.NormalBlending; });
          pointMats.forEach((m) => { m.color.set("#5b3ff0"); m.blending = THREE.NormalBlending; });
        }
        [earthMat, ...arcs.flatMap((a) => [a.tMat, a.hMat, a.bMat]), ...pointMats].forEach((m) => { m.needsUpdate = true; });
        render();
      };

      const placeArcs = (t: number) => {
        for (const a of arcs) {
          const p = reduce ? 1 : ((t * a.speed + a.offset) % 1.35) / 1.15;
          const headIdx = Math.min(SEG, Math.max(0, Math.floor(p * SEG)));
          const start = reduce ? 0 : Math.max(0, headIdx - TRAIL);
          a.trail.geometry.setDrawRange(start * 36, Math.max(0, headIdx - start) * 36);
          const visible = reduce || (p > 0 && p <= 1);
          a.head.visible = visible && !reduce;
          if (visible) a.head.position.copy(a.curve.getPoint(Math.min(1, p)));
        }
      };

      const resize = () => {
        const w = stage.clientWidth, h = stage.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        camera.position.setLength(4.4 / Math.min(1, camera.aspect * 1.1));
        render();
      };

      let running = false, inView = true, raf = 0;
      const clock = new THREE.Clock();
      const loop = () => {
        raf = requestAnimationFrame(loop);

        controls.update();
        placeArcs(clock.getElapsedTime());
        render();
      };
      const setRunning = () => {
        const should = inView && !document.hidden && !reduce;
        if (should && !running) { running = true; clock.start(); loop(); }
        if (!should && running) { running = false; cancelAnimationFrame(raf); }
      };
      const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; setRunning(); });
      io.observe(stage);
      const ro = new ResizeObserver(resize);
      ro.observe(stage);
      const mo = new MutationObserver(applyTheme);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      document.addEventListener("visibilitychange", setRunning);
      const onChange = () => { if (!running) render(); };
      controls.addEventListener("change", onChange);

      applyTheme(); placeArcs(0); resize(); setRunning();
      if (fallbackRef.current) fallbackRef.current.style.display = "none";

      cleanup = () => {
        cancelAnimationFrame(raf);
        io.disconnect(); ro.disconnect(); mo.disconnect();
        document.removeEventListener("visibilitychange", setRunning);
        controls.removeEventListener("change", onChange);
        controls.dispose();
        scene.traverse((o) => {
          const m = o as { geometry?: { dispose(): void }; material?: { dispose(): void } };
          m.geometry?.dispose(); m.material?.dispose();
        });
        [dayTex, nightTex, specTex, dotTex].forEach((t) => t.dispose());
        renderer.dispose();
      };
    };

    // Three.js and the textures are heavy: they wait until the page is ready, so the first paint and the
    // first taps stay quick. On phones and with Data Saver the drawn globe stays until the visitor first
    // touches or scrolls the page; elsewhere the 3D globe starts once the browser is idle after loading.
    const net = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const lazy = matchMedia("(max-width: 767px)").matches || net?.saveData === true;
    const events = ["pointerdown", "touchstart", "scroll", "keydown", "wheel"] as const;
    const kick = () => { stop(); void begin(); };
    const stop = () => events.forEach((e) => window.removeEventListener(e, kick));
    let idle = 0, timer = 0;
    const whenIdle = () => {
      idle = "requestIdleCallback" in window ? requestIdleCallback(() => void begin(), { timeout: 2500 }) : 0;
      if (!idle) timer = window.setTimeout(() => void begin(), 1200);
    };
    if (lazy) events.forEach((e) => window.addEventListener(e, kick, { once: true, passive: true }));
    else if (document.readyState === "complete") whenIdle();
    else window.addEventListener("load", whenIdle, { once: true });

    return () => {
      cancelled = true;
      stop();
      window.removeEventListener("load", whenIdle);
      if (idle) cancelIdleCallback(idle);
      clearTimeout(timer);
      cleanup();
    };
  }, []);

  return (
    <>
      <div className="globe-fallback" ref={fallbackRef} aria-hidden="true" />
      <canvas id="globe" ref={canvasRef} aria-hidden="true" />
    </>
  );
}
