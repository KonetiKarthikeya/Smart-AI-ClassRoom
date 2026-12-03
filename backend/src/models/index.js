const mongoose = require("mongoose");

/* =========================================================
   STUDENT PROFILE
========================================================= */

const studentSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },

  mis: {
    type: String,
    required: true,
    unique: true,
    index: true,
    match: /^\d{9}$/,
  },

  password_hash: {
    type: String,
    required: true,
  },

  last_seen_at: {
    type: Date,
    default: null,
  },

  created_at: {
    type: Date,
    default: Date.now,
  },
});

/* =========================================================
   FACULTY PROFILE
========================================================= */

const facultySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },

  faculty_code: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },

  password_hash: {
    type: String,
    required: true,
  },

  created_at: {
    type: Date,
    default: Date.now,
  },
});

/* =========================================================
   QUIZ SESSION
========================================================= */

const quizSessionSchema = new mongoose.Schema({
  session_code: {
    type: String,
    required: true,
    unique: true,
  },

  faculty_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "FacultyProfile",
    required: true,
    index: true,
  },

  source_type: {
    type: String,
    enum: ["pdf", "notes"],
    default: "pdf",
  },

  source_ids: {
    type: [String],
    default: [],
  },

  source_name: {
    type: String,
    default: "Quiz",
  },

  qr_url: {
    type: String,
    default: null,
  },

  pdf_filename: {
    type: String,
    default: null,
  },

  qr_code_path: {
    type: String,
    default: null,
  },

  created_at: {
    type: Date,
    default: Date.now,
  },

  /*
   * This is the quiz timer selected by faculty.
   *
   * IMPORTANT:
   * This is ALSO the live-session duration.
   *
   * There is NO separate session-duration value anymore.
   */
  timer_minutes: {
    type: Number,
    default: 10,
    min: 1,
    max: 240,
  },

  /*
   * Kept for compatibility with existing frontend/database data.
   *
   * Backend always sets this equal to timer_minutes.
   */
  session_duration_minutes: {
    type: Number,
    default: 10,
    min: 1,
    max: 240,
  },

  /*
   * Exact time when the live session expires.
   */
  expires_at: {
    type: Date,
    default: null,
    index: true,
  },

  mcq_weight: {
    type: Number,
    default: 70,
    min: 0,
    max: 100,
  },

  fill_weight: {
    type: Number,
    default: 30,
    min: 0,
    max: 100,
  },

  question_count: {
    type: Number,
    default: 0,
  },

  questions_generated: {
    type: Boolean,
    default: true,
  },

  is_active: {
    type: Boolean,
    default: true,
    index: true,
  },

  ended_at: {
    type: Date,
    default: null,
  },

  end_reason: {
    type: String,
    enum: ["manual", "duration_expired", null],
    default: null,
  },
});

/* =========================================================
   QUIZ QUESTION
========================================================= */

const quizQuestionSchema = new mongoose.Schema({
  session_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "QuizSession",
    required: true,
    index: true,
  },

  question_text: {
    type: String,
    required: true,
  },

  question_type: {
    type: String,
    enum: ["mcq", "fill_blank"],
    required: true,
  },

  options: {
    type: [String],
    default: [],
  },

  correct_answer: {
    type: String,
    required: true,
  },
});

/* =========================================================
   QUIZ ATTEMPT
========================================================= */

const quizAttemptSchema = new mongoose.Schema(
  {
    session_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QuizSession",
      required: true,
      index: true,
    },

    student_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StudentProfile",
      required: true,
      index: true,
    },

    mis: {
      type: String,
      default: "",
    },

    student_name: {
      type: String,
      default: "",
    },

    status: {
      type: String,

      enum: [
        "joined",
        "in_progress",
        "submitted",
        "auto_submitted",
      ],

      default: "joined",
    },

    /*
     * Answers are continuously saved while
     * the student is attempting the quiz.
     *
     * Example:
     *
     * {
     *   "questionId1": "Option A",
     *   "questionId2": "Logistic Regression"
     * }
     */
    answers: {
      type: Map,
      of: String,
      default: {},
    },

    score: {
      type: Number,
      default: 0,
    },

    total: {
      type: Number,
      default: 0,
    },

    warning_count: {
      type: Number,
      default: 0,
    },

    unfair_means: {
      type: Boolean,
      default: false,
    },

    started_at: {
      type: Date,
      default: Date.now,
    },

    submitted_at: {
      type: Date,
      default: null,
    },

    submission_reason: {
      type: String,
      default: "manual",
    },
  },

  {
    timestamps: true,
  },
);

quizAttemptSchema.index(
  {
    session_id: 1,
    student_id: 1,
  },
  {
    unique: true,
  },
);

/* =========================================================
   LECTURE NOTE
========================================================= */

const lectureNoteSchema = new mongoose.Schema({
  faculty_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "FacultyProfile",
    required: true,
    index: true,
  },

  title: String,

  topic: String,

  summary: String,

  original_audio_filename: String,

  transcript_text: String,

  pdf_filename: String,

  pdf_gridfs_id: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
  },

  pdf_path: String,

  knowledge_base_id: {
    type: String,
    index: true,
  },

  chunk_count: Number,

  created_at: {
    type: Date,
    default: Date.now,
  },
});

/* =========================================================
   STUDENT DOCUMENT
========================================================= */

const studentDocumentSchema = new mongoose.Schema({
  student_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "StudentProfile",
    index: true,
  },

  original_filename: String,

  stored_filename: String,

  knowledge_base_ids: [String],

  created_at: {
    type: Date,
    default: Date.now,
  },
});

/* =========================================================
   DOUBT CHAT SESSION
========================================================= */

const chatSessionSchema = new mongoose.Schema({
  student_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "StudentProfile",
    index: true,
  },

  knowledge_base_ids: [String],

  document_id: String,

  title: {
    type: String,
    default: "Knowledge Base Chat",
  },

  created_at: {
    type: Date,
    default: Date.now,
  },

  last_active_at: {
    type: Date,
    default: Date.now,
  },

  expires_at: {
    type: Date,

    default: () =>
      new Date(
        Date.now() +
          7 * 24 * 60 * 60 * 1000,
      ),
  },

  is_active: {
    type: Boolean,
    default: true,
  },
});

/* =========================================================
   CHAT MESSAGE
========================================================= */

const chatMessageSchema = new mongoose.Schema({
  session_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "ChatSession",
    index: true,
  },

  role: {
    type: String,
    enum: ["user", "assistant"],
    required: true,
  },

  content: String,

  sources: [String],

  created_at: {
    type: Date,
    default: Date.now,
  },
});

/* =========================================================
   MODELS
========================================================= */

const StudentProfile = mongoose.model(
  "StudentProfile",
  studentSchema,
);

const FacultyProfile = mongoose.model(
  "FacultyProfile",
  facultySchema,
);

const QuizSession = mongoose.model(
  "QuizSession",
  quizSessionSchema,
);

const QuizQuestion = mongoose.model(
  "QuizQuestion",
  quizQuestionSchema,
);

const QuizAttempt = mongoose.model(
  "QuizAttempt",
  quizAttemptSchema,
);

const LectureNote = mongoose.model(
  "LectureNote",
  lectureNoteSchema,
);

const StudentDocument = mongoose.model(
  "StudentDocument",
  studentDocumentSchema,
);

const ChatSession = mongoose.model(
  "ChatSession",
  chatSessionSchema,
);

const ChatMessage = mongoose.model(
  "ChatMessage",
  chatMessageSchema,
);

/* =========================================================
   EXPORT
========================================================= */

module.exports = {
  StudentProfile,
  FacultyProfile,
  QuizSession,
  QuizQuestion,
  QuizAttempt,
  LectureNote,
  StudentDocument,
  ChatSession,
  ChatMessage,
};
