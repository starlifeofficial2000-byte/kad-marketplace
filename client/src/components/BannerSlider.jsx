import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../config/axios";
import getImageUrl from "../utils/imageUrl";
import "./BannerSlider.css";

/* =========================================================
   HOMEPAGE HERO BANNER
   - The whole banner picture is always visible (never cropped).
     A soft blurred copy of the same picture fills any space
     around it, so banners of any shape look intentional.
   - Fixed frame shape: wide on desktop, 16:9 on phones.
   - Fades between slides, pauses on hover/touch, swipe and
     keyboard arrows, progress bar on the active dot.
   - Text (title, subtitle, description, button) sits on the
     picture on large screens and below it on phones, so it
     never hides the banner on small screens.
   Banners come from Admin > Homepage > Hero Banners.
========================================================= */

const SLIDE_MS = 6000;

const isExternal = (link) => /^(https?:)?\/\//i.test(link || "");

const ChevronLeft = () => (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const ChevronRight = () => (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const handleImageError = (event) => {
    const image = event.currentTarget;
    if (image.dataset.fallbackApplied === "true") return;
    image.dataset.fallbackApplied = "true";
    image.src = "/images/product-placeholder.png";
};

function BannerButton({ link, children }) {
    if (!link || link === "#") return null;
    if (isExternal(link)) {
        return (
            <a href={link} className="hero-banner-button" target="_blank" rel="noopener noreferrer">
                {children}
            </a>
        );
    }
    return (
        <Link to={link} className="hero-banner-button">
            {children}
        </Link>
    );
}

function BannerSlider() {
    const [banners, setBanners] = useState([]);
    const [current, setCurrent] = useState(0);
    const [paused, setPaused] = useState(false);
    const touchStartX = useRef(null);

    useEffect(() => {
        let cancelled = false;
        api.get("/home-builder/banners")
            .then((response) => {
                if (cancelled) return;
                const list = Array.isArray(response.data?.banners) ? response.data.banners : [];
                setBanners(list.filter((banner) => banner?.imageUrl || banner?.image));
                setCurrent(0);
            })
            .catch(() => {
                if (!cancelled) setBanners([]);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const count = banners.length;

    const goTo = useCallback(
        (index) => {
            if (!count) return;
            setCurrent(((index % count) + count) % count);
        },
        [count]
    );

    const next = useCallback(() => goTo(current + 1), [current, goTo]);
    const previous = useCallback(() => goTo(current - 1), [current, goTo]);

    /* auto play (not when paused, hidden tab or reduced motion) */
    useEffect(() => {
        if (count <= 1 || paused) return undefined;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
        const timer = setTimeout(() => {
            if (document.visibilityState !== "hidden") next();
        }, SLIDE_MS);
        return () => clearTimeout(timer);
    }, [count, paused, current, next]);

    if (!count) return null;

    const onKeyDown = (event) => {
        if (event.key === "ArrowLeft") previous();
        if (event.key === "ArrowRight") next();
    };

    const onTouchStart = (event) => {
        touchStartX.current = event.touches[0].clientX;
        setPaused(true);
    };

    const onTouchEnd = (event) => {
        const start = touchStartX.current;
        touchStartX.current = null;
        setPaused(false);
        if (start === null) return;
        const delta = event.changedTouches[0].clientX - start;
        if (Math.abs(delta) > 40) {
            if (delta < 0) next();
            else previous();
        }
    };

    const active = banners[current];
    const activeHasText = Boolean(
        active?.title || active?.subtitle || active?.description || (active?.link && active.link !== "#")
    );

    return (
        <section
            className={`hero-banner ${paused ? "is-paused" : ""}`}
            aria-roledescription="carousel"
            aria-label="Featured offers"
        >
            <div
                className="hero-banner-frame"
                tabIndex={0}
                onKeyDown={onKeyDown}
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
                onFocus={() => setPaused(true)}
                onBlur={() => setPaused(false)}
                onTouchStart={onTouchStart}
                onTouchEnd={onTouchEnd}
            >
                {banners.map((banner, index) => {
                    const imageUrl = getImageUrl(banner.imageUrl || banner.image || "");
                    const isActive = index === current;
                    const hasText = Boolean(banner.title || banner.subtitle || banner.description);
                    const link = banner.link && banner.link !== "#" ? banner.link : null;
                    return (
                        <div
                            key={banner.id || banner._id || index}
                            className={`hero-slide ${isActive ? "is-active" : ""} ${hasText || link ? "has-text" : ""}`}
                            role="group"
                            aria-roledescription="slide"
                            aria-label={`${index + 1} of ${count}`}
                            aria-hidden={!isActive}
                        >
                            <img
                                className="hero-slide-backdrop"
                                src={imageUrl}
                                alt=""
                                aria-hidden="true"
                                loading={index === 0 ? "eager" : "lazy"}
                                decoding="async"
                                onError={handleImageError}
                            />
                            <img
                                className="hero-slide-image"
                                src={imageUrl}
                                alt={banner.title || "KAD Marketplace banner"}
                                loading={index === 0 ? "eager" : "lazy"}
                                fetchpriority={index === 0 ? "high" : undefined}
                                decoding="async"
                                onError={handleImageError}
                            />

                            {(hasText || link) && (
                                <div className="hero-slide-content hero-slide-content--overlay">
                                    {banner.subtitle && <span className="hero-banner-eyebrow">{banner.subtitle}</span>}
                                    {banner.title && <h2>{banner.title}</h2>}
                                    {banner.description && <p>{banner.description}</p>}
                                    <BannerButton link={link}>{banner.buttonText || "Shop Now"}</BannerButton>
                                </div>
                            )}
                        </div>
                    );
                })}

                {count > 1 && (
                    <>
                        <button type="button" className="hero-banner-arrow prev" onClick={previous} aria-label="Previous banner">
                            <ChevronLeft />
                        </button>
                        <button type="button" className="hero-banner-arrow next" onClick={next} aria-label="Next banner">
                            <ChevronRight />
                        </button>
                        <div className="hero-banner-dots">
                            {banners.map((banner, index) => (
                                <button
                                    key={banner.id || banner._id || index}
                                    type="button"
                                    className={index === current ? "is-active" : ""}
                                    onClick={() => goTo(index)}
                                    aria-label={`Go to banner ${index + 1}`}
                                    aria-current={index === current ? "true" : undefined}
                                >
                                    {index === current && (
                                        <span
                                            key={`${current}-${paused}`}
                                            className="hero-banner-progress"
                                            style={{ animationDuration: `${SLIDE_MS}ms` }}
                                        />
                                    )}
                                </button>
                            ))}
                        </div>
                    </>
                )}
            </div>

            {/* phones: text goes under the picture so it never covers it */}
            {activeHasText && (
                <div className="hero-slide-content hero-slide-content--below" aria-live="polite">
                    {active.subtitle && <span className="hero-banner-eyebrow">{active.subtitle}</span>}
                    {active.title && <h2>{active.title}</h2>}
                    {active.description && <p>{active.description}</p>}
                    <BannerButton link={active.link}>{active.buttonText || "Shop Now"}</BannerButton>
                </div>
            )}
        </section>
    );
}

export default BannerSlider;
