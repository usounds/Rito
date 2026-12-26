import { NextRequest, NextResponse } from "next/server";
import { models, escapeLike } from '@/logic/HandlePrismaClient';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const nsidQuery = url.searchParams.get("nsid") || "";

    const resolvers = await models.Resolver.where(r => r.nsid.like(escapeLike(nsidQuery) + '%')).all();
    resolvers.sort((a, b) => Number(b.verified) - Number(a.verified));

    return NextResponse.json(resolvers);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to fetch resolvers" }, { status: 500 });
  }
}