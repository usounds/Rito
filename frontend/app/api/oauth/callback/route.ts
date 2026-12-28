import { NextRequest, NextResponse } from "next/server";
import { getOAuthClient } from '@/logic/HandleOauthClientNode'
import { models } from '@/logic/HandlePrismaClient'
import { Agent } from "@atproto/api";
import { signDid } from '@/logic/signedDid';
import { oauthReturnUrl } from "@/logic/oauthReturnUrl";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const params = url.searchParams;

  const client = await getOAuthClient();
  const error = params.get("error");
  if (error === "consent_required" || error === "login_required") {
    // サイレントサインインのリトライ
    const handle = req.cookies.get("HANDLE")?.value;

    if (!handle) return NextResponse.redirect(new URL("/", req.url));

    const url = await client.authorize(handle);
    return NextResponse.redirect(url);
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
    const redirectTo = req.cookies.get("REDIRECT_TO")?.value || "/";

    const response = NextResponse.redirect(oauthReturnUrl(redirectTo));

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

    const redirectTo = req.cookies.get("REDIRECT_TO")?.value || "/";

    const response = NextResponse.redirect(oauthReturnUrl(redirectTo));
    return response
  }
}
