"use client";

import { cartPriceLabels, normalizeCartQuantity, priceObservationDate, summarizeCart, type CartProduct } from "@/domain/cart";
import { formatKrw } from "@/domain/settlement";
import { ProductImage } from "./ProductImage";
import styles from "./page.module.css";

export function CartPage({ blocked = false, account = false, products, lines, onQuantityChange, onRemove, onClear, onBrowse }: { blocked?: boolean; account?: boolean; products: CartProduct[]; lines: Record<string, number>; onQuantityChange: (id: string, quantity: number) => void; onRemove: (id: string) => void; onClear: () => void; onBrowse: () => void }) {
  const { items, quantities, totalQuantity } = summarizeCart(products, lines);
  return <section className={styles.browser}>
    <div className={styles.browserHead}>
      <div>
        <p className={styles.kicker}>YOUR PICKS</p>
        <h1>장바구니</h1>
        <p>{account ? "상품과 수량은 SOMA 계정에 저장됩니다." : "상품별 가격과 판매처, 관측일을 확인하세요."}</p>
      </div>
      {items.length > 0 && <button type="button" disabled={blocked} className={styles.clearCartButton} onClick={() => { if (window.confirm("장바구니의 모든 상품을 삭제할까요?")) onClear(); }}>전체 비우기</button>}
    </div>
    {items.length === 0
      ? <div className={styles.noResult}>
        <strong>장바구니가 비어 있습니다.</strong>
        <p>상품 목록에서 비교할 물건을 담아보세요.</p>
        <button type="button" onClick={onBrowse}>상품 담으러 가기 →</button>
      </div>
      : <div className={styles.cartRows}>
        {items.map((product) => {
          const priceLabel = cartPriceLabels[product.priceSource];
          const quantity = quantities[product.id];
          const observedDate = priceObservationDate(product.priceObservedAt);
          return <article key={product.id}>
            <div className={styles.productVisual}><ProductImage productName={product.productName} sourceProductCode={product.sourceProductCode} category={product.category} imageUrl={product.imageUrl} /></div>
            <div className={styles.cartItemDetails}>
              <h2>{product.productName}</h2>
              <p>{product.storeLabel} · {formatKrw(product.priceKrw)} · {priceLabel} {observedDate ? <time dateTime={observedDate}>({observedDate}{product.priceSource === "official-channel" ? " 관측" : ""})</time> : "관측일 미확인"}</p>
              <button type="button" disabled={blocked} className={styles.removeButton} onClick={() => onRemove(product.id)} aria-label={`${product.productName} 장바구니에서 삭제`}>삭제</button>
            </div>
            <div className={styles.quantity}>
              <button type="button" disabled={blocked} onClick={() => onQuantityChange(product.id, quantity - 1)} aria-label={`${product.productName} 수량 줄이기`}>−</button>
              <label><span className={styles.srOnly}>{product.productName} 수량</span>
                {account ? <input key={quantity} type="number" min="1" step="1" disabled={blocked} defaultValue={quantity}
                  onBlur={event => {
                    const next = Number(event.target.value);
                    if (Number.isSafeInteger(next) && next > 0) onQuantityChange(product.id, next);
                    event.target.value = String(quantity);
                  }}
                  onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
                  : <input type="number" min="1" step="1" value={quantity}
                      onFocus={event => event.currentTarget.select()}
                      onChange={event => {
                        const next = normalizeCartQuantity(event.currentTarget.valueAsNumber);
                        if (next !== null && Number.isSafeInteger(next)) onQuantityChange(product.id, next);
                      }} />}
              </label>
              <button type="button" disabled={blocked} onClick={() => onQuantityChange(product.id, quantity + 1)} aria-label={`${product.productName} 수량 늘리기`}>+</button>
            </div>
            <strong className={styles.cartLineTotal}>{formatKrw(product.priceKrw * quantity)}</strong>
          </article>;
        })}
      </div>}
    {items.length > 0 && <aside className={styles.cartSummary} aria-label="장바구니 요약">
      <span>{items.length}개 상품 · 총 {totalQuantity}개</span>
      <small>영수증 관측가, 공개 가격 관측 또는 공식 사이트 표시가를 기준으로 하며 현재 판매가는 달라질 수 있습니다.</small>
    </aside>}
  </section>;
}
