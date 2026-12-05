import { useState } from "react";

const PARTICLES = [
  { cx: 88, cy: 110, r: 2.5, delay: "0s" },
  { cx: 412, cy: 96, r: 2, delay: "1.1s" },
  { cx: 124, cy: 360, r: 3, delay: "0.7s" },
  { cx: 392, cy: 344, r: 2.5, delay: "1.8s" },
  { cx: 64, cy: 238, r: 2, delay: "2.3s" },
  { cx: 438, cy: 224, r: 3, delay: "0.4s" },
  { cx: 256, cy: 62, r: 2, delay: "1.5s" },
  { cx: 244, cy: 432, r: 2.5, delay: "2.1s" },
];

export function HeroVoiceVisual() {
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setOffset({ x: nx * 16, y: ny * 16 });
  };

  const resetParallax = () => setOffset({ x: 0, y: 0 });

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={resetParallax}
      className="relative w-full max-w-[540px] aspect-square mx-auto flex items-center justify-center select-none"
    >
      {/* Atmospheric emerald radial glow */}
      <div
        aria-hidden="true"
        className="absolute inset-6 rounded-full bg-emerald-500/20 blur-[90px] pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-20 rounded-full bg-teal-400/15 blur-[60px] pointer-events-none"
      />

      <div
        className="relative w-full h-full transition-transform duration-300 ease-out"
        style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      >
        <svg
          viewBox="0 0 500 500"
          className="w-full h-full overflow-visible"
          role="img"
          aria-label="VoiceGuard AI glowing acoustic shield and microphone visual"
        >
          <defs>
            <radialGradient id="vgRingGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
              <stop offset="70%" stopColor="#059669" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0" />
            </radialGradient>

            <linearGradient id="vgWaveGrad1" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0" />
              <stop offset="30%" stopColor="#34D399" stopOpacity="0.85" />
              <stop offset="50%" stopColor="#6EE7B7" stopOpacity="1" />
              <stop offset="70%" stopColor="#10B981" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0" />
            </linearGradient>

            <linearGradient id="vgWaveGrad2" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#059669" stopOpacity="0" />
              <stop offset="40%" stopColor="#10B981" stopOpacity="0.55" />
              <stop offset="65%" stopColor="#2DD4BF" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0" />
            </linearGradient>

            <linearGradient id="vgShieldFill" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34D399" stopOpacity="0.24" />
              <stop offset="50%" stopColor="#059669" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#064E3B" stopOpacity="0.35" />
            </linearGradient>

            <linearGradient id="vgShieldStroke" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6EE7B7" />
              <stop offset="50%" stopColor="#10B981" />
              <stop offset="100%" stopColor="#0D9488" />
            </linearGradient>

            <linearGradient id="vgMicBody" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1E293B" />
              <stop offset="55%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#050807" />
            </linearGradient>

            <filter id="vgGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Concentric acoustic pulse rings */}
          <circle cx="250" cy="250" r="225" fill="url(#vgRingGrad)" />
          <circle
            cx="250"
            cy="250"
            r="210"
            fill="none"
            stroke="#10B981"
            strokeOpacity="0.14"
            strokeWidth="1"
            className="animate-vg-pulse-ring origin-center"
          />
          <circle
            cx="250"
            cy="250"
            r="175"
            fill="none"
            stroke="#34D399"
            strokeOpacity="0.22"
            strokeWidth="1.2"
            strokeDasharray="6 6"
            className="animate-vg-pulse-ring origin-center"
          />
          <circle
            cx="250"
            cy="250"
            r="140"
            fill="none"
            stroke="#6EE7B7"
            strokeOpacity="0.26"
            strokeWidth="1.2"
          />

          {/* Flowing 3D Audio Wave Ribbons */}
          <g className="animate-vg-wave" filter="url(#vgGlow)">
            <path
              d="M 10 250 C 90 185, 160 315, 250 250 C 340 185, 410 315, 490 250"
              fill="none"
              stroke="url(#vgWaveGrad1)"
              strokeWidth="2.6"
            />
            <path
              d="M 10 256 C 95 200, 165 305, 250 256 C 335 207, 405 305, 490 256"
              fill="none"
              stroke="url(#vgWaveGrad2)"
              strokeWidth="1.8"
            />
            <path
              d="M 10 244 C 85 170, 155 325, 250 244 C 345 163, 415 325, 490 244"
              fill="none"
              stroke="url(#vgWaveGrad2)"
              strokeWidth="1.5"
            />
            <path
              d="M 20 264 C 105 215, 175 290, 250 264 C 325 238, 395 290, 480 264"
              fill="none"
              stroke="url(#vgWaveGrad1)"
              strokeWidth="1.2"
              strokeOpacity="0.6"
            />
          </g>

          {/* Central Floating Security Shield + Studio Microphone */}
          <g className="animate-vg-float">
            {/* Crystalline Shield */}
            <path
              d="M250 96 L354 134 V232 C354 306 310 364 250 392 C190 364 146 306 146 232 V134 Z"
              fill="url(#vgShieldFill)"
              stroke="url(#vgShieldStroke)"
              strokeWidth="2.5"
              filter="url(#vgGlow)"
            />
            {/* Inner shield wireframe mesh accent */}
            <path
              d="M250 112 L338 145 V230 C338 294 300 345 250 370 C200 345 162 294 162 230 V145 Z"
              fill="none"
              stroke="#6EE7B7"
              strokeOpacity="0.28"
              strokeWidth="1"
            />

            {/* Dark Metallic Microphone */}
            <rect
              x="222"
              y="162"
              width="56"
              height="96"
              rx="28"
              fill="url(#vgMicBody)"
              stroke="#34D399"
              strokeOpacity="0.55"
              strokeWidth="1.8"
            />
            {/* Microphone grille lines */}
            <line x1="232" y1="184" x2="268" y2="184" stroke="#34D399" strokeOpacity="0.35" strokeWidth="1.5" />
            <line x1="230" y1="198" x2="270" y2="198" stroke="#34D399" strokeOpacity="0.45" strokeWidth="1.5" />
            <line x1="230" y1="212" x2="270" y2="212" stroke="#34D399" strokeOpacity="0.35" strokeWidth="1.5" />

            {/* Microphone cradle & stand */}
            <path
              d="M206 226 V238 C206 263 226 282 250 282 C274 282 294 263 294 238 V226"
              fill="none"
              stroke="#6EE7B7"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <line x1="250" y1="282" x2="250" y2="314" stroke="#6EE7B7" strokeWidth="3" strokeLinecap="round" />
            <line x1="226" y1="314" x2="274" y2="314" stroke="#6EE7B7" strokeWidth="3" strokeLinecap="round" />

            {/* Verified Checkmark Badge on Shield */}
            <g transform="translate(292, 276)">
              <circle cx="22" cy="22" r="22" fill="#059669" stroke="#6EE7B7" strokeWidth="2" />
              <path
                d="M12 22 L19 29 L33 15"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </g>

          {/* Ambient Floating Particles */}
          {PARTICLES.map((p, idx) => (
            <circle
              key={idx}
              cx={p.cx}
              cy={p.cy}
              r={p.r}
              fill="#6EE7B7"
              className="animate-vg-particle"
              style={{ animationDelay: p.delay }}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
