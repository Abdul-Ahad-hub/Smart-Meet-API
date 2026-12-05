import type { IOrganizationService } from "../../Domain/InterFaces/IOrganizationService.js";
//@ts-ignore
import { ApplicationError } from "../ErrorHandling/appErrors.js";
import type { IOrganizationMemberService } from "../../Domain/InterFaces/IOrganizatiobMemberService.js";
import type { IUserService } from "../../Domain/InterFaces/IUserService.js";
//@ts-ignore
import { MemberValidator } from "./MemberChecks.js";
import type { Member } from "../../Domain/DTOs/OrganizationMemberDTOs/MemberDTOs.js";
import type { InternalUserDTO } from "../../Domain/DTOs/userDTOs/InternalUser.js";
import type { OrganizationDTOs } from "../../Domain/DTOs/OrganizationDTOs/organizationDTO.js";
import type { OrganizationDbRepo } from "../../Infrastructure/Database/OrganizationRepo/organization.js";

export class MemberService {
  private MemberDataStorage: IOrganizationMemberService;
  private validation: MemberValidator;
  private UserService: IUserService;
  private OrganizationDataStorage: IOrganizationService & Partial<OrganizationDbRepo>;

  constructor(
    OD: IOrganizationService & Partial<OrganizationDbRepo>,
    MS: IOrganizationMemberService,
    us: IUserService
  ) {
    this.MemberDataStorage = MS;
    this.UserService = us;
    this.OrganizationDataStorage = OD;
    this.validation = new MemberValidator(us, OD, MS);
  }

  async joinOrganization(id: number, code: string): Promise<Member> {
    if (!code || typeof code !== "string" || code.trim().length <= 4) {
      throw new ApplicationError(400, "Invalid Code");
    }

    const trimmedCode = code.trim();

    const memberDetail: InternalUserDTO | null = await this.UserService.getUserbyId(id);
    if (memberDetail == null) {
      throw new ApplicationError(400, "User not Exists");
    }

    const organization: OrganizationDTOs | null =
      await this.OrganizationDataStorage.getOrganizationByCode(trimmedCode);
    if (organization == null) {
      throw new ApplicationError(400, "Organization not Exists");
    }

    if (organization.ownerId === id) {
      throw new ApplicationError(400, "You are already the owner of this organization");
    }

    const memberFound: Member | null =
      await this.MemberDataStorage.getMemberByUserAndOrganization(organization.id, id);
    if (memberFound != null) {
      throw new ApplicationError(400, "Already Member");
    }

    if (organization.domainRestrictionFlag) {
      if (
        !(
          organization.domainName != null &&
          memberDetail.email.toLowerCase().endsWith(`@${organization.domainName.toLowerCase()}`)
        )
      ) {
        throw new ApplicationError(403, "Organization Not Allowed To Join");
      }
    }

    if (trimmedCode !== organization.organizationCode) {
      throw new ApplicationError(403, "Code is wrong");
    }

    const mem: Member = {
      organizationId: organization.id,
      userId: id,
      joinedAt: new Date(),
    };

    const createdMem: Member = await this.MemberDataStorage.addMember(mem);

    if (typeof this.OrganizationDataStorage.adjustParticipantCount === "function") {
      await this.OrganizationDataStorage.adjustParticipantCount(organization.id, 1);
    } else {
      organization.totalParticipants += 1;
      await this.OrganizationDataStorage.updateOrganization(organization.id, organization);
    }

    return createdMem;
  }

  async removeFromOrganization(
    organizationId: number,
    requestedByUserId: number
  ): Promise<boolean> {
    const organization: OrganizationDTOs | null =
      await this.OrganizationDataStorage.getOrganizationById(organizationId);
    if (organization == null) {
      throw new ApplicationError(400, "Organization not Exists");
    }

    const memberFound: Member | null =
      await this.MemberDataStorage.getMemberByUserAndOrganization(
        organizationId,
        requestedByUserId
      );
    if (memberFound == null) {
      throw new ApplicationError(400, "Not Found");
    }
    if (
      memberFound.userId !== requestedByUserId &&
      organization.ownerId !== requestedByUserId
    ) {
      throw new ApplicationError(403, "Unauthorized");
    }

    let affect = 0;
    if (memberFound.id != null) {
      affect = await this.MemberDataStorage.deleteMember(memberFound.id);
      if (affect > 0 && typeof this.OrganizationDataStorage.adjustParticipantCount === "function") {
        await this.OrganizationDataStorage.adjustParticipantCount(organizationId, -1);
      }
    }
    return affect > 0;
  }
}
