const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { authRequired, role } = require("../middleware/auth");
const {
  LectureNote,
  ChatSession,
  ChatMessage,
  StudentDocument,
} = require("../models");
const { post, postMultipart } = require("../services/aiClient");
const router = express.Router();
const uploadDir = path.join(__dirname, "../../static/doubt");
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({ dest: uploadDir });
router.get("/documents", authRequired, role("student"), async (req, res) => {
  const docs = await StudentDocument.find({
    student_id: req.currentUserId,
  }).sort({ created_at: -1 });
  res.json({
    success: true,
    documents: docs.map((d) => ({
      id: d.id,
      original_filename: d.original_filename,
      knowledge_base_ids: d.knowledge_base_ids,
      created_at: d.created_at,
    })),
  });
});
router.post(
  "/upload-pdf",
  authRequired,
  role("student"),
  upload.single("pdf_file"),
  async (req, res) => {
    if (!req.file)
      return res
        .status(400)
        .json({ success: false, error: "PDF is required." });
    try {
      const ai = await postMultipart(
        "/knowledge/from-pdf",
        "pdf",
        req.file.path,
        {},
        [req.file.originalname],
      );
      const doc = await StudentDocument.create({
        student_id: req.currentUserId,
        original_filename: req.file.originalname,
        stored_filename: req.file.filename,
        knowledge_base_ids: [ai.knowledge_base_id],
      });
      res
        .status(201)
        .json({
          success: true,
          document_id: doc.id,
          knowledge_base_ids: doc.knowledge_base_ids,
          filename: doc.original_filename,
        });
    } catch (e) {
      res
        .status(500)
        .json({ success: false, error: e.response?.data?.detail || e.message });
    } finally {
      try {
        fs.unlinkSync(req.file.path);
      } catch {}
    }
  },
);
router.get("/notes", authRequired, role("student"), async (req, res) => {
  const notes = await LectureNote.find()
    .populate("faculty_id", "name")
    .sort({ created_at: -1 });
  res.json({
    success: true,
    notes: notes.map((n) => ({
      id: n.id,
      title: n.title,
      topic: n.topic,
      faculty_name: n.faculty_id?.name || "Faculty",
      knowledge_base_id: n.knowledge_base_id,
      created_at: n.created_at,
    })),
  });
});
router.post("/chat/create", authRequired, role("student"), async (req, res) => {
  try {
    let ids = Array.isArray(req.body.note_ids) ? req.body.note_ids : [];
    let kb = Array.isArray(req.body.knowledge_base_ids)
      ? req.body.knowledge_base_ids.filter(Boolean)
      : [];
    if (req.body.all_notes || req.body.all_sources)
      ids = (await LectureNote.find()).map((n) => n.id);
    if (ids.length) {
      const notes = await LectureNote.find({ _id: { $in: ids } });
      kb.push(...notes.map((n) => n.knowledge_base_id).filter(Boolean));
    }
    if (req.body.all_sources || (Array.isArray(req.body.document_ids) && req.body.document_ids.length)) {
      const docs = await StudentDocument.find({
        ...(req.body.all_sources ? {} : { _id: { $in: req.body.document_ids } }),
        student_id: req.currentUserId,
      });
      kb.push(...docs.flatMap((d) => d.knowledge_base_ids || []));
    }
    kb = [...new Set(kb)];
    const title = "New chat";
    const s = await ChatSession.create({
      student_id: req.currentUserId,
      document_id: ids.join(","),
      knowledge_base_ids: kb,
      title,
    });
    res.json({
      success: true,
      session_id: s.id,
      title: s.title,
      knowledge_base_ids: kb,
    });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});
router.post(
  "/chat/send",
  authRequired,
  role("student"),
  upload.array("attachments", 10),
  async (req, res) => {
    try {
      const files = req.files || [];
      const totalAttachmentBytes = files.reduce((total, file) => total + file.size, 0);
      if (totalAttachmentBytes > 20 * 1024 * 1024)
        return res.status(400).json({ success: false, error: "Combined attachments must be 20 MB or smaller." });
    const s = await ChatSession.findOne({
      _id: req.body.session_id,
      student_id: req.currentUserId,
      is_active: true,
    });
    if (!s)
      return res
        .status(404)
        .json({ success: false, error: "Chat session not found or expired." });
    const q = String(req.body.query || "").trim();
    if (!q)
      return res
        .status(400)
        .json({ success: false, error: "Question is required." });
    const attachmentNames = files.map((file) => file.originalname);
    const userMessage = attachmentNames.length ? `${q}\n[Attached: ${attachmentNames.join(", ")}]` : q;
    const isFirstMessage = !(await ChatMessage.exists({ session_id: s.id }));
    await ChatMessage.create({ session_id: s.id, role: "user", content: userMessage });
    const history = await ChatMessage.find({ session_id: s.id })
      .sort({ created_at: 1 })
      .limit(14);
    const chatContext = {
      question: q,
      knowledge_base_ids: s.knowledge_base_ids || [],
      history: history.map((m) => ({ role: m.role, content: m.content })),
      top_k: 6,
    };
    const ai = files.length
      ? await postMultipart("/doubt/with-file", "attachments", files.map((file) => file.path), {
          question: chatContext.question,
          knowledge_base_ids: JSON.stringify(chatContext.knowledge_base_ids),
          history: JSON.stringify(chatContext.history),
          top_k: chatContext.top_k,
        }, files.map((file) => file.originalname))
      : await post("/doubt", chatContext);
    const m = await ChatMessage.create({
      session_id: s.id,
      role: "assistant",
      content: ai.answer,
      sources: ai.sources || [],
    });
    s.last_active_at = new Date();
    if (isFirstMessage) s.title = (q || `About ${attachmentNames.join(", ")}`).slice(0, 48);
    await s.save();
    res.json({ success: true, answer: m.content, sources: m.sources });
  } catch (e) {
    res
      .status(500)
      .json({ success: false, error: e.response?.data?.detail || e.message });
    } finally {
      for (const file of req.files || []) {
        try { fs.unlinkSync(file.path); } catch {}
      }
    }
  },
);
router.get("/chat/history", authRequired, role("student"), async (req, res) => {
  const sessions = await ChatSession.find({
    student_id: req.currentUserId,
    is_active: true,
    expires_at: { $gt: new Date() },
  }).sort({ last_active_at: -1 });
  const out = [];
  for (const s of sessions) {
    out.push({
      id: s.id,
      title: s.title,
      created_at: s.created_at,
      last_active_at: s.last_active_at,
      message_count: await ChatMessage.countDocuments({ session_id: s.id }),
    });
  }
  res.json({ success: true, sessions: out });
});
router.get(
  "/chat/:id/messages",
  authRequired,
  role("student"),
  async (req, res) => {
    const s = await ChatSession.findOne({
      _id: req.params.id,
      student_id: req.currentUserId,
    });
    if (!s)
      return res
        .status(404)
        .json({ success: false, error: "Chat session not found." });
    const ms = await ChatMessage.find({ session_id: s.id }).sort({
      created_at: 1,
    });
    res.json({ success: true, title: s.title, messages: ms });
  },
);
router.get(
  "/chat/:id/download",
  authRequired,
  role("student"),
  async (req, res) => {
    const s = await ChatSession.findOne({
      _id: req.params.id,
      student_id: req.currentUserId,
    });
    if (!s)
      return res
        .status(404)
        .json({ success: false, error: "Chat session not found." });
    const ms = await ChatMessage.find({ session_id: s.id }).sort({
      created_at: 1,
    });
    const html = `<html><body><h1>${s.title}</h1>${ms.map((m) => `<h3>${m.role}</h3><p>${String(m.content).replace(/</g, "&lt;")}</p>`).join("")}</body></html>`;
    res.setHeader("Content-Type", "text/html");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="doubt-${s.id}.html"`,
    );
    res.send(html);
  },
);
module.exports = router;
