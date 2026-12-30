import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | undefined;

// Only the separate review workspace uses the original owner/operator login.
// Never pick up an operator cookie in a public PRIC or SOMA account session.
export const operationsWorkspace = process.env.NEXT_PUBLIC_PRIC_WORKSPACE === "operations";

export function getSupabaseBrowserClient() {
  if (!operationsWorkspace) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  // The SSR default singleton is shared across projects. Cache only in this module.
  browserClient ??= createBrowserClient(url, key, { isSingleton: false });
  return browserClient;
}
