"use client";

import { createContext, useContext } from "react";
import { priceObservationLabel, type CartProduct } from "@/domain/cart";
import { formatKrw } from "@/domain/settlement";
import type { Shopping } from "./use-shopping";
import styles from "./shopping.module.css";

export const ShoppingContext = createContext<{
  shopping: Shopping;
  signedIn: boolean;
  signIn(): void;
} | null>(null);

export function FavoriteButton({ product }: { product: CartProduct }) {
  const session = useContext(ShoppingContext);
  if (!session) return null;
  const { shopping, signedIn, signIn } = session;
  const saved = shopping.favorites.has(product.id);
  return <button type="button" className={styles.favorite} disabled={shopping.blocked} aria-pressed={saved}
    aria-label={product.productName + (saved ? " 관심 상품에서 삭제" : " 관심 상품에 저장")}
    title={signedIn ? "SOMA 관심 상품" : "SOMA 로그인 후 관심 상품 저장"}
    onClick={() => signedIn ? void shopping.toggle(product) : signIn()}>
    <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden fill={saved ? "currentColor" : "none"}
      stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M7 3.75h10a1.5 1.5 0 0 1 1.5 1.5v15l-6.5-4-6.5 4v-15A1.5 1.5 0 0 1 7 3.75Z" />
    </svg>
    <span>{saved ? "저장됨" : "관심"}</span>
  </button>;
}

export function ShoppingStatus({ shopping }: { shopping: Shopping }) {
  if (shopping.loading) return <p role="status" className={styles.notice}>SOMA에 저장된 목록을 불러오는 중…</p>;
  if (!shopping.error) return null;
  return <div role="alert" className={styles.notice}>
    <span>{shopping.error}</span>
    <button type="button" onClick={shopping.reload}>계정 목록 다시 확인</button>
  </div>;
}

export function AccountShopping({ shopping, openCart }: { shopping: Shopping; openCart(): void }) {
  return <section className={styles.account} aria-labelledby="account-shopping">
    <h3 id="account-shopping">PRIC에 저장한 목록</h3>
    <ShoppingStatus shopping={shopping} />
    <button type="button" className={styles.open} onClick={openCart}>관심 상품·장바구니 보기</button>
    {shopping.deviceCart.items.length > 0 && <details>
      <summary>기기 장바구니에서 선택해 복사</summary>
      <p>로그인 전에 담은 상품을 하나씩 확인하세요. 이미 담긴 상품은 건너뜁니다.</p>
      <ul>{shopping.deviceCart.items.map(product => {
        const copied = shopping.lines[product.id] !== undefined;
        return <li key={product.id}>
          <span>{product.productName} · {shopping.deviceCart.quantities[product.id]}개</span>
          <button type="button" disabled={copied || shopping.blocked} onClick={() => shopping.copy(product)}>
            {copied ? "담김" : "계정에 복사"}
          </button>
        </li>;
      })}</ul>
    </details>}
  </section>;
}

export function FavoriteList({ shopping, add }: { shopping: Shopping; add(product: CartProduct): void }) {
  return <section className={styles.list} aria-labelledby="favorite-list">
    <h2 id="favorite-list">관심 상품</h2>
    {!shopping.favorites.size && !shopping.error && <p>상품 목록에서 관심을 누르면 여기에 저장됩니다.</p>}
    <ul>{[...shopping.favorites.values()].map(product => <li key={product.id}>
      <div><strong>{product.productName}</strong>
        <span>{product.storeLabel} · {formatKrw(product.priceKrw)} · {priceObservationLabel(product.priceObservedAt)}</span>
      </div>
      <div><FavoriteButton product={product} />
        <button type="button" disabled={shopping.blocked} onClick={() => add(product)}
          aria-label={product.productName + " 장바구니에 담기"}>담기</button></div>
    </li>)}</ul>
  </section>;
}
