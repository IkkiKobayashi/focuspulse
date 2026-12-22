import React from 'react';
import type { EnergyLevel } from '../types';

export type BuddyMood = 'low' | 'medium' | 'high' | 'focused' | 'celebrate';

interface PaceBuddyProps {
  mood?: BuddyMood;
  size?: number;
  className?: string;
}

export function moodFromEnergy(energy: EnergyLevel): BuddyMood {
  return energy;
}

/**
 * Original reactive SVG companion for Pace.
 * Uses CSS variables (--chibi-*) so it automatically adapts to Mint, Sunset Peach, and Soft Sky themes.
 */
export const PaceBuddy: React.FC<PaceBuddyProps> = ({
  mood = 'medium',
  size = 86,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Celebrate sparkles */}
      {mood === 'celebrate' && (
        <g fill="var(--accent)">
          <path d="M18 28L20.5 34L26.5 36.5L20.5 39L18 45L15.5 39L9.5 36.5L15.5 34L18 28Z" />
          <path d="M102 22L104 27L109 29L104 31L102 36L100 31L95 29L100 27L102 22Z" fill="#F59E0B" />
          <circle cx="96" cy="44" r="3" fill="#15803D" />
          <circle cx="24" cy="52" r="2.6" fill="#F59E0B" />
        </g>
      )}

      {/* High energy spark */}
      {mood === 'high' && (
        <g>
          <path d="M98 20L91 34H99L94 46L107 30H99L104 20H98Z" fill="#F59E0B" />
        </g>
      )}

      {/* Headphone arc */}
      <path
        d="M28 56C28 34 42 20 60 20C78 20 92 34 92 56"
        stroke="var(--chibi-stroke)"
        strokeWidth="7"
        strokeLinecap="round"
      />
      {/* Ear cups */}
      <rect x="17" y="47" width="14" height="24" rx="7" fill="var(--chibi-cup)" />
      <rect x="89" y="47" width="14" height="24" rx="7" fill="var(--chibi-cup)" />
      <rect x="20" y="51" width="5" height="16" rx="2.5" fill="var(--chibi-glow)" />
      <rect x="95" y="51" width="5" height="16" rx="2.5" fill="var(--chibi-glow)" />

      {/* Body */}
      <ellipse
        cx="60"
        cy="71"
        rx="34"
        ry="33"
        fill="var(--chibi-shell)"
        stroke="var(--chibi-stroke)"
        strokeWidth="3.5"
      />

      {/* Soft cheeks */}
      <ellipse
        cx="40"
        cy="73"
        rx={mood === 'celebrate' || mood === 'low' ? 6.5 : 5.5}
        ry="3.6"
        fill={mood === 'celebrate' ? '#FDA4AF' : 'var(--chibi-cheek)'}
        opacity={mood === 'focused' ? 0.7 : 0.95}
      />
      <ellipse
        cx="80"
        cy="73"
        rx={mood === 'celebrate' || mood === 'low' ? 6.5 : 5.5}
        ry="3.6"
        fill={mood === 'celebrate' ? '#FDA4AF' : 'var(--chibi-cheek)'}
        opacity={mood === 'focused' ? 0.7 : 0.95}
      />

      {/* Sprout / leaf accent */}
      <path
        d="M60 24C60 15 69 10 75 14C73 22 66 25 60 24Z"
        fill="var(--chibi-glow)"
        stroke="var(--chibi-stroke)"
        strokeWidth="2.5"
      />

      {/* Eyes by mood */}
      {mood === 'celebrate' ? (
        <>
          <path d="M41 64C43.5 57.5 49.5 57.5 52 64" stroke="var(--ink)" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M68 64C70.5 57.5 76.5 57.5 79 64" stroke="var(--ink)" strokeWidth="3.6" strokeLinecap="round" />
        </>
      ) : mood === 'low' ? (
        /* Cozy, rested half-closed eyes */
        <>
          <path d="M41 63C44 66 50 66 53 63" stroke="var(--ink)" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M67 63C70 66 76 66 79 63" stroke="var(--ink)" strokeWidth="3.2" strokeLinecap="round" />
          <text x="90" y="34" fontSize="11" fontWeight="800" fill="var(--muted)" fontFamily="Nunito, sans-serif">
            z
          </text>
          <text x="98" y="25" fontSize="13" fontWeight="800" fill="var(--accent)" fontFamily="Nunito, sans-serif">
            z
          </text>
        </>
      ) : mood === 'high' ? (
        /* Locked-in energetic eyes & brows */
        <>
          <path d="M40 53L52 57" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
          <path d="M80 53L68 57" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="47" cy="63" r="4.3" fill="var(--ink)" />
          <circle cx="73" cy="63" r="4.3" fill="var(--ink)" />
          <circle cx="48.5" cy="61.5" r="1.6" fill="#FFFFFF" />
          <circle cx="74.5" cy="61.5" r="1.6" fill="#FFFFFF" />
        </>
      ) : mood === 'focused' ? (
        /* Intent timer-ticking eyes */
        <>
          <path d="M41 56L52 58" stroke="var(--ink)" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M79 56L68 58" stroke="var(--ink)" strokeWidth="2.8" strokeLinecap="round" />
          <rect x="43" y="60" width="8" height="6" rx="3" fill="var(--ink)" />
          <rect x="69" y="60" width="8" height="6" rx="3" fill="var(--ink)" />
          <circle cx="48" cy="61.8" r="1.2" fill="#FFFFFF" />
          <circle cx="74" cy="61.8" r="1.2" fill="#FFFFFF" />
        </>
      ) : (
        /* Cheerful medium default */
        <>
          <circle cx="47" cy="62" r="4.4" fill="var(--ink)" />
          <circle cx="73" cy="62" r="4.4" fill="var(--ink)" />
          <circle cx="48.6" cy="60.4" r="1.6" fill="#FFFFFF" />
          <circle cx="74.6" cy="60.4" r="1.6" fill="#FFFFFF" />
        </>
      )}

      {/* Mouth by mood */}
      {mood === 'celebrate' ? (
        <path
          d="M50 72C53 82 67 82 70 72Z"
          fill="#FB7185"
          stroke="var(--ink)"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
      ) : mood === 'focused' ? (
        <path d="M55 75H65" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
      ) : mood === 'low' ? (
        <path d="M55 74C57 76.5 63 76.5 65 74" stroke="var(--ink)" strokeWidth="2.8" strokeLinecap="round" />
      ) : mood === 'high' ? (
        <path d="M51 73C56 79 65 79 70 72" stroke="var(--ink)" strokeWidth="3.2" strokeLinecap="round" />
      ) : (
        <path d="M52 72C55 78 65 78 68 72" stroke="var(--ink)" strokeWidth="3.2" strokeLinecap="round" />
      )}

      {/* Cozy warm mug */}
      <rect x="81" y="79" width="16" height="15" rx="4" fill="#FFFFFF" stroke="var(--chibi-stroke)" strokeWidth="2.5" />
      <path d="M97 83C101 83 101 90 97 90" stroke="var(--chibi-stroke)" strokeWidth="2.5" strokeLinecap="round" />
      {(mood === 'low' || mood === 'medium') && (
        <>
          <path d="M86 73C86 70 88 70 88 68" stroke="var(--chibi-stroke)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
          <path d="M91 74C91 71 93 71 93 69" stroke="var(--chibi-stroke)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </>
      )}
    </svg>
  );
};

export const DeskBuddy = PaceBuddy;

/**
 * Pastel light pools + soft edge-peeking Pace companions behind frosted glass.
 */
export const DeskBackdropArt: React.FC<{ companionMood?: BuddyMood }> = ({ companionMood = 'medium' }) => (
  <div className="pointer-events-none fixed inset-0 overflow-hidden select-none" aria-hidden="true">
    <div
      className="absolute -top-24 -left-20 h-[26rem] w-[26rem] rounded-full opacity-65 blur-3xl"
      style={{ background: 'var(--pool-1)' }}
    />
    <div
      className="absolute top-1/4 -right-24 h-[22rem] w-[22rem] rounded-full opacity-60 blur-3xl"
      style={{ background: 'var(--pool-2)' }}
    />
    <div
      className="absolute -bottom-24 left-1/3 h-[22rem] w-[22rem] rounded-full opacity-60 blur-3xl"
      style={{ background: 'var(--pool-3)' }}
    />

    <div
      className="absolute bottom-24 left-8 hidden md:block opacity-20"
      style={{ transform: 'rotate(-14deg)' }}
    >
      <PaceBuddy mood={companionMood} size={112} />
    </div>

    <div
      className="mascot-bob absolute top-28 -right-5 hidden lg:block opacity-90"
      style={{ '--tilt': '-12deg' } as React.CSSProperties}
    >
      <PaceBuddy mood="celebrate" size={90} />
    </div>

    <div
      className="mascot-bob absolute bottom-12 -right-4 hidden xl:block opacity-85"
      style={{ '--tilt': '10deg', animationDelay: '0.7s' } as React.CSSProperties}
    >
      <PaceBuddy mood="focused" size={84} />
    </div>
  </div>
);
