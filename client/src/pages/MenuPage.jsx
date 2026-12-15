import { useState, useMemo, useEffect, useRef } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { keepPreviousData } from "@tanstack/react-query";
import { useCategories, useMenu, useAllMenuForSearch, useSettings } from "../api/queries.js";
import { useLanguage } from "../hooks/useLanguage.js";
import { useMode } from "../hooks/useMode.js";
import { localized } from "../utils/localization.js";
import { filterAndSortMenuItems } from "../utils/menuSearch.js";
import ItemModal from "../components/ItemModal.jsx";
import FoodCard from "../components/FoodCard.jsx";
import ModeChooser from "../components/ModeChooser.jsx";
import ModeIndicatorBar from "../components/ModeIndicatorBar.jsx";
import ModeTransitionView from "../components/ModeTransitionView.jsx";
import MobileDeliveryBanner, { DeliveryPlatformCards } from "../components/MobileDeliveryBanner.jsx";
import CategoryHeroVideo from "../components/CategoryHeroVideo.jsx";
import PageMotionReel from "../components/PageMotionReel.jsx";
import {
  StaggerContainer,
  StaggerItem,
} from "../components/motion/ScrollReveal.jsx";
import { LUXURY_EASE } from "../components/motion/motionTokens.js";
import { MENU_CONTENT } from "../content/menu.js";
import { BADGES } from "../constants/badges.js";
import { FEATURES } from "../config/features.js";

// client asked to hide temporarily; set to true to restore
const SHOW_ALL_AND_FILTERS = false;
const DEFAULT_START_CATEGORY = "premium-signature-dishes";
// client asked to show only delivery apps in delivery mode; set to true to restore the menu
export const SHOW_MENU_IN_DELIVERY = false;
// client asked for a categories grid landing in dine-in, no slider; set to false to restore the previous behavior (opens on Premium Signature Dishes with the slider)
const SHOW_CATEGORY_GRID = true;
// client video banner on dine-in categories landing; set to false to hide
const SHOW_CATEGORY_VIDEO = true;
// client asked to hide the OUR SELECTION text; set to true to restore
const SHOW_MENU_EYEBROW = false;
// client asked to move the Switch to delivery button below the categories grid; set to false to restore it to the top
const SWITCH_AT_BOTTOM_ON_LANDING = true;

const QUICK_TAGS = [
  { id: "all", labelKey: "menu.tagAll" },
  { id: "featured", labelKey: "menu.tagFeatured" },
  { id: "healthy", labelKey: "menu.tagHealthy" },
  { id: "kids", labelKey: "menu.tagKids" },
];

export default function MenuPage({ initialMode }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, lang } = useLanguage();
  const { mode, setMode } = useMode();

  // If initialMode prop is provided (from /menu/dine-in or /menu/delivery route), sync it
  useEffect(() => {
    if (initialMode && mode !== initialMode) {
      setMode(initialMode);
    }
  }, [initialMode, mode, setMode]);
  const categoryParam = searchParams.get("category") || "";
  const tagParam = searchParams.get("tag") || "";
  const badgeParam = searchParams.get("badge") || "";
  const activeBadge = BADGES[badgeParam.toLowerCase()];

  const [page, setPage] = useState(1);
  const [accumulatedItems, setAccumulatedItems] = useState([]);
  const [lastQueryKey, setLastQueryKey] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedCatName, setSelectedCatName] = useState("");
  // Tracks whether we are mid-transition between filter changes (show skeleton, not empty state)
  const [isTransitioning, setIsTransitioning] = useState(false);
  const transitionTimerRef = useRef(null);
  const menuStickyRef = useRef(null);
  const categoryBarRef = useRef(null);
  const listContainerRef = useRef(null);
  const isFirstMountRef = useRef(true);

  const { data: settings } = useSettings();
  const { data: categories = [], isLoading: _catsLoading } = useCategories();
  const isDeliveryAppsOnly = mode === "delivery" && !SHOW_MENU_IN_DELIVERY;
  const isCategoryGridEnabled = SHOW_CATEGORY_GRID && mode === "dine-in";
  const isSearching = Boolean(searchQuery.trim());
  const showCategoriesGrid = isCategoryGridEnabled && !categoryParam && !badgeParam && !isSearching;
  const showSwitchAtBottom = SWITCH_AT_BOTTOM_ON_LANDING && showCategoriesGrid;

  useEffect(() => {
    if (!searchQuery.trim()) {
      setDebouncedSearchQuery("");
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const effectiveCategory = useMemo(() => {
    if (isCategoryGridEnabled) return categoryParam;
    if (SHOW_ALL_AND_FILTERS) return categoryParam;
    if (categoryParam) return categoryParam;
    if (categories.length === 0) return "";
    const match = categories.find(
      (c) => c.slug === DEFAULT_START_CATEGORY || c._id === DEFAULT_START_CATEGORY
    );
    return (match || categories[0])?.slug || "";
  }, [isCategoryGridEnabled, categoryParam, categories]);

  const effectiveTag = SHOW_ALL_AND_FILTERS ? tagParam : "";

  // Query params for current fetch
  const queryParams = useMemo(() => {
    const p = { page, limit: 24 };
    if (badgeParam) {
      p.badge = badgeParam.toLowerCase();
    } else {
      if (effectiveCategory) p.category = effectiveCategory;
      if (effectiveTag && effectiveTag !== "all") p.tag = effectiveTag;
    }
    return p;
  }, [effectiveCategory, effectiveTag, badgeParam, page]);

  // placeholderData: keepPreviousData keeps old category items visible while the new
  // fetch is in-flight, preventing the blank/empty flash on mobile filter taps.
  const { data: menuData, isLoading: itemsLoading, isFetching } = useMenu(queryParams, {
    placeholderData: keepPreviousData,
    enabled: !isDeliveryAppsOnly && !showCategoriesGrid && !isSearching,
  });

  // Full menu cached query for client-side search (enabled only when search box has text)
  const {
    data: allSearchItems = [],
    isLoading: searchItemsLoading,
    isFetching: searchItemsFetching,
  } = useAllMenuForSearch({
    enabled: !isDeliveryAppsOnly && isSearching,
  });

  // Manage accumulated items for "Load More" pagination
  const currentKey = `${effectiveCategory}__${effectiveTag}__${badgeParam}`;

  // Reset pagination and accumulated state cleanly when current filter key changes
  useEffect(() => {
    if (currentKey !== lastQueryKey) {
      setLastQueryKey(currentKey);
      setPage(1);
      setAccumulatedItems([]);
      setIsTransitioning(true);
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = setTimeout(() => setIsTransitioning(false), 5000);
    }
  }, [currentKey, lastQueryKey]);

  // Auto-scroll category bar to keep the active tab visible (LTR & RTL)
  useEffect(() => {
    const bar = categoryBarRef.current;
    if (!bar || !effectiveCategory) return;
    const activeTab = bar.querySelector(".category-bar__tab--active");
    if (activeTab) {
      activeTab.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [effectiveCategory, categories.length]);
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    const menuStickyEl = menuStickyRef.current;
    const listEl = listContainerRef.current;
    if (!menuStickyEl || !listEl) return;

    const stickyBottom = menuStickyEl.getBoundingClientRect().bottom;
    const listTop = listEl.getBoundingClientRect().top;

    if (listTop < stickyBottom) {
      const html = document.documentElement;
      const prevBehavior = html.style.scrollBehavior;
      html.style.scrollBehavior = "auto";
      window.scrollTo({
        top: window.scrollY + listTop - stickyBottom,
        behavior: "auto",
      });
      html.style.scrollBehavior = prevBehavior;
    }
  }, [categoryParam]);

  // Track fetch completion: clear transitioning state when fetch has genuinely resolved
  const isFetchingRef = useRef(isFetching);
  useEffect(() => {
    if (isFetching) {
      isFetchingRef.current = true;
    } else if (isFetchingRef.current && !isFetching) {
      // Transition from fetching -> finished
      isFetchingRef.current = false;
      setIsTransitioning(false);
      clearTimeout(transitionTimerRef.current);
    } else if (!isFetching && isTransitioning) {
      // Served instantly from TanStack Query cache without network wait
      const timer = setTimeout(() => setIsTransitioning(false), 80);
      return () => clearTimeout(timer);
    }
  }, [isFetching, isTransitioning]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => clearTimeout(transitionTimerRef.current);
  }, []);

  // Touch event tracking for mobile category bar & quick tag pills
  const touchStartPos = useRef({ x: 0, y: 0, time: 0 });
  const lastTouchHandledTime = useRef(0);

  const handleTouchStart = (e) => {
    if (e.touches && e.touches[0]) {
      touchStartPos.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        time: Date.now(),
      };
    }
  };

  const handleTouchEnd = (e, callback) => {
    if (!e.changedTouches || !e.changedTouches[0]) return;
    const touch = e.changedTouches[0];
    const dx = Math.abs(touch.clientX - touchStartPos.current.x);
    const dy = Math.abs(touch.clientY - touchStartPos.current.y);
    const dt = Date.now() - touchStartPos.current.time;
    // Under 12px displacement & under 600ms = deliberate tap, not horizontal scroll
    if (dx < 12 && dy < 12 && dt < 600) {
      lastTouchHandledTime.current = Date.now();
      callback();
    }
  };

  const handleOptimizedClick = (callback) => {
    // If onTouchEnd already handled this tap within 450ms, suppress synthetic duplicate click
    if (Date.now() - lastTouchHandledTime.current < 450) {
      return;
    }
    callback();
  };

  const items = useMemo(() => {
    const newItems = menuData?.items || [];
    if (page === 1) {
      return newItems;
    }
    const existingIds = new Set(accumulatedItems.map((i) => i._id));
    const merged = [...accumulatedItems];
    for (const it of newItems) {
      if (!existingIds.has(it._id)) {
        merged.push(it);
      }
    }
    return merged;
  }, [menuData, page, accumulatedItems]);

  function handleSelectCategory(catSlug) {
    setPage(1);
    setAccumulatedItems([]);
    setSearchQuery(""); // Clear search so new category items display immediately
    setIsTransitioning(true);
    clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => setIsTransitioning(false), 5000);
    const next = new URLSearchParams(searchParams);
    if (!catSlug) {
      next.delete("category");
    } else {
      next.set("category", catSlug);
    }
    next.delete("tag"); // Reset tag filter when switching category
    next.delete("badge"); // Clear badge filter when switching category
    setSearchParams(next);
  }

  function handleSelectTag(tagId) {
    setPage(1);
    setAccumulatedItems([]);
    setSearchQuery(""); // Clear search when switching tag
    setIsTransitioning(true);
    clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => setIsTransitioning(false), 5000);
    const next = new URLSearchParams(searchParams);
    if (!tagId || tagId === "all") {
      next.delete("tag");
    } else {
      next.set("tag", tagId);
    }
    next.delete("badge"); // Clear badge filter when switching tag
    setSearchParams(next);
  }

  function handleSelectBadge(badgeId) {
    setPage(1);
    setAccumulatedItems([]);
    setSearchQuery("");
    setIsTransitioning(true);
    clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => setIsTransitioning(false), 5000);
    const next = new URLSearchParams(searchParams);
    next.set("badge", badgeId);
    next.delete("category");
    next.delete("tag");
    setSearchParams(next);
  }

  function handleClearBadge() {
    setPage(1);
    setAccumulatedItems([]);
    setIsTransitioning(true);
    clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => setIsTransitioning(false), 5000);
    const next = new URLSearchParams(searchParams);
    next.delete("badge");
    setSearchParams(next);
  }

  function handleLoadMore() {
    setAccumulatedItems(items);
    setPage((prev) => prev + 1);
  }

  // Filter items by client-side search query (uses cached full menu when searching)
  const activeSearchQuery = (debouncedSearchQuery || searchQuery).trim();
  const filteredItems = useMemo(() => {
    if (!isSearching) return items;
    return filterAndSortMenuItems({
      items: allSearchItems,
      query: activeSearchQuery,
      categories,
      lang,
      categorySlug: categoryParam,
      badgeKey: badgeParam,
    });
  }, [isSearching, items, allSearchItems, activeSearchQuery, categories, lang, categoryParam, badgeParam]);

  const activeItemsLoading = isSearching ? searchItemsLoading : itemsLoading;
  const activeIsFetching = isSearching ? searchItemsFetching : isFetching;

  const pagination = menuData?.pagination || {};
  const hasMore = pagination.page < pagination.totalPages;

  // Temporarily disabled — uncomment when hero video settings are re-enabled
  // const validVideo = settings?.heroVideoUrl || '';
  // const showVideoSection = Boolean(validVideo);
  const showVideoSection = false;

  // If no mode is active, render the Dine In / Delivery chooser instead of items
  if (!mode) {
    return <ModeChooser />;
  }

  return (
    <div className="menu-page">
      {/* ── Mode Bar Header Area (Fixed/Unanimating) ── */}
      {!showSwitchAtBottom && (
        <section className="site-section site-section--compact" style={{ paddingBottom: 0 }}>
          <div className="site-container">
            <ModeIndicatorBar />
            {!isDeliveryAppsOnly && mode === "delivery" && <MobileDeliveryBanner />}
          </div>
        </section>
      )}

      {/* ── Animated Mode Content Area ── */}
      <ModeTransitionView>
        {isDeliveryAppsOnly ? (
          <section className="site-section delivery-apps-only" aria-label={t("mode.orderOnline")}>
            <div className="site-container delivery-apps-only__inner">
              <span className="eyebrow delivery-apps-only__label">{t("mode.orderOnline")}</span>
              <DeliveryPlatformCards />
            </div>
          </section>
        ) : (
          <>
            {SHOW_CATEGORY_VIDEO && showCategoriesGrid && (
              <div className="site-container">
                <CategoryHeroVideo />
              </div>
            )}
            <section
              className={`site-section site-section--compact${
                showCategoriesGrid && SHOW_CATEGORY_VIDEO ? " menu-section--after-video" : ""
              }`}
              style={
                showCategoriesGrid && SHOW_CATEGORY_VIDEO
                  ? { paddingBottom: 0 }
                  : { paddingTop: 0, paddingBottom: 0 }
              }
            >
          <div className="site-container">
            <div className="site-section__header menu-header-wrap" style={{ marginBottom: 20 }}>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: LUXURY_EASE }}
            >
              {SHOW_MENU_EYEBROW && <span className="eyebrow">{t("menu.eyebrow")}</span>}
              <h1 className="heading-lg">{t("menu.heading")}</h1>
            </motion.div>

            {/* Search Input (Grid only, list toggle removed) */}
            <motion.div
              className="menu-toolbar"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.1, ease: LUXURY_EASE }}
            >
              <input
                type="search"
                className="form-input menu-search-input"
                placeholder={t("menu.searchPlaceholder")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label={t("menu.searchAria")}
              />
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Video Section (directly under THE MENU. heading) ──────── */}
      {showVideoSection && (
        <PageMotionReel
          tag={t("menu.reelTag")}
          title={t("menu.reelTitle")}
          subtitle={t("menu.reelSubtitle")}
        />
      )}

      {/* ── Category Filter Strip & Quick Tags OR Badge Filter Banner ── */}
      {!isCategoryGridEnabled && (activeBadge ? (
        <motion.div
          className="menu-badge-banner"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: LUXURY_EASE }}
        >
          <div className="site-container menu-badge-banner__inner">
            <div className="menu-badge-banner__left">
              <span className="menu-badge-banner__label">{t("menu.filteredByBadge")}</span>
              <div className="menu-badge-banner__chip">
                <img
                  src={activeBadge.icon}
                  alt=""
                  className="menu-badge-banner__icon"
                  width="26"
                  height="26"
                />
                <span className="menu-badge-banner__title">{activeBadge.label}</span>
              </div>
            </div>
            <button
              type="button"
              className="btn btn--outline btn--sm menu-badge-banner__clear"
              onClick={handleClearBadge}
            >
              {t("menu.showFullMenu")}
            </button>
          </div>
        </motion.div>
      ) : (
        <div className="menu-sticky" ref={menuStickyRef}>
          {/* ── Category Filter Strip ─────────────────────────────────────── */}
          <div
            ref={categoryBarRef}
            className="category-bar"
            role="tablist"
            aria-label={t("menu.categoriesAria")}
          >
            {SHOW_ALL_AND_FILTERS && (
              <button
                type="button"
                role="tab"
                aria-selected={!effectiveCategory}
                className={`category-bar__tab${!effectiveCategory ? " category-bar__tab--active" : ""}`}
                onTouchStart={handleTouchStart}
                onTouchEnd={(e) => handleTouchEnd(e, () => handleSelectCategory(""))}
                onClick={() => handleOptimizedClick(() => handleSelectCategory(""))}
              >
                {t("menu.allCategories")}
              </button>
            )}
            {categories.map((cat) => (
              <button
                key={cat._id || cat.slug}
                type="button"
                role="tab"
                aria-selected={effectiveCategory === cat.slug}
                className={`category-bar__tab${effectiveCategory === cat.slug ? " category-bar__tab--active" : ""}`}
                onTouchStart={handleTouchStart}
                onTouchEnd={(e) => handleTouchEnd(e, () => handleSelectCategory(cat.slug))}
                onClick={() => handleOptimizedClick(() => handleSelectCategory(cat.slug))}
              >
                {localized(cat, "name", lang)}
              </button>
            ))}
          </div>

          {/* ── Quick Tags Strip ────────────────────────────────────────── */}
          {SHOW_ALL_AND_FILTERS && (
            <div className="quick-tags-bar">
              <div className="site-container quick-tags-bar__inner">
                {QUICK_TAGS.filter((tag) => {
                  if (!FEATURES.healthyPage && tag.id === "healthy") return false;
                  if (!FEATURES.kidsPage && tag.id === "kids") return false;
                  return true;
                }).map((tag) => {
                  const isSelected = (!tagParam && tag.id === "all") || tagParam === tag.id;
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onTouchStart={handleTouchStart}
                      onTouchEnd={(e) => handleTouchEnd(e, () => handleSelectTag(tag.id))}
                      onClick={() => handleOptimizedClick(() => handleSelectTag(tag.id))}
                      className={`quick-tags-bar__pill${isSelected ? " quick-tags-bar__pill--active" : ""}`}
                    >
                      {t(tag.labelKey)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ))}

      {/* ── Categories Grid OR Menu Grid Listing ──────────────────────── */}
      {showCategoriesGrid ? (
        <section className="site-section site-section--menu-list menu-category-grid-section" ref={listContainerRef}>
          <div className="site-container">
            {_catsLoading ? (
              <div className="menu-category-grid">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="menu-category-card menu-category-card--skeleton skeleton" />
                ))}
              </div>
            ) : (
              <div className="menu-category-grid">
                {categories.map((cat, idx) => {
                  const catName = localized(cat, "name", lang);
                  return (
                    <Link
                      key={cat._id || cat.slug}
                      to={`/menu/dine-in?category=${encodeURIComponent(cat.slug)}`}
                      className="menu-category-card"
                      onClick={() => window.scrollTo({ top: 0, behavior: "auto" })}
                    >
                      <div className="menu-category-card__media">
                        {cat.image ? (
                          <img
                            src={cat.image}
                            alt={catName}
                            className="menu-category-card__img"
                            loading={idx < 4 ? "eager" : "lazy"}
                            decoding="async"
                          />
                        ) : (
                          <div className="menu-category-card__placeholder" aria-hidden="true">
                            {settings?.logo ? (
                              <img src={settings.logo} alt="" className="menu-category-card__placeholder-logo" />
                            ) : (
                              <span className="menu-category-card__placeholder-text">MEAT CORNER</span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="menu-category-card__body">
                        <span className="menu-category-card__title">{catName}</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
            {showSwitchAtBottom && (
              <div className="menu-landing-switch-bottom">
                <ModeIndicatorBar />
              </div>
            )}
          </div>
        </section>
      ) : (
      <section className="site-section site-section--menu-list" ref={listContainerRef}>
        <div className="site-container">
          {isCategoryGridEnabled && (categoryParam || activeBadge) && (
            <div className="menu-category-topbar">
              <Link
                to="/menu/dine-in"
                className="btn btn--outline btn--sm menu-back-btn"
                onClick={() => setSearchQuery("")}
              >
                <span aria-hidden="true">{lang === "ar" ? "→" : "←"}</span>
                <span>{t("menu.backToCategories")}</span>
              </Link>
              {!isSearching && (
                <h2 className="heading-md menu-category-heading">
                  {activeBadge
                    ? activeBadge.label
                    : localized(
                        categories.find((c) => c.slug === categoryParam || c._id === categoryParam) || {},
                        "name",
                        lang
                      )}
                </h2>
              )}
            </div>
          )}
          {/* Show skeleton during initial load, active filter transition, or fetch */}
          {(activeItemsLoading && page === 1) || (!isSearching && isTransitioning) || (activeIsFetching && page === 1 && filteredItems.length === 0) ? (
            <div className="menu-section-grid">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="food-card skeleton" style={{ minHeight: 280 }} />
              ))}
            </div>
          ) : filteredItems.length === 0 && !activeIsFetching && !activeItemsLoading && (isSearching || !isTransitioning) ? (
            // Only show "No Dishes Found" when we are definitively done fetching and idle
            <div className="menu-empty-state">
              <h2 className="heading-md" style={{ marginBottom: 12 }}>
                {activeBadge ? t("menu.noBadgeDishesFound", { badge: activeBadge.label }) : t("menu.emptyTitle")}
              </h2>
              <p className="body-text" style={{ margin: "0 auto 24px" }}>
                {activeBadge
                  ? t("menu.noBadgeDishesDesc", { badge: activeBadge.label })
                  : t("menu.emptyDesc")}
              </p>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => {
                  setSearchQuery("");
                  if (activeBadge) {
                    handleClearBadge();
                  } else {
                    setSearchParams({});
                  }
                }}
              >
                {activeBadge ? t("menu.showFullMenuBtn") : t("menu.resetFilters")}
              </button>
            </div>
          ) : filteredItems.length === 0 && (activeIsFetching || (!isSearching && isTransitioning)) ? (
            // Still fetching — show skeleton rather than empty state
            <div className="menu-section-grid">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="food-card skeleton" style={{ minHeight: 280 }} />
              ))}
            </div>
          ) : (
            <StaggerContainer
              key={`${isSearching ? "search" : categoryParam}__${tagParam}__${badgeParam}__${page}`}
              className={`menu-section-grid${categoryParam && !isSearching && !badgeParam ? " menu-section-grid--single-category" : ""}`}
              staggerDelay={0.04}
              animate="visible"
            >
              {filteredItems.map((item, idx) => {
                const cat = categories.find((c) => c._id === (item.category?._id || item.category));
                const catLocalizedName = cat ? localized(cat, "name", lang) : "";
                return (
                  <StaggerItem key={item._id} className="food-card-motion-wrap">
                    <FoodCard
                      item={item}
                      index={idx + 1}
                      categoryName={catLocalizedName}
                      onBadgeClick={handleSelectBadge}
                      onSelect={(it) => {
                        setSelectedItem(it);
                        setSelectedCatName(catLocalizedName);
                      }}
                    />
                  </StaggerItem>
                );
              })}
            </StaggerContainer>
          )}

          {/* Load More Button */}
          {hasMore && !searchQuery.trim() && (
            <div style={{ textAlign: "center", marginTop: 40 }}>
              <button
                type="button"
                className="btn btn--outline"
                onClick={handleLoadMore}
                disabled={isFetching}
              >
                {isFetching ? t("menu.loading") : t("menu.loadMore")}
              </button>
            </div>
          )}

          {/* Repeat mobile delivery banner before footer */}
          {mode === "delivery" && (
            <div style={{ marginTop: 40 }}>
              <MobileDeliveryBanner />
            </div>
          )}
        </div>
      </section>
      )}
          </>
        )}
      </ModeTransitionView>

      {/* Item Detail Modal */}
      {!isDeliveryAppsOnly && selectedItem && (
        <ItemModal
          item={selectedItem}
          categoryName={selectedCatName}
          onBadgeClick={(bId) => {
            setSelectedItem(null);
            handleSelectBadge(bId);
          }}
          onClose={() => setSelectedItem(null)}
        />
      )}
    </div>
  );
}
