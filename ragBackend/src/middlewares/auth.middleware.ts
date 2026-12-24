import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export interface AuthPayload {
  userId:      string;
  email:       string;
  accessToken: string; // GitHub OAuth token
}

// Extend Express Request type
// declare global {
//   namespace Express {
//     interface Request {
//       user?: AuthPayload;
//     }
//   }
// }

export const authMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  const cookieToken = bearerToken || req.cookies?.token;

  if (!cookieToken) {
    res.status(401).json({ error: "Unauthorized - no token provided" });
    return;
  }


  try {
    const payload = jwt.verify(cookieToken, process.env.JWT_SECRET as string) as AuthPayload;
    req.user = payload;
    next();
  } catch (err) {
    console.log("authMiddleware: token verification failed", err);
    res.status(401).json({ error: "Unauthorized - invalid or expired token" });
  }
};