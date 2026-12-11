//@ts-ignore
import PostSQLClient from "../dbCon.js";
import type { IOrganizationService } from "../../../Domain/InterFaces/IOrganizationService.js";
import type { OrganizationDTOs } from "../../../Domain/DTOs/OrganizationDTOs/organizationDTO.js";

export class OrganizationDbRepo implements IOrganizationService {
  private postSQlClient;

  constructor() {
    this.postSQlClient = PostSQLClient.getClient();
  }

  async createOrganization(user: OrganizationDTOs): Promise<OrganizationDTOs> {
    const org = {
      name: user.name,
      description: user.description,
      ImagePath: user.ImagePath ?? null,
      createAt: user.createAt,
      organizationCode: user.organizationCode,
      domainName: user.domainName ?? null,
      totalParticipants: user.totalParticipants,
      domainRestrictionFlag: user.domainRestrictionFlag,
      ownerId: user.ownerId,
    };
    return await this.postSQlClient.organization.create({ data: org });
  }

  async updateOrganization(
    ids: number,
    organ: OrganizationDTOs
  ): Promise<OrganizationDTOs> {
    const org = {
      name: organ.name,
      description: organ.description,
      ImagePath: organ.ImagePath ?? null,
      createAt: organ.createAt,
      organizationCode: organ.organizationCode,
      domainName: organ.domainName ?? null,
      totalParticipants: organ.totalParticipants,
      domainRestrictionFlag: organ.domainRestrictionFlag,
      ownerId: organ.ownerId,
    };
    return await this.postSQlClient.organization.update({
      where: { id: ids },
      data: org,
    });
  }

  async adjustParticipantCount(orgId: number, delta: number): Promise<void> {
    if (delta > 0) {
      await this.postSQlClient.organization.update({
        where: { id: orgId },
        data: { totalParticipants: { increment: delta } },
      });
    } else if (delta < 0) {
      const existing = await this.postSQlClient.organization.findUnique({
        where: { id: orgId },
        select: { totalParticipants: true },
      });
      if (existing) {
        const nextCount = Math.max(1, existing.totalParticipants + delta);
        await this.postSQlClient.organization.update({
          where: { id: orgId },
          data: { totalParticipants: nextCount },
        });
      }
    }
  }

  async getOrganizationById(id: number): Promise<OrganizationDTOs | null> {
    return await this.postSQlClient.organization.findUnique({ where: { id } });
  }

  async getOrganizationByCode(code: string): Promise<OrganizationDTOs | null> {
    return await this.postSQlClient.organization.findUnique({
      where: { organizationCode: code },
    });
  }

  async deleteOrganization(ids: number): Promise<OrganizationDTOs> {
    return await this.postSQlClient.$transaction(async (tx: any) => {
      const orgMeetings = await tx.meeting.findMany({
        where: { organizationId: ids },
        select: { id: true },
      });
      const meetingIds = orgMeetings.map((m: { id: number }) => m.id);
      if (meetingIds.length > 0) {
        await tx.meetingParticipant.deleteMany({
          where: { meetingId: { in: meetingIds } },
        });
        await tx.meeting.deleteMany({
          where: { organizationId: ids },
        });
      }
      await tx.organizationMember.deleteMany({
        where: { organizationId: ids },
      });
      return await tx.organization.delete({ where: { id: ids } });
    });
  }

  async getOrganizationByHost(ids: number): Promise<OrganizationDTOs[]> {
    return await this.postSQlClient.organization.findMany({
      where: { ownerId: ids },
    });
  }

  async hasOrganizationAccess(userId: number, orgId: number): Promise<boolean> {
    const org = await this.postSQlClient.organization.findFirst({
      where: {
        id: orgId,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
      select: { id: true },
    });
    return org !== null;
  }

  async getOrganizationByHostOrMember(
    userId: number,
    orgId: number
  ): Promise<OrganizationDTOs | null> {
    return await this.postSQlClient.organization.findFirst({
      where: {
        id: orgId,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
      include: {
        owner: true,
        members: {
          include: {
            user: true,
          },
        },
        meeting: {
          include: {
            participants: true,
          },
        },
      },
    });
  }
}
