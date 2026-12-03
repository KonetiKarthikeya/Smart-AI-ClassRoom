const configuredApiBase = (import.meta.env.VITE_API_BASE_URL || "").trim();
const configuredApiHost = (() => {
  try {
    return new URL(configuredApiBase).hostname;
  } catch {
    return "";
  }
})();
const configuredApiIsLoopback = ["localhost", "127.0.0.1", "::1"].includes(
  configuredApiHost,
);
const browserHost = window.location.hostname || "127.0.0.1";

// A loopback URL from the development .env points back to the phone when a
// student opens a LAN QR code. Use the host serving the page in that case.
export const API_BASE = (
  configuredApiBase && !configuredApiIsLoopback
    ? configuredApiBase
    : `http://${browserHost}:5000`
).replace(/\/$/, "");
