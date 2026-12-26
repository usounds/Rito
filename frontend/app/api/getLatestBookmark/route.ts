// app/api/bookmarks/route.ts
import { NextResponse } from 'next/server';
import { prisma } from "@/logic/HandlePrismaClient";

export async function GET() {

  const bookmarks = await prisma.bookmark.latest();

  return NextResponse.json(bookmarks);
}
