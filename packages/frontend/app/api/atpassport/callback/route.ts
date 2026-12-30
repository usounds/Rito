import { AtPassportError, clearAtpstateCookie } from "@atpassport/client";
import { NextRequest, NextResponse } from "next/server";
import { getOAuthClient } from "@/logic/HandleOauthClientNode";
import { getAtPassport } from "@/logic/HandleAtPassport";
import { oauthReturnUrl } from "@/logic/oauthReturnUrl";

const EMBEDDED_FETCH_DESTS = new Set(["iframe", "frame", "fencedframe", "embed", "object"]);

function applySecurityHeaders<T extends Response>(response: T): T {
  response.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".localhost")
  );
}

function resolveLang(acceptLanguage: string | null): "ja" | "en" {
  const primary = acceptLanguage?.split(",")[0]?.trim().split("-")[0]?.toLowerCase();
  return primary === "en" ? "en" : "ja";
}

export async function GET(req: NextRequest) {
  const fetchDest = req.headers.get("sec-fetch-dest")?.toLowerCase();
  if (fetchDest && EMBEDDED_FETCH_DESTS.has(fetchDest)) {
    return applySecurityHeaders(new NextResponse("Forbidden", { status: 403 }));
  }

  // リバースプロキシの内部ホストではなく公開オリジンで検証する。
  const callbackUrl = new URL(process.env.NEXT_PUBLIC_URL!);
  callbackUrl.pathname = req.nextUrl.pathname;
  callbackUrl.search = req.nextUrl.search;
  const cookieOptions = callbackUrl.protocol === "http:" && isLoopbackHostname(callbackUrl.hostname)
    ? { name: "atpstate", secure: false }
    : undefined;
  const passport = getAtPassport({ lang: resolveLang(req.headers.get("accept-language")) });
  const publicRequest = new Request(callbackUrl, {
    method: req.method,
    headers: req.headers,
  });

  try {
    const safeReturnTo = oauthReturnUrl(callbackUrl.searchParams.get("returnTo") ?? undefined);
    const returnTo = `${safeReturnTo.pathname}${safeReturnTo.search}${safeReturnTo.hash}`;
    const startRedirect = passport.createStartRedirectIfRequested(publicRequest, { returnTo });
    if (startRedirect) {
      return applySecurityHeaders(
        new NextResponse(startRedirect.body, {
          status: startRedirect.status,
          headers: startRedirect.headers,
        }),
      );
    }

    const { result, setCookie } = passport.handleCallbackRequest(publicRequest);
    const client = await getOAuthClient();
    const response = NextResponse.redirect(await client.authorize(result.username));
    response.cookies.set("REDIRECT_TO", oauthReturnUrl(result.customParams.returnTo).href, {
      httpOnly: true,
      secure: callbackUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 5,
    });
    response.headers.append("Set-Cookie", setCookie);
    return applySecurityHeaders(response);
  } catch (err) {
    const code = err instanceof AtPassportError ? err.code : undefined;
    if (code !== "access_denied" && code !== "missing_state") {
      console.error("AtPassport callback failed", code ?? "OAuth authorization failed");
    }
    const response = NextResponse.redirect(new URL("/?login=atpassport", callbackUrl));
    response.headers.append("Set-Cookie", clearAtpstateCookie(cookieOptions));
    return applySecurityHeaders(response);
  }
}
