import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../hooks/useLanguage.js";

/**
 * CategoryHeroVideo
 * - Hero video banner for the dine-in categories-grid landing view.
 * - Switches between desktop (2:1) and mobile (4:3) sources at 641px.
 * - Respects prefers-reduced-motion, pauses when tab is hidden or out of view,
 *   and hides itself cleanly if the video fails to load.
 */
// client asked to hide the pause button; set to true to restore
const SHOW_VIDEO_TOGGLE = false;
// client asked to remove the white fade; set true to restore a soft fade
const SHOW_VIDEO_FADE = false;

export default function CategoryHeroVideo() {
  const { t } = useLanguage();
  const videoRef = useRef(null);
  const backdropVideoRef = useRef(null);
  const lastSyncCheckRef = useRef(0);
  const userPausedRef = useRef(false);

  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window !== "undefined") {
      return window.matchMedia("(min-width: 641px)").matches;
    }
    return true;
  });

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window !== "undefined") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [backdropError, setBackdropError] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia("(min-width: 641px)");
    const onResize = (e) => setIsDesktop(e.matches);
    mql.addEventListener?.("change", onResize);

    const motionMql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = (e) => setPrefersReducedMotion(e.matches);
    motionMql.addEventListener?.("change", onMotion);

    return () => {
      mql.removeEventListener?.("change", onResize);
      motionMql.removeEventListener?.("change", onMotion);
    };
  }, []);

  const src = isDesktop
    ? "/videos/category-banner-v2-desktop.mp4"
    : "/videos/category-banner-v2-phone.mp4";
  const poster = isDesktop
    ? "/videos/category-banner-v2-poster-desktop.webp"
    : "/videos/category-banner-v2-poster-phone.webp";

  // IntersectionObserver + tab visibility pause/resume for foreground + desktop backdrop
  useEffect(() => {
    const el = videoRef.current;
    const bg = backdropVideoRef.current;
    if (!el || hasError) return;

    let isInView = true;

    const tryPlay = () => {
      if (prefersReducedMotion || userPausedRef.current || document.hidden || !isInView) return;
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
      if (bg) {
        bg.play().catch(() => {});
      }
    };

    const pauseBoth = () => {
      el.pause();
      bg?.pause();
      setIsPlaying(false);
    };

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              isInView = entry.isIntersecting && entry.intersectionRatio >= 0.25;
              if (isInView) {
                tryPlay();
              } else {
                pauseBoth();
              }
            },
            { threshold: [0, 0.25, 0.5] }
          )
        : null;

    observer?.observe(el);

    const onVisibility = () => {
      if (document.hidden) {
        pauseBoth();
      } else {
        tryPlay();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);

    if (!prefersReducedMotion && !userPausedRef.current && !document.hidden) {
      tryPlay();
    }

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      el.pause();
      bg?.pause();
    };
  }, [src, isDesktop, prefersReducedMotion, hasError, backdropError]);

  function handleTimeUpdate() {
    const el = videoRef.current;
    const bg = backdropVideoRef.current;
    if (!el || !bg) return;
    const now = Date.now();
    if (now - lastSyncCheckRef.current < 1000) return;
    lastSyncCheckRef.current = now;
    if (Math.abs(bg.currentTime - el.currentTime) > 0.5) {
      bg.currentTime = el.currentTime;
    }
  }

  function handleTogglePlay() {
    const el = videoRef.current;
    const bg = backdropVideoRef.current;
    if (!el) return;
    if (el.paused) {
      userPausedRef.current = false;
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
      if (bg) {
        bg.currentTime = el.currentTime;
        bg.play().catch(() => {});
      }
    } else {
      userPausedRef.current = true;
      el.pause();
      bg?.pause();
      setIsPlaying(false);
    }
  }

  if (hasError) return null;

  return (
    <div className="category-hero-video-wrap">
      <div className="category-hero-video">
        {isDesktop && !backdropError && (
          <>
            {prefersReducedMotion ? (
              <div
                className="category-hero-video__backdrop category-hero-video__backdrop--poster"
                style={{ backgroundImage: `url(${poster})` }}
                aria-hidden="true"
              />
            ) : (
              <video
                ref={backdropVideoRef}
                key={`backdrop-${src}`}
                src={src}
                poster={poster}
                muted
                loop
                playsInline
                preload="metadata"
                autoPlay
                tabIndex={-1}
                aria-hidden="true"
                className="category-hero-video__backdrop"
                onError={() => setBackdropError(true)}
              />
            )}
            <div className="category-hero-video__backdrop-tint" aria-hidden="true" />
          </>
        )}
        <video
          ref={videoRef}
          key={src}
          src={src}
          poster={poster}
          muted
          loop
          playsInline
          preload="metadata"
          autoPlay={!prefersReducedMotion}
          className={`category-hero-video__media${SHOW_VIDEO_FADE ? " category-hero-video__media--with-fade" : ""}`}
          onTimeUpdate={isDesktop ? handleTimeUpdate : undefined}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onError={() => setHasError(true)}
          aria-hidden="true"
        />
        {SHOW_VIDEO_FADE && <div className="category-hero-video__fade" aria-hidden="true" />}
        {SHOW_VIDEO_TOGGLE && (
          <button
            type="button"
            className="category-hero-video__toggle"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? t("menu.pauseVideo") : t("menu.playVideo")}
          >
            {isPlaying ? (
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                <rect x="2" y="1.5" width="3.5" height="11" rx="1" />
                <rect x="8.5" y="1.5" width="3.5" height="11" rx="1" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                <path d="M3 1.8a.6.6 0 0 1 .9-.52l8.4 5.2a.6.6 0 0 1 0 1.04l-8.4 5.2A.6.6 0 0 1 3 12.2V1.8z" />
              </svg>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
