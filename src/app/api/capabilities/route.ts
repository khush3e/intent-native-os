import { NextResponse } from "next/server";
import { getCapabilityCatalogMetadata } from "@/kernel/capabilities/registry";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    capabilities: getCapabilityCatalogMetadata(),
  });
}
