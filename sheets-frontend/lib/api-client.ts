const configuredApiUrl =
  process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:8000";
const sameOriginApi = configuredApiUrl === "/api/backend";
const parsedApiUrl = new URL(configuredApiUrl, "http://localhost");
if (!sameOriginApi && (
  !/^https?:\/\//.test(configuredApiUrl) ||
  !["http:", "https:"].includes(parsedApiUrl.protocol) ||
  parsedApiUrl.username ||
  parsedApiUrl.password ||
  parsedApiUrl.search ||
  parsedApiUrl.hash
)) {
  throw new Error(
    "NEXT_PUBLIC_API_URL must be /api/backend or an HTTP(S) backend URL without credentials, a query, or a fragment.",
  );
}

export const API_URL = configuredApiUrl.replace(/\/+$/, "");

export function requestSignal(signal?: AbortSignal | null): AbortSignal {
  const timeout = AbortSignal.timeout(20000);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function apiErrorText(
  value: unknown,
  fallback = "Unable to complete your request. Please try again.",
): string {
  if (typeof value === "string" && value.trim()) return value;
  if (Array.isArray(value)) {
    return (
      value
        .map((item) =>
          apiErrorText(
            item && typeof item === "object" && "msg" in item ? item.msg : item,
            fallback,
          ),
        )
        .join(". ") || fallback
    );
  }
  if (value && typeof value === "object" && "message" in value)
    return apiErrorText(value.message, fallback);
  return fallback;
}

// The browser authenticates with an HttpOnly cookie. This marker only identifies
// the current UI session so a delayed 401 cannot expire a newer login.
let sessionMarker: string | null = null;
export function startCookieSession(): string {
  sessionMarker = `cookie-session:${crypto.randomUUID()}`;
  return sessionMarker;
}
export function clearClientSession(): void {
  sessionMarker = null;
}
export function currentAccessToken(): string | null {
  return sessionMarker;
}
export function authorizationHeaders(
  token: string | null,
): Record<string, string> {
  return token && !token.startsWith("cookie-session:")
    ? { Authorization: `Bearer ${token}` }
    : {};
}

export function notifySessionExpired(requestToken: string | null): void {
  if (
    requestToken &&
    requestToken === sessionMarker &&
    typeof window !== "undefined"
  )
    window.dispatchEvent(new Event("lernova:session-expired"));
}

/** Shared transport for authenticated classroom actions, including QR polling. */
export async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const url = endpoint.startsWith(API_URL + '/') ? endpoint : endpoint.startsWith('/') ? API_URL + endpoint : '';
  if (!url) throw new Error('Classroom requests must use the configured API.');
  const session = currentAccessToken();
  const response = await fetch(url, { ...options, credentials: 'include', cache: 'no-store', signal: requestSignal(options.signal) });
  if (response.status === 401) notifySessionExpired(session);
  return response;
}
