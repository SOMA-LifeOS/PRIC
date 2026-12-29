import type { CartProduct } from "@/domain/cart";
import { formatKrw } from "@/domain/settlement";
import { FavoriteButton } from "@/features/soma/ShoppingControls";
import { offerProduct } from "@/repositories/soma-catalog.repository";
import type { useSomaOffers } from "./use-soma-offers";
import styles from "./px-price-rows.module.css";

export function PxPriceRows({ search, onAdd }: {
  search: ReturnType<typeof useSomaOffers>;
  onAdd(product: CartProduct): void;
}) {
  if (search.loading) return <p className={styles.notice} role="status">PX 공식 표시가 확인 중…</p>;
  if (search.failed) return <div className={styles.notice} role="status">
    PX 공식 표시가를 새로 확인하지 못했습니다. 기기에 저장된 목록을 볼 수 있습니다.
    <button type="button" onClick={search.retry}>다시 조회</button>
  </div>;
  if (!search.offers.length) return null;
  return <section className={styles.panel} aria-labelledby="px-direct-heading">
    <h2 id="px-direct-heading">{search.offers[0].sourceLabel}</h2>
    <p>관측일 기준 공식 표시가입니다. 판매 여부와 재고는 지점마다 다릅니다.</p>
    <ul>{search.offers.map(offer => {
      const product = offerProduct(offer);
      const date = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" }).format(new Date(offer.observedAt));
      return <li key={offer.sourceProductId}>
        <div className={styles.product}>
          <strong>{offer.name}</strong>
          <span>{[offer.brand, offer.packageLabel].filter(Boolean).join(" · ")}</span>
        </div>
        <div className={styles.price}>
          <strong>{product ? formatKrw(product.priceKrw) : "표시가 미확인"}</strong>
          <time dateTime={offer.observedAt}>{date} 관측</time>
        </div>
        {product && <div className={styles.actions}>
          <FavoriteButton product={product} />
          <button type="button" aria-label={offer.name + " 장바구니에 담기"} onClick={() => onAdd(product)}>담기</button>
        </div>}
      </li>;
    })}</ul>
  </section>;
}
