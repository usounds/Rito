// app/api/status/route.ts
import { getJetstreamStatus } from '@/logic/jetstreamStatus';
import { prisma } from '@/logic/HandlePrismaClient';
import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const record = await prisma.jetstreamIndex.current();

    const { delayed, diffMinutes } = getJetstreamStatus(record?.index);
    const comment = delayed ? 'Currently, Rito is experiencing delays.' : 'System is operating normally.';

    return NextResponse.json({
      comment,
      diffMinutes,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}