// From React Bits (https://reactbits.dev/advent/23, Animated 404 Page, TS + Tailwind), MIT + Commons Clause.
// Copied as-is except where a comment marked PitchGix says otherwise.
'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createField } from './NotFoundField'; // PitchGix: file renamed from field.ts

export interface NotFoundProps {
  code?: string;
  title?: string;
  message?: string;
  homeHref?: string;
  homeLabel?: string;
  secondary?: ReactNode;
  accent?: string;
  theme?: 'dark' | 'light';
  density?: number;
  particleSize?: number;
  depth?: number;
  tilt?: number;
  drift?: number;
  dissolve?: number;
  cursorForce?: number;
  cursorRadius?: number;
  intro?: boolean;
  fontFamily?: string;
  fontWeight?: number;
  thickness?: number;
  className?: string;
}

const THEMES: Record<'dark' | 'light', Record<string, string>> = {
  dark: {
    '--nf-ink': '#f4f4f5',
    '--nf-button': 'rgba(255, 255, 255, 0.08)',
    '--nf-button-hover': 'rgba(255, 255, 255, 0.14)',
    '--nf-button-press': 'rgba(255, 255, 255, 0.06)'
  },
  light: {
    '--nf-ink': '#18181b',
    '--nf-button': 'rgba(24, 24, 27, 0.06)',
    '--nf-button-hover': 'rgba(24, 24, 27, 0.1)',
    '--nf-button-press': 'rgba(24, 24, 27, 0.14)'
  }
};

const STYLE = '@keyframes not-found-rise { from { opacity: 0; transform: translateY(12px); } }';

const RISE = {
  title: 'motion-safe:[animation:not-found-rise_0.9s_cubic-bezier(0.22,1,0.36,1)_0.95s_both]',
  message: 'motion-safe:[animation:not-found-rise_0.9s_cubic-bezier(0.22,1,0.36,1)_1.05s_both]',
  actions: 'motion-safe:[animation:not-found-rise_0.9s_cubic-bezier(0.22,1,0.36,1)_1.2s_both]'
};

const TEXT = 'm-0 text-[length:clamp(19px,2.2vw,25px)] leading-tight font-normal tracking-[-0.02em] text-pretty';

const CODE_HIDDEN = 'absolute h-px w-px overflow-hidden whitespace-nowrap [clip-path:inset(50%)]';

const CODE_PLAIN =
  'absolute top-[38%] left-1/2 -translate-x-1/2 -translate-y-1/2 text-[length:clamp(110px,24vw,300px)] leading-none font-medium tracking-[-0.04em] whitespace-nowrap text-[color:var(--nf-accent)]';

const NotFound = ({
  code = '404',
  title = 'Page not found',
  message = "This page doesn't exist or has moved.",
  homeHref = '/',
  homeLabel = 'Back to home',
  secondary,
  accent = '#3d7dff',
  theme = 'dark',
  density = 1,
  particleSize = 1,
  depth = 1,
  tilt = 1,
  drift = 1,
  dissolve = 0.8,
  cursorForce = 1,
  cursorRadius = 1,
  intro = true,
  fontFamily = "Geist, Inter, 'Helvetica Neue', Arial, sans-serif",
  fontWeight = 500,
  thickness = 1,
  className = ''
}: NotFoundProps) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [plain, setPlain] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return undefined;
    const field = createField(canvas, root, {
      code,
      accent,
      theme,
      density,
      particleSize,
      depth,
      tilt,
      drift,
      dissolve,
      cursorForce,
      cursorRadius,
      intro,
      fontFamily,
      fontWeight,
      thickness
    });
    setPlain(!field);
    return () => field?.dispose();
  }, [
    code,
    accent,
    theme,
    density,
    particleSize,
    depth,
    tilt,
    drift,
    dissolve,
    cursorForce,
    cursorRadius,
    intro,
    fontFamily,
    fontWeight,
    thickness
  ]);

  return (
    <div
      ref={rootRef}
      className={`relative box-border flex min-h-full items-end justify-center overflow-hidden p-[clamp(24px,6vw,64px)] font-[Geist,Inter,system-ui,sans-serif] text-[color:var(--nf-ink)] ${className}`.trim()}
      style={{ '--nf-accent': accent, ...THEMES[theme] } as CSSProperties}
    >
      <style>{STYLE}</style>
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
      <span className={plain ? CODE_PLAIN : CODE_HIDDEN}>{code}</span>
      {/* PitchGix: the text block is centred, and the particle field measures it (data-nf-text) */}
      <div data-nf-text className="relative flex max-w-full flex-col items-center text-center">
        <h1 className={`${TEXT} text-[color:var(--nf-accent)] ${intro ? RISE.title : ''}`.trim()}>{title}</h1>
        <p
          className={`${TEXT} mt-[0.34em] whitespace-nowrap max-sm:text-balance max-sm:whitespace-normal ${intro ? RISE.message : ''}`.trim()}
        >
          {message}
        </p>
        <div className={`mt-[22px] flex flex-wrap justify-center gap-2 ${intro ? RISE.actions : ''}`.trim()}>
          <a
            className="inline-flex h-[34px] items-center rounded-full bg-[var(--nf-button)] px-[15px] text-[13px] leading-none font-normal text-[color:var(--nf-ink)] no-underline [transition:background-color_0.2s_ease] hover:bg-[var(--nf-button-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--nf-ink)] active:bg-[var(--nf-button-press)]"
            href={homeHref}
          >
            {homeLabel}
          </a>
          {secondary}
        </div>
      </div>
    </div>
  );
};

export default NotFound;
