"use client";

import { useEffect, useState } from "react";
import type { PrivateIdentitySelector } from "@/domain/private-identity-read";
import { readExactProduct } from "@/repositories/soma-catalog.repository";
import styles from "@/app/page.module.css";

type Result = { id: string; item: Awaited<ReturnType<typeof readExactProduct>>; error: boolean };

export function PublicIdentityDetail({ selector, title, onBack }: {
  selector: PrivateIdentitySelector;
  title: string;
  onBack: () => void;
}) {
  const [result, setResult] = useState<Result | null>(null);
  const [revision, setRevision] = useState(0);
  const catalogId = selector.type === "catalog_product" ? selector.id : null;
  useEffect(() => {
    if (!catalogId) return;
    const controller = new AbortController();
    const { signal } = controller;
    void readExactProduct(catalogId, signal).then(item => {
      if (!signal.aborted) setResult({ id: catalogId, item, error: false });
    }).catch(() => {
      if (!signal.aborted) setResult({ id: catalogId, item: null, error: true });
    });
    return () => controller.abort();
  }, [catalogId, revision]);

  const current = result?.id === catalogId ? result : null;
  const product = current?.item?.catalogProduct;
  const standard = current?.item?.standardProduct;

  return <section className={styles.browser}>
    <button type="button" className={styles.backLinkButton} onClick={onBack}>목록으로</button>
    <h1>{title} 상세</h1>
    {!catalogId ? <p role="status">이 링크는 기존 구매 기록의 소유자 권한이 필요합니다. 목록에서 공개 정보를 확인하세요.</p>
      : !current ? <p role="status">공개된 상품 규격을 확인하고 있습니다.</p>
      : current.error ? <div className={styles.dataNotice} role="status">
        지금은 이 상품의 규격을 확인할 수 없습니다.
        <button type="button" onClick={() => { setResult(null); setRevision(value => value + 1); }}>다시 시도</button>
      </div>
      : product && standard ? <article>
        <h2>{standard.name}</h2>
        <p>{[standard.brand, product.name, product.specificationText].filter(Boolean).join(" · ")}</p>
        {product.contentAmount && product.contentUnit && <p>{product.contentAmount}{product.contentUnit}
          {product.packageCount ? " × " + product.packageCount + "개" : ""}</p>}
      </article>
      : <p role="status">이 링크에 해당하는 공개 상품이 없습니다.</p>}
  </section>;
}
