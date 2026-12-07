import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../supabase/database.types";

export type RateKind = "ai"; // совпадает с case в public.api_rate_hit

/**
 * Общий для всех инстансов лимит из базы (RPC `api_rate_hit`, лимиты зашиты в функции).
 * Если база не ответила, решает локальный счётчик инстанса: так сбой лимитера не роняет сам запрос.
 */
export async function rateLimited(supabase: SupabaseClient<Database>, kind: RateKind, localLimited: () => boolean): Promise<boolean> {
  const local = localLimited();
  const { data, error } = await supabase.rpc("api_rate_hit", { p_kind: kind });
  if (error) {
    console.error("rate limit: rpc failed, using instance counter", error.message);
    return local;
  }
  return data === false;
}
