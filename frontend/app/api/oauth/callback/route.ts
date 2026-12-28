import { NextRequest, NextResponse } from "next/server";
import { getOAuthClient } from '@/logic/HandleOauthClientNode'
import { models } from '@/logic/HandlePrismaClient'
import { Agent } from "@atproto/api";
import { signDid } from '@/logic/signedDid';
import { oauthReturnUrl } from "@/logic/oauthReturnUrl";

const ATPROTO_HANDLE_RE = /^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const ATPROTO_DID_RE = /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.-]+)$/;

function isValidAtprotoIdentifier(value: string): boolean {
  return value.length <= 253 && (ATPROTO_HANDLE_RE.test(value) || ATPROTO_DID_RE.test(value));
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const params = url.searchParams;
  const home = new URL("/", process.env.NEXT_PUBLIC_URL!);

  const client = await getOAuthClient();
  const error = params.get("error");
  if (error === "consent_required" || error === "login_required") {
    // サイレントサインインのリトライ
    const handle = req.cookies.get("HANDLE")?.value;

    if (!handle || !isValidAtprotoIdentifier(handle)) {
      const res = NextResponse.redirect(home);
      res.cookies.delete({ name: "HANDLE", path: "/" });
      return res;
    }

    try {
      const authorizeUrl = await client.authorize(handle);
      const isAllowedProtocol =
        authorizeUrl.protocol === "https:" ||
        (process.env.NODE_ENV !== "production" &&
          authorizeUrl.protocol === "http:" &&
          (authorizeUrl.hostname === "localhost" || authorizeUrl.hostname === "127.0.0.1"));
      if (!authorizeUrl.hostname || authorizeUrl.username || authorizeUrl.password || !isAllowedProtocol) {
        return NextResponse.redirect(home);
      }
      return NextResponse.redirect(authorizeUrl);
    } catch {
      return NextResponse.redirect(home);
    }
  }

  try {
    // OAuth callback
    const { session } = await client.callback(params);

    // 認証成功
    const agent = new Agent(session);
    await agent.getProfile({ actor: agent.did || '' });

    // ログイン成功時にのみ updatedAt を更新する
    await models.NodeOAuthSession.where({ key: session.sub }).updateFirst({ updatedAt: new Date() }).catch((e: unknown) => {
      const message = e instanceof Error ? e.message : "unknown error";
      console.error('Failed to update session updatedAt', message);
    });
    // もし redirectTo が必要ならクッキーから取得してリダイレクト
    const candidate = oauthReturnUrl(req.cookies.get("REDIRECT_TO")?.value);
    const relativeTarget = `${candidate.pathname}${candidate.search}${candidate.hash}`;
    const redirectTarget =
      candidate.origin === home.origin &&
      candidate.protocol === home.protocol &&
      relativeTarget.startsWith("/") &&
      !relativeTarget.startsWith("//") &&
      !relativeTarget.includes("\\")
        ? new URL(relativeTarget, home.origin)
        : home;

    const response = NextResponse.redirect(redirectTarget);

    response.cookies.set("USER_DID", signDid(session.did), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 60 * 60 * 24 * 60, // 60日
    });
    response.cookies.delete({ name: "REDIRECT_TO", path: "/" });
    response.cookies.delete({ name: "HANDLE", path: "/" });
    return response

  } catch {
    const candidate = oauthReturnUrl(req.cookies.get("REDIRECT_TO")?.value);
    const relativeTarget = `${candidate.pathname}${candidate.search}${candidate.hash}`;
    const redirectTarget =
      candidate.origin === home.origin &&
      candidate.protocol === home.protocol &&
      relativeTarget.startsWith("/") &&
      !relativeTarget.startsWith("//") &&
      !relativeTarget.includes("\\")
        ? new URL(relativeTarget, home.origin)
        : home;

    const response = NextResponse.redirect(redirectTarget);
    return response
  }
}
