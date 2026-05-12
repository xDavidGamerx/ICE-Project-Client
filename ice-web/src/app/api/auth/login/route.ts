import { NextRequest, NextResponse } from "next/server";
import { normalizeClientBrand } from "../../../../lib/jwtConfig";

const backendUrl = process.env.ICE_BACKEND_URL || "http://localhost:3001";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const headerBrand = request.headers.get("x-ice-client-brand");
  const clientBrand = normalizeClientBrand(
    headerBrand || body.clientBrand || "ICE-WEB"
  );

  const response = await fetch(`${backendUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      username: body.username,
      password: body.password,
      clientBrand
    }),
    cache: "no-store"
  });

  const payload = await response.json();

  return NextResponse.json(payload, { status: response.status });
}
