interface LogoProps {
  compact?: boolean;
  light?: boolean;
}

export function Logo({ compact = false, light = false }: LogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={compact ? 32 : 36}
        height={compact ? 32 : 36}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="40"
          height="40"
          rx="10"
          fill={light ? '#FFFFFF' : '#0B1F3A'}
        />
        <path
          d="M10 13.5C10 12.1193 11.1193 11 12.5 11H27.5C28.8807 11 30 12.1193 30 13.5V15.5H22.25V29H17.75V15.5H10V13.5Z"
          fill={light ? '#0B1F3A' : '#FFFFFF'}
        />
        <circle cx="28.5" cy="26.5" r="4.5" fill="#D4A017" />
        <path
          d="M28.5 24.4V28.6M26.4 26.5H30.6"
          stroke={light ? '#FFFFFF' : '#0B1F3A'}
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
      <div className="leading-none">
        <div
          className={`font-display font-bold tracking-tight whitespace-nowrap ${
            compact ? 'text-base' : 'text-[19px]'
          } ${light ? 'text-white' : 'text-[#0B1F3A]'}`}
        >
          Topic<span className="text-[#D4A017]">Edge</span>
          <span
            className={`ml-1.5 text-[11px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded align-middle ${
              light
                ? 'bg-white/15 text-[#FDE047]'
                : 'bg-[#0B1F3A] text-[#FDE047]'
            }`}
          >
            UTME
          </span>
        </div>
      </div>
    </div>
  );
}
