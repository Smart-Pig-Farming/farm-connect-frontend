import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type {
  BaseQueryFn,
  FetchArgs,
  FetchBaseQueryError,
} from "@reduxjs/toolkit/query";

// Compute API base URL from env with safe fallback & normalization.
// Rules:
//  - Use VITE_API_URL if provided.
//  - If VITE_API_URL already ends with /api (case-insensitive), don't append again.
//  - Strip trailing slashes before appending.
//  - If no env provided, prefer same-origin "/api" at runtime to avoid baking localhost in prod.
//  - Support relative usage by setting VITE_API_URL="" (results in "/api").
function computeApiBaseUrl(): string {
  // Must be written exactly as `import.meta.env.VITE_API_URL`: Vite replaces
  // that text with the value at build time. Casts or optional chaining
  // (e.g. `import.meta?.env?.X`) are not replaced and end up undefined.
  let raw: string | undefined = import.meta.env.VITE_API_URL;
  if (!raw) {
    // In production builds where env isn't set, default to same-origin.
    // This prevents bundling a hardcoded localhost URL into the dist.
    if (typeof window !== "undefined") return "/api";
    // Non-browser contexts (tests, SSR) can use localhost as a last resort
    return "http://localhost:5000/api";
  }
  raw = raw.trim();
  if (raw === "" || raw === "/") return "/api"; // relative same-origin
  // Remove trailing slashes (but keep single root case handled above)
  raw = raw.replace(/\/+$/, "");
  // If it already ends with /api, return as-is
  if (/\/api$/i.test(raw)) return raw;
  return `${raw}/api`;
}

// Exported for code that calls the API with fetch/XHR directly
// instead of through RTK Query (e.g. `${API_BASE_URL}/score/me`).
export const API_BASE_URL = computeApiBaseUrl();
const resolvedBaseUrl = API_BASE_URL;

// Socket.IO server origin (no path: Socket.IO treats a path as a namespace).
// Uses VITE_WS_URL if set, otherwise the origin of the API URL above.
function computeSocketUrl(): string {
  // Written exactly as `import.meta.env.VITE_WS_URL` so Vite replaces it.
  const raw = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  const base =
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:5000";
  try {
    return new URL(raw || API_BASE_URL, base).origin;
  } catch {
    return base;
  }
}

export const SOCKET_URL = computeSocketUrl();

// Raw base query (cookie-based auth only)
const rawBaseQuery = fetchBaseQuery({
  baseUrl: resolvedBaseUrl,
  credentials: "include",
  prepareHeaders: (headers) => {
    // Attach CSRF token from readable cookie for state-changing requests
    try {
      if (typeof document !== "undefined" && document.cookie) {
        const parts = document.cookie.split("; ");
        const lookup = (name: string) =>
          parts
            .find((c) => c.startsWith(name + "="))
            ?.substring(name.length + 1);
        const csrf = lookup("csrfToken");
        if (csrf && !headers.has("x-csrf-token")) {
          headers.set("x-csrf-token", csrf);
        }
      }
    } catch {
      /* noop */
    }
    return headers;
  },
});

// Wrapper adds silent refresh retry on 401
const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  let result = await rawBaseQuery(args, api, extraOptions);
  if (
    result.error &&
    result.error.status === 401 &&
    typeof args === "object" &&
    (args as FetchArgs).url &&
    !(args as FetchArgs).url?.startsWith("/auth/refresh") &&
    !(args as FetchArgs).url?.startsWith("/auth/login")
  ) {
    // Attempt refresh
    const refresh = await rawBaseQuery(
      { url: "/auth/refresh", method: "POST" },
      api,
      extraOptions
    );
    if (refresh.data) {
      // retry original
      result = await rawBaseQuery(args, api, extraOptions);
    }
  }
  return result;
};

// Define the base API slice
export const baseApi = createApi({
  reducerPath: "api",
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    "User",
    "Farm",
    "Post",
    "Reply",
    "Tag",
    "BestPractice",
    "Quiz",
    "Comment",
    "Report",
    "Action",
    "Resource",
    "Permission",
    "Role",
    "RolePermission",
    // Additional slices
    "Notifications",
    "UnreadCount",
    "PendingReports",
    "ModerationHistory",
  ],
  endpoints: () => ({}),
});
