const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("node:os");
const net = require("node:net");
const QRCode = require("qrcode");

const { authRequired, role } = require("../middleware/auth");

const {
  QuizSession,
  QuizQuestion,
  QuizAttempt,
  StudentProfile,
  LectureNote,
} = require("../models");

const { postMultipart, post } = require("../services/aiClient");

const router = express.Router();

/* =========================================================
   PDF UPLOAD
========================================================= */

const uploadDir = path.join(__dirname, "../../static/quiz_uploads");
const quizExportDir = path.join(__dirname, "../../../quiz_exports");

fs.mkdirSync(uploadDir, {
  recursive: true,
});
fs.mkdirSync(quizExportDir, {
  recursive: true,
});

const upload = multer({
  dest: uploadDir,

  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed"));
    }
  },
});

/* =========================================================
   QR CODE
========================================================= */

async function qrFor(code) {
  /*
   * IMPORTANT:
   *
   * This must be the IP address of the computer
   * running Vite, not localhost.
   *
   * Example:
   *
   * PUBLIC_FRONTEND_URL=http://192.168.0.142:5173
   */

  const localAddresses = Object.entries(os.networkInterfaces())
    .flatMap(([name, addresses]) =>
      (addresses || [])
        .filter((address) =>
          (address.family === "IPv4" || address.family === 4) &&
          !address.internal &&
          net.isIPv4(address.address),
        )
        .map((address) => ({ name, address: address.address })),
    );

  const privateAddresses = localAddresses.filter(({ address }) => {
    const octets = address.split(".").map(Number);
    return (
      octets[0] === 10 ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168)
    );
  });

  const lanAddress =
    privateAddresses.find(({ name }) => /wi-?fi|wireless|wlan/i.test(name)) ||
    privateAddresses[0] ||
    localAddresses[0];

  const configuredBase = (
    process.env.PUBLIC_FRONTEND_URL || process.env.FRONTEND_URL || ""
  ).replace(/\/$/, "");

  let base = "";
  if (configuredBase) {
    try {
      const configuredUrl = new URL(configuredBase);
      const host = configuredUrl.hostname;
      const isLoopback = host === "localhost" || host === "127.0.0.1";
      const isStaleLanAddress =
        net.isIPv4(host) && !localAddresses.some((item) => item.address === host);

      if (!isLoopback && !isStaleLanAddress) {
        base = configuredUrl.origin;
      }
    } catch {
      // Fall back to the active LAN address for an invalid/stale setting.
    }
  }

  if (!base) {
    base = lanAddress
      ? `http://${lanAddress.address}:5173`
      : "http://192.168.0.142:5173";
  }

  const joinUrl = `${base}/student/join?session=${encodeURIComponent(code)}`;

  console.log(`[Quiz] QR join URL: ${joinUrl}`);

  return QRCode.toDataURL(joinUrl, {
    width: 360,
    margin: 2,
    errorCorrectionLevel: "M",
  });
}

/* =========================================================
   SESSION JSON
========================================================= */

function sessionJSON(session, extra = {}) {
  return {
    id: session.id,

    session_code: session.session_code,

    source_type: session.source_type,

    source_name: session.source_name,

    qr_url: session.qr_url,

    timer_minutes: session.timer_minutes,

    /*
     * Same as timer_minutes.
     */
    session_duration_minutes: session.session_duration_minutes,

    question_count: session.question_count,

    mcq_weight: session.mcq_weight,

    fill_weight: session.fill_weight,

    is_active: session.is_active,

    created_at: session.created_at,

    expires_at: session.expires_at,

    ended_at: session.ended_at,

    end_reason: session.end_reason,

    csv_export_url: session.is_active
      ? null
      : `/api/quiz/faculty/session/${encodeURIComponent(session.session_code)}/export.csv`,

    ...extra,
  };
}

function csvCell(value, { preserveNumericText = false } = {}) {
  let text = value == null ? "" : String(value);
  if (preserveNumericText && /^\d+$/.test(text)) {
    // Excel otherwise treats long MIS identifiers as numbers and may display
    // them in scientific notation. This formula returns the original text.
    text = `="${text}"`;
  } else if (/^\s*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

async function saveSessionCsv(session) {
  const attempts = await QuizAttempt.find({
    session_id: session._id,
  }).sort({ started_at: 1 });

  const header = [
    "Student Name",
    "MIS",
    "Session Code",
    "Quiz Title",
    "Status",
    "Score",
    "Total Questions",
    "Percentage",
    "Warnings",
    "Flagged for Unfair Means",
    "Started At",
    "Submitted At",
    "Submission Reason",
  ];

  const rows = attempts.map((attempt) => {
    const percentage = attempt.total
      ? Math.round(((attempt.score || 0) / attempt.total) * 100)
      : 0;

    return [
      attempt.student_name,
      attempt.mis,
      session.session_code,
      session.source_name,
      attempt.status,
      attempt.score,
      attempt.total,
      `${percentage}%`,
      attempt.warning_count,
      attempt.unfair_means ? "Yes" : "No",
      attempt.started_at?.toISOString(),
      attempt.submitted_at?.toISOString(),
      attempt.submission_reason,
    ];
  });

  const fileName = `quiz_${session.session_code}.csv`;
  const filePath = path.join(quizExportDir, fileName);
  const csv = [header, ...rows]
    .map((row, rowIndex) =>
      row
        .map((value, columnIndex) =>
          csvCell(value, {
            preserveNumericText: rowIndex > 0 && columnIndex === 1,
          }),
        )
        .join(","),
    )
    .join("\r\n");

  fs.writeFileSync(filePath, `\uFEFF${csv}\r\n`, "utf8");
  return { fileName, filePath, rowCount: rows.length };
}

/* =========================================================
   NORMALIZE ANSWER
========================================================= */

function normalizeAnswer(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/* =========================================================
   GRADE ATTEMPT
========================================================= */

async function gradeAttempt(attempt, sessionQuestions, reason) {
  const answers =
    attempt.answers instanceof Map
      ? Object.fromEntries(attempt.answers.entries())
      : attempt.answers || {};

  let score = 0;

  const saved = {};

  for (const question of sessionQuestions) {
    const answer = String(answers[question.id] ?? "").trim();

    saved[question.id] = answer;

    const correct = String(question.correct_answer ?? "").trim();

    if (answer && normalizeAnswer(answer) === normalizeAnswer(correct)) {
      score++;
    }
  }

  const now = new Date();

  attempt.answers = saved;

  attempt.score = score;

  attempt.total = sessionQuestions.length;

  attempt.status = reason === "manual" ? "auto_submitted" : "auto_submitted";

  attempt.submission_reason = reason;

  attempt.submitted_at = now;

  attempt.unfair_means = attempt.unfair_means || attempt.warning_count >= 2;

  await attempt.save();

  return attempt;
}

/* =========================================================
   END SESSION
========================================================= */

async function endSession(session, reason = "duration_expired") {
  if (!session || !session.is_active) {
    return {
      ended: false,
      autoSubmitted: 0,
    };
  }

  const now = new Date();

  /*
   * Close the session first.
   */
  session.is_active = false;

  session.ended_at = now;

  session.end_reason = reason;

  await session.save();

  /*
   * Load all questions once.
   */
  const questions = await QuizQuestion.find({
    session_id: session._id,
  });

  /*
   * Find students who have not submitted.
   */
  const attempts = await QuizAttempt.find({
    session_id: session._id,

    submitted_at: {
      $exists: false,
    },

    status: {
      $in: ["joined", "in_progress"],
    },
  });

  /*
   * Grade every pending attempt.
   */
  for (const attempt of attempts) {
    try {
      await gradeAttempt(
        attempt,
        questions,
        reason === "manual" ? "faculty_end" : "session_duration_expired",
      );
    } catch (error) {
      console.error(
        `[Quiz] Could not auto-grade attempt ${attempt.id}:`,
        error.message,
      );
    }
  }

  let csvExport = null;
  try {
    csvExport = await saveSessionCsv(session);
  } catch (error) {
    console.error(
      `[Quiz] Could not save CSV export for ${session.session_code}:`,
      error.message,
    );
  }

  console.log(
    `[Quiz] Session ${session.session_code} ended. Reason=${reason}. Auto-submitted=${attempts.length}`,
  );

  return {
    ended: true,
    autoSubmitted: attempts.length,
    csvExport,
  };
}

/* =========================================================
   AUTOMATIC SESSION EXPIRATION
========================================================= */

async function endExpiredSessions() {
  try {
    const now = new Date();

    const expiredSessions = await QuizSession.find({
      is_active: true,

      expires_at: {
        $lte: now,
      },
    });

    for (const session of expiredSessions) {
      await endSession(session, "duration_expired");
    }
  } catch (error) {
    console.error("[Quiz] Session expiration error:", error.message);
  }
}

/* =========================================================
   UNIQUE SESSION CODE
========================================================= */

async function uniqueCode() {
  for (let i = 0; i < 10; i++) {
    const code = crypto.randomBytes(4).toString("hex").toUpperCase();

    const exists = await QuizSession.exists({
      session_code: code,
    });

    if (!exists) {
      return code;
    }
  }

  throw new Error("Could not create session code");
}

/* =========================================================
   NUMBER HELPER
========================================================= */

function numberOrDefault(value, fallback) {
  const n = Number(value);

  return Number.isFinite(n) ? n : fallback;
}

/* =========================================================
   VALIDATE WEIGHTS
========================================================= */

function validateWeights(mcq, fill) {
  const m = Number(mcq);

  const f = Number(fill);

  return (
    Number.isFinite(m) &&
    Number.isFinite(f) &&
    m >= 0 &&
    m <= 100 &&
    f >= 0 &&
    f <= 100 &&
    m + f === 100
  );
}

/* =========================================================
   CREATE SESSION
========================================================= */

async function createSession(req, ai, meta) {
  const code = await uniqueCode();

  const createdAt = new Date();

  /*
   * IMPORTANT:
   *
   * Quiz Timer is the ONLY duration.
   *
   * Live session duration =
   * Quiz Timer.
   */
  const timerMinutes = Math.min(
    240,
    Math.max(1, numberOrDefault(meta.timer_minutes, 10)),
  );

  const sessionDurationMinutes = timerMinutes;

  const expiresAt = new Date(
    createdAt.getTime() + sessionDurationMinutes * 60 * 1000,
  );

  const mcqWeight = Number(meta.mcq_weight);

  const fillWeight = Number(meta.fill_weight);

  if (!validateWeights(mcqWeight, fillWeight)) {
    throw new Error("MCQ and fill weights must total exactly 100.");
  }

  const session = await QuizSession.create({
    faculty_id: req.currentUserId,

    session_code: code,

    source_type: meta.source_type,

    source_ids: meta.source_ids || [],

    source_name: meta.source_name,

    qr_url: await qrFor(code),

    timer_minutes: timerMinutes,

    /*
     * Same value.
     */
    session_duration_minutes: sessionDurationMinutes,

    created_at: createdAt,

    expires_at: expiresAt,

    mcq_weight: mcqWeight,

    fill_weight: fillWeight,

    question_count: ai.questions.length,

    is_active: true,

    questions_generated: true,
  });

  await QuizQuestion.insertMany(
    ai.questions.map((q) => ({
      session_id: session._id,

      question_text: q.question_text,

      question_type: q.question_type,

      options: Array.isArray(q.options) ? q.options : [],

      correct_answer: String(q.correct_answer ?? ""),
    })),
  );

  return session;
}

/* =========================================================
   CREATE QUIZ FROM PDF
========================================================= */

router.post(
  "/from-pdf",

  authRequired,

  role("faculty"),

  upload.array("pdf_files", 10),

  async (req, res) => {
    if (!req.files?.length) {
      return res.status(400).json({
        success: false,
        error: "At least one PDF file is required.",
      });
    }

    try {
      const count = Math.min(
        100,
        Math.max(5, numberOrDefault(req.body.count, 20)),
      );

      /*
       * DO NOT use:
       *
       * Number(...) || 70
       *
       * because 0 is valid.
       */
      const mcq = numberOrDefault(req.body.mcq_weight, 70);

      const fill = numberOrDefault(req.body.fill_weight, 30);

      if (!validateWeights(mcq, fill)) {
        return res.status(400).json({
          success: false,

          error: "MCQ and fill weights must total exactly 100.",
        });
      }

      const timer = numberOrDefault(req.body.timer_minutes, 10);

      const ai = await postMultipart(
        "/quiz/from-pdf",

        "pdfs",

        req.files.map((file) => file.path),

        {
          count,

          mcq_weight: mcq,

          fill_weight: fill,
        },
        req.files.map((file) => file.originalname),
      );

      const session = await createSession(
        req,

        ai,

        {
          source_type: "pdf",

          source_name: req.files.map((file) => file.originalname).join(", "),

          mcq_weight: mcq,

          fill_weight: fill,

          timer_minutes: timer,
        },
      );

      return res.status(201).json({
        success: true,

        session: sessionJSON(session),

        questions_count: ai.questions.length,
      });
    } catch (error) {
      console.error("[Quiz] PDF generation error:", error);

      return res.status(500).json({
        success: false,

        error: error.response?.data?.detail || error.message,
      });
    } finally {
      for (const file of req.files || []) {
        try {
          fs.unlinkSync(file.path);
        } catch {}
      }
    }
  },
);

/* =========================================================
   CREATE QUIZ FROM PREVIOUS NOTES
========================================================= */

router.post(
  "/from-notes",

  authRequired,

  role("faculty"),

  async (req, res) => {
    try {
      const ids = Array.isArray(req.body.note_ids) ? req.body.note_ids : [];

      if (!ids.length) {
        return res.status(400).json({
          success: false,

          error: "Select at least one previous lecture note.",
        });
      }

      const notes = await LectureNote.find({
        faculty_id: req.currentUserId,

        _id: {
          $in: ids,
        },
      });

      if (notes.length !== ids.length) {
        return res.status(403).json({
          success: false,

          error: "One or more selected notes are not owned by you.",
        });
      }

      const count = Math.min(
        100,
        Math.max(5, numberOrDefault(req.body.count, 20)),
      );

      const mcq = numberOrDefault(req.body.mcq_weight, 70);

      const fill = numberOrDefault(req.body.fill_weight, 30);

      if (!validateWeights(mcq, fill)) {
        return res.status(400).json({
          success: false,

          error: "MCQ and fill weights must total exactly 100.",
        });
      }

      const knowledgeBaseIds = notes
        .map((note) => note.knowledge_base_id)
        .filter(Boolean);

      if (!knowledgeBaseIds.length) {
        return res.status(400).json({
          success: false,

          error: "Selected lecture notes do not have Knowledge Base data.",
        });
      }

      const ai = await post(
        "/quiz/from-knowledge",

        {
          knowledge_base_ids: knowledgeBaseIds,

          count,

          mcq_weight: mcq,

          fill_weight: fill,
        },
      );

      const session = await createSession(
        req,

        ai,

        {
          source_type: "notes",

          source_ids: ids,

          source_name: notes.map((n) => n.title).join(" + "),

          mcq_weight: mcq,

          fill_weight: fill,

          timer_minutes: numberOrDefault(req.body.timer_minutes, 10),
        },
      );

      return res.status(201).json({
        success: true,

        session: sessionJSON(session),

        questions_count: ai.questions.length,
      });
    } catch (error) {
      console.error("[Quiz] Notes quiz generation error:", error);

      return res.status(500).json({
        success: false,

        error: error.response?.data?.detail || error.message,
      });
    }
  },
);

/* =========================================================
   ACTIVE QUIZZES
========================================================= */

router.get(
  "/active",

  authRequired,

  async (req, res) => {
    try {
      await endExpiredSessions();

      const filter =
        req.currentUserRole === "faculty"
          ? {
              faculty_id: req.currentUserId,

              is_active: true,
            }
          : {
              is_active: true,
            };

      const sessions = await QuizSession.find(filter).sort({
        created_at: -1,
      });

      const output = [];

      for (const session of sessions) {
        const attempts = await QuizAttempt.find({
          session_id: session._id,
        });

        output.push(
          sessionJSON(session, {
            joined_count: attempts.length,

            submitted_count: attempts.filter((a) => !!a.submitted_at).length,

            attempting_count: attempts.filter((a) => !a.submitted_at).length,
          }),
        );
      }

      return res.json({
        success: true,
        sessions: output,
      });
    } catch (error) {
      console.error("[Quiz] Active sessions error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to load active quiz sessions.",
      });
    }
  },
);

/* =========================================================
   FACULTY SESSION DETAILS
========================================================= */

router.get(
  "/faculty/session/:code",

  authRequired,

  role("faculty"),

  async (req, res) => {
    try {
      await endExpiredSessions();

      const session = await QuizSession.findOne({
        session_code: req.params.code,

        faculty_id: req.currentUserId,
      });

      if (!session) {
        return res.status(404).json({
          success: false,
          error: "Session not found.",
        });
      }

      const attempts = await QuizAttempt.find({
        session_id: session._id,
      }).sort({
        started_at: 1,
      });

      return res.json({
        success: true,

        session: sessionJSON(session),

        students: attempts,
      });
    } catch (error) {
      console.error("[Quiz] Faculty session details error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to load session details.",
      });
    }
  },
);

/* =========================================================
   DOWNLOAD SESSION RESULTS CSV
========================================================= */

router.get(
  "/faculty/session/:code/export.csv",

  authRequired,

  role("faculty"),

  async (req, res) => {
    try {
      const session = await QuizSession.findOne({
        session_code: req.params.code,
        faculty_id: req.currentUserId,
      });

      if (!session) {
        return res.status(404).json({
          success: false,
          error: "Session not found.",
        });
      }

      if (session.is_active) {
        return res.status(409).json({
          success: false,
          error: "End the quiz before exporting its results.",
        });
      }

      const csv = await saveSessionCsv(session);
      return res.download(csv.filePath, csv.fileName, (error) => {
        if (error && !res.headersSent) {
          console.error("[Quiz] CSV download error:", error);
          res.status(500).json({
            success: false,
            error: "Could not download the quiz results CSV.",
          });
        }
      });
    } catch (error) {
      console.error("[Quiz] CSV export error:", error);
      return res.status(500).json({
        success: false,
        error: "Could not create the quiz results CSV.",
      });
    }
  },
);

/* =========================================================
   MANUAL END SESSION
========================================================= */

router.post(
  "/session/:code/end",

  authRequired,

  role("faculty"),

  async (req, res) => {
    try {
      const session = await QuizSession.findOne({
        session_code: req.params.code,

        faculty_id: req.currentUserId,
      });

      if (!session) {
        return res.status(404).json({
          success: false,
          error: "Session not found.",
        });
      }

      if (!session.is_active) {
        return res.json({
          success: true,

          already_ended: true,

          message: "Quiz session has already ended.",

          session: sessionJSON(session),
        });
      }

      const result = await endSession(session, "manual");

      return res.json({
        success: true,

        message: "Quiz session ended successfully.",

        auto_submitted: result.autoSubmitted,

        session: sessionJSON(session),
      });
    } catch (error) {
      console.error("[Quiz] Manual session end error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to end quiz session.",
      });
    }
  },
);

/* =========================================================
   STUDENT JOIN
========================================================= */

router.post(
  "/join",

  authRequired,

  role("student"),

  async (req, res) => {
    try {
      const code = String(req.body.session_code || "")
        .trim()
        .toUpperCase();

      if (!code) {
        return res.status(400).json({
          success: false,

          error: "Session code is required.",
        });
      }

      /*
       * Make sure expired sessions
       * are closed before joining.
       */
      await endExpiredSessions();

      const session = await QuizSession.findOne({
        session_code: code,
      });

      if (!session) {
        return res.status(404).json({
          success: false,

          error: "Quiz session not found.",
        });
      }

      if (!session.is_active) {
        return res.status(403).json({
          success: false,

          error: "This quiz session has ended.",
        });
      }

      /*
       * Extra expiration protection.
       */
      if (session.expires_at && new Date() >= new Date(session.expires_at)) {
        await endSession(session, "duration_expired");

        return res.status(403).json({
          success: false,

          error: "This quiz session has ended.",
        });
      }

      let attempt = await QuizAttempt.findOne({
        session_id: session._id,

        student_id: req.currentUserId,
      });

      if (attempt?.submitted_at) {
        return res.status(409).json({
          success: false,

          error: "You already submitted this quiz.",
        });
      }

      if (!attempt) {
        const profile = await StudentProfile.findById(req.currentUserId);

        if (!profile) {
          return res.status(404).json({
            success: false,

            error: "Student profile not found.",
          });
        }

        attempt = await QuizAttempt.create({
          session_id: session._id,

          student_id: req.currentUserId,

          mis: profile.mis,

          student_name: profile.name,

          status: "in_progress",

          total: session.question_count,
        });
      } else if (attempt.status === "joined") {
        attempt.status = "in_progress";

        await attempt.save();
      }

      return res.json({
        success: true,

        attempt_id: attempt.id,

        session_id: session.id,

        session_code: session.session_code,

        timer_minutes: session.timer_minutes,

        /*
         * Same as timer_minutes.
         */
        session_duration_minutes: session.session_duration_minutes,

        expires_at: session.expires_at,

        qr_url: session.qr_url,
      });
    } catch (error) {
      console.error("[Quiz] Join error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to join quiz session.",
      });
    }
  },
);

/* =========================================================
   GET QUIZ
========================================================= */

router.get(
  "/take/:attemptId",

  authRequired,

  role("student"),

  async (req, res) => {
    try {
      await endExpiredSessions();

      const attempt = await QuizAttempt.findOne({
        _id: req.params.attemptId,

        student_id: req.currentUserId,
      });

      if (!attempt) {
        return res.status(404).json({
          success: false,

          error: "Attempt not found.",
        });
      }

      if (attempt.submitted_at) {
        return res.status(409).json({
          success: false,

          error: "This attempt has already been submitted.",
        });
      }

      const session = await QuizSession.findById(attempt.session_id);

      if (!session) {
        return res.status(404).json({
          success: false,

          error: "Quiz session not found.",
        });
      }

      if (!session.is_active) {
        return res.status(403).json({
          success: false,

          error: "This quiz session has ended.",
        });
      }

      const questions = await QuizQuestion.find({
        session_id: attempt.session_id,
      }).select("-correct_answer");

      return res.json({
        success: true,

        attempt: {
          id: attempt.id,

          session_id: attempt.session_id,

          student_name: attempt.student_name,

          started_at: attempt.started_at,

          warning_count: attempt.warning_count,

          status: attempt.status,

          session_expires_at: session.expires_at,

          timer_minutes: session.timer_minutes,

          /*
           * Send previously saved answers
           * so refresh/reload doesn't lose them.
           */
          answers:
            attempt.answers instanceof Map
              ? Object.fromEntries(attempt.answers.entries())
              : attempt.answers || {},
        },

        questions: questions.map((q) => ({
          id: q.id,

          text: q.question_text,

          type: q.question_type,

          options: q.options,
        })),
      });
    } catch (error) {
      console.error("[Quiz] Take quiz error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to load quiz.",
      });
    }
  },
);

/* =========================================================
   SAVE ANSWERS
========================================================= */

router.put(
  "/answers/:attemptId",

  authRequired,

  role("student"),

  async (req, res) => {
    try {
      const attempt = await QuizAttempt.findOne({
        _id: req.params.attemptId,

        student_id: req.currentUserId,
      });

      if (!attempt) {
        return res.status(404).json({
          success: false,

          error: "Attempt not found.",
        });
      }

      if (attempt.submitted_at) {
        return res.status(409).json({
          success: false,

          error: "This attempt has already been submitted.",
        });
      }

      const session = await QuizSession.findById(attempt.session_id);

      if (!session) {
        return res.status(404).json({
          success: false,

          error: "Quiz session not found.",
        });
      }

      if (
        !session.is_active ||
        (session.expires_at && new Date() >= new Date(session.expires_at))
      ) {
        if (session.is_active) {
          await endSession(session, "duration_expired");
        }

        return res.status(403).json({
          success: false,

          error: "Quiz session has ended.",
        });
      }

      const answers =
        req.body.answers && typeof req.body.answers === "object"
          ? req.body.answers
          : {};

      const saved = {};

      for (const [questionId, value] of Object.entries(answers)) {
        saved[questionId] = String(value ?? "").trim();
      }

      attempt.answers = saved;

      await attempt.save();

      return res.json({
        success: true,
        saved: true,
      });
    } catch (error) {
      console.error("[Quiz] Save answers error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to save answers.",
      });
    }
  },
);

/* =========================================================
   SUBMIT QUIZ
========================================================= */

router.post(
  "/submit/:attemptId",

  authRequired,

  role("student"),

  async (req, res) => {
    try {
      const attempt = await QuizAttempt.findOne({
        _id: req.params.attemptId,

        student_id: req.currentUserId,
      });

      if (!attempt) {
        return res.status(404).json({
          success: false,

          error: "Attempt not found.",
        });
      }

      if (attempt.submitted_at) {
        return res.json({
          success: true,

          already_submitted: true,

          score: attempt.score,

          total: attempt.total,

          percentage: attempt.total
            ? Math.round((attempt.score / attempt.total) * 100)
            : 0,
        });
      }

      const session = await QuizSession.findById(attempt.session_id);

      if (!session) {
        return res.status(404).json({
          success: false,

          error: "Quiz session not found.",
        });
      }

      /*
       * If the session expired between
       * the last interval and submit request,
       * automatically end it.
       */
      if (
        session.is_active &&
        session.expires_at &&
        new Date() >= new Date(session.expires_at)
      ) {
        await endSession(session, "duration_expired");

        const refreshed = await QuizAttempt.findById(attempt._id);

        return res.json({
          success: true,

          already_submitted: true,

          score: refreshed.score,

          total: refreshed.total,

          percentage: refreshed.total
            ? Math.round((refreshed.score / refreshed.total) * 100)
            : 0,
        });
      }

      const questions = await QuizQuestion.find({
        session_id: attempt.session_id,
      });

      /*
       * If request contains answers,
       * use them and save them.
       *
       * Otherwise use autosaved answers.
       */
      let answers =
        attempt.answers instanceof Map
          ? Object.fromEntries(attempt.answers.entries())
          : attempt.answers || {};

      if (req.body.answers && typeof req.body.answers === "object") {
        answers = req.body.answers;
      }

      attempt.answers = answers;

      const reason = req.body.reason || "manual";

      await gradeAttempt(
        attempt,
        questions,
        reason === "manual" ? "manual" : reason,
      );

      /*
       * Normal manual submission should
       * remain "submitted", not auto_submitted.
       */
      if (reason === "manual") {
        attempt.status = "submitted";

        attempt.submission_reason = "manual";

        await attempt.save();
      }

      return res.json({
        success: true,

        score: attempt.score,

        total: attempt.total,

        percentage: attempt.total
          ? Math.round((attempt.score / attempt.total) * 100)
          : 0,

        warning_count: attempt.warning_count,

        unfair_means: attempt.unfair_means,

        submission_reason: attempt.submission_reason,
      });
    } catch (error) {
      console.error("[Quiz] Submit error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to submit quiz.",
      });
    }
  },
);

/* =========================================================
   PROCTORING WARNING
========================================================= */

router.post(
  "/warn/:attemptId",

  authRequired,

  role("student"),

  async (req, res) => {
    try {
      const attempt = await QuizAttempt.findOne({
        _id: req.params.attemptId,

        student_id: req.currentUserId,
      });

      if (!attempt || attempt.submitted_at) {
        return res.status(404).json({
          success: false,

          error: "Active attempt not found.",
        });
      }

      attempt.warning_count = (attempt.warning_count || 0) + 1;

      if (attempt.warning_count >= 2) {
        attempt.unfair_means = true;
      }

      await attempt.save();

      return res.json({
        success: true,

        warning_count: attempt.warning_count,

        auto_submit: attempt.warning_count >= 2,
      });
    } catch (error) {
      console.error("[Quiz] Warning error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to record warning.",
      });
    }
  },
);

/* =========================================================
   STUDENT RESULTS
========================================================= */

router.get(
  "/student/results",

  authRequired,

  role("student"),

  async (req, res) => {
    try {
      const rows = await QuizAttempt.find({
        student_id: req.currentUserId,
      }).sort({
        createdAt: -1,
      });

      const results = [];

      for (const attempt of rows) {
        const session = await QuizSession.findById(attempt.session_id);

        results.push({
          id: attempt.id,

          session_code: session?.session_code || "",

          source_name: session?.source_name || "Quiz",

          status: attempt.status,

          score: attempt.score,

          total: attempt.total,

          percentage: attempt.total
            ? Math.round((attempt.score / attempt.total) * 100)
            : 0,

          warning_count: attempt.warning_count,

          unfair_means: attempt.unfair_means,

          started_at: attempt.started_at,

          submitted_at: attempt.submitted_at,

          submission_reason: attempt.submission_reason,
        });
      }

      const completed = results.filter((row) => row.submitted_at);

      const average = completed.length
        ? Math.round(
            completed.reduce((sum, row) => sum + row.percentage, 0) /
              completed.length,
          )
        : 0;

      return res.json({
        success: true,

        results,

        summary: {
          attempts: results.length,

          submitted: completed.length,

          average_percentage: average,
        },
      });
    } catch (error) {
      console.error("[Quiz] Student results error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to load student results.",
      });
    }
  },
);

/* =========================================================
   FACULTY DASHBOARD / TRACKING
========================================================= */

router.get(
  "/faculty/dashboard",

  authRequired,

  role("faculty"),

  async (req, res) => {
    try {
      await endExpiredSessions();

      const sessions = await QuizSession.find({
        faculty_id: req.currentUserId,
      }).sort({
        created_at: -1,
      });

      const sessionIds = sessions.map((session) => session._id);

      const attempts = await QuizAttempt.find({
        session_id: {
          $in: sessionIds,
        },
      }).sort({
        updatedAt: -1,
      });

      const students = await StudentProfile.find().sort({
        name: 1,
      });

      const byStudent = new Map(
        students.map((profile) => [
          String(profile._id),

          {
            student_id: profile.id,

            mis: profile.mis,

            name: profile.name,

            attempts: 0,

            submitted: 0,

            total_marks: 0,

            total_questions: 0,

            avg_percentage: 0,

            last_activity: profile.last_seen_at,

            online:
              !!profile.last_seen_at &&
              Date.now() - new Date(profile.last_seen_at).getTime() < 90000,

            quiz_history: [],
          },
        ]),
      );

      for (const attempt of attempts) {
        const key = String(attempt.student_id);

        const student = byStudent.get(key) || {
          student_id: key,

          mis: attempt.mis,

          name: attempt.student_name || "Student",

          attempts: 0,

          submitted: 0,

          total_marks: 0,

          total_questions: 0,

          avg_percentage: 0,

          last_activity: attempt.updatedAt || attempt.started_at,

          online: false,

          quiz_history: [],
        };

        const session = sessions.find(
          (item) => String(item._id) === String(attempt.session_id),
        );

        student.attempts++;

        if (attempt.submitted_at) {
          student.submitted++;

          student.total_marks += attempt.score || 0;

          student.total_questions += attempt.total || 0;
        }

        student.last_activity = attempt.updatedAt || attempt.started_at;

        student.quiz_history.push({
          session_code: session?.session_code || "",

          source_name: session?.source_name || "Quiz",

          score: attempt.score,

          total: attempt.total,

          percentage: attempt.total
            ? Math.round(((attempt.score || 0) / attempt.total) * 100)
            : 0,

          status: attempt.status,

          warning_count: attempt.warning_count,

          submitted_at: attempt.submitted_at,

          submission_reason: attempt.submission_reason,
        });

        byStudent.set(key, student);
      }

      const studentRows = [...byStudent.values()].map((student) => ({
        ...student,

        avg_percentage: student.total_questions
          ? Math.round((student.total_marks / student.total_questions) * 100)
          : 0,

        quiz_history: student.quiz_history.slice(0, 20),
      }));

      return res.json({
        success: true,

        active_sessions: sessions
          .filter((session) => session.is_active)
          .map((session) => sessionJSON(session)),

        sessions: sessions.map((session) => sessionJSON(session)),

        students: studentRows,
      });
    } catch (error) {
      console.error("[Quiz] Faculty dashboard error:", error);

      return res.status(500).json({
        success: false,

        error: "Failed to load faculty dashboard.",
      });
    }
  },
);

/* =========================================================
   AUTOMATIC CHECK EVERY 5 SECONDS
========================================================= */

setInterval(endExpiredSessions, 5000);

/* =========================================================
   EXPORT
========================================================= */

module.exports = router;
