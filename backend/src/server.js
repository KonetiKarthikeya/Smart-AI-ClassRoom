require("dotenv").config();
const dns = require("node:dns");
dns.setServers(["8.8.8.8", "1.1.1.1"]);
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const path = require("path");
const auth = require("./routes/auth");
const quiz = require("./routes/quiz");
const notes = require("./routes/notes");
const doubt = require("./routes/doubt");
const dashboard = require("./routes/dashboard");
const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));
app.use("/static", express.static(path.join(__dirname, "../static")));
app.get("/", (req, res) =>
  res.json({ status: "Smart Classroom API is running", version: "3.0" }),
);
app.get("/health", (req, res) =>
  res.json({
    status: "ok",
    node: true,
    ai_service: process.env.AI_SERVICE_URL || "http://127.0.0.1:8000",
  }),
);
app.use("/api/auth", auth);
app.use("/api/quiz", quiz);
app.use("/api/notes", notes);
app.use("/api/doubt", doubt);
app.use("/api/dashboard", dashboard);
// Legacy paths used by earlier frontend versions.
app.use("/api/faculty", quiz);
app.use("/api/student", quiz);
app.use("/api/faculty/notes", notes);
app.use("/api/student/notes", notes);
app.use((err, req, res, next) => {
  console.error(err);
  res
    .status(500)
    .json({ success: false, error: err.message || "Internal server error" });
});
const port = Number(process.env.PORT || 5000);
const mongo =
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/smart_classroom";
mongoose
  .connect(mongo)
  .then(() => {
    console.log("Connected to MongoDB");
    app.listen(port, "0.0.0.0", () =>
      console.log(`Node backend running on http://0.0.0.0:${port}`),
    );
    if (process.env.MIGRATE_LEGACY_LECTURE_PDFS === "true") {
      notes.migrateLegacyNotePdfs().catch((e) =>
        console.error("[NOTES] Legacy PDF migration failed:", e.message),
      );
    }
  })
  .catch((e) => {
    console.error("MongoDB connection failed:", e.message);
    process.exit(1);
  });
