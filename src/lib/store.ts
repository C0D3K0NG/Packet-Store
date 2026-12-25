/**
 * OTP store — PostgreSQL-backed.
 * OTPs are persisted in the otp_codes table with a 10-minute expiry.
 */

import { randomInt } from "crypto";
import { query, initDb } from "./db";

/** Wrong guesses allowed per code before it stops working. */
const MAX_ATTEMPTS = 5;

let dbReady: Promise<void> | null = null;
function ensureDb() {
  if (!dbReady) dbReady = initDb();
  return dbReady;
}

export function generateOtp(): string {
  return randomInt(100000, 1000000).toString();
}

/**
 * Save an OTP for the given email (upsert). Expires in 10 minutes.
 * Also cleans up any expired OTPs.
 *
 * Returns false, and keeps the existing code, if one was created less than a
 * minute ago. Without this wait, asking for new codes would be an easy way
 * around the wrong-guess limit.
 */
export async function saveOtp(email: string, otp: string): Promise<boolean> {
  await ensureDb();

  // Clean up expired OTPs
  await query(`DELETE FROM otp_codes WHERE expires_at < NOW()`);

  // Upsert — replace any existing OTP for this email
  const result = await query(
    `INSERT INTO otp_codes (email, otp, attempts, created_at, expires_at)
     VALUES ($1, $2, 0, NOW(), NOW() + INTERVAL '10 minutes')
     ON CONFLICT (email)
     DO UPDATE SET otp = $2, attempts = 0, created_at = NOW(), expires_at = NOW() + INTERVAL '10 minutes'
     WHERE otp_codes.created_at <= NOW() - INTERVAL '1 minute'
     RETURNING id`,
    [email, otp]
  );

  return result.rows.length > 0;
}

/**
 * Verify an OTP for the given email.
 * Returns valid:true if the OTP matches, hasn't expired and hasn't been
 * guessed at too many times.
 */
export async function verifyOtp(
  email: string,
  otp: string
): Promise<{ valid: boolean; error?: string }> {
  await ensureDb();

  // Count the attempt and read the code in one step, so many guesses sent at
  // the same moment can't slip past the limit.
  const result = await query(
    `UPDATE otp_codes SET attempts = attempts + 1
     WHERE email = $1 AND expires_at > NOW() AND attempts < $2
     RETURNING otp`,
    [email, MAX_ATTEMPTS]
  );

  if (result.rows.length === 0) {
    return {
      valid: false,
      error: "This code has expired or had too many wrong tries. Please request a new code.",
    };
  }

  if (result.rows[0].otp !== otp) {
    return { valid: false, error: "Invalid OTP. Please try again." };
  }

  // OTP is valid — delete it so it can't be reused
  await query(`DELETE FROM otp_codes WHERE email = $1`, [email]);

  return { valid: true };
}
