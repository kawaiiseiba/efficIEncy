import { useEffect, useRef } from "react";

const LINK_DIST = 160;
const POINTER_DIST = 200;

type Node = { x: number; y: number; vx: number; vy: number; r: number; tone: 0 | 1 };

/** Ambient floating-node network drawn behind the page; colors come from the theme tokens. */
export function NetworkParticles() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const css = getComputedStyle(document.documentElement);
    const tones = [css.getPropertyValue("--primary").trim(), css.getPropertyValue("--muted-foreground").trim()];
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const pointer = { x: -9999, y: -9999 };
    let nodes: Node[] = [];
    let w = 0, h = 0, raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(90, Math.max(36, (w * h) / 16000)));
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4,
        r: 2.5 + Math.random() * 2, tone: Math.random() < 0.55 ? 0 : 1,
      }));
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const n of nodes) {
        if (!reduced) {
          n.x += n.vx; n.y += n.vy;
          if (n.x < -20) n.x = w + 20; else if (n.x > w + 20) n.x = -20;
          if (n.y < -20) n.y = h + 20; else if (n.y > h + 20) n.y = -20;
        }
      }
      ctx.lineWidth = 1.25;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]!;
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]!;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > LINK_DIST) continue;
          ctx.globalAlpha = (1 - d / LINK_DIST) * 0.45;
          ctx.strokeStyle = tones[1]!;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
        const pd = Math.hypot(a.x - pointer.x, a.y - pointer.y);
        if (pd < POINTER_DIST) {
          ctx.globalAlpha = (1 - pd / POINTER_DIST) * 0.65;
          ctx.strokeStyle = tones[0]!;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(pointer.x, pointer.y); ctx.stroke();
        }
      }
      for (const n of nodes) {
        ctx.globalAlpha = n.tone === 0 ? 0.85 : 0.7;
        ctx.fillStyle = tones[n.tone]!;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!reduced && document.visibilityState === "visible") raf = requestAnimationFrame(draw);
    };

    const onMove = (e: PointerEvent) => { pointer.x = e.clientX; pointer.y = e.clientY; if (reduced) draw(); };
    const onLeave = () => { pointer.x = -9999; pointer.y = -9999; if (reduced) draw(); };
    const onVisible = () => { cancelAnimationFrame(raf); if (document.visibilityState === "visible") draw(); };
    const onResize = () => { resize(); if (reduced) draw(); };

    resize(); draw();
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onMove);
    document.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 size-full [mask-image:radial-gradient(ellipse_at_center,black_80%,transparent_100%)]"
    />
  );
}
