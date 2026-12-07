// Cookie сессии только по HTTPS . На проде Vercel всегда https; локальный `next start` идёт по http,
// и там флаг не ставим, иначе Safari не сохранил бы сессию.
export const serverCookieOptions = { secure: process.env.VERCEL === "1" };

export const browserCookieOptions = () => ({ secure: typeof window !== "undefined" && window.location.protocol === "https:" });
