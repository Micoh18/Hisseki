import QRCode from "qrcode";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const data = new URL(request.url).searchParams.get("data") ?? "";
  if (!data || data.length > 500) {
    return new Response("Solicitud inválida", { status: 400 });
  }
  const png = await QRCode.toBuffer(data, {
    type: "png",
    width: 280,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#141413", light: "#FFFFFF" },
  });
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
