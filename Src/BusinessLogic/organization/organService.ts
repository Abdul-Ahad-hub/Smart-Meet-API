import type { IUserService } from "../../Domain/InterFaces/IUserService.js";
//@ts-ignore
import { organizationValidator } from "./orginzationChecks.js";
import type { OrganizationDTOs } from "../../Domain/DTOs/OrganizationDTOs/organizationDTO.js";
import type { IOrganizationService } from "../../Domain/InterFaces/IOrganizationService.js";
import type { IOrganizationMemberService } from "../../Domain/InterFaces/IOrganizatiobMemberService.js";
//@ts-ignore
import { ApplicationError } from "../ErrorHandling/appErrors.js";
import type { IMeetingService } from "../../Domain/InterFaces/IMeetingService.js";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

export class OrganizationService {
  private userdataStorage: IUserService;
  private OrganDataStorage: IOrganizationService;
  private validation: organizationValidator;
  private memberStorage: IOrganizationMemberService;
  private meeting: IMeetingService;

  constructor(
    OD: IOrganizationService,
    ds: IUserService,
    ms: IOrganizationMemberService,
    meet: IMeetingService
  ) {
    this.userdataStorage = ds;
    this.memberStorage = ms;
    this.meeting = meet;
    this.OrganDataStorage = OD;
    this.validation = new organizationValidator(
      this.userdataStorage,
      this.OrganDataStorage
    );
  }

  private generateUniqueCode(): string {
    return crypto.randomBytes(4).toString("hex").toUpperCase();
  }

  async createOrganization(organ: OrganizationDTOs): Promise<OrganizationDTOs> {
    const trimmedName = (organ.name || "").trim();
    if (trimmedName.length < 2) {
      throw new ApplicationError(400, "Organization name must be at least 2 characters");
    }
    if (!(await this.validation.isValidUser(organ.ownerId))) {
      throw new ApplicationError(400, "Invalid owner");
    }

    organ.name = trimmedName;
    organ.description = (organ.description || "").trim();
    organ.organizationCode = this.generateUniqueCode();
    organ.totalParticipants = 1;
    organ.createAt = new Date();

    return await this.OrganDataStorage.createOrganization(organ);
  }

  async updateOrganization(organ: Partial<OrganizationDTOs> & { id: number; ownerId: number }): Promise<OrganizationDTOs> {
    const existing = await this.OrganDataStorage.getOrganizationById(organ.id);
    if (!existing) {
      throw new ApplicationError(404, "Not Found");
    }
    if (existing.ownerId !== organ.ownerId) {
      throw new ApplicationError(403, "Forbidden");
    }

    const merged: OrganizationDTOs = {
      id: existing.id,
      name: organ.name !== undefined ? String(organ.name).trim() || existing.name : existing.name,
      description:
        organ.description !== undefined
          ? String(organ.description).trim()
          : existing.description,
      ImagePath: organ.ImagePath ? organ.ImagePath : existing.ImagePath,
      createAt: existing.createAt,
      organizationCode: organ.organizationCode ?? existing.organizationCode,
      domainName:
        organ.domainName !== undefined ? organ.domainName : existing.domainName,
      totalParticipants: existing.totalParticipants,
      domainRestrictionFlag:
        organ.domainRestrictionFlag !== undefined
          ? Boolean(organ.domainRestrictionFlag)
          : existing.domainRestrictionFlag,
      ownerId: existing.ownerId,
    };

    return await this.OrganDataStorage.updateOrganization(existing.id, merged);
  }

  async updateOrganizationCode(id: number, ownerId: number): Promise<string> {
    const organ: OrganizationDTOs | null =
      await this.OrganDataStorage.getOrganizationById(id);

    if (organ == null) {
      throw new ApplicationError(404, "Not Found");
    }
    if (ownerId !== organ.ownerId) {
      throw new ApplicationError(403, "Forbidden");
    }

    const nextCode = `${organ.id}${this.validation.getRandomFiveDigit()}`;
    organ.organizationCode = nextCode;
    await this.OrganDataStorage.updateOrganization(organ.id, organ);
    return nextCode;
  }

  async deleteOrganization(
    id: number,
    deletedRequestBy: number
  ): Promise<OrganizationDTOs> {
    const existing = await this.OrganDataStorage.getOrganizationById(id);
    if (!existing) {
      throw new ApplicationError(404, "Not Found");
    }
    if (existing.ownerId !== deletedRequestBy) {
      throw new ApplicationError(403, "Forbidden");
    }

    const obj = await this.OrganDataStorage.deleteOrganization(id);
    if (obj.ImagePath && obj.ImagePath.trim()) {
      const fullPath = path.resolve(process.cwd(), obj.ImagePath);
      await fs.unlink(fullPath).catch(() => {});
    }
    return obj;
  }
}
