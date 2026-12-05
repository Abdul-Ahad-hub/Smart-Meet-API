import express from "express";
//@ts-ignore
import { OrganizationDbRepo } from "../../Infrastructure/Database/OrganizationRepo/organization.js";
//@ts-ignore
import { ApplicationError } from "../../BusinessLogic/ErrorHandling/appErrors.js";
//@ts-ignore
import { verifyUser } from "../MiddleWares/jwtAuthMiddleware.js";
//@ts-ignore
import { MemberService } from "../../BusinessLogic/Member/memberService.js";
//@ts-ignore
import { userDbRepo } from "../../Infrastructure/Database/userRepo.ts/userDb.js";
//@ts-ignore
import { OrganizationMemberDbRepo } from "../../Infrastructure/Database/Member/OrganizationMember.js";

const MemberRoute = express.Router();
const memberService: MemberService = new MemberService(
  new OrganizationDbRepo(),
  new OrganizationMemberDbRepo(),
  new userDbRepo()
);

MemberRoute.post("/JoinOrganization", verifyUser, async (req: any, res: any) => {
  try {
    const code = req.body?.code;
    await memberService.joinOrganization(Number(req.user.id), code);
    return res.status(201).json({ message: "added!" });
  } catch (error: any) {
    if (error instanceof ApplicationError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("[JoinOrganization Error]:", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

MemberRoute.delete(
  "/leaveOrganization/:organId",
  verifyUser,
  async (req: any, res: any) => {
    try {
      const orId = Number(req.params.organId);
      if (Number.isNaN(orId)) {
        return res.status(400).json({ message: "Invalid organization id" });
      }
      await memberService.removeFromOrganization(orId, Number(req.user.id));
      return res.status(204).send();
    } catch (error: any) {
      if (error instanceof ApplicationError) {
        return res.status(error.status).json({ message: error.message });
      }
      console.error("[LeaveOrganization Error]:", error);
      return res.status(500).json({ message: "Internal Server Error" });
    }
  }
);

export default MemberRoute;
