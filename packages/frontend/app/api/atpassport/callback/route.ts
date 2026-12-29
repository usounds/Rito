import { AtPassportError, clearAtpstateCookie, readAtpstateCookie } from "@atpassport/client";
import { NextRequest, NextResponse } from "next/server";
import { getOAuthClient } from "@/logic/HandleOauthClientNode";
import { getAtPassport } from "@/logic/HandleAtPassport";
import { oauthReturnUrl } from "@/logic/oauthReturnUrl";

export async function GET(req: NextRequest) {
  // リバースプロキシの内部ホストではなく公開オリジンで検証する。
  const callbackUrl = new URL(process.env.NEXT_PUBLIC_URL!);
  callbackUrl.pathname = req.nextUrl.pathname;
  callbackUrl.search = req.nextUrl.search;
  const cookieOptions = callbackUrl.protocol === "http:" && callbackUrl.hostname === "localhost"
    ? { name: "atpstate", secure: false }
    : undefined;

  let response: NextResponse;
  try {
    const state = readAtpstateCookie(req.headers.get("cookie"), cookieOptions);
    const { username, customParams } = getAtPassport().parseCallback(callbackUrl, state);
    const client = await getOAuthClient();
    response = NextResponse.redirect(await client.authorize(username));
    response.cookies.set("REDIRECT_TO", oauthReturnUrl(customParams.returnTo).href, {
      httpOnly: true,
      secure: callbackUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 5,
    });
  } catch (err) {
    const code = err instanceof AtPassportError ? err.code : undefined;
    if (code !== "access_denied" && code !== "missing_state") {
      console.error("AtPassport callback failed", code ?? "OAuth authorization failed");
    }
    response = NextResponse.redirect(new URL("/?login=atpassport", callbackUrl));
  }

  response.headers.append("Set-Cookie", clearAtpstateCookie(cookieOptions));
  return response;
}
