//@ts-ignore
import { verifyToken } from "../../Infrastructure/Authentication/jwt.js";

export function verifyUser(req: any, res: any, next: any) {
  const authHeader = req.headers["authorization"];

  if (!authHeader) {
    return res.status(401).json({ message: "Unauthorized: No token provided" });
  }

  const token = authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ message: "Unauthorized: Token missing" });
  }

  const payload = verifyToken(token);

  if (!payload) {
    return res.status(401).json({ message: "Unauthorized: Invalid token" });
  }

  req.user = payload;
  next();
}

export default verifyUser;
