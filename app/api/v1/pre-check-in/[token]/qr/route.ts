import QRCode from "qrcode";

import { error } from "@/lib/api/response";
import { readPreCheckInQr } from "@/lib/rack-centre/precheckin.service";

interface RouteContext {
  params: Promise<{ token: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  const result = await readPreCheckInQr(token);
  if (!result.ok) {
    const status = result.code === "PRECHECK_EXPIRED" || result.code === "PRECHECK_REVOKED"
      ? 410
      : result.code === "PRECHECK_INCOMPLETE"
        ? 409
        : 404;
    return error(result.code, result.message, status);
  }

  const png = await QRCode.toBuffer(result.qrToken, {
    type: "png",
    width: 240,
    margin: 1,
  });

  return new Response(new Uint8Array(png), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store",
    },
  });
}
