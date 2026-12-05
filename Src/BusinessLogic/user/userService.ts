import type { InternalUserDTO } from "../../Domain/DTOs/userDTOs/InternalUser.js";
import type { IhashService } from "../../Domain/InterFaces/IHashService.js";
import type { IUserService } from "../../Domain/InterFaces/IUserService.js";
//@ts-ignore
import { userValidator } from "./userChecks.js";
import type { UserResponseDTO } from "../../Domain/DTOs/userDTOs/UserResponse.js";
import type { LoginUserDTO } from "../../Domain/DTOs/userDTOs/UserLogin.js";
//@ts-ignore
import { ApplicationError } from "../ErrorHandling/appErrors.js";
import type { IEmailService } from "../../Domain/InterFaces/IEmailService.js";

export class UserService {
  private hasher: IhashService;
  private dataStorage: IUserService;
  private validation: userValidator;
  private sendingEmails: IEmailService;

  constructor(hasher: IhashService, ds: IUserService, emailService: IEmailService) {
    this.hasher = hasher;
    this.dataStorage = ds;
    this.validation = new userValidator(this.dataStorage);
    this.sendingEmails = emailService;
  }

  async createUser(user: InternalUserDTO): Promise<InternalUserDTO> {
    const normalizedEmail = (user.email || "").trim().toLowerCase();
    const trimmedName = (user.name || "").trim();

    if (trimmedName.length < 3) {
      throw new ApplicationError(400, "Name must be at least 3 characters");
    }
    if (!this.validation.isEmailCorrect(normalizedEmail)) {
      throw new ApplicationError(400, "Invalid email address");
    }
    if (!(await this.validation.isEmailUnique(normalizedEmail))) {
      throw new ApplicationError(409, "Account already exists");
    }
    if (!user.password || user.password.trim().length < 6) {
      throw new ApplicationError(400, "Password must be at least 6 characters");
    }

    user.name = trimmedName;
    user.email = normalizedEmail;
    user.code = String(this.validation.getRandomFiveDigit());
    user.codeActivationTime = new Date();
    user.password = await this.hasher.hashPassword(user.password.trim());

    const sent = await this.sendingEmails.sendCode(user.email, user.code);
    if (!sent) {
      console.warn(`[UserService] Failed to send verification email to ${user.email}`);
    }

    return await this.dataStorage.createUser(user);
  }

  async LoginUser(userCredintials: LoginUserDTO): Promise<UserResponseDTO> {
    if (!userCredintials?.email || !userCredintials?.password) {
      throw new ApplicationError(400, "Email and password are required");
    }

    const normalizedEmail = userCredintials.email.trim().toLowerCase();
    const user: InternalUserDTO | null =
      await this.dataStorage.getUserbyEmail(normalizedEmail);

    if (user == null) {
      throw new ApplicationError(404, "Not Found");
    }
    const res: boolean = await this.hasher.comparePassword(
      userCredintials.password.trim(),
      user.password
    );
    if (!res) {
      throw new ApplicationError(403, "Invalid email or password");
    }
    if (!user.active) {
      throw new ApplicationError(403, "inactive");
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      ImagePath: user.ImagePath || null,
    };
  }

  async getUserByEmailRaw(email: string): Promise<InternalUserDTO | null> {
    if (!email) return null;
    return this.dataStorage.getUserbyEmail(email.trim().toLowerCase());
  }

  async ActivateAccount(id: number, code: string): Promise<UserResponseDTO> {
    const user: InternalUserDTO | null = await this.dataStorage.getUserbyId(id);
    if (user == null) {
      throw new ApplicationError(404, "Not Found");
    }

    const trimmedCode = String(code ?? "").trim();
    if (!user.code || !trimmedCode || trimmedCode !== String(user.code).trim()) {
      throw new ApplicationError(400, "Wrong Code");
    }
    if (
      user.codeActivationTime &&
      Date.now() >= new Date(user.codeActivationTime).getTime() + 10 * 60 * 1000
    ) {
      throw new ApplicationError(400, "Code TimeOut");
    }

    user.active = true;
    user.code = null;
    user.codeActivationTime = null;
    const activeUser: InternalUserDTO = await this.dataStorage.updateUser(user.id, user);
    return {
      id: activeUser.id,
      name: activeUser.name,
      email: activeUser.email,
      ImagePath: activeUser.ImagePath || null,
      active: activeUser.active,
    };
  }

  async forgetPassword(email: string): Promise<boolean> {
    if (!email || typeof email !== "string") {
      throw new ApplicationError(400, "Email is required");
    }
    const normalizedEmail = email.trim().toLowerCase();
    const user: InternalUserDTO | null =
      await this.dataStorage.getUserbyEmail(normalizedEmail);
    if (user == null) {
      throw new ApplicationError(404, "Not Found");
    }

    user.code = String(this.validation.getRandomFiveDigit());
    user.codeActivationTime = new Date();
    const sent = await this.sendingEmails.sendCode(user.email, user.code);
    if (!sent) {
      console.warn(`[UserService] Failed to send reset code to ${user.email}`);
    }
    await this.dataStorage.updateUser(user.id, user);
    return true;
  }

  async verfiycode(email: string, code: string): Promise<InternalUserDTO> {
    if (!email || !code) {
      throw new ApplicationError(400, "Email and code are required");
    }
    const user = await this.dataStorage.getUserbyEmail(email.trim().toLowerCase());
    if (!user) throw new ApplicationError(404, "Not Found");

    if (
      user.codeActivationTime &&
      new Date(user.codeActivationTime).getTime() + 10 * 60 * 1000 < Date.now()
    ) {
      throw new ApplicationError(400, "Activation Code is Expired! Try Again");
    }

    if (!user.code || String(user.code).trim() !== String(code).trim()) {
      throw new ApplicationError(400, "Wrong Code");
    }

    user.codeVerified = true;
    user.active = true;
    return await this.dataStorage.updateUser(user.id, user);
  }

  async resetPassword(email: string, newPassword: string): Promise<InternalUserDTO> {
    if (!email) {
      throw new ApplicationError(400, "Email is required");
    }
    const user = await this.dataStorage.getUserbyEmail(email.trim().toLowerCase());
    if (!user) throw new ApplicationError(404, "Not Found");

    if (!user.codeVerified) {
      throw new ApplicationError(400, "Please verify your OTP/Code first");
    }

    if (!newPassword || newPassword.trim().length < 6) {
      throw new ApplicationError(400, "Password must be at least 6 characters");
    }

    user.password = await this.hasher.hashPassword(newPassword.trim());
    user.code = null;
    user.codeActivationTime = null;
    user.codeVerified = false;

    await this.dataStorage.updateUser(user.id, user);
    return user;
  }
}
