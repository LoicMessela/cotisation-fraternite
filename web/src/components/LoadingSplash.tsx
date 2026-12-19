'use client';

import React, { useEffect, useState } from 'react';

const FIGURE_COUNT = 10;
const CENTER = 120;
const RING_RADIUS = 84;

export function LoadingSplash({
  onFinish,
  skipLabel = 'Tap anywhere to skip',
}: {
  onFinish: () => void;
  skipLabel?: string;
}) {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFadingOut(true), 2450);
    const doneTimer = setTimeout(() => onFinish(), 2720);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onFinish]);

  const figures = Array.from({ length: FIGURE_COUNT }, (_, i) => {
    const angleDeg = -90 + i * (360 / FIGURE_COUNT);
    const angleRad = (angleDeg * Math.PI) / 180;
    const x = CENTER + RING_RADIUS * Math.cos(angleRad);
    const y = CENTER + RING_RADIUS * Math.sin(angleRad);

    const nextAngleDeg = -90 + ((i + 1) % FIGURE_COUNT) * (360 / FIGURE_COUNT);
    const midAngleDeg =
      i === FIGURE_COUNT - 1 ? -90 - 18 : (angleDeg + nextAngleDeg) / 2;
    const midRad = (midAngleDeg * Math.PI) / 180;
    const bridgeX = CENTER + (RING_RADIUS - 3) * Math.cos(midRad);
    const bridgeY = CENTER + (RING_RADIUS - 3) * Math.sin(midRad);

    return {
      index: i,
      x,
      y,
      tangentDeg: angleDeg + 90,
      bridgeX,
      bridgeY,
      bridgeTangentDeg: midAngleDeg + 90,
      figureDelayMs: i * 130,
      bridgeDelayMs: i * 130 + 110,
    };
  });

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onFinish}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
          onFinish();
        }
      }}
      aria-label={skipLabel}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F7F5F0] px-6 select-none cursor-pointer transition-opacity duration-250 ${
        fadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="w-[240px] h-[240px] flex items-center justify-center">
        <svg
          viewBox="0 0 240 240"
          width={240}
          height={240}
          aria-hidden="true"
          className="overflow-visible"
        >
          <defs>
            <radialGradient id="cobaltHead" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="48%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </radialGradient>
            <linearGradient id="cobaltTorso" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2563EB" />
              <stop offset="60%" stopColor="#1D4ED8" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
            <linearGradient id="cobaltBridge" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1D4ED8" />
              <stop offset="50%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
          </defs>

          <g className="animate-splash-ring-settle">
            {/* Connecting clasped-hands bridges */}
            {figures.map((f) => (
              <g
                key={`bridge-${f.index}`}
                transform={`translate(${f.bridgeX.toFixed(1)}, ${f.bridgeY.toFixed(1)}) rotate(${f.bridgeTangentDeg.toFixed(1)})`}
              >
                <rect
                  x={-14}
                  y={-3}
                  width={28}
                  height={6}
                  rx={3}
                  fill="url(#cobaltBridge)"
                  className="animate-splash-bridge"
                  style={{ animationDelay: `${f.bridgeDelayMs}ms` }}
                />
              </g>
            ))}

            {/* 10 stylized 3D-shaded cobalt-blue figures */}
            {figures.map((f) => (
              <g
                key={`fig-${f.index}`}
                transform={`translate(${f.x.toFixed(1)}, ${f.y.toFixed(1)}) rotate(${f.tangentDeg.toFixed(1)})`}
              >
                <g
                  className="animate-splash-figure"
                  style={{ animationDelay: `${f.figureDelayMs}ms` }}
                >
                  {/* Soft contact shadow */}
                  <ellipse
                    cx={0}
                    cy={6}
                    rx={14}
                    ry={6}
                    fill="rgba(26, 25, 22, 0.11)"
                  />
                  {/* Rounded shoulders / torso */}
                  <rect
                    x={-13}
                    y={-4}
                    width={26}
                    height={11}
                    rx={5.5}
                    fill="url(#cobaltTorso)"
                  />
                  {/* Spherical 3D-shaded head */}
                  <circle cx={0} cy={-6} r={7.5} fill="url(#cobaltHead)" />
                  {/* Subtle specular highlight */}
                  <circle
                    cx={-2.2}
                    cy={-8.4}
                    r={2.1}
                    fill="rgba(255, 255, 255, 0.34)"
                  />
                </g>
              </g>
            ))}
          </g>
        </svg>
      </div>

      <h1 className="mt-6 text-[24px] leading-[30px] font-semibold tracking-[-0.3px] text-[#1A1916] text-center m-0">
        Cotisation Fraternité
      </h1>
      <p className="mt-1.5 text-[14px] leading-[20px] font-medium text-[#57534E] text-center m-0">
        Solidarité · Épargne · Confiance
      </p>

      <div className="mt-8 w-44 h-[3px] rounded-full bg-[#EFECE5] overflow-hidden">
        <div className="h-full w-full rounded-full bg-[#14532D] animate-splash-progress" />
      </div>

      <p className="mt-4 text-[12px] leading-[16px] font-normal text-[#857F76] m-0">
        {skipLabel}
      </p>
    </div>
  );
}
