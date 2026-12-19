export default function Brand() {
  return (
    <a className="bt-brand" href="/" aria-label="Booktau">
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <rect width="36" height="36" rx="11" fill="currentColor" />
        <path
          d="m5 25 10-16 6 10 4-6 7 12"
          stroke="#f5d399"
          strokeWidth="3"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
      booktau<span>.</span>
    </a>
  );
}
