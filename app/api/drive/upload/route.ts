import { NextResponse, type NextRequest } from "next/server";
import { uploadToDrive } from "@/lib/google-drive";

// googleapis + node:stream need the Node.js runtime (not Edge).
export const runtime = "nodejs";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB PoC guard

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    const file = form.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "File too large (max 10MB)" },
        { status: 413 },
      );
    }

    // File -> ArrayBuffer -> Buffer (Node stream is built from this downstream).
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await uploadToDrive(
      file.name || "upload.bin",
      file.type || "application/octet-stream",
      buffer,
    );

    return NextResponse.json(result);
  } catch (err) {
    console.error("Drive upload failed:", err);
    const message = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
