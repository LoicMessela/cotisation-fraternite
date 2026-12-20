'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, LogIn } from 'lucide-react';
import { PrimaryButton, SecondaryButton } from '@/components/UI';
import {
  ONBOARDING_STEPS_FR,
  type OnboardingStepId,
} from '@/domain/onboardingSteps';

function JoinScene() {
  return (
    <svg
      viewBox="0 0 280 220"
      className="w-full h-full max-w-[300px] mx-auto overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="obPhoneShade" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F5F2EB" />
        </linearGradient>
      </defs>

      {/* Soft ground ellipse */}
      <ellipse cx={140} cy={204} rx={78} ry={8} fill="rgba(26, 25, 22, 0.06)" />

      {/* Minimal mobile phone frame */}
      <g className="ob-fade-up">
        <rect
          x={74}
          y={42}
          width={132}
          height={158}
          rx={20}
          fill="url(#obPhoneShade)"
          stroke="rgba(26, 25, 22, 0.14)"
          strokeWidth={1.5}
        />
        <rect
          x={118}
          y={51}
          width={44}
          height={4}
          rx={2}
          fill="rgba(26, 25, 22, 0.14)"
        />
      </g>

      {/* Gliding WhatsApp invite link pill entering from top */}
      <g className="ob-pill-glide" style={{ animationDelay: '160ms' }}>
        <rect
          x={40}
          y={12}
          width={200}
          height={30}
          rx={15}
          fill="#EDF5F0"
          stroke="#B8D9C5"
          strokeWidth={1.2}
        />
        <circle cx={58} cy={27} r={7} fill="#14532D" />
        <path
          d="M55 27.2 L57.2 29.4 L61.5 24.8"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x={72}
          y={31}
          fill="#14532D"
          fontSize="10.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          .../sync?code=FRAT-7K4M
        </text>
      </g>

      {/* Auto-filled invite code field inside phone */}
      <g className="ob-fade-up" style={{ animationDelay: '460ms' }}>
        <text
          x={88}
          y={79}
          fill="#857F76"
          fontSize="9"
          fontWeight="500"
          fontFamily="inherit"
        >
          Code d’invitation
        </text>
        <rect
          x={88}
          y={85}
          width={104}
          height={28}
          rx={8}
          fill="#F7F5F0"
          stroke="#D5E8DC"
          strokeWidth={1.2}
        />
        <text
          x={140}
          y={103}
          textAnchor="middle"
          fill="#1A1916"
          fontSize="10.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          FRAT-7K4M-9P2Q
        </text>
      </g>

      {/* Primary emerald Join button inside phone */}
      <g className="ob-pop-in" style={{ animationDelay: '780ms' }}>
        <rect
          x={88}
          y={122}
          width={104}
          height={26}
          rx={8}
          fill="#14532D"
        />
        <text
          x={140}
          y={139}
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="10.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          Rejoindre
        </text>
      </g>

      {/* Confirmed Connected pill + gentle ripple */}
      <g className="ob-pop-in" style={{ animationDelay: '1120ms' }}>
        <circle
          cx={198}
          cy={168}
          r={16}
          fill="none"
          stroke="#14532D"
          strokeWidth={1.5}
          className="ob-ring-ripple"
          style={{ animationDelay: '1260ms' }}
        />
        <rect
          x={96}
          y={156}
          width={118}
          height={26}
          rx={13}
          fill="#EDF5F0"
          stroke="#14532D"
          strokeWidth={1.2}
        />
        <circle cx={112} cy={169} r={7} fill="#14532D" />
        <path
          d="M109 169.2 L111.2 171.3 L115.2 166.8"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x={125}
          y={173}
          fill="#14532D"
          fontSize="10.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          Connecté
        </text>
      </g>
    </svg>
  );
}

function PotScene() {
  const nodeCount = 10;
  const cx = 112;
  const cy = 112;
  const ringR = 68;
  const gaugeR = 46;
  const circumference = Math.round(2 * Math.PI * gaugeR);

  const nodes = Array.from({ length: nodeCount }, (_, i) => {
    const angle = ((-90 + i * (360 / nodeCount)) * Math.PI) / 180;
    return {
      i,
      x: cx + ringR * Math.cos(angle),
      y: cy + ringR * Math.sin(angle),
    };
  });

  return (
    <svg
      viewBox="0 0 280 220"
      className="w-full h-full max-w-[300px] mx-auto overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="obCobaltNode" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </radialGradient>
      </defs>

      {/* Soft track ring */}
      <circle
        cx={cx}
        cy={cy}
        r={gaugeR}
        fill="#FFFFFF"
        stroke="#EFECE5"
        strokeWidth={7}
      />

      {/* Animated emerald progress ring */}
      <circle
        cx={cx}
        cy={cy}
        r={gaugeR}
        fill="none"
        stroke="#14532D"
        strokeWidth={7}
        strokeLinecap="round"
        transform={`rotate(-90 ${cx} ${cy})`}
        className="ob-stroke-draw"
        style={
          {
            '--ob-dash': String(circumference),
            animationDelay: '220ms',
          } as React.CSSProperties
        }
      />

      {/* 10 cobalt-blue member nodes around ring */}
      {nodes.map((n) => (
        <g
          key={n.i}
          className="ob-pop-in"
          style={{ animationDelay: `${n.i * 80}ms` }}
        >
          <circle cx={n.x} cy={n.y} r={8.5} fill="url(#obCobaltNode)" />
          <circle
            cx={n.x - 2.3}
            cy={n.y - 2.4}
            r={2.1}
            fill="rgba(255,255,255,0.38)"
          />
        </g>
      ))}

      {/* Central pot total */}
      <g className="ob-fade-up" style={{ animationDelay: '520ms' }}>
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          fill="#1A1916"
          fontSize="16"
          fontWeight="600"
          fontFamily="inherit"
        >
          7 000 €
        </text>
        <text
          x={cx}
          y={cy + 12}
          textAnchor="middle"
          fill="#57534E"
          fontSize="9.5"
          fontWeight="500"
          fontFamily="inherit"
        >
          14 × 500 €
        </text>
      </g>

      {/* Connector arrow to beneficiary card */}
      <path
        d="M174 86 C188 86, 192 86, 200 86"
        fill="none"
        stroke="#14532D"
        strokeWidth={1.8}
        strokeLinecap="round"
        className="ob-stroke-draw"
        style={
          {
            '--ob-dash': '40',
            animationDelay: '760ms',
          } as React.CSSProperties
        }
      />

      {/* Beneficiary handoff pill */}
      <g className="ob-pop-in" style={{ animationDelay: '880ms' }}>
        <rect
          x={194}
          y={60}
          width={80}
          height={52}
          rx={12}
          fill="#EDF5F0"
          stroke="#B8D9C5"
          strokeWidth={1.2}
        />
        <text
          x={234}
          y={80}
          textAnchor="middle"
          fill="#14532D"
          fontSize="9.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          Bénéficiaire
        </text>
        <text
          x={234}
          y={97}
          textAnchor="middle"
          fill="#166534"
          fontSize="10"
          fontWeight="500"
          fontFamily="inherit"
        >
          Remis ✓
        </text>
      </g>

      {/* Food fund pill */}
      <g className="ob-pop-in" style={{ animationDelay: '1080ms' }}>
        <rect
          x={186}
          y={128}
          width={88}
          height={34}
          rx={10}
          fill="#FFFFFF"
          stroke="rgba(26, 25, 22, 0.12)"
          strokeWidth={1.2}
        />
        <text
          x={230}
          y={143}
          textAnchor="middle"
          fill="#857F76"
          fontSize="8.5"
          fontWeight="500"
          fontFamily="inherit"
        >
          Nourriture hôte
        </text>
        <text
          x={230}
          y={156}
          textAnchor="middle"
          fill="#1A1916"
          fontSize="10.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          + 10 € / membre
        </text>
      </g>
    </svg>
  );
}

function SolidarityLoansScene() {
  return (
    <svg
      viewBox="0 0 280 220"
      className="w-full h-full max-w-[300px] mx-auto overflow-visible"
      aria-hidden="true"
    >
      {/* Left card: Solidarity pocket meter */}
      <g className="ob-slide-left" style={{ animationDelay: '80ms' }}>
        <rect
          x={12}
          y={28}
          width={118}
          height={164}
          rx={16}
          fill="#FFFFFF"
          stroke="rgba(26, 25, 22, 0.1)"
          strokeWidth={1.2}
        />
        <text
          x={24}
          y={50}
          fill="#1A1916"
          fontSize="11"
          fontWeight="600"
          fontFamily="inherit"
        >
          Caisse secours
        </text>
        <text
          x={24}
          y={64}
          fill="#857F76"
          fontSize="9"
          fontWeight="500"
          fontFamily="inherit"
        >
          250 € / an
        </text>

        {/* Meter track */}
        <rect
          x={24}
          y={76}
          width={94}
          height={82}
          rx={12}
          fill="#F7F5F0"
          stroke="rgba(26, 25, 22, 0.08)"
        />
        {/* Rising emerald fill */}
        <rect
          x={28}
          y={94}
          width={86}
          height={60}
          rx={9}
          fill="#D5E8DC"
          className="ob-fill-rise"
          style={{ animationDelay: '320ms' }}
        />
        <text
          x={71}
          y={128}
          textAnchor="middle"
          fill="#14532D"
          fontSize="14"
          fontWeight="600"
          fontFamily="inherit"
          className="ob-fade-up"
          style={{ animationDelay: '650ms' }}
        >
          3 500 €
        </text>
        <text
          x={71}
          y={178}
          textAnchor="middle"
          fill="#166534"
          fontSize="9"
          fontWeight="500"
          fontFamily="inherit"
        >
          Solde visible
        </text>
      </g>

      {/* Right card: 5% simple loan timeline */}
      <g className="ob-slide-right" style={{ animationDelay: '180ms' }}>
        <rect
          x={144}
          y={28}
          width={124}
          height={164}
          rx={16}
          fill="#FFFFFF"
          stroke="rgba(26, 25, 22, 0.1)"
          strokeWidth={1.2}
        />
        <text
          x={156}
          y={50}
          fill="#1A1916"
          fontSize="11"
          fontWeight="600"
          fontFamily="inherit"
        >
          Prêts membres
        </text>
        <text
          x={156}
          y={64}
          fill="#857F76"
          fontSize="9"
          fontWeight="500"
          fontFamily="inherit"
        >
          5 % tous les 2 mois
        </text>

        {/* Horizontal timeline */}
        <line
          x1={162}
          y1={116}
          x2={250}
          y2={116}
          stroke="#EFECE5"
          strokeWidth={3}
          strokeLinecap="round"
        />
        <line
          x1={162}
          y1={116}
          x2={250}
          y2={116}
          stroke="#14532D"
          strokeWidth={3}
          strokeLinecap="round"
          className="ob-stroke-draw"
          style={
            {
              '--ob-dash': '100',
              animationDelay: '420ms',
            } as React.CSSProperties
          }
        />

        {/* Timeline nodes */}
        <circle
          cx={162}
          cy={116}
          r={5.5}
          fill="#14532D"
          className="ob-pop-in"
          style={{ animationDelay: '360ms' }}
        />
        <circle
          cx={206}
          cy={116}
          r={5.5}
          fill="#2563EB"
          className="ob-pop-in"
          style={{ animationDelay: '660ms' }}
        />
        <circle
          cx={250}
          cy={116}
          r={6}
          fill="#9A5B13"
          className="ob-pop-in"
          style={{ animationDelay: '960ms' }}
        />

        <text
          x={162}
          y={136}
          textAnchor="middle"
          fill="#57534E"
          fontSize="8.5"
          fontWeight="500"
          fontFamily="inherit"
        >
          Départ
        </text>
        <text
          x={206}
          y={136}
          textAnchor="middle"
          fill="#1E40AF"
          fontSize="8.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          +5 %
        </text>
        <text
          x={250}
          y={136}
          textAnchor="middle"
          fill="#9A5B13"
          fontSize="8.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          Échéance
        </text>

        {/* Reminder bell pill */}
        <g className="ob-pop-in" style={{ animationDelay: '1040ms' }}>
          <rect
            x={178}
            y={76}
            width={78}
            height={24}
            rx={12}
            fill="#FEF3C7"
            stroke="#F59E0B"
            strokeWidth={1}
          />
          <g className="ob-bell-nudge" style={{ animationDelay: '1200ms' }}>
            <path
              d="M192 84 a4 4 0 0 1 8 0 v3.5 l1.2 1.5 h-10.4 l1.2 -1.5 z"
              fill="#9A5B13"
            />
          </g>
          <text
            x={208}
            y={91.5}
            fill="#92400E"
            fontSize="9"
            fontWeight="600"
            fontFamily="inherit"
          >
            Rappel J-7
          </text>
        </g>

        <text
          x={206}
          y={174}
          textAnchor="middle"
          fill="#57534E"
          fontSize="9"
          fontWeight="500"
          fontFamily="inherit"
        >
          Calcul automatique
        </text>
      </g>
    </svg>
  );
}

function RolesScene() {
  return (
    <svg
      viewBox="0 0 280 220"
      className="w-full h-full max-w-[300px] mx-auto overflow-visible"
      aria-hidden="true"
    >
      {/* Sync connector bridge */}
      <line
        x1={122}
        y1={110}
        x2={158}
        y2={110}
        stroke="#B8D9C5"
        strokeWidth={2.5}
        strokeDasharray="4 4"
      />
      <circle
        cx={140}
        cy={110}
        r={4.5}
        fill="#14532D"
        className="ob-sync-dot"
      />

      {/* Left card: Member read-only */}
      <g className="ob-slide-left" style={{ animationDelay: '80ms' }}>
        <rect
          x={12}
          y={34}
          width={110}
          height={152}
          rx={16}
          fill="#FFFFFF"
          stroke="rgba(26, 25, 22, 0.11)"
          strokeWidth={1.2}
        />
        <circle cx={67} cy={66} r={16} fill="#EFF6FF" stroke="#BFDBFE" />
        <circle cx={67} cy={62} r={5} fill="#2563EB" />
        <path
          d="M57 75 C59 69, 75 69, 77 75"
          fill="#2563EB"
        />
        <text
          x={67}
          y={101}
          textAnchor="middle"
          fill="#1A1916"
          fontSize="11.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          Membre
        </text>
        <rect x={26} y={112} width={82} height={22} rx={8} fill="#F7F5F0" />
        <text
          x={67}
          y={126.5}
          textAnchor="middle"
          fill="#57534E"
          fontSize="9.5"
          fontWeight="500"
          fontFamily="inherit"
        >
          Lecture seule
        </text>
        <rect x={26} y={142} width={82} height={22} rx={8} fill="#F7F5F0" />
        <text
          x={67}
          y={156.5}
          textAnchor="middle"
          fill="#57534E"
          fontSize="9.5"
          fontWeight="500"
          fontFamily="inherit"
        >
          Ma fiche perso
        </text>
      </g>

      {/* Right card: Bureau & Super Admin */}
      <g className="ob-slide-right" style={{ animationDelay: '220ms' }}>
        <rect
          x={158}
          y={34}
          width={110}
          height={152}
          rx={16}
          fill="#14532D"
        />
        <circle cx={213} cy={66} r={16} fill="rgba(255,255,255,0.14)" />
        <path
          d="M213 56 L221 59.5 V65.5 C221 70.5 217.5 74.2 213 76 C208.5 74.2 205 70.5 205 65.5 V59.5 Z"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        <text
          x={213}
          y={101}
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="11.5"
          fontWeight="600"
          fontFamily="inherit"
        >
          Bureau & Admin
        </text>

        {/* Staggered PIN dots */}
        <g>
          {[0, 1, 2, 3].map((dot) => (
            <circle
              key={dot}
              cx={192 + dot * 14}
              cy={122}
              r={4.2}
              fill="#D5E8DC"
              className="ob-pop-in"
              style={{ animationDelay: `${560 + dot * 110}ms` }}
            />
          ))}
        </g>

        <rect
          x={172}
          y={140}
          width={82}
          height={24}
          rx={8}
          fill="rgba(255,255,255,0.14)"
        />
        <text
          x={213}
          y={155.5}
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="9.5"
          fontWeight="500"
          fontFamily="inherit"
        >
          Séances & règles
        </text>
      </g>
    </svg>
  );
}

function SceneArtwork({ stepId }: { stepId: OnboardingStepId }) {
  switch (stepId) {
    case 'join':
      return <JoinScene />;
    case 'pot':
      return <PotScene />;
    case 'solidarity_loans':
      return <SolidarityLoansScene />;
    case 'roles':
      return <RolesScene />;
  }
}

export function OnboardingMotion({
  onComplete,
  isOnSyncPage = false,
}: {
  onComplete: (destination?: 'sync' | 'stay') => void;
  isOnSyncPage?: boolean;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  const totalSteps = ONBOARDING_STEPS_FR.length;
  const step = ONBOARDING_STEPS_FR[stepIndex];
  const isLastStep = stepIndex === totalSteps - 1;

  const goNext = useCallback(() => {
    setStepIndex((prev) => Math.min(prev + 1, totalSteps - 1));
  }, [totalSteps]);

  const goPrev = useCallback(() => {
    setStepIndex((prev) => Math.max(prev - 1, 0));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        if (stepIndex < totalSteps - 1) goNext();
      } else if (e.key === 'ArrowLeft') {
        if (stepIndex > 0) goPrev();
      } else if (e.key === 'Escape') {
        onComplete('stay');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, onComplete, stepIndex, totalSteps]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const deltaX = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (deltaX < -45 && stepIndex < totalSteps - 1) {
      goNext();
    } else if (deltaX > 45 && stepIndex > 0) {
      goPrev();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guide de démarrage Cotisation Fraternité"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="fixed inset-0 z-40 flex flex-col bg-[#F7F5F0] text-[#1A1916] overflow-y-auto"
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col justify-between px-5 gap-4">
        {/* Top progress header */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1">
            <span className="text-[12px] leading-[16px] font-medium text-[#57534E] tabular-nums shrink-0">
              {stepIndex + 1} / {totalSteps}
            </span>
            <div className="flex items-center gap-1.5 flex-1 max-w-[168px]">
              {ONBOARDING_STEPS_FR.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  aria-label={`Aller à l'étape ${idx + 1}`}
                  className="py-2 flex-1 cursor-pointer bg-transparent border-0"
                >
                  <span
                    className={`block h-[4px] rounded-full transition-colors ${
                      idx === stepIndex
                        ? 'bg-[#14532D]'
                        : idx < stepIndex
                        ? 'bg-[#8FB89D]'
                        : 'bg-[#DDD8CE]'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onComplete('stay')}
            className="min-h-[44px] px-3 rounded-[10px] text-[14px] leading-[20px] font-medium text-[#57534E] hover:bg-[#EFECE5] transition-colors cursor-pointer bg-transparent border-0 shrink-0"
          >
            Passer
          </button>
        </header>

        {/* Animated visual stage + French editorial copy */}
        <div className="flex-1 flex flex-col justify-center gap-5 py-1">
          <div
            key={step.id}
            className="rounded-[20px] bg-[#FFFFFF] border border-[rgba(26,25,22,0.09)] px-4 py-5 min-h-[240px] flex items-center justify-center"
          >
            <SceneArtwork stepId={step.id} />
          </div>

          <div key={`copy-${step.id}`} className="ob-fade-up space-y-2.5">
            <span className="inline-block rounded-[8px] bg-[#EDF5F0] border border-[#D5E8DC] px-2.5 py-1 text-[12px] leading-[16px] font-medium text-[#14532D]">
              {step.badge}
            </span>
            <h2 className="text-[22px] leading-[28px] font-semibold tracking-[-0.25px] text-[#1A1916] m-0">
              {step.title}
            </h2>
            <p className="text-[14px] leading-[21px] font-normal text-[#57534E] m-0">
              {step.description}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              {step.highlights.map((chip) => (
                <span
                  key={chip}
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#EFECE5] border border-[rgba(26,25,22,0.09)] px-3 py-1.5 text-[12px] leading-[16px] font-medium text-[#1A1916]"
                >
                  <Check className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                  <span>{chip}</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom navigation controls */}
        <footer className="pt-2">
          {!isLastStep ? (
            <div className="flex items-center gap-2.5">
              <SecondaryButton
                label="Précédent"
                icon={<ArrowLeft className="w-[18px] h-[18px]" />}
                onClick={goPrev}
                disabled={stepIndex === 0}
                className="flex-1"
              />
              <PrimaryButton
                label="Suivant"
                icon={<ArrowRight className="w-[18px] h-[18px]" />}
                onClick={goNext}
                className="flex-1"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <PrimaryButton
                label={
                  isOnSyncPage
                    ? 'Continuer vers le groupe'
                    : 'Rejoindre un groupe'
                }
                icon={<LogIn className="w-[18px] h-[18px]" />}
                onClick={() => onComplete(isOnSyncPage ? 'stay' : 'sync')}
                className="w-full"
              />
              <SecondaryButton
                label="Accéder au cahier"
                onClick={() => onComplete('stay')}
                className="w-full"
              />
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}
