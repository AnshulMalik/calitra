import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { LANG_COOKIE, isLocale, landingLocale } from "@/i18n/locales";

// "/cal/": calendar feeds, opened by calendar apps without a session (the token is the key).
const PUBLIC_PATHS = ["/login", "/signup", "/auth/", "/api/auth/", "/api/signup", "/assets/", "/landing/", "/cal/"];
const YEAR = 60 * 60 * 24 * 365;

/**
 * The marketing page for a signed-out visitor, in their language (built per
 * language into public/landing/). `/?lang=ja` picks a language explicitly and
 * remembers it, so the sign-in and sign-up pages follow.
 */
function landing(request: NextRequest) {
  const asked = request.nextUrl.searchParams.get("lang");
  const lang = landingLocale({
    chosen: isLocale(asked) ? asked : request.cookies.get(LANG_COOKIE)?.value,
    acceptLanguage: request.headers.get("accept-language"),
    country: request.headers.get("x-vercel-ip-country"),
  });
  const res = NextResponse.rewrite(new URL(`/landing/${lang}.html`, request.url));
  if (isLocale(asked)) res.cookies.set(LANG_COOKIE, asked, { path: "/", maxAge: YEAR, sameSite: "lax" });
  res.headers.set("Vary", "Cookie, Accept-Language");
  return res;
}

/**
 * Refreshes the Supabase session cookie on every request and sends signed-out
 * visitors to /login, remembering where they were going (FR-7.2).
 * This is an optimistic check only; pages and API routes verify again.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // The marketing page must never depend on the app's backend: a visitor
  // without a Supabase session cookie gets it straight away.
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
  if (pathname === "/" && !hasSession) {
    return landing(request);
  }
  // Not configured yet (e.g. a fresh deployment): say so instead of crashing.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    if (pathname === "/") return landing(request);
    return new NextResponse("Calitra is being set up. Please check back soon.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  // Signed-out visitors to the home page see the Calitra landing page.
  if (!signedIn && pathname === "/") {
    return landing(request);
  }

  if (!signedIn && !PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ code: "UNAUTHORIZED" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // Static files (incl. the landing page and its assets) skip the proxy entirely.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|assets/|landing/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?|css|js)$).*)"],
};
