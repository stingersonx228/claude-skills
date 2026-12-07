import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "../../../supabase/database.types";
import { browserCookieOptions } from "./cookieOptions";

export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookieOptions: browserCookieOptions() },
  );
}
