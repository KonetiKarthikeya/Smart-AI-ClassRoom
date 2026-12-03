const express = require("express");
const bcrypt = require("bcryptjs");

const { StudentProfile, FacultyProfile } = require("../models");

const { generateToken } = require("../middleware/auth");

const router = express.Router();

/*
 * =========================================================
 * ERROR HELPER
 * =========================================================
 */
function fail(res, message, statusCode = 400) {
  return res.status(statusCode).json({
    success: false,
    error: message,
  });
}

/*
 * =========================================================
 * STUDENT REGISTER
 * =========================================================
 *
 * Student MIS:
 *
 * exactly 9 digits
 *
 * Example:
 * 112415114
 */
router.post("/student/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();

    const mis = String(req.body.mis || "").trim();

    const password = String(req.body.password || "");

    /*
     * Validate name.
     */
    if (!name) {
      return fail(res, "Student name is required.");
    }

    /*
     * Validate exactly 9 numeric digits.
     */
    if (!/^\d{9}$/.test(mis)) {
      return fail(res, "Student MIS must be exactly 9 numeric digits.");
    }

    /*
     * Validate password.
     */
    if (password.length < 6) {
      return fail(res, "Password must contain at least 6 characters.");
    }

    /*
     * Check duplicate MIS.
     */
    const existing = await StudentProfile.exists({
      mis,
    });

    if (existing) {
      return fail(res, "This 9-digit MIS is already registered.", 409);
    }

    /*
     * Hash password.
     */
    const passwordHash = await bcrypt.hash(password, 10);

    /*
     * Create student.
     */
    const student = await StudentProfile.create({
      name,
      mis,
      password_hash: passwordHash,
      last_seen_at: new Date(),
    });

    /*
     * Create JWT.
     *
     * IMPORTANT:
     * Use generateToken(), not sign().
     */
    const token = generateToken(student._id, student.mis, "student");

    return res.status(201).json({
      success: true,
      token,
      role: "student",
      user_id: student.id,
      name: student.name,
      mis: student.mis,
    });
  } catch (error) {
    console.error("[AUTH] Student registration error:", error);

    /*
     * Mongo duplicate-key protection.
     */
    if (error.code === 11000) {
      return fail(res, "This MIS is already registered.", 409);
    }

    return fail(res, error.message || "Student registration failed.", 500);
  }
});

/*
 * =========================================================
 * STUDENT LOGIN
 * =========================================================
 */
router.post("/student/login", async (req, res) => {
  try {
    const mis = String(req.body.mis || "").trim();

    const password = String(req.body.password || "");

    if (!/^\d{9}$/.test(mis)) {
      return fail(res, "Student MIS must be exactly 9 numeric digits.", 400);
    }

    if (!password) {
      return fail(res, "Password is required.", 400);
    }

    /*
     * Find student.
     */
    const student = await StudentProfile.findOne({
      mis,
    });

    if (!student) {
      return fail(res, "Invalid MIS or password.", 401);
    }

    /*
     * Compare password.
     */
    const validPassword = await bcrypt.compare(password, student.password_hash);

    if (!validPassword) {
      return fail(res, "Invalid MIS or password.", 401);
    }

    /*
     * Update online activity.
     */
    student.last_seen_at = new Date();

    await student.save();

    /*
     * Create fresh JWT.
     */
    const token = generateToken(student._id, student.mis, "student");

    return res.json({
      success: true,
      token,
      role: "student",
      user_id: student.id,
      name: student.name,
      mis: student.mis,
    });
  } catch (error) {
    console.error("[AUTH] Student login error:", error);

    return fail(res, error.message || "Student login failed.", 500);
  }
});

/*
 * =========================================================
 * FACULTY REGISTER
 * =========================================================
 */
router.post("/faculty/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();

    const facultyCode = String(req.body.faculty_code || "")
      .trim()
      .toUpperCase();

    const password = String(req.body.password || "");

    if (!name) {
      return fail(res, "Faculty name is required.");
    }

    if (!facultyCode) {
      return fail(res, "Faculty ID is required.");
    }

    if (password.length < 6) {
      return fail(res, "Password must contain at least 6 characters.");
    }

    /*
     * Check duplicate Faculty ID.
     */
    const existing = await FacultyProfile.exists({
      faculty_code: facultyCode,
    });

    if (existing) {
      return fail(res, "Faculty ID already registered.", 409);
    }

    /*
     * Hash password.
     */
    const passwordHash = await bcrypt.hash(password, 10);

    /*
     * Create faculty.
     */
    const faculty = await FacultyProfile.create({
      name,
      faculty_code: facultyCode,
      password_hash: passwordHash,
    });

    /*
     * Create JWT.
     *
     * IMPORTANT:
     * generateToken(), not sign().
     */
    const token = generateToken(faculty._id, faculty.faculty_code, "faculty");

    return res.status(201).json({
      success: true,
      token,
      role: "faculty",
      user_id: faculty.id,
      name: faculty.name,
      faculty_code: faculty.faculty_code,
    });
  } catch (error) {
    console.error("[AUTH] Faculty registration error:", error);

    if (error.code === 11000) {
      return fail(res, "Faculty ID already registered.", 409);
    }

    return fail(res, error.message || "Faculty registration failed.", 500);
  }
});

/*
 * =========================================================
 * FACULTY LOGIN
 * =========================================================
 */
router.post("/faculty/login", async (req, res) => {
  try {
    const facultyCode = String(req.body.faculty_code || "")
      .trim()
      .toUpperCase();

    const password = String(req.body.password || "");

    if (!facultyCode) {
      return fail(res, "Faculty ID is required.", 400);
    }

    if (!password) {
      return fail(res, "Password is required.", 400);
    }

    /*
     * Find faculty.
     */
    const faculty = await FacultyProfile.findOne({
      faculty_code: facultyCode,
    });

    if (!faculty) {
      return fail(res, "Invalid Faculty ID or password.", 401);
    }

    /*
     * Compare password.
     */
    const validPassword = await bcrypt.compare(password, faculty.password_hash);

    if (!validPassword) {
      return fail(res, "Invalid Faculty ID or password.", 401);
    }

    /*
     * Create fresh JWT.
     */
    const token = generateToken(faculty._id, faculty.faculty_code, "faculty");

    return res.json({
      success: true,
      token,
      role: "faculty",
      user_id: faculty.id,
      name: faculty.name,
      faculty_code: faculty.faculty_code,
    });
  } catch (error) {
    console.error("[AUTH] Faculty login error:", error);

    return fail(res, error.message || "Faculty login failed.", 500);
  }
});

/*
 * =========================================================
 * EXPORT
 * =========================================================
 */
module.exports = router;
