const jwt = require("jsonwebtoken");

/*
 * =========================================================
 * JWT CONFIGURATION
 * =========================================================
 *
 * Prefer JWT_SECRET.
 *
 * SECRET_KEY is also accepted so older .env files continue
 * working.
 */
const SECRET_KEY =
  process.env.JWT_SECRET ||
  process.env.SECRET_KEY ||
  "smart-classroom-secret-key-2026";

const TOKEN_EXPIRY = "24h";

/*
 * =========================================================
 * CREATE JWT
 * =========================================================
 */
function generateToken(userId, identifier, role) {
  if (!userId || !identifier || !role) {
    throw new Error(
      "Cannot create token: userId, identifier and role are required.",
    );
  }

  const payload = {
    user_id: String(userId),
    identifier: String(identifier),
    role: String(role),
  };

  return jwt.sign(payload, SECRET_KEY, {
    algorithm: "HS256",
    expiresIn: TOKEN_EXPIRY,
  });
}

/*
 * =========================================================
 * VERIFY JWT
 * =========================================================
 */
function decodeToken(token) {
  if (!token) {
    return null;
  }

  try {
    return jwt.verify(token, SECRET_KEY, {
      algorithms: ["HS256"],
    });
  } catch (error) {
    console.error("[AUTH] JWT verification failed:", error.message);

    return null;
  }
}

/*
 * =========================================================
 * AUTHENTICATION MIDDLEWARE
 * =========================================================
 *
 * Reads:
 *
 * Authorization: Bearer <token>
 *
 * and adds:
 *
 * req.currentUserId
 * req.currentUserRole
 * req.currentUserIdentifier
 */
function authRequired(req, res, next) {
  try {
    let token = null;

    const authHeader = req.headers.authorization || "";

    /*
     * Expected:
     *
     * Authorization: Bearer eyJ...
     */
    if (authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7).trim();
    }

    /*
     * Optional backward-compatible query token.
     */
    if (!token && req.query.token) {
      token = String(req.query.token).trim();
    }

    /*
     * No token.
     */
    if (!token) {
      return res.status(401).json({
        success: false,
        error: "Authentication required. Please login.",
      });
    }

    /*
     * Verify token.
     */
    const payload = decodeToken(token);

    if (!payload) {
      return res.status(401).json({
        success: false,
        error: "Invalid or expired token. Please login again.",
      });
    }

    /*
     * Make user information available
     * to all protected routes.
     */
    req.currentUserId = payload.user_id;
    req.currentUserRole = payload.role;
    req.currentUserIdentifier = payload.identifier;

    /*
     * Backward compatibility with older
     * doubt-solver code.
     */
    req.currentStudentId = payload.user_id;

    next();
  } catch (error) {
    console.error("[AUTH] Authentication middleware error:", error.message);

    return res.status(401).json({
      success: false,
      error: "Invalid authentication token.",
    });
  }
}

/*
 * =========================================================
 * ROLE MIDDLEWARE
 * =========================================================
 *
 * Example:
 *
 * authRequired,
 * role("faculty")
 *
 * or:
 *
 * authRequired,
 * requireRole("student")
 */
function requireRole(requiredRole) {
  return (req, res, next) => {
    if (req.currentUserRole !== requiredRole) {
      return res.status(403).json({
        success: false,
        error: `Access restricted to ${requiredRole} accounts.`,
      });
    }

    next();
  };
}

/*
 * Newer routes use:
 *
 * role("faculty")
 *
 * Older routes use:
 *
 * requireRole("faculty")
 */
const role = requireRole;

/*
 * =========================================================
 * EXPORTS
 * =========================================================
 *
 * IMPORTANT:
 *
 * generateToken is the official token function.
 *
 * sign is also exported as an alias for backward
 * compatibility with any older file.
 */
module.exports = {
  generateToken,
  decodeToken,
  authRequired,
  requireRole,
  role,

  // Backward compatibility:
  sign: generateToken,
};
