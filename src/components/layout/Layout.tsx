/**
 * ---
 * @customize  Three-slot shell: brand mark + Nav + ProfileCard on `md+`. On
 *             mobile the `MobileBottomNav` is fixed to the viewport bottom
 *             (rendered as a sibling of `<header>`, not inside it — see
 *             `Nav.tsx` for the backdrop-filter containing-block gotcha) and
 *             a second sub-row inside the sticky header (`MobileWalletBar`)
 *             takes over the wallet affordances that ProfileCard hides
 *             below md. The final spacer keeps page content clear of the
 *             fixed mobile bottom navigation.
 *
 * ---
 */
import type { ReactNode } from 'react';
import { COPY } from '@/config/copy';
import { Footer } from './Footer';
import { MobileWalletBar } from './MobileWalletBar';
import { MobileBottomNav, Nav, type NavKey } from './Nav';
import { ProfileCard } from './ProfileCard';

export function Layout({
  active,
  onSelect,
  children,
}: {
  active: NavKey;
  onSelect: (k: NavKey) => void;
  children: ReactNode;
}) {
  const mainMaxWidth =
    active === 'planets' ? 'max-w-[1480px]' : active === 'play' ? 'max-w-[1440px]' : 'max-w-5xl';
  const mainBottomPadding =
    active === 'play' ? 'pb-[calc(env(safe-area-inset-bottom)+5rem)]' : 'pb-6';
  // Galaxy is a full-bleed game view: on lg+ it fills the viewport under the nav (no page scroll,
  // no footer, no max-width); below lg it stacks scene-first and the page scrolls.
  const game = active === 'galaxy';
  const mainClass = game
    ? 'relative z-10 flex min-h-0 w-full min-w-0 flex-1 flex-col'
    : `relative z-10 mx-auto min-w-0 w-full px-4 pt-6 ${mainBottomPadding} ${mainMaxWidth}`;

  return (
    <div
      className={`space-shell relative isolate min-h-screen text-[var(--text)] ${
        game ? 'flex flex-col lg:h-dvh lg:min-h-0 lg:overflow-hidden' : ''
      }`}
    >
      <header className="sticky top-0 z-30 shrink-0 border-b border-[var(--border)] bg-[var(--background)]">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <a
            href="/"
            className="flex items-center gap-2 whitespace-nowrap font-semibold tracking-[0.08em] text-[#e8f7ff]"
          >
            <span>{COPY.brandName}</span>
          </a>
          <Nav active={active} onSelect={onSelect} />
          <ProfileCard />
        </div>
        <MobileWalletBar />
      </header>
      <main className={mainClass}>{children}</main>
      {!game && <Footer />}
      <MobileBottomNav active={active} onSelect={onSelect} />
      <div
        aria-hidden
        className="shrink-0 md:hidden"
        style={{ height: 'calc(env(safe-area-inset-bottom) + 64px)' }}
      />
    </div>
  );
}
