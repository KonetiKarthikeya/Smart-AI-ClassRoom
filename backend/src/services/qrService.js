const QRCode = require("qrcode");
const path = require("path");
const fs = require("fs");

async function generateQrForSession(sessionCode) {
  const frontendUrl =
    process.env.FRONTEND_URL || "http://192.168.0.142:5173";

  const joinUrl =
    `${frontendUrl}/student/login?session=${sessionCode}`;

  const uploadsDir = path.join(
    __dirname,
    "..",
    "static",
    "temp_uploads"
  );

  fs.mkdirSync(uploadsDir, { recursive: true });

  const filename = `qr_${sessionCode}.png`;
  const filepath = path.join(uploadsDir, filename);

  await QRCode.toFile(filepath, joinUrl, {
    errorCorrectionLevel: "L",
    margin: 4,
    width: 400,
    color: {
      dark: "#000000",
      light: "#ffffff",
    },
  });

  return `temp_uploads/${filename}`;
}

module.exports = { generateQrForSession };