interface ClaudeLogoProps {
  className?: string;
}

export function ClaudeLogo({ className = "h-6 w-6" }: ClaudeLogoProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 2.5V21.5M2.5 12H21.5M5.28 5.28L18.72 18.72M18.72 5.28L5.28 18.72M8.36 3.22L15.64 20.78M20.78 8.36L3.22 15.64M15.64 3.22L8.36 20.78M20.78 15.64L3.22 8.36"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

