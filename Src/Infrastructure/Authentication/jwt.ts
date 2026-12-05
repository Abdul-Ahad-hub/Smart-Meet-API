import jwt from "jsonwebtoken";

const getSecretKey = () => {
  if (!process.env.JWT_SECRET && process.env.NODE_ENV === "production") {
    console.warn("[JWT] Warning: JWT_SECRET is not set in production environment.");
  }
  return process.env.JWT_SECRET || "key123434";
};

export function generateToken(userId: number, email: string) {
  return jwt.sign({ id: userId, email }, getSecretKey(), {
    expiresIn: "7d",
  });
}

export function verifyToken(token: string) {
  try {
    return jwt.verify(token, getSecretKey());
  } catch {
    return null;
  }
}
