import { Link } from 'react-router-dom';

export function Brand({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="inline-flex shrink-0 items-center gap-1.5 text-[1.48rem] leading-none font-extrabold tracking-[-.06em]">
      <img src="/favicon.svg" width="38" height="38" alt="" />
      CareerOS
    </Link>
  );
}
