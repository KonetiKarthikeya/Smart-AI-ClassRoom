const jwt = require("jsonwebtoken");

const SECRET_KEY =
  process.env.JWT_SECRET ||
  process.env.SECRET_KEY ||
  "smart-classroom-secret-key-2026";

const TOKEN_EXPIRY = "24h";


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


function authRequired(req, res, next) {
  try {
    let token = null;

    const authHeader = req.headers.authorization || "";

   
    if (authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7).trim();
    }

    
    if (!token && req.query.token) {
      token = String(req.query.token).trim();
    }

    
    if (!token) {
      return res.status(401).json({
        success: false,
        error: "Authentication required. Please login.",
      });
    }


    const payload = decodeToken(token);

    if (!payload) {
      return res.status(401).json({
        success: false,
        error: "Invalid or expired token. Please login again.",
      });
    }

    
    req.currentUserId = payload.user_id;
    req.currentUserRole = payload.role;
    req.currentUserIdentifier = payload.identifier;

   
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


const role = requireRole;


module.exports = {
  generateToken,
  decodeToken,
  authRequired,
  requireRole,
  role,

  // Backward compatibility:
  sign: generateToken,
};
