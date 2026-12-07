import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { z } from "zod";

import type { Database } from "../../../../../supabase/database.types";
import { serverCookieOptions } from "@/lib/supabase/cookieOptions";

// Демо-вход «Войти как…». Пароль демо-аккаунтов живёт только на сервере.
// service_role здесь не нужен: обычный вход по паролю, дальше те же RLS, что у всех.

// Ключи героев совпадают с private.demo_heroes() в базе.
const HEROES = ["hero1", "hero2", "hero3"] as const;
const DEMO_EMAIL_DOMAIN = "demo.example.test";

const bodySchema = z.object({ hero: z.enum(HEROES) });

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  DEMO_USERS_PASSWORD: z.string().min(16),
});

const json = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  // Чужой сайт не должен уметь залогинить посетителя в демо-аккаунт.
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return json(403, { error: "FORBIDDEN" });
  }

  const env = envSchema.safeParse(process.env);
  if (!env.success) {
    console.error("demo login: server env is not configured", z.flattenError(env.error).fieldErrors);
    return json(503, { error: "DEMO_DISABLED" });
  }

  const raw: unknown = await request.json().catch(() => null);
  const body = bodySchema.safeParse(raw);
  if (!body.success) {
    return json(400, { error: "VALIDATION_FAILED", details: "hero" });
  }

  const cookieStore = await cookies();
  const supabase = createServerClient<Database>(
    env.data.NEXT_PUBLIC_SUPABASE_URL,
    env.data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookieOptions: serverCookieOptions,
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        },
      },
    },
  );

  const { error } = await supabase.auth.signInWithPassword({
    email: `${body.data.hero}@${DEMO_EMAIL_DOMAIN}`,
    password: env.data.DEMO_USERS_PASSWORD,
  });
  if (error) {
    console.error("demo login failed", { hero: body.data.hero, status: error.status, code: error.code });
    return json(error.status === 429 ? 429 : 502, {
      error: error.status === 429 ? "RATE_LIMITED" : "DEMO_LOGIN_FAILED",
    });
  }

  return json(200, { ok: true });
}
