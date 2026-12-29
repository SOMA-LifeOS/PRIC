"use client";

import dynamic from "next/dynamic";
import { Icon } from "@/components/Icon";
import { ObservationHome } from "@/features/observation-instrument/ObservationHome";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { operationsWorkspace } from "@/lib/supabase/client";
import { profile, serverProfile, subscribe, verifySession } from "@/features/soma/native";
import type { Profile } from "@/features/soma/model";
import { AccountDialog, type AccountNotice } from "@/features/soma/AccountDialog";
import { buildAppNavigationUrl, readAppNavigationUrl, type AppPage } from "@/domain/app-navigation";
import { cartProductFromGroup, cartProductFromOfficialListing, summarizeCart, type CartProduct } from "@/domain/cart";
import { groupProductObservations, martTagFor, type MartType, type ProductCategory, type ProductGroup, type ProductObservationListing, type ProductSort } from "@/domain/product-browser";
import type { OfficialProductCandidate } from "@/domain/official-product";
import { findOfficialListingCandidate } from "@/domain/official-listing-candidate";
import { findPxProductNameReview } from "@/domain/px-product-name-review";
import { useAdminAccess } from "@/hooks/use-admin-access";
import { PublicReceiptRepository } from "@/repositories/public-receipt.repository";
import { useAuthenticatedProductObservations } from "@/features/product-browser/use-authenticated-product-observations";
import { usePublicPriceObservations } from "@/features/product-browser/use-public-price-observations";
import { PublicOfficialChannelCatalogRepository } from "@/repositories/public-official-channel-catalog.repository";
import { PxProductNameReviewRepository } from "@/repositories/px-product-name-review.repository";
import { useShopping } from "@/features/soma/use-shopping";
import { AccountShopping, FavoriteList, ShoppingContext, ShoppingStatus } from "@/features/soma/ShoppingControls";
import { AuthPanel } from "./AuthPanel";
import { IdentityConnectionsPanel } from "./IdentityConnectionsPanel";
import { CartNoticeModal, CartQuantityModal } from "./CartModals";
import { CartPage } from "./CartPage";
import { PriceTrendModal } from "./PriceTrendModal";
import { ProductBrowser } from "./ProductBrowser";
import { MarketBrowser } from "./MarketBrowser";
import { OrderCapturePage } from "./OrderCapturePage";
import { InformationInboxPage } from "./InformationInboxPage";
import { CarePlaces } from "@/features/care-places/CarePlaces";
import { RestaurantBrowser } from "./RestaurantBrowser";
import { BrandHall } from "./BrandHall";
import styles from "./page.module.css";

const AdminPage = dynamic(() => import("./AdminPage").then((module) => module.AdminPage), {
  loading: () => <p role="status">관리자 화면을 불러오는 중입니다.</p>,
});

const publicReceiptData = new PublicReceiptRepository().loadAll();
const publicProductGroups = groupProductObservations(publicReceiptData.observations);
const publicOfficialCatalog = new PublicOfficialChannelCatalogRepository().loadPxCatalog();
const pxProductNameReviews = new PxProductNameReviewRepository().load(publicOfficialCatalog);
const publicReceiptById = new Map(publicReceiptData.receipts.map((receipt) => [receipt.id, receipt]));

function receiptRevisionFor(observation: ProductObservationListing) {
  const receipt = publicReceiptById.get(observation.item.receiptId);
  return [
    "receipt-v1",
    receipt?.publicReceiptFileName ?? observation.item.receiptId,
    observation.item.id,
    observation.observedAt,
    observation.item.productName,
    observation.item.sourceProductCode,
    observation.item.unitPriceKrw,
    observation.item.quantityValue,
    observation.item.totalPriceKrw,
  ].join(":");
}

function receiptObservationCandidate(
  observation: ProductObservationListing,
): OfficialProductCandidate {
  const candidate: OfficialProductCandidate = {
    sourceProductCode: observation.item.sourceProductCode,
    productName: observation.item.productName,
    storeLabel: observation.storeLabel,
    martTag: martTagFor(observation),
    catalogNamespace: observation.catalogNamespace,
    receiptId: observation.item.receiptId,
    receiptItemId: observation.item.id,
    receiptRevision: receiptRevisionFor(observation),
    receiptObservedAt: observation.observedAt,
    receiptUnitPriceKrw: observation.item.unitPriceKrw,
    receiptQuantity: observation.item.quantityValue,
    receiptTotalPriceKrw: observation.item.totalPriceKrw,
    receiptConfidence: observation.item.confidence,
  };
  const reviewedName = findPxProductNameReview(candidate, pxProductNameReviews);
  return reviewedName ? {
    ...candidate,
    reviewedProductName: reviewedName.reviewedDisplayName,
    reviewedProductNameSourceRefs: reviewedName.sourceRefs,
  } : candidate;
}

export default function Home() {
  const member = useSyncExternalStore(subscribe, profile, serverProfile);
  const [notice, setNotice] = useState<AccountNotice | null>(null);
  useEffect(() => {
    if (!member) return;
    setNotice(null);
    const verify = () => {
      if (document.visibilityState === "visible") {
        void verifySession().catch(() => {
          if (!profile()) setNotice({ role: "alert", text: "로그인이 만료됐습니다. 다시 로그인하세요." });
        });
      }
    };
    document.addEventListener("visibilitychange", verify);
    return () => document.removeEventListener("visibilitychange", verify);
  }, [member]);

  // Remove transient selections and private views before switching accounts.
  return <Workspace key={member?.nonce ?? "guest"} member={member} notice={notice} notify={setNotice} />;
}

function Workspace({ member, notice, notify }: {
  member: Profile | null;
  notice: AccountNotice | null;
  notify: (notice: AccountNotice | null) => void;
}) {
  const [page, setPage] = useState<AppPage>("home");
  const [selectedMarket, setSelectedMarket] = useState<string | null>(null);
  const [selectedRestaurant, setSelectedRestaurant] = useState<string | null>(null);
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [selectedStoreProductId, setSelectedStoreProductId] = useState<string | null>(null);
  const [selectedRestaurantMenuId, setSelectedRestaurantMenuId] = useState<string | null>(null);
  const [selectedBrandId, setSelectedBrandId] = useState<string | null>(null);
  const [selectedCatalogProductId, setSelectedCatalogProductId] = useState<string | null>(null);
  const [category, setCategory] = useState<ProductCategory>("전체");
  const [query, setQuery] = useState("");
  const [martType, setMartType] = useState<MartType>("all");
  const [selectedStore, setSelectedStore] = useState("all");
  const [sort, setSort] = useState<ProductSort>("cheap");
  const [authOpen, setAuthOpen] = useState(false);
  const [authRevision, setAuthRevision] = useState(0);
  const [trendGroup, setTrendGroup] = useState<ProductGroup | null>(null);
  const [cartProductToAdd, setCartProductToAdd] = useState<CartProduct | null>(null);
  const [cartQuantity, setCartQuantity] = useState("1");
  const [cartQuantityError, setCartQuantityError] = useState("");
  const [cartNotice, setCartNotice] = useState<{ productName: string; quantity: number } | null>(null);
  const { isAdmin, loading: adminLoading } = useAdminAccess(authRevision);
  const handleAuthChange = useCallback(() => setAuthRevision((revision) => revision + 1), []);
  const navigate = useCallback((
    nextPage: AppPage,
    options: {
      selectedMarket?: string | null;
      selectedRestaurant?: string | null;
      selectedStoreId?: string | null;
      selectedStoreProductId?: string | null;
      selectedRestaurantMenuId?: string | null;
      selectedBrandId?: string | null;
      selectedCatalogProductId?: string | null;
      replace?: boolean;
    } = {},
  ) => {
    const nextMarket = nextPage === "markets" ? options.selectedMarket ?? null : null;
    const nextRestaurant = nextPage === "restaurants"
      ? options.selectedRestaurant ?? null
      : null;
    const nextStoreId = nextPage === "markets" ? options.selectedStoreId ?? null : null;
    const nextStoreProductId = nextPage === "products" ? options.selectedStoreProductId ?? null : null;
    const nextRestaurantMenuId = nextPage === "restaurants" ? options.selectedRestaurantMenuId ?? null : null;
    const nextCatalogProductId = nextPage === "products" ? options.selectedCatalogProductId ?? null : null;
    const nextBrandId = nextPage === "brands" ? options.selectedBrandId ?? null : null;
    setSelectedBrandId(nextBrandId);
    setPage(nextPage);
    setSelectedMarket(nextMarket);
    setSelectedRestaurant(nextRestaurant);
    setSelectedStoreId(nextStoreId);
    setSelectedStoreProductId(nextStoreProductId);
    setSelectedRestaurantMenuId(nextRestaurantMenuId);
    setSelectedCatalogProductId(nextCatalogProductId);
    if (typeof window === "undefined") return;

    const nextUrl = buildAppNavigationUrl(window.location.href, {
      page: nextPage,
      selectedMarket: nextMarket,
      selectedRestaurant: nextRestaurant,
      selectedStoreId: nextStoreId,
      selectedStoreProductId: nextStoreProductId,
      selectedRestaurantMenuId: nextRestaurantMenuId,
      selectedBrandId: nextBrandId,
      selectedCatalogProductId: nextCatalogProductId,
    });
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl === currentUrl) return;

    window.history[options.replace ? "replaceState" : "pushState"](
      { priceTracePage: nextPage },
      "",
      nextUrl,
    );
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const receipts = publicReceiptData.receipts;
  const { observations: authenticatedObservations, error: purchasedProductError } = useAuthenticatedProductObservations(authRevision, page);
  const { observations: publicPriceObservations, error: publicPriceError } = usePublicPriceObservations(page);
  const observationListings = useMemo(() => {
    const ownItems = new Set(authenticatedObservations.map((row) => `${row.item.receiptId}:${row.item.id}`));
    return [...publicReceiptData.observations.filter((row) => !ownItems.has(`${row.item.receiptId}:${row.item.id}`)), ...authenticatedObservations, ...publicPriceObservations];
  }, [authenticatedObservations, publicPriceObservations]);
  const productGroups = useMemo(() => groupProductObservations(observationListings), [observationListings]);
  // Candidate discovery belongs to the authorized admin page, never public renders.
  const adminPageActive = operationsWorkspace && page === "admin" && isAdmin;
  const approvalCandidates = useMemo(
    () => adminPageActive ? observationListings.filter(row => row.catalogNamespace !== "public-price").map(receiptObservationCandidate) : [],
    [adminPageActive, observationListings],
  );
  const cartProducts = useMemo(() => [
    ...productGroups.map(cartProductFromGroup),
    ...publicOfficialCatalog.listings.map(cartProductFromOfficialListing),
  ], [productGroups]);

  const shopping = useShopping(member, cartProducts);
  const { lines, catalog } = shopping;
  useEffect(() => {
    const syncFromUrl = (closeTransientUi: boolean) => {
      const navigation = readAppNavigationUrl(window.location.href);
      setSelectedBrandId(navigation.selectedBrandId);
      setPage(navigation.page);
      setSelectedMarket(navigation.selectedMarket);
      setSelectedRestaurant(navigation.selectedRestaurant);
      setSelectedStoreId(navigation.selectedStoreId);
      setSelectedStoreProductId(navigation.selectedStoreProductId);
      setSelectedRestaurantMenuId(navigation.selectedRestaurantMenuId);
      setSelectedCatalogProductId(navigation.selectedCatalogProductId);
      if (closeTransientUi) {
        setAuthOpen(false);
        setTrendGroup(null);
        setCartProductToAdd(null);
        setCartNotice(null);
      }

      const canonicalUrl = buildAppNavigationUrl(window.location.href, navigation);
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (canonicalUrl !== currentUrl) {
        window.history.replaceState({ priceTracePage: navigation.page }, "", canonicalUrl);
      }
    };
    const handlePopState = () => syncFromUrl(true);
    syncFromUrl(false);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);
  useEffect(() => {
    if (page === "admin" && !adminLoading && !isAdmin) {
      navigate("home", { replace: true });
    }
  }, [adminLoading, isAdmin, navigate, page]);
  const cartSummary = useMemo(() => summarizeCart(catalog, lines), [catalog, lines]);
  const cartGroups = cartSummary.items;
  const cartQuantityTotal = cartSummary.totalQuantity;
  const officialCandidates = useMemo(() => (adminPageActive ? productGroups : []).map((group) => {
    const receiptCandidate = receiptObservationCandidate(group.latest);
    const reviewedName = findPxProductNameReview(receiptCandidate, pxProductNameReviews);
    const reviewedListing = reviewedName
      ? publicOfficialCatalog.listings.find((listing) => (
        listing.sourceProductCodeNamespace
          === reviewedName.officialListing.sourceProductCodeNamespace
        && listing.sourceProductCode
          === reviewedName.officialListing.sourceProductCode
      ))
      : undefined;
    const discovered = group.catalogNamespace === publicOfficialCatalog.channel.id
      ? findOfficialListingCandidate(
        publicOfficialCatalog.listings,
        group.productName,
        group.latest.item.unitPriceKrw,
      )
      : null;
    const officialListing = reviewedListing ?? discovered?.listing;
    return {
      ...receiptCandidate,
      officialDiscoveryMethod: reviewedListing
        ? "reviewed_display_name" as const
        : discovered?.method,
      officialChannelId: officialListing ? publicOfficialCatalog.channel.id : undefined,
      officialSourceProductCodeNamespace: officialListing?.sourceProductCodeNamespace,
      officialSourceProductCode: officialListing?.sourceProductCode,
      officialSnapshotId: officialListing ? publicOfficialCatalog.sourceSnapshot.id : undefined,
      officialSnapshotHash: officialListing ? publicOfficialCatalog.sourceSnapshot.contentHash : undefined,
      officialSourceNameRaw: officialListing?.sourceNameRaw,
      officialVendorNameRaw: officialListing?.vendorNameRaw ?? undefined,
      officialSpecificationTextRaw: officialListing?.specificationTextRaw ?? undefined,
      officialPriceAmountKrw: officialListing?.officialPrice.amountKrw,
      officialPriceSourceText: officialListing?.officialPrice.sourceText,
      officialPriceObservedAt: officialListing?.officialPrice.observedAt,
      officialSourceRefs: officialListing?.sourceRefs,
      officialImageUrl: officialListing?.image?.url,
      officialImageContentHash: officialListing?.image?.contentHash,
      officialImageMediaType: officialListing?.image?.mediaType,
      officialImageByteLength: officialListing?.image?.byteLength,
    };
  }), [adminPageActive, productGroups]);

  function openCartModal(product: CartProduct) {
    setCartProductToAdd(product);
    setCartQuantity("1");
    setCartQuantityError("");
  }

  async function confirmAddToCart() {
    if (!cartProductToAdd) return;
    const quantity = Number(cartQuantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger((lines[cartProductToAdd.id] ?? 0) + quantity)) {
      setCartQuantityError("1개 이상의 정수를 입력하세요.");
      return;
    }
    const error = await shopping.add(cartProductToAdd, quantity);
    if (error) {
      setCartQuantityError(error);
      return;
    }
    setCartNotice({ productName: cartProductToAdd.productName, quantity });
    setCartProductToAdd(null);
  }

  function openProducts(nextCategory: ProductCategory = "전체") {
    setCategory(nextCategory);
    navigate("products");
  }

  return <ShoppingContext.Provider value={operationsWorkspace ? null : { shopping, signedIn: !!member, signIn: () => setAuthOpen(true) }}>
    <div className={styles.shell}>
    <a className={styles.skipLink} href="#main-content">본문으로 건너뛰기</a>
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <button className={styles.logo} onClick={() => navigate("home")} aria-label="가격 추적기 홈"><span className={styles.brandMark} aria-hidden="true"><i /><i /><i /></span>{operationsWorkspace ? "PriceTrace" : "PRIC"}<span className={styles.brandPeriod}>.</span></button>
      <nav className={styles.nav} aria-label="주요 메뉴"><div className={styles.navInner}>
        <button className={page === "home" ? styles.navActive : ""} aria-current={page === "home" ? "page" : undefined} onClick={() => navigate("home")}>홈</button>
        <button className={page === "restaurants" ? styles.navActive : ""} aria-current={page === "restaurants" ? "page" : undefined} onClick={() => navigate("restaurants")}>음식점</button>
        <button className={page === "products" || page === "order-capture" ? styles.navActive : ""} aria-current={page === "products" || page === "order-capture" ? "page" : undefined} onClick={() => navigate("products")}>상품 목록</button>
        <button className={page === "brands" ? styles.navActive : ""} aria-current={page === "brands" ? "page" : undefined} onClick={() => navigate("brands")}>브랜드관</button>
        <button className={page === "cart" ? styles.navActive : ""} aria-current={page === "cart" ? "page" : undefined} onClick={() => navigate("cart")}>장바구니 <span className={styles.navBadge}>{cartQuantityTotal}</span></button>
        <button className={page === "markets" ? styles.navActive : ""} aria-current={page === "markets" ? "page" : undefined} onClick={() => navigate("markets")}>판매처 기록</button>
        <button className={page === "information-inbox" ? styles.navActive : ""} aria-current={page === "information-inbox" ? "page" : undefined} onClick={() => navigate("information-inbox")}>내 정보</button>
        {isAdmin && <button className={page === "admin" ? styles.navActive : ""} aria-current={page === "admin" ? "page" : undefined} onClick={() => navigate("admin")}>관리자</button>}
      </div></nav>
        <div className={`${styles.account} ${page === "brands" || page === "admin" ? styles.brandHallAccount : ""}`}>
          {operationsWorkspace ? <>
            {isAdmin && <button className={styles.adminShortcut} onClick={() => navigate("admin")}>관리자</button>}
            <AuthPanel onChange={handleAuthChange} onOpen={() => setAuthOpen(true)} />
          </> : <button type="button" className={styles.somaLogin} onClick={() => setAuthOpen(true)}
            aria-haspopup="dialog">{member ? "SOMA 계정 관리" : "SOMA 로그인"}</button>}
        </div>
      </div>
    </header>

    <main className={styles.main} id="main-content" tabIndex={-1}>
      {member && <ShoppingStatus shopping={shopping} />}
      {notice && <div className={styles.accountNotice} role={notice.role}>
        <span>{notice.text}</span>
        <button type="button" onClick={() => notify(null)}>닫기</button>
      </div>}
      {page === "products" && purchasedProductError && <p className={styles.error} role="alert">내 구매 상품을 불러오지 못했습니다. 앱을 다시 활성화하면 재시도합니다.</p>}
      {page === "products" && publicPriceError && <p className={styles.error} role="alert">{publicPriceError} 앱을 다시 활성화하면 재시도합니다.</p>}
      {page === "home" && <><CarePlaces compact onOpen={() => navigate("care-places")} onRequireAuth={() => setAuthOpen(true)} authRevision={authRevision} /><ObservationHome groups={publicProductGroups} receiptCount={receipts.length} cart={{ count: cartGroups.length, quantity: cartQuantityTotal }} onProducts={() => openProducts()} onRestaurants={() => navigate("restaurants")} onMarkets={() => navigate("markets")} onCart={() => navigate("cart")} onTrend={setTrendGroup} /></>}
      {page === "care-places" && <CarePlaces onRequireAuth={() => setAuthOpen(true)} authRevision={authRevision} />}
      {page === "restaurants" && <RestaurantBrowser selectedRestaurant={selectedRestaurant} selectedRestaurantMenuId={selectedRestaurantMenuId} onSelectRestaurant={(restaurantId) => navigate("restaurants", { selectedRestaurant: restaurantId, replace: restaurantId === null })} onClearMenuIdentity={() => navigate("restaurants", { replace: true })} />}
      {page === "products" && <ProductBrowser groups={productGroups} query={query} setQuery={setQuery} category={category} setCategory={setCategory} martType={martType} setMartType={setMartType} selectedStore={selectedStore} setSelectedStore={setSelectedStore} sort={sort} setSort={setSort} authRevision={authRevision} selectedStoreProductId={selectedStoreProductId} selectedCatalogProductId={selectedCatalogProductId} onClearIdentity={() => navigate("products", { replace: true })} onAdd={openCartModal} onTrend={setTrendGroup} onOpenStore={(store) => navigate("markets", { selectedMarket: store })} onOpenOrderCapture={() => navigate("order-capture")} onOpenInformationInbox={() => navigate("information-inbox")} />}
      {page === "order-capture" && <OrderCapturePage authRevision={authRevision} onBack={() => navigate("products")} onRequireAuth={() => setAuthOpen(true)} />}
      {page === "information-inbox" && <InformationInboxPage key={authRevision} authRevision={authRevision} nonce={member?.nonce} onRequireAuth={() => setAuthOpen(true)} />}
      {page === "brands" && <BrandHall selectedBrandId={selectedBrandId} onSelect={(id) => navigate("brands", { selectedBrandId: id })} />}
      {page === "markets" && <MarketBrowser receipts={receipts} observations={observationListings} selectedStore={selectedMarket} selectedStoreId={selectedStoreId} onSelectStore={(store) => navigate("markets", { selectedMarket: store, replace: true })} onSelectStoreId={() => navigate("markets", { replace: true })} onOpenTrend={setTrendGroup} />}
      {page === "cart" && !shopping.loading && <>
        <CartPage products={catalog} lines={lines} onQuantityChange={shopping.setQuantity}
          onRemove={id => shopping.setQuantity(id, 0)} onClear={shopping.clear} onBrowse={() => navigate("products")}
          blocked={shopping.blocked} account={!!member} />
        {member && <FavoriteList shopping={shopping} add={openCartModal} />}
      </>}
      {adminPageActive && <AdminPage candidates={officialCandidates} approvalCandidates={approvalCandidates} receipts={receipts} />}
      {operationsWorkspace && ["products", "markets", "restaurants"].includes(page) && <IdentityConnectionsPanel />}
    </main>

    <footer className={styles.footer}><strong>{operationsWorkspace ? "PriceTrace." : "PRIC."}</strong><span>출처가 있는 가격, 근거가 있는 비교.</span><a href="https://www.figma.com/community/file/1166831539721848736" target="_blank" rel="noreferrer">Icons by 480 Design · CC BY 4.0</a></footer>
    {page !== "cart" && <FloatingCartButton quantity={cartQuantityTotal} onOpen={() => navigate("cart")} />}
    <nav className={`${styles.mobileNav} ${styles.brandHallMobileNav}`} aria-label="모바일 주요 메뉴">
      <button className={page === "home" ? styles.mobileNavActive : ""} aria-current={page === "home" ? "page" : undefined} onClick={() => navigate("home")}><Icon name="home" size={22} />홈</button>
      <button className={page === "restaurants" ? styles.mobileNavActive : ""} aria-current={page === "restaurants" ? "page" : undefined} onClick={() => navigate("restaurants")}><Icon name="restaurant" size={22} />음식점</button>
      <button className={page === "products" || page === "order-capture" ? styles.mobileNavActive : ""} aria-current={page === "products" || page === "order-capture" ? "page" : undefined} onClick={() => navigate("products")}><Icon name="product" size={22} />상품 목록</button>
      <button className={page === "brands" ? styles.mobileNavActive : ""} aria-current={page === "brands" ? "page" : undefined} onClick={() => navigate("brands")}><Icon name="product" size={22} />브랜드관</button>
      <button className={page === "cart" ? styles.mobileNavActive : ""} aria-current={page === "cart" ? "page" : undefined} onClick={() => navigate("cart")}><Icon name="cart" size={22} />장바구니<b>{cartQuantityTotal || ""}</b></button>
      <button className={page === "markets" ? styles.mobileNavActive : ""} aria-current={page === "markets" ? "page" : undefined} onClick={() => navigate("markets")}><Icon name="store" size={22} />판매처 기록</button>
    </nav>

    {authOpen && (operationsWorkspace
      ? <AuthPanel onChange={handleAuthChange} modal onClose={() => setAuthOpen(false)} />
      : <AccountDialog member={member} close={() => setAuthOpen(false)} notify={notify}>
          <AccountShopping shopping={shopping} openCart={() => { setAuthOpen(false); navigate("cart"); }} />
        </AccountDialog>)}
    {trendGroup && <PriceTrendModal group={trendGroup} onClose={() => setTrendGroup(null)} onOpenStore={(store) => { setTrendGroup(null); navigate("markets", { selectedMarket: store }); }} />}
    {cartProductToAdd && <CartQuantityModal account={!!member} blocked={shopping.blocked} saving={shopping.busy} product={cartProductToAdd} value={cartQuantity} error={cartQuantityError} onChange={(value) => { setCartQuantity(value); setCartQuantityError(""); }} onClose={() => setCartProductToAdd(null)} onConfirm={confirmAddToCart} />}
    {cartNotice && <CartNoticeModal productName={cartNotice.productName} quantity={cartNotice.quantity} onClose={() => setCartNotice(null)} onGoCart={() => { setCartNotice(null); navigate("cart"); }} />}
  </div></ShoppingContext.Provider>;
}

function FloatingCartButton({ quantity, onOpen }: { quantity: number; onOpen: () => void }) {
  const accessibleLabel = quantity > 0
    ? `장바구니 열기, 담긴 아이템 ${quantity}개`
    : "장바구니 열기, 담긴 아이템 0개";

  return <button type="button" className={styles.floatingCart} onClick={onOpen} aria-label={accessibleLabel}>
    <span className={styles.floatingCartIcon} aria-hidden="true">
      <svg viewBox="0 0 24 24" focusable="false">
        <path d="M3 4h2.2l1.9 9.1a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 1.9-1.4L20.5 7H6.1M9.5 19a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm8 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
      </svg>
      <span className={styles.floatingCartCount}>{quantity}</span>
    </span>
  </button>;
}
