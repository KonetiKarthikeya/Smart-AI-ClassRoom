const express = require("express");
const { authRequired, role } = require("../middleware/auth");
const { StudentProfile, FacultyProfile } = require("../models");
const router = express.Router();
router.post("/heartbeat", authRequired, async (req, res) => {
  if (req.currentUserRole === "student")
    await StudentProfile.findByIdAndUpdate(req.currentUserId, {
      last_seen_at: new Date(),
    });
  res.json({ success: true, server_time: new Date().toISOString() });
});
router.get("/me", authRequired, async (req, res) => {
  const M = req.currentUserRole === "student" ? StudentProfile : FacultyProfile;
  const p = await M.findById(req.currentUserId);
  if (!p)
    return res.status(404).json({ success: false, error: "User not found" });
  res.json({
    success: true,
    user: {
      id: p.id,
      name: p.name,
      mis: p.mis,
      faculty_code: p.faculty_code,
      role: req.currentUserRole,
    },
  });
});
router.get(
  "/students/online",
  authRequired,
  role("faculty"),
  async (req, res) => {
    const cutoff = new Date(Date.now() - 90 * 1000);
    const students = await StudentProfile.find({
      last_seen_at: { $gte: cutoff },
    }).sort({ name: 1 });
    res.json({
      success: true,
      students: students.map((s) => ({
        id: s.id,
        name: s.name,
        mis: s.mis,
        last_seen_at: s.last_seen_at,
        online: true,
      })),
    });
  },
);
module.exports = router;
