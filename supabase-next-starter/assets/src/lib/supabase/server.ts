import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "../../../supabase/database.types";
import { serverCookieOptions } from "./cookieOptions";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: serverCookieOptions,
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => {
          // В серверных компонентах cookie писать нельзя; сессию обновляет src/proxy.ts.
          try {
            for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
          } catch {}
        },
      },
    },
  );
}
