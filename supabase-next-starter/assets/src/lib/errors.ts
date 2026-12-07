// Коды ошибок RPC: база кидает P0001 с кодом в message, фронт переводит код через messages/<locale>.json (errors.<CODE>).
// Добавляешь код в SQL — добавь его сюда и в переводы. Всё неизвестное показываем как UNKNOWN.
export const ERROR_CODES = [
  "NOT_AUTHENTICATED", "VALIDATION_FAILED", "NOT_FOUND", "FORBIDDEN", "RATE_LIMITED", "DEMO_ACCOUNT", "UNKNOWN",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

type MaybeError = { message?: string; code?: string; status?: number } | null | undefined;

export function errorCode(error: MaybeError): ErrorCode {
  if (!error) return "UNKNOWN";
  if ((ERROR_CODES as readonly string[]).includes(error.message ?? "")) return error.message as ErrorCode;
  if (error.code === "42501" || error.code === "PGRST301" || error.status === 401) return "NOT_AUTHENTICATED";
  if (error.status === 429) return "RATE_LIMITED";
  return "UNKNOWN";
}

const SELF = "https://self.invalid";

/**
 * Только пути внутри сайта, чтобы ?next= нельзя было увести на чужой домен. Сравниваем не строку, а то,
 * как адрес поймёт браузер: парсер URL выкидывает табы и переводы строк и читает «\» как «/»,
 * так что «/\t/evil.com» превращается в «//evil.com».
 */
export function safeNext(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/")) return fallback;
  try {
    const url = new URL(value, SELF);
    if (url.origin !== SELF) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
