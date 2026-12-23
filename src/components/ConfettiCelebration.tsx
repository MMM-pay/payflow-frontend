"use client";

import { useEffect, useRef } from "react";
import { markFirstSubscriptionCelebrated } from "@/lib/first-subscription";
import { useReducedMotion } from "@/lib/useReducedMotion";

/** One falling particle. */
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  size: number;
  color: string;
}

const COLORS = [
  "#06c464", // accent green
  "#3b9eff", // blue
  "#f59e0b", // amber
  "#ef4444", // red
  "#a855f7", // purple
  "#ec4899", // pink
];

const PARTICLE_COUNT = 120;
const GRAVITY = 0.25;
const DURATION_MS = 3500;

function createParticle(canvasW: number): Particle {
  return {
    x: Math.random() * canvasW,
    y: Math.random() * -canvasW * 0.1 - 10,
    vx: (Math.random() - 0.5) * 4,
    vy: Math.random() * 3 + 1,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 0.2,
    size: Math.random() * 8 + 4,
    color: COLORS[Math.floor(Math.random() * COLORS.length)] ?? COLORS[0]!,
  };
}

/**
 * Lightweight canvas confetti that fires once on mount, respects
 * `prefers-reduced-motion`, and cleans itself up after the animation ends.
 *
 * Usage: render it when the subscription succeeds; it unmounts itself.
 */
export function ConfettiCelebration({ onDone }: { onDone?: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    markFirstSubscriptionCelebrated();

    // Skip the animation entirely when the OS requests reduced motion — the
    // `onDone` callback still fires so the caller can clean up its own state.
    if (reducedMotion) {
      onDone?.();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Fill the viewport.
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const particles: Particle[] = Array.from({ length: PARTICLE_COUNT }, () =>
      createParticle(canvas.width),
    );

    const start = performance.now();
    let rafId = 0;

    function draw(now: number) {
      const elapsed = now - start;
      if (elapsed >= DURATION_MS) {
        onDone?.();
        return;
      }

      ctx!.clearRect(0, 0, canvas!.width, canvas!.height);

      // Fade out in the last 500 ms.
      const fadeStart = DURATION_MS - 500;
      ctx!.globalAlpha = elapsed > fadeStart ? 1 - (elapsed - fadeStart) / 500 : 1;

      for (const p of particles) {
        p.x += p.vx;
        p.vy += GRAVITY;
        p.y += p.vy;
        p.angle += p.spin;

        ctx!.save();
        ctx!.translate(p.x, p.y);
        ctx!.rotate(p.angle);
        ctx!.fillStyle = p.color;
        ctx!.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx!.restore();
      }

      rafId = requestAnimationFrame(draw);
    }

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [reducedMotion, onDone]);

  if (reducedMotion) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 9999,
      }}
    />
  );
}
