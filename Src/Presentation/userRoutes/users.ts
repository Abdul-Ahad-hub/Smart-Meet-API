import express from "express";
//@ts-ignore
import { generateToken } from "../../Infrastructure/Authentication/jwt.js";
//@ts-ignore
import verifyUser from "../MiddleWares/jwtAuthMiddleware.js";
import type { InternalUserDTO } from "../../Domain/DTOs/userDTOs/InternalUser.js";
//@ts-ignore
import { upload } from "../MiddleWares/ImageMiddleware.js";
//@ts-ignore
import { UserService } from "../../BusinessLogic/user/userService.js";
//@ts-ignore
import { hashPassword } from "../../Infrastructure/bcrypt/bcrypt.js";
//@ts-ignore
import { userDbRepo } from "../../Infrastructure/Database/userRepo.ts/userDb.js";
import type { LoginUserDTO } from "../../Domain/DTOs/userDTOs/UserLogin.js";
import type { UserResponseDTO } from "../../Domain/DTOs/userDTOs/UserResponse.js";
import fs from "fs/promises";
//@ts-ignore
import { ApplicationError } from "../../BusinessLogic/ErrorHandling/appErrors.js";
//@ts-ignore
import { BrevoEmail } from "../../Infrastructure/Email/email.js";

const userRoute = express.Router();

const emailService: BrevoEmail = new BrevoEmail(`${process.env.SENDER_EMAIL ?? ""}`);
const userService = new UserService(new hashPassword(), new userDbRepo(), emailService);

userRoute.post("/signup", upload.single("image"), async (req: any, res) => {
  try {
    const user: InternalUserDTO = {
      id: 0,
      name: String(req.body?.name ?? ""),
      email: String(req.body?.email ?? ""),
      password: String(req.body?.password ?? ""),
      ImagePath: req.file ? `uploads/${req.file.filename}` : null,
      active: false,
      code: null,
      codeActivationTime: null,
      codeVerified: false,
      accountType: "Basic",
      role: "user",
    };
    const createdUser: InternalUserDTO = await userService.createUser(user);
    const token: string = generateToken(createdUser.id, createdUser.email);
    return res.status(201).json({ Token: token, token });
  } catch (err) {
    if (req.file) {
      await fs.unlink(req.file.path).catch(() => {});
    }

    if (err instanceof ApplicationError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error("[Signup Error]", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

userRoute.post("/login", async (req, res) => {
  try {
    const user: LoginUserDTO = req.body;
    const userRes: UserResponseDTO = await userService.LoginUser(user);
    const token: string = generateToken(userRes.id, userRes.email);
    return res.status(200).json({ Token: token, token, user: userRes });
  } catch (err) {
    if (err instanceof ApplicationError) {
      if (err.message === "inactive" && req.body?.email) {
        const inactiveUser = await userService.getUserByEmailRaw(req.body.email);
        const token = inactiveUser
          ? generateToken(inactiveUser.id, inactiveUser.email)
          : undefined;
        return res.status(403).json({
          message: "inactive",
          ...(token ? { Token: token, token } : {}),
        });
      }
      return res.status(err.status).json({ message: err.message });
    }
    console.error("[Login Error]", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

userRoute.post("/activateAccount", verifyUser, async (req: any, res: any) => {
  try {
    const { code } = req.body;
    const userRes: UserResponseDTO = await userService.ActivateAccount(req.user.id, code);
    return res.status(200).json({ user: userRes });
  } catch (err) {
    if (err instanceof ApplicationError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error("[Activate Error]", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

userRoute.post("/VerfiyCode", verifyUser, async (req: any, res: any) => {
  try {
    const { code } = req.body;
    const userRes: UserResponseDTO = await userService.ActivateAccount(req.user.id, code);
    return res.status(200).json({ user: userRes });
  } catch (err) {
    if (err instanceof ApplicationError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error("[VerifyCode Error]", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

userRoute.post("/ForgetPassword", async (req: any, res: any) => {
  try {
    const { email } = req.body;
    const resObj: boolean = await userService.forgetPassword(email);
    if (!resObj) {
      return res.status(400).json({ message: "Bad Request" });
    }
    return res.status(200).json({ message: "Reset link sent to email" });
  } catch (err) {
    if (err instanceof ApplicationError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error("[ForgetPassword Error]", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

userRoute.post("/resetPassword", async (req: any, res: any) => {
  try {
    const { email, password } = req.body;
    const resObj: InternalUserDTO = await userService.resetPassword(email, password);
    const token: string = generateToken(resObj.id, resObj.email);
    return res.status(200).json({ token, Token: token });
  } catch (err) {
    if (err instanceof ApplicationError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error("[ResetPassword Error]", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

userRoute.post("/verifyResetCode", async (req: any, res: any) => {
  try {
    const { email, code } = req.body;
    await userService.verfiycode(email, code);
    return res.status(200).json({ message: "code verify Successfully" });
  } catch (err) {
    if (err instanceof ApplicationError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error("[VerifyResetCode Error]", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

userRoute.post("/getFeedback", async (req: any, res: any) => {
  try {
    const { name, email, response } = req.body;
    if (!name || !email || !response) {
      return res.status(400).json({ message: "Name, email, and message are required" });
    }
    const resObj: boolean = await emailService.submitResponse(name, email, response);
    if (!resObj) {
      return res.status(502).json({ message: "Failed to deliver feedback email" });
    }
    return res.status(200).json({ message: "Feedback submitted successfully" });
  } catch (err) {
    if (err instanceof ApplicationError) {
      return res.status(err.status).json({ message: err.message });
    }
    console.error("[Feedback Error]", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

export default userRoute;
