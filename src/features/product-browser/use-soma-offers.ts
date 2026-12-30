"use client";

import { useEffect, useState } from "react";
import { operationsWorkspace } from "@/lib/supabase/client";
import { searchOffers, type PxOffer } from "@/repositories/soma-catalog.repository";

type Result = { key: string; offers: PxOffer[]; failed: boolean };

export function useSomaOffers(input: string) {
  const [result, setResult] = useState<Result | null>(null);
  const [revision, setRevision] = useState(0);
  const query = operationsWorkspace ? "" : input.trim();
  const key = JSON.stringify([query, revision]);
  const enabled = query.length > 0 && query.length <= 160;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(() => {
      void searchOffers(query, signal).then(offers => {
        if (!signal.aborted) setResult({ key, offers, failed: false });
      }).catch(() => {
        if (!signal.aborted) setResult({ key, offers: [], failed: true });
      });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [enabled, key, query]);

  const current = enabled && result?.key === key ? result : null;
  return {
    offers: current?.offers ?? [],
    loading: enabled && !current,
    failed: !!current?.failed,
    retry: () => setRevision(previous => previous + 1),
  };
}
