// Obtain a Google OAuth refresh token for Drive, write it into .env.local,
// then do a test upload into GOOGLE_DRIVE_FOLDER_ID to confirm it works.
//
// PREREQUISITE — in Google Cloud Console, add this exact redirect URI to your
// OAuth client (Credentials > your OAuth 2.0 Client ID > Authorized redirect URIs):
//
//     http://localhost:5555/oauth2callback
//
// Then run:  node scripts/get-refresh-token.mjs
// A browser opens; sign in & consent; the token is saved automatically.

import http from "node:http";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { exec } from "node:child_process";
import { Readable } from "node:stream";
import { google } from "googleapis";

const ENV_PATH = new URL("../.env.local", import.meta.url);
const PORT = 5555;
const REDIRECT_URI = `http://localhost:${PORT}/oauth2callback`;
// Full drive scope so we can write into an EXISTING user-owned folder (APP_AMI).
// (drive.file only reaches files the app itself created — it 404s on APP_AMI.)
const SCOPE = "https://www.googleapis.com/auth/drive";

function readEnv() {
  const env = {};
  if (existsSync(ENV_PATH)) {
    for (const line of readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2];
    }
  }
  return env;
}

const env = readEnv();
const CLIENT_ID = env.GOOGLE_OAUTH_CLIENT_ID;
const CLIENT_SECRET = env.GOOGLE_OAUTH_CLIENT_SECRET;
const FOLDER_ID = env.GOOGLE_DRIVE_FOLDER_ID;

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error("\n  Missing GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET in .env.local.\n");
  process.exit(1);
}

const oAuth2 = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
const authUrl = oAuth2.generateAuthUrl({
  access_type: "offline", // required to receive a refresh token
  prompt: "consent", // force a fresh refresh token every run
  scope: [SCOPE],
});

function openBrowser(url) {
  const cmd =
    process.platform === "win32"
      ? `start "" "${url}"`
      : process.platform === "darwin"
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, { shell: true }, () => {});
}

function writeRefreshToken(token) {
  let text = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, "utf8") : "";
  if (/^GOOGLE_OAUTH_REFRESH_TOKEN=.*$/m.test(text)) {
    text = text.replace(/^GOOGLE_OAUTH_REFRESH_TOKEN=.*$/m, `GOOGLE_OAUTH_REFRESH_TOKEN=${token}`);
  } else {
    text += `\nGOOGLE_OAUTH_REFRESH_TOKEN=${token}\n`;
  }
  writeFileSync(ENV_PATH, text);
}

const server = http.createServer(async (req, res) => {
  if (!req.url || !req.url.startsWith("/oauth2callback")) {
    res.writeHead(404).end();
    return;
  }
  const url = new URL(req.url, REDIRECT_URI);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (error || !code) {
    res.writeHead(400, { "Content-Type": "text/html" });
    res.end(`<h2>Authorization failed: ${error ?? "no code returned"}</h2>`);
    console.error("\n  Authorization failed:", error ?? "no code returned");
    server.close();
    process.exit(1);
  }

  try {
    const { tokens } = await oAuth2.getToken(code);
    oAuth2.setCredentials(tokens);
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<h2>Success! You can close this tab and return to the terminal.</h2>");

    if (!tokens.refresh_token) {
      console.log(
        "\n  No refresh_token returned. Revoke prior access at " +
          "https://myaccount.google.com/permissions and run again.\n",
      );
      server.close();
      process.exit(1);
    }

    writeRefreshToken(tokens.refresh_token);
    console.log("\n  Refresh token saved to .env.local.");

    // Prove it end-to-end: upload a tiny file into the configured folder, then delete it.
    if (FOLDER_ID) {
      const drive = google.drive({ version: "v3", auth: oAuth2 });
      const up = await drive.files.create({
        requestBody: { name: "oauth-poc-test.txt", parents: [FOLDER_ID] },
        media: { mimeType: "text/plain", body: Readable.from(Buffer.from("ok")) },
        fields: "id, webViewLink",
        supportsAllDrives: true,
      });
      console.log(`  Test upload OK -> ${up.data.webViewLink}`);
      await drive.files.delete({ fileId: up.data.id, supportsAllDrives: true });
      console.log("  Cleaned up test file.\n  OAuth Drive upload works — the PoC is ready.\n");
    } else {
      console.log("  (No GOOGLE_DRIVE_FOLDER_ID set — skipped the test upload.)\n");
    }
  } catch (e) {
    console.error("\n  Failed:", e.message, "\n");
  } finally {
    server.close();
    process.exit(0);
  }
});

server.listen(PORT, () => {
  console.log("\n  Opening browser for Google sign-in...");
  console.log("  If it doesn't open, paste this URL manually:\n");
  console.log("  " + authUrl + "\n");
  openBrowser(authUrl);
});
