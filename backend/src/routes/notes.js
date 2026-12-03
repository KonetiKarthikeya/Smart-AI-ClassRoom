// const express = require("express");
// const multer = require("multer");
// const fs = require("fs");
// const path = require("path");
// const { authRequired, role } = require("../middleware/auth");
// const { LectureNote } = require("../models");
// const { postMultipart } = require("../services/aiClient");
// const router = express.Router();
// const dir = path.join(__dirname, "../../static/audio");
// const pdfDir = path.join(__dirname, "../../static/lecture_notes_pdfs");
// fs.mkdirSync(dir, { recursive: true });
// fs.mkdirSync(pdfDir, { recursive: true });
// const upload = multer({
//   dest: dir,
//   fileFilter: (req, file, cb) =>
//     [
//       "audio/mpeg",
//       "audio/wav",
//       "audio/x-wav",
//       "audio/mp4",
//       "audio/webm",
//       "audio/ogg",
//     ].includes(file.mimetype) ||
//     /\.(mp3|wav|m4a|webm|ogg)$/i.test(file.originalname)
//       ? cb(null, true)
//       : cb(new Error("Unsupported audio format")),
// });
// router.post(
//   "/upload-audio",
//   authRequired,
//   role("faculty"),
//   upload.single("audio_file"),
//   async (req, res) => {
//     if (!req.file)
//       return res
//         .status(400)
//         .json({ success: false, error: "Audio file is required." });
//     try {
//       const ai = await postMultipart(
//         "/notes/generate",
//         "audio",
//         req.file.path,
//         { title: req.body.title || "Lecture" },
//       );
//       const pdfName = `${req.currentUserId}_${Date.now()}.pdf`;
//       const pdfPath = path.join(pdfDir, pdfName);
//       if (ai.pdf_base64)
//         fs.writeFileSync(pdfPath, Buffer.from(ai.pdf_base64, "base64"));
//       const n = await LectureNote.create({
//         faculty_id: req.currentUserId,
//         title: ai.notes.title,
//         topic: ai.notes.topic,
//         summary: ai.notes.overview,
//         original_audio_filename: req.file.originalname,
//         transcript_text: ai.transcript,
//         pdf_filename: pdfName,
//         pdf_path: pdfPath,
//         knowledge_base_id: ai.knowledge_base_id,
//         chunk_count: ai.chunk_count,
//       });
//       res
//         .status(201)
//         .json({
//           success: true,
//           note: {
//             id: n.id,
//             title: n.title,
//             topic: n.topic,
//             summary: n.summary,
//             created_at: n.created_at,
//             chunk_count: n.chunk_count,
//             knowledge_base_id: n.knowledge_base_id,
//             pdf_url: `/api/notes/${n.id}/download`,
//           },
//         });
//     } catch (e) {
//       res
//         .status(500)
//         .json({ success: false, error: e.response?.data?.detail || e.message });
//     } finally {
//       try {
//         fs.unlinkSync(req.file.path);
//       } catch {}
//     }
//   },
// );
// function serialize(n) {
//   return {
//     id: n.id,
//     title: n.title,
//     topic: n.topic,
//     summary: n.summary,
//     faculty_id: n.faculty_id,
//     created_at: n.created_at,
//     chunk_count: n.chunk_count,
//     knowledge_base_id: n.knowledge_base_id,
//     pdf_url: `/api/notes/${n.id}/download`,
//   };
// }
// router.get("/faculty", authRequired, role("faculty"), async (req, res) => {
//   const notes = await LectureNote.find({ faculty_id: req.currentUserId }).sort({
//     created_at: -1,
//   });
//   res.json({ success: true, notes: notes.map(serialize) });
// });
// router.get("/student", authRequired, role("student"), async (req, res) => {
//   const notes = await LectureNote.find()
//     .populate("faculty_id", "name")
//     .sort({ created_at: -1 });
//   res.json({
//     success: true,
//     notes: notes.map((n) => ({
//       ...serialize(n),
//       faculty_name: n.faculty_id?.name || "Faculty",
//     })),
//   });
// });
// router.get("/:id/download", authRequired, async (req, res) => {
//   const n = await LectureNote.findById(req.params.id);
//   if (!n)
//     return res
//       .status(404)
//       .json({ success: false, error: "Lecture note not found." });
//   if (
//     req.currentUserRole === "faculty" &&
//     String(n.faculty_id) !== String(req.currentUserId)
//   )
//     return res.status(403).json({ success: false, error: "Access denied." });
//   if (!fs.existsSync(n.pdf_path))
//     return res
//       .status(404)
//       .json({ success: false, error: "PDF is unavailable." });
//   res.download(n.pdf_path, n.pdf_filename || "lecture-notes.pdf");
// });
// module.exports = router;



const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const {
  authRequired,
  role,
} = require("../middleware/auth");

const { LectureNote } = require("../models");
const { postMultipart, del: deleteFromAiService } = require("../services/aiClient");

const router = express.Router();

const dir = path.join(__dirname, "../../static/audio");

fs.mkdirSync(dir, { recursive: true });

const PDF_BUCKET_NAME = "lecture_note_pdfs";

function pdfFilenameForTopic(topic, fallback = "Lecture Notes") {
  let base = String(topic || fallback)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, 120)
    .trim();

  if (!base) base = fallback;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) base += " Topic";
  return `${base}.pdf`;
}

function getPdfBucket() {
  if (!mongoose.connection.db) {
    throw new Error("Database is not connected; lecture PDFs cannot be stored.");
  }

  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: PDF_BUCKET_NAME,
  });
}

function storePdf(buffer, filename, noteId = null) {
  return new Promise((resolve, reject) => {
    const bucket = getPdfBucket();
    const uploadStream = bucket.openUploadStream(filename, {
      contentType: "application/pdf",
      metadata: { noteId: noteId ? String(noteId) : null },
    });

    uploadStream.once("error", reject);
    uploadStream.once("finish", () => resolve(uploadStream.id));
    uploadStream.end(buffer);
  });
}

async function migrateLegacyPdf(note) {
  if (note.pdf_gridfs_id) return note.pdf_gridfs_id;
  if (!note.pdf_path || !fs.existsSync(note.pdf_path)) return null;

  const buffer = await fs.promises.readFile(note.pdf_path);
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") return null;

  const fileId = await storePdf(
    buffer,
    note.pdf_filename || `lecture-note-${note.id}.pdf`,
    note.id,
  );
  try {
    const result = await LectureNote.updateOne(
      {
        _id: note._id,
        $or: [{ pdf_gridfs_id: { $exists: false } }, { pdf_gridfs_id: null }],
      },
      { $set: { pdf_gridfs_id: fileId } },
    );
    if (result.matchedCount === 0) {
      const latest = await LectureNote.findById(note._id).select("pdf_gridfs_id");
      if (latest?.pdf_gridfs_id) {
        await getPdfBucket().delete(fileId);
        note.pdf_gridfs_id = latest.pdf_gridfs_id;
        return latest.pdf_gridfs_id;
      }
      throw new Error("Lecture note changed while its PDF was being migrated.");
    }
    note.pdf_gridfs_id = fileId;
  } catch (err) {
    try {
      await getPdfBucket().delete(fileId);
    } catch {}
    throw err;
  }
  return fileId;
}

async function migrateLegacyNotePdfs() {
  const cursor = LectureNote.find({
    pdf_path: { $exists: true, $ne: null },
    $or: [{ pdf_gridfs_id: { $exists: false } }, { pdf_gridfs_id: null }],
  })
    .select("_id pdf_path pdf_filename pdf_gridfs_id")
    .cursor();

  let migrated = 0;
  for await (const note of cursor) {
    try {
      if (await migrateLegacyPdf(note)) migrated += 1;
    } catch (err) {
      console.error(`[NOTES] Could not migrate PDF for note ${note.id}:`, err.message);
    }
  }

  console.log(`[NOTES] Migrated ${migrated} legacy lecture PDF(s) to MongoDB GridFS.`);
  return migrated;
}

const upload = multer({
  dest: dir,
  fileFilter: (req, file, cb) => {
    const allowedMimeTypes = [
      "audio/mpeg",
      "audio/wav",
      "audio/x-wav",
      "audio/mp4",
      "audio/webm",
      "audio/ogg",
    ];

    const allowedExtension =
      /\.(mp3|wav|m4a|aac|flac|wma|webm|ogg|mp4|mov|avi|mkv|m4v|mpeg|mpg|3gp|wmv|flv|ts|mts|m2ts|vob)$/i.test(file.originalname);
    const isAudio = file.mimetype.startsWith("audio/");
    const isVideo = file.mimetype.startsWith("video/");

    if (
      allowedMimeTypes.includes(file.mimetype) ||
      isAudio ||
      isVideo ||
      allowedExtension
    ) {
      cb(null, true);
    } else {
      cb(new Error("Upload an audio or video file in a supported format."));
    }
  },
});

function serialize(note) {
  return {
    id: note.id,
    title: note.title,
    topic: note.topic,
    summary: note.summary,
    faculty_id: note.faculty_id,
    created_at: note.created_at,
    chunk_count: note.chunk_count,
    knowledge_base_id: note.knowledge_base_id,
    pdf_filename: pdfFilenameForTopic(note.topic, note.title),
    pdf_url: `/api/notes/${note.id}/download`,
  };
}

router.post(
  "/upload-audio",
  authRequired,
  role("faculty"),
  upload.single("audio_file"),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: "An audio or video file is required.",
      });
    }

    let storedPdfId = null;

    try {
      const ai = await postMultipart(
        "/notes/generate",
        "audio",
        req.file.path,
        {
          title: req.body.title || "Lecture",
          source_filename: req.file.originalname,
          source_mime_type: req.file.mimetype,
        },
        [req.file.originalname],
      );

      if (!ai || !ai.pdf_base64 || !ai.notes) {
        throw new Error(
          "AI service did not return complete lecture notes and PDF."
        );
      }

      const pdfBuffer = Buffer.from(ai.pdf_base64, "base64");

      if (
        pdfBuffer.length < 5 ||
        pdfBuffer.subarray(0, 5).toString("ascii") !== "%PDF-"
      ) {
        throw new Error(
          "AI service returned an invalid PDF."
        );
      }

      const noteTopic = ai.notes.topic || "Lecture";
      const pdfName = pdfFilenameForTopic(noteTopic, ai.notes.title || "Lecture Notes");
      storedPdfId = await storePdf(pdfBuffer, pdfName);

      const note = await LectureNote.create({
        faculty_id: req.currentUserId,
        title: ai.notes.title || req.body.title || "Lecture",
        topic: noteTopic,
        summary: ai.notes.overview || "",
        original_audio_filename: req.file.originalname,
        transcript_text: ai.transcript || "",
        pdf_filename: pdfName,
        pdf_gridfs_id: storedPdfId,
        knowledge_base_id: ai.knowledge_base_id,
        chunk_count: ai.chunk_count || 0,
      });

      return res.status(201).json({
        success: true,
        note: {
          ...serialize(note),
          created_at: note.created_at,
        },
      });
    } catch (err) {
      if (storedPdfId) {
        try {
          await getPdfBucket().delete(storedPdfId);
        } catch {}
      }

      return res.status(500).json({
        success: false,
        error:
          err.response?.data?.detail ||
          err.message ||
          "Failed to generate lecture notes.",
      });
    } finally {
      try {
        fs.unlinkSync(req.file.path);
      } catch {}
    }
  }
);

router.get(
  "/faculty",
  authRequired,
  role("faculty"),
  async (req, res) => {
    try {
      const notes = await LectureNote.find({ faculty_id: req.currentUserId })
        .populate("faculty_id", "name")
        .sort({ created_at: -1 });

      return res.json({
        success: true,
        notes: notes.map((note) => ({
          ...serialize(note),
          faculty_name: note.faculty_id?.name || "Faculty",
        })),
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: "Failed to load faculty notes.",
      });
    }
  }
);

router.get(
  "/student",
  authRequired,
  role("student"),
  async (req, res) => {
    try {
      const notes = await LectureNote.find()
        .populate("faculty_id", "name")
        .sort({ created_at: -1 });

      return res.json({
        success: true,
        notes: notes.map((note) => ({
          ...serialize(note),
          faculty_name: note.faculty_id?.name || "Faculty",
        })),
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: "Failed to load student notes.",
      });
    }
  }
);

router.delete(
  "/:id",
  authRequired,
  role("faculty"),
  async (req, res) => {
    try {
      const note = await LectureNote.findOne({
        _id: req.params.id,
        faculty_id: req.currentUserId,
      });

      if (!note) {
        return res.status(404).json({
          success: false,
          error: "Lecture note not found or you do not have permission to delete it.",
        });
      }

      if (note.knowledge_base_id) {
        await deleteFromAiService(
          `/knowledge/${encodeURIComponent(note.knowledge_base_id)}`,
        );
      }

      if (note.pdf_gridfs_id) {
        await getPdfBucket().delete(note.pdf_gridfs_id);
      }

      if (note.pdf_path) {
        const legacyPdfRoot = path.resolve(__dirname, "../../static/lecture_notes_pdfs");
        const legacyPdfPath = path.resolve(note.pdf_path);
        if (legacyPdfPath.startsWith(`${legacyPdfRoot}${path.sep}`)) {
          await fs.promises.unlink(legacyPdfPath).catch((err) => {
            if (err.code !== "ENOENT") throw err;
          });
        }
      }

      await note.deleteOne();
      return res.json({ success: true, message: "Lecture note deleted." });
    } catch (err) {
      console.error("[NOTES] Failed to delete lecture note:", err.message);
      return res.status(500).json({
        success: false,
        error: "Failed to delete lecture note.",
      });
    }
  }
);

router.get(
  "/:id/download",
  authRequired,
  async (req, res) => {
    try {
      const note = await LectureNote.findById(req.params.id);

      if (!note) {
        return res.status(404).json({
          success: false,
          error: "Lecture note not found.",
        });
      }

      if (
        req.currentUserRole === "faculty" &&
        String(note.faculty_id) !== String(req.currentUserId)
      ) {
        return res.status(403).json({ success: false, error: "Access denied." });
      }

      const allowLegacyMigration =
        process.env.MIGRATE_LEGACY_LECTURE_PDFS === "true";
      const fileId = note.pdf_gridfs_id ||
        (allowLegacyMigration ? await migrateLegacyPdf(note) : null);
      if (!fileId) {
        if (note.pdf_path && fs.existsSync(note.pdf_path)) {
          res.setHeader("Content-Type", "application/pdf");
          res.setHeader("Cache-Control", "private, no-store");
          res.setHeader(
            "Content-Disposition",
        `inline; filename*=UTF-8''${encodeURIComponent(pdfFilenameForTopic(note.topic, note.title))}`,
          );
          return res.sendFile(path.resolve(note.pdf_path));
        }
        return res.status(404).json({ success: false, error: "PDF is not available." });
      }

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader(
        "Content-Disposition",
        `inline; filename*=UTF-8''${encodeURIComponent(note.pdf_filename || "lecture-notes.pdf")}`
      );

      const download = getPdfBucket().openDownloadStream(fileId);
      download.once("error", (err) => {
        if (!res.headersSent) {
          res.status(404).json({ success: false, error: "Stored lecture PDF could not be found." });
        } else {
          res.destroy(err);
        }
      });
      return download.pipe(res);
    } catch (err) {
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          error: "Failed to download lecture notes.",
        });
      }
    }
  }
);

module.exports = router;
module.exports.migrateLegacyNotePdfs = migrateLegacyNotePdfs;
