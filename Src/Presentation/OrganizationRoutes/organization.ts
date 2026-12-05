import express from "express";
//@ts-ignore
import { OrganizationService } from "../../BusinessLogic/organization/organService.js";
//@ts-ignore
import { OrganizationDbRepo } from "../../Infrastructure/Database/OrganizationRepo/organization.js";
//@ts-ignore
import { userDbRepo } from "../../Infrastructure/Database/userRepo.ts/userDb.js";
//@ts-ignore
import { OrganizationMemberDbRepo } from "../../Infrastructure/Database/Member/OrganizationMember.js";
//@ts-ignore
import { ApplicationError } from "../../BusinessLogic/ErrorHandling/appErrors.js";
//@ts-ignore
import type { OrganizationDTOs } from "../../Domain/DTOs/OrganizationDTOs/organizationDTO.js";
//@ts-ignore
import { upload } from "../MiddleWares/ImageMiddleware.js";
import fs from "fs/promises";
//@ts-ignore
import { verifyUser } from "../MiddleWares/jwtAuthMiddleware.js";
//@ts-ignore
import { MeetingDbRepo } from "../../Infrastructure/Database/Meeting/meetingRepo.js";
import { BrevoEmail } from "../../Infrastructure/Email/email.js";

const organRoute = express.Router();
const OrganService: OrganizationService = new OrganizationService(
  new OrganizationDbRepo(),
  new userDbRepo(),
  new OrganizationMemberDbRepo(),
  new MeetingDbRepo()
);
const emailService: BrevoEmail = new BrevoEmail(`${process.env.SENDER_EMAIL ?? ""}`);

const parseBool = (val: unknown): boolean => val === true || val === "true";

organRoute.post(
  "/CreateOrganization",
  verifyUser,
  upload.single("image"),
  async (req: any, res: any) => {
    try {
      const organ: OrganizationDTOs = {
        id: 0,
        name: String(req.body?.name ?? ""),
        description: String(req.body?.description ?? ""),
        ImagePath: req.file ? `uploads/${req.file.filename}` : null,
        createAt: new Date(),
        organizationCode: "",
        domainName: req.body?.domainName ? String(req.body.domainName).trim() : null,
        totalParticipants: 1,
        domainRestrictionFlag: parseBool(req.body?.domainRestrictionFlag),
        ownerId: Number(req.user.id),
      };

      const created: OrganizationDTOs = await OrganService.createOrganization(organ);
      return res.status(201).json({ Organization: created });
    } catch (error: any) {
      if (req.file) {
        await fs.unlink(req.file.path).catch(() => {});
      }

      if (error instanceof ApplicationError) {
        return res.status(error.status).json({ message: error.message });
      }
      console.error("[CreateOrganization Error]:", error);
      return res.status(500).json({ message: "Internal Server Error" });
    }
  }
);

organRoute.put(
  "/UpdateOrganization",
  verifyUser,
  upload.single("image"),
  async (req: any, res: any) => {
    try {
      const id = Number(req.body?.id);
      if (Number.isNaN(id)) {
        return res.status(400).json({ message: "Valid organization id is required" });
      }

      const organUpdate: Partial<OrganizationDTOs> & { id: number; ownerId: number } = {
        id,
        ownerId: Number(req.user.id),
        ...(req.body?.name !== undefined ? { name: req.body.name } : {}),
        ...(req.body?.description !== undefined ? { description: req.body.description } : {}),
        ...(req.body?.domainName !== undefined ? { domainName: req.body.domainName || null } : {}),
        ...(req.body?.domainRestrictionFlag !== undefined
          ? { domainRestrictionFlag: parseBool(req.body.domainRestrictionFlag) }
          : {}),
        ...(req.file ? { ImagePath: `uploads/${req.file.filename}` } : {}),
      };

      const updated: OrganizationDTOs = await OrganService.updateOrganization(organUpdate);
      return res.status(200).json(updated);
    } catch (error: any) {
      if (req.file) {
        await fs.unlink(req.file.path).catch(() => {});
      }
      if (error instanceof ApplicationError) {
        return res.status(error.status).json({ message: error.message });
      }
      console.error("[UpdateOrganization Error]:", error);
      return res.status(500).json({ message: "Internal Server Error" });
    }
  }
);

organRoute.get("/changeOrganizationCode/:id", verifyUser, async (req: any, res: any) => {
  try {
    const code = await OrganService.updateOrganizationCode(
      Number(req.params.id),
      Number(req.user.id)
    );
    return res.status(200).json({ organizationCode: code });
  } catch (error: any) {
    if (error instanceof ApplicationError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("[ChangeOrgCode Error]:", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

organRoute.delete("/DeleteOrganization/:id", verifyUser, async (req: any, res: any) => {
  try {
    await OrganService.deleteOrganization(Number(req.params.id), Number(req.user.id));
    return res.status(204).send();
  } catch (error: any) {
    if (error instanceof ApplicationError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("[DeleteOrganization Error]:", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

organRoute.post("/SendEmail", verifyUser, async (req: any, res: any) => {
  try {
    const { receivers, content, time } = req.body;
    if (!Array.isArray(receivers) || receivers.length === 0 || !content) {
      return res
        .status(400)
        .json({ message: "receivers array and content are required" });
    }
    const result = await emailService.sendEmail(receivers, String(content), String(time ?? ""));
    if (result) {
      return res.status(200).json({ message: "Emails sent successfully" });
    }
    return res.status(502).json({ message: "Failed to send emails" });
  } catch (error: any) {
    if (error instanceof ApplicationError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("[SendEmail Error]:", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

export default organRoute;
