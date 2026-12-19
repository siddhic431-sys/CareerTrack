const jwt = require("jsonwebtoken");

const MIN_SECRET_LENGTH = 32;
const DEFAULT_EXPIRES_IN = "7d";
const JWT_ALGORITHM = "HS256";

/**
 * Validates and returns JWT configuration from environment variables.
 * Never logs or exposes JWT_SECRET.
 */
const getJwtConfig = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || typeof secret !== "string" || secret.trim().length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET is missing or too short. Set a random secret of at least ${MIN_SECRET_LENGTH} characters in server/.env (see server/.env.example).`
    );
  }

  const expiresIn =
    process.env.JWT_EXPIRES_IN && process.env.JWT_EXPIRES_IN.trim()
      ? process.env.JWT_EXPIRES_IN.trim()
      : DEFAULT_EXPIRES_IN;

  return { secret, expiresIn };
};

/**
 * Signs a minimal JWT containing only the user ID in the `sub` claim.
 */
const signAccessToken = (userId) => {
  const { secret, expiresIn } = getJwtConfig();
  return jwt.sign({ sub: String(userId) }, secret, {
    algorithm: JWT_ALGORITHM,
    expiresIn,
  });
};

/**
 * Verifies a JWT strictly with HS256 to prevent algorithm-confusion attacks.
 */
const verifyAccessToken = (token) => {
  const { secret } = getJwtConfig();
  return jwt.verify(token, secret, {
    algorithms: [JWT_ALGORITHM],
  });
};

module.exports = {
  getJwtConfig,
  signAccessToken,
  verifyAccessToken,
};
