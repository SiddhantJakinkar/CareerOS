import { type ReactNode, useEffect, useRef } from 'react';
import { Brand } from '@/components/Brand';

type AuthFrameProps = { title: string; description: string; children: ReactNode };

export function AuthFrame({ title, description, children }: AuthFrameProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(title);
  useEffect(() => {
    if (previous.current !== title) heading.current?.focus();
    previous.current = title;
  }, [title]);

  return (
    <main className="public-page grid min-h-dvh md:grid-cols-2 md:p-4">
      <section className="relative isolate flex flex-col px-6 py-7 sm:px-12 lg:px-[12%]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[min(31vw,150px)] bg-[url(/sky.webp)] bg-cover bg-[center_20%] [mask-image:linear-gradient(black_30%,transparent)] md:hidden" />
        <div className="mx-auto w-full max-w-[420px]"><Brand /></div>
        <div className="mx-auto my-auto w-full max-w-[420px] pt-16 pb-16 md:pt-12">
          <h1 ref={heading} tabIndex={-1} className="text-[clamp(1.85rem,3.05vw,2.55rem)] leading-[1.08] font-bold tracking-[-.055em]">{title}</h1>
          <p className="mt-3 mb-8 text-text-muted">{description}</p>
          {children}
        </div>
      </section>
      <aside aria-hidden="true"
        className="relative isolate hidden overflow-hidden rounded-[30px] bg-gradient-to-br from-[#edf8ff] to-[#94d1fc] md:block">
        <div className="absolute inset-x-0 bottom-0 -z-10 h-[min(69%,43vw)] bg-[url(/sky.webp)] bg-[length:auto_100%] bg-[96%_center] [mask-image:linear-gradient(transparent,black_16%)]" />
        <p className="px-[10%] pt-[10vh] text-[clamp(2.5rem,min(5vw,8.4vh),6rem)] leading-none font-[660] tracking-[-.065em]">
          Your career,<br />ready for <em className="text-[1.12em] font-normal leading-[.8] tracking-[-.035em] text-action" style={{ fontFamily: 'Instrument Serif' }}>takeoff.</em>
        </p>
      </aside>
    </main>
  );
}
