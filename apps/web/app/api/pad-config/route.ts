import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    mobilePadUrl: process.env.NEXT_MOBILE_PAD_URL || "",
  });
}
