import "server-only";
import { google } from "googleapis";
import { Readable } from "node:stream";

/**
 * Build an authenticated Drive v3 client from an OAuth user refresh token.
 * Uploads act as the user, so each file is owned by the user and counts
 * against the user's Drive quota — which is why this works in a normal
 * My Drive folder (unlike a bare service account).
 */
function getDriveClient() {
  const {
    GOOGLE_OAUTH_CLIENT_ID,
    GOOGLE_OAUTH_CLIENT_SECRET,
    GOOGLE_OAUTH_REFRESH_TOKEN,
  } = process.env;

  if (
    !GOOGLE_OAUTH_CLIENT_ID ||
    !GOOGLE_OAUTH_CLIENT_SECRET ||
    !GOOGLE_OAUTH_REFRESH_TOKEN
  ) {
    throw new Error(
      "Missing Google OAuth env vars (GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REFRESH_TOKEN)",
    );
  }

  const oauth2 = new google.auth.OAuth2(
    GOOGLE_OAUTH_CLIENT_ID,
    GOOGLE_OAUTH_CLIENT_SECRET,
  );
  // googleapis transparently exchanges this for fresh access tokens per call.
  oauth2.setCredentials({ refresh_token: GOOGLE_OAUTH_REFRESH_TOKEN });

  return google.drive({ version: "v3", auth: oauth2 });
}

/**
 * Upload a file to Drive and return its id + shareable link.
 * `body` must be a Node Buffer — `media.body` requires a Node Readable, not a web File/Blob.
 */
export async function uploadToDrive(
  filename: string,
  mimeType: string,
  body: Buffer,
): Promise<{ id: string; webViewLink: string | null }> {
  const drive = getDriveClient();
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;

  const res = await drive.files.create({
    requestBody: {
      name: filename,
      ...(folderId ? { parents: [folderId] } : {}),
    },
    media: {
      mimeType,
      body: Readable.from(body),
    },
    fields: "id, webViewLink",
    // Harmless for My Drive; also lets this target a Shared Drive later.
    supportsAllDrives: true,
  });

  return { id: res.data.id!, webViewLink: res.data.webViewLink ?? null };
}
