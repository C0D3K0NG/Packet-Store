import { SignJWT, jwtVerify } from "jose";

const DEV_SECRET = "packet-store-dev-secret-change-in-prod";

/**
 * The key that signs and checks logins. DEV_SECRET is public (it's in this
 * file), so production refuses to run logins on it. This is checked on use, not
 * on import, so `next build` works without the variable.
 */
function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim() ? process.env.JWT_SECRET : null;

  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error(
      "JWT_SECRET is not set. Logins are disabled until it is: add a long random string to this deployment's environment variables."
    );
  }

  return new TextEncoder().encode(secret ?? DEV_SECRET);
}

const COOKIE_NAME = "packet-access";
const EXPIRATION_TIME = "30d";

export async function createAccessToken(email: string): Promise<string> {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(EXPIRATION_TIME)
    .sign(getSecret());
}

export async function verifyAccessToken(
  token: string
): Promise<{ email: string } | null> {
  // Outside the try, so a missing secret is reported and not mistaken for a bad token
  const secret = getSecret();

  try {
    const { payload } = await jwtVerify(token, secret);
    return { email: payload.email as string };
  } catch {
    return null;
  }
}

export { COOKIE_NAME };
