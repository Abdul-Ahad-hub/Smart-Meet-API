import { GraphQLError } from "graphql";
//@ts-ignore
import { userDbRepo } from "../Database/userRepo.ts/userDb.js";
//@ts-ignore
import { OrganizationMemberDbRepo } from "../Database/Member/OrganizationMember.js";
//@ts-ignore
import { OrganizationDbRepo } from "../Database/OrganizationRepo/organization.js";
//@ts-ignore
import { MeetingDbRepo } from "../Database/Meeting/meetingRepo.js";

const userFetcher: userDbRepo = new userDbRepo();
const organmMember: OrganizationMemberDbRepo = new OrganizationMemberDbRepo();
const organ: OrganizationDbRepo = new OrganizationDbRepo();
const meetings: MeetingDbRepo = new MeetingDbRepo();

export const resolvers = {
  Query: {
    getUserbyId: async (_: any, _args: any, context: any) => {
      if (!context?.userId) {
        throw new GraphQLError("Unauthorized", {
          extensions: { code: "UNAUTHENTICATED" },
        });
      }
      return await userFetcher.getUserbyId(context.userId);
    },

    getOrganizationbyId: async (_: any, args: any, context: any) => {
      const organization = await organ.getOrganizationByHostOrMember(
        context.userId,
        args.id
      );
      if (organization == null) {
        throw new GraphQLError("Organization not found or access denied", {
          extensions: { code: "FORBIDDEN" },
        });
      }
      return organization;
    },

    getMeetingById: async (_: any, args: any, context: any) => {
      const meeting = await meetings.getMeetingByid(args.id);
      if (!meeting) {
        throw new GraphQLError("Meeting not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      const userId = Number(context?.userId);
      if (meeting.hostId !== userId) {
        const orgAccess = await organ.getOrganizationByHostOrMember(
          userId,
          meeting.organizationId
        );
        if (!orgAccess) {
          const participant = await meetings.getParticipantRecord(meeting.id, userId);
          if (!participant) {
            throw new GraphQLError("Access denied", {
              extensions: { code: "FORBIDDEN" },
            });
          }
        }
      }

      return meeting;
    },
  },

  Users: {
    member: async (obj: any) => {
      if (obj.member) return obj.member;
      return await organmMember.getOrganizationByMember(obj.id);
    },
    ownedOrganizations: async (obj: any) => {
      if (obj.ownedOrganizations) return obj.ownedOrganizations;
      return await organ.getOrganizationByHost(obj.id);
    },
    organization: async (obj: any) => {
      if (obj.organization) return obj.organization;
      return await organ.getOrganizationByHost(obj.id);
    },
  },

  Organization: {
    owner: async (obj: any) => {
      if (obj.owner) return obj.owner;
      return await userFetcher.getUserbyId(obj.ownerId);
    },
    members: async (obj: any) => {
      if (obj.members) return obj.members;
      return await organmMember.getAllMemberByOrganiztion(obj.id);
    },
    meeting: async (obj: any, args: { time?: string; limit?: number }) => {
      const time = args?.time ?? "0";
      const limit = args?.limit ?? 0;
      if (obj.meeting && time === "0" && limit === 0) {
        return obj.meeting;
      }
      return await meetings.getMeetingbyTime(time, obj.id, limit);
    },
  },

  OrganizationMember: {
    organization: async (obj: any) => {
      if (obj.organization) return obj.organization;
      return await organ.getOrganizationById(obj.organizationId);
    },
    user: async (obj: any) => {
      if (obj.user) return obj.user;
      return await userFetcher.getUserbyId(obj.userId);
    },
  },

  Meeting: {
    organization: async (obj: any) => {
      if (obj.organization) return obj.organization;
      return await organ.getOrganizationById(obj.organizationId);
    },
    host: async (obj: any) => {
      if (obj.host) return obj.host;
      return await userFetcher.getUserbyId(obj.hostId);
    },
    participants: async (obj: any) => {
      if (obj.participants) return obj.participants;
      return await meetings.getParticipantsByMeetingId(obj.id);
    },
  },
};
