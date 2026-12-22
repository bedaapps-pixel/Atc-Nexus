/** Two uprights, demand and supply, joined by the allocation between them: the N of Nexus. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="5 4 22 24" fill="none" strokeWidth="4" strokeLinecap="round" className={className} aria-hidden>
      <path d="M9.5 11.5v13M22.5 7.5v13" stroke="currentColor" />
      <path d="M9.5 8 22.5 24" stroke="var(--brand)" />
    </svg>
  );
}
