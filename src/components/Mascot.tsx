import React from 'react';

interface DeskBuddyProps {
  mood?: 'calm' | 'focused' | 'cheer';
  size?: number;
  className?: string;
}

/**
 * Original SVG desk-buddy character wearing headphones and a teal cap,
 * drawn specifically for FocusPulse.
 */
export const DeskBuddy: React.FC<DeskBuddyProps> = ({
  mood = 'calm',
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
      {/* Headphone arc */}
      <path
        d="M28 56C28 34 42 20 60 20C78 20 92 34 92 56"
        stroke="#0F766E"
        strokeWidth="7"
        strokeLinecap="round"
      />
      {/* Left & right ear cups */}
      <rect x="17" y="47" width="14" height="24" rx="7" fill="#134E4A" />
      <rect x="89" y="47" width="14" height="24" rx="7" fill="#134E4A" />
      <rect x="20" y="51" width="5" height="16" rx="2.5" fill="#5EEAD4" />
      <rect x="95" y="51" width="5" height="16" rx="2.5" fill="#5EEAD4" />

      {/* Body */}
      <ellipse cx="60" cy="70" rx="34" ry="34" fill="#F0FDFA" stroke="#0F766E" strokeWidth="3.5" />
      {/* Soft cheek glow */}
      <ellipse cx="40" cy="72" rx="5.5" ry="3.5" fill="#99F6E4" />
      <ellipse cx="80" cy="72" rx="5.5" ry="3.5" fill="#99F6E4" />

      {/* Cap / leaf sprout accent */}
      <path
        d="M60 24C60 15 69 10 75 14C73 22 66 25 60 24Z"
        fill="#14B8A6"
        stroke="#0F766E"
        strokeWidth="2.5"
      />

      {/* Eyes */}
      {mood === 'cheer' ? (
        <>
          <path d="M42 62C44 58 49 58 51 62" stroke="#152524" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M69 62C71 58 76 58 78 62" stroke="#152524" strokeWidth="3.5" strokeLinecap="round" />
        </>
      ) : mood === 'focused' ? (
        <>
          <circle cx="47" cy="62" r="4" fill="#152524" />
          <circle cx="73" cy="62" r="4" fill="#152524" />
          <path d="M41 55L51 57" stroke="#152524" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M79 55L69 57" stroke="#152524" strokeWidth="2.8" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="47" cy="62" r="4.2" fill="#152524" />
          <circle cx="73" cy="62" r="4.2" fill="#152524" />
          <circle cx="48.5" cy="60.5" r="1.4" fill="#FFFFFF" />
          <circle cx="74.5" cy="60.5" r="1.4" fill="#FFFFFF" />
        </>
      )}

      {/* Mouth */}
      {mood === 'focused' ? (
        <path d="M55 74H65" stroke="#152524" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <path
          d="M52 72C55 77 65 77 68 72"
          stroke="#152524"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      )}

      {/* Tiny warm mug held on side */}
      <rect x="81" y="79" width="16" height="15" rx="4" fill="#FFFFFF" stroke="#0F766E" strokeWidth="2.5" />
      <path d="M97 83C101 83 101 90 97 90" stroke="#0F766E" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M86 73C86 70 88 70 88 68" stroke="#14B8A6" strokeWidth="2" strokeLinecap="round" />
      <path d="M91 74C91 71 93 71 93 69" stroke="#14B8A6" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

/**
 * Illustrated study desk scene used softly behind glass panels.
 */
export const DeskBackdropArt: React.FC = () => (
  <div className="pointer-events-none fixed inset-0 overflow-hidden select-none" aria-hidden="true">
    {/* Soft sky & mint pools */}
    <div
      className="absolute -top-24 -left-20 h-96 w-96 rounded-full opacity-60 blur-3xl"
      style={{ background: '#A7E6DB' }}
    />
    <div
      className="absolute top-1/4 -right-20 h-80 w-80 rounded-full opacity-55 blur-3xl"
      style={{ background: '#BDE0F5' }}
    />
    <div
      className="absolute -bottom-24 left-1/3 h-80 w-80 rounded-full opacity-55 blur-3xl"
      style={{ background: '#C6EED8' }}
    />

    {/* Subtle faded buddy behind the glass on the bottom-left */}
    <div className="absolute bottom-24 left-10 hidden md:block opacity-20" style={{ transform: 'rotate(-14deg)' }}>
      <DeskBuddy mood="calm" size={110} />
    </div>

    {/* Edge-peeking buddy on the right */}
    <div
      className="mascot-bob absolute top-32 -right-5 hidden lg:block opacity-90"
      style={{ '--tilt': '-12deg' } as React.CSSProperties}
    >
      <DeskBuddy mood="cheer" size={94} />
    </div>

    {/* Second edge-peeking buddy lower right */}
    <div
      className="mascot-bob absolute bottom-12 -right-4 hidden xl:block opacity-85"
      style={{ '--tilt': '10deg', animationDelay: '0.7s' } as React.CSSProperties}
    >
      <DeskBuddy mood="focused" size={88} />
    </div>
  </div>
);
