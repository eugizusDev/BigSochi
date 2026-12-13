'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MOTION } from '@bigsochi/ui';

const NAV = [
  { href: '/routes', label: 'Маршруты' },
  { href: '/plan', label: 'Планировщик' },
  { href: '/places', label: 'Места' },
  { href: '/developments', label: 'Новостройки' },
  { href: '/blog', label: 'Журнал' },
  { href: '/features', label: 'Возможности' },
];

// Drawer motion. Enters from the right - matches the burger button on the same
// side, so the origin is legible. Spring not tween: a modal that snaps into
// place with elastic settle feels like a real object.
const drawerVariants = {
  hidden: { x: '100%' },
  visible: { x: 0, transition: MOTION.spring.sheet },
  exit: { x: '100%', transition: { duration: MOTION.duration.normal * 0.7 } },
};

const backdropVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: MOTION.duration.normal } },
  exit: { opacity: 0, transition: { duration: MOTION.duration.normal * 0.7 } },
};

const linkContainer = {
  visible: { transition: { staggerChildren: 0.05, delayChildren: 0.08 } },
};

const linkItem = {
  hidden: { opacity: 0, x: 24 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: MOTION.duration.normal, ease: MOTION.ease.out },
  },
};

export function SiteHeader() {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Ref to the burger so we can return focus to it when the drawer closes.
  // Screen readers otherwise lose focus into the collapsed dialog and the
  // keyboard user has to Tab from the top of the page again.
  const burgerRef = useRef<HTMLButtonElement | null>(null);
  // Track whether we opened the drawer this session — only then do we restore
  // focus. Prevents a spurious focus jump on initial mount and on route change
  // (where focus should move to the new page, not back to the header).
  const wasOpenRef = useRef(false);

  // Route change closes the drawer - without this the drawer stays open on
  // top of the destination page and the user is stuck with a modal over their
  // freshly navigated content.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Focus return on close, but only if we closed via a non-navigation action
  // (Escape / backdrop click). A route-change close hands off focus to the new
  // page's main heading via Next's own focus management, so we skip that path.
  useEffect(() => {
    if (drawerOpen) {
      wasOpenRef.current = true;
      return;
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      burgerRef.current?.focus();
    }
  }, [drawerOpen]);

  // Lock body scroll while the drawer is open. Without it, the page underneath
  // scrolls when the drawer is scrolled to its end - a well-known iOS quirk
  // that reads as a bug even when technically correct.
  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  // Escape closes - a modal that traps focus but has no keyboard exit is a
  // trap. focus-trap itself is out of scope for now; the burger button remains
  // visible under the backdrop for a click-to-close fallback.
  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  return (
    <>
      {/* The <header> is a full-bleed sticky bar: its background, blur and
          bottom hairline span the whole viewport width. The flex layout
          (logo / nav / CTA) lives in .site-header__inner, capped at the 1240px
          reading column and centred - so the bar reads edge-to-edge while its
          contents still line up with the page grid below. */}
      <header className="site-header">
        <div className="site-header__inner">
          <Link href="/" className="site-logo" aria-label="BigSochi, на главную">
            <span className="site-logo__mark" aria-hidden="true" />
            <span className="site-logo__word">BigSochi</span>
          </Link>

          {/* Desktop nav. Hidden on mobile via CSS media query. */}
          <nav className="site-nav" aria-label="Основная навигация">
            {NAV.map((item) => {
              // Prefix match so /blog/<slug> keeps the Journal link marked.
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`site-nav__link${active ? ' site-nav__link--active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
            <a className="site-nav__link site-nav__flight" href="/polet/">Полёт орла</a>
          </nav>

          <Link href="/plan" className="site-cta">
            Построить маршрут
          </Link>
          <a className="site-mobile-flight" href="/polet/">Полёт орла</a>

          {/* Mobile burger. Sits after the CTA in DOM order so tab order still
              reaches the CTA first; CSS moves the CTA out of sight on narrow
              screens so only the burger remains. */}
          <button
            ref={burgerRef}
            type="button"
            className="site-burger"
            aria-label={drawerOpen ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={drawerOpen}
            aria-controls="site-drawer"
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <span className={`site-burger__bar${drawerOpen ? ' site-burger__bar--x1' : ''}`} />
            <span className={`site-burger__bar${drawerOpen ? ' site-burger__bar--mid-hidden' : ''}`} />
            <span className={`site-burger__bar${drawerOpen ? ' site-burger__bar--x2' : ''}`} />
          </button>
        </div>
      </header>

      {/* Two AnimatePresence blocks, one per element. A single AnimatePresence
          wrapping a Fragment with two children treats the Fragment as its lone
          child, and AnimatePresence tracks exits by direct child key — the
          Fragment has no key, so exit sequencing degrades. Splitting keeps
          each element as a direct-and-only child of its own AnimatePresence,
          so exit animations fire cleanly for each. */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            key="backdrop"
            className="site-drawer__backdrop"
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {drawerOpen && (
          <motion.aside
            key="drawer"
            id="site-drawer"
            className="site-drawer"
            variants={drawerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            role="dialog"
            aria-modal="true"
            aria-label="Меню навигации"
          >
            <motion.nav
              aria-label="Мобильное меню"
              variants={linkContainer}
              initial="hidden"
              animate="visible"
            >
              {NAV.map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <motion.div key={item.href} variants={linkItem}>
                    <Link
                      href={item.href}
                      className={`site-drawer__link${
                        active ? ' site-drawer__link--active' : ''
                      }`}
                      aria-current={active ? 'page' : undefined}
                    >
                      {item.label}
                    </Link>
                  </motion.div>
                );
              })}
              <motion.div variants={linkItem}>
                <a className="site-drawer__link" href="/polet/">Полёт орла</a>
              </motion.div>
              <motion.div variants={linkItem}>
                <Link href="/plan" className="site-drawer__cta">
                  Построить маршрут
                </Link>
              </motion.div>
            </motion.nav>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
