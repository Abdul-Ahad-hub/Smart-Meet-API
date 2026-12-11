import type { MeetingDTOs, MeetingParticipantDto } from "../../../Domain/DTOs/MeetingDTOs/meetingDTOs.js";
import type { IMeetingService } from "../../../Domain/InterFaces/IMeetingService.js";
//@ts-ignore
import PostSQLClient from "../dbCon.js";

export class MeetingDbRepo implements IMeetingService {
  private postSQlClient;

  constructor() {
    this.postSQlClient = PostSQLClient.getClient();
  }

  async ensureParticipantJoined(
    meetingId: number,
    userId: number,
    joinTime: Date
  ): Promise<MeetingParticipantDto> {
    const existing = await this.postSQlClient.meetingParticipant.findUnique({
      where: { meetingId_userId: { meetingId, userId } },
    });
    if (existing) {
      if (!existing.firstJoinTime) {
        return this.postSQlClient.meetingParticipant.update({
          where: { meetingId_userId: { meetingId, userId } },
          data: { firstJoinTime: joinTime },
        });
      }
      return existing;
    }

    try {
      return await this.postSQlClient.meetingParticipant.create({
        data: {
          meetingId,
          userId,
          totalActiveSeconds: 0,
          avgAttention: 0,
          avgGaze: 0,
          avgFace: 0,
          firstJoinTime: joinTime,
          lastLeaveTime: null,
        },
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        const retry = await this.postSQlClient.meetingParticipant.findUnique({
          where: { meetingId_userId: { meetingId, userId } },
        });
        if (retry) return retry;
      }
      throw err;
    }
  }

  async getParticipantRecord(meetingId: number, userId: number) {
    return this.postSQlClient.meetingParticipant.findUnique({
      where: { meetingId_userId: { meetingId, userId } },
    });
  }

  async upsertParticipantSnapshot(
    meet: MeetingParticipantDto
  ): Promise<MeetingParticipantDto> {
    const existing = await this.postSQlClient.meetingParticipant.findUnique({
      where: {
        meetingId_userId: {
          userId: meet.userId,
          meetingId: meet.meetingId,
        },
      },
    });

    if (existing) {
      return this.postSQlClient.meetingParticipant.update({
        where: {
          meetingId_userId: {
            userId: meet.userId,
            meetingId: meet.meetingId,
          },
        },
        data: {
          totalActiveSeconds: Math.max(existing.totalActiveSeconds, meet.totalActiveSeconds),
          avgAttention: meet.avgAttention > 0 ? meet.avgAttention : existing.avgAttention,
          avgGaze: meet.avgGaze > 0 ? meet.avgGaze : existing.avgGaze,
          avgFace: meet.avgFace > 0 ? meet.avgFace : existing.avgFace,
          firstJoinTime: existing.firstJoinTime ?? meet.firstJoinTime,
          lastLeaveTime: meet.lastLeaveTime ?? existing.lastLeaveTime,
        },
      });
    }

    try {
      return await this.postSQlClient.meetingParticipant.create({
        data: {
          meetingId: meet.meetingId,
          userId: meet.userId,
          totalActiveSeconds: meet.totalActiveSeconds,
          avgAttention: meet.avgAttention,
          avgGaze: meet.avgGaze,
          avgFace: meet.avgFace,
          firstJoinTime: meet.firstJoinTime,
          lastLeaveTime: meet.lastLeaveTime,
        },
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        const retry = await this.postSQlClient.meetingParticipant.findUnique({
          where: {
            meetingId_userId: {
              userId: meet.userId,
              meetingId: meet.meetingId,
            },
          },
        });
        return this.postSQlClient.meetingParticipant.update({
          where: {
            meetingId_userId: {
              userId: meet.userId,
              meetingId: meet.meetingId,
            },
          },
          data: {
            totalActiveSeconds: Math.max(retry?.totalActiveSeconds ?? 0, meet.totalActiveSeconds),
            ...(meet.avgAttention > 0 ? { avgAttention: meet.avgAttention } : {}),
            ...(meet.avgGaze > 0 ? { avgGaze: meet.avgGaze } : {}),
            ...(meet.avgFace > 0 ? { avgFace: meet.avgFace } : {}),
            firstJoinTime: retry?.firstJoinTime ?? meet.firstJoinTime,
            lastLeaveTime: meet.lastLeaveTime ?? retry?.lastLeaveTime,
          },
        });
      }
      throw err;
    }
  }

  async createMeetingParticpant(
    meet: MeetingParticipantDto
  ): Promise<MeetingParticipantDto> {
    const existing = await this.postSQlClient.meetingParticipant.findUnique({
      where: {
        meetingId_userId: {
          userId: meet.userId,
          meetingId: meet.meetingId,
        },
      },
    });

    if (existing) {
      const prevSec = existing.totalActiveSeconds;
      const newSec = meet.totalActiveSeconds;
      const totalSec = prevSec + newSec;

      const hasNewAttention = meet.avgAttention > 0 || meet.avgGaze > 0;
      let mergedAttention = existing.avgAttention;
      let mergedGaze = existing.avgGaze;

      if (hasNewAttention) {
        if (existing.avgAttention > 0 || existing.avgGaze > 0) {
          const w1 = totalSec > 0 ? prevSec / totalSec : 0.5;
          const w2 = totalSec > 0 ? newSec / totalSec : 0.5;
          mergedAttention = existing.avgAttention * w1 + meet.avgAttention * w2;
          mergedGaze = existing.avgGaze * w1 + meet.avgGaze * w2;
        } else {
          mergedAttention = meet.avgAttention;
          mergedGaze = meet.avgGaze;
        }
      }

      let mergedFace = existing.avgFace;
      if (meet.avgFace > 0) {
        if (existing.avgFace > 0) {
          const w1 = totalSec > 0 ? prevSec / totalSec : 0.5;
          const w2 = totalSec > 0 ? newSec / totalSec : 0.5;
          mergedFace = existing.avgFace * w1 + meet.avgFace * w2;
        } else {
          mergedFace = meet.avgFace;
        }
      }

      return this.postSQlClient.meetingParticipant.update({
        where: {
          meetingId_userId: {
            userId: meet.userId,
            meetingId: meet.meetingId,
          },
        },
        data: {
          totalActiveSeconds: totalSec,
          avgAttention: mergedAttention,
          avgGaze: mergedGaze,
          avgFace: mergedFace,
          firstJoinTime: existing.firstJoinTime ?? meet.firstJoinTime,
          lastLeaveTime: meet.lastLeaveTime ?? existing.lastLeaveTime,
        },
      });
    }

    return this.postSQlClient.meetingParticipant.create({
      data: {
        meetingId: meet.meetingId,
        userId: meet.userId,
        totalActiveSeconds: meet.totalActiveSeconds,
        avgAttention: meet.avgAttention,
        avgGaze: meet.avgGaze,
        avgFace: meet.avgFace,
        firstJoinTime: meet.firstJoinTime,
        lastLeaveTime: meet.lastLeaveTime,
      },
    });
  }

  async updateParticipantFaceScore(
    meetingId: number,
    userId: number,
    newFaceValue: number
  ): Promise<void> {
    const existing = await this.postSQlClient.meetingParticipant.findUnique({
      where: { meetingId_userId: { meetingId, userId } },
    });
    if (!existing) return;

    const updatedAvgFace =
      existing.avgFace > 0 ? (existing.avgFace + newFaceValue) / 2 : newFaceValue;

    await this.postSQlClient.meetingParticipant.update({
      where: { meetingId_userId: { meetingId, userId } },
      data: { avgFace: updatedAvgFace },
    });
  }

  async updateMeetingEngagement(meetingId: number): Promise<number> {
    const participants = await this.postSQlClient.meetingParticipant.findMany({
      where: { meetingId },
    });

    if (!participants.length) return 0;

    const scores = participants.map((p: any) => {
      if (p.avgFace > 0) {
        return 0.4 * p.avgFace + 0.3 * p.avgGaze + 0.3 * p.avgAttention;
      }
      return 0.5 * p.avgGaze + 0.5 * p.avgAttention;
    });

    const overall = Math.round(
      scores.reduce((acc: number, s: number) => acc + s, 0) / scores.length
    );

    await this.postSQlClient.meeting.update({
      where: { id: meetingId },
      data: { Engagment: overall },
    });

    return overall;
  }

  async getMeetingbyTime(
    time: string,
    organizationId: number,
    limit: number
  ): Promise<MeetingDTOs[]> {
    const date = time && !isNaN(Number(time)) ? new Date(Number(time)) : new Date(0);

    const meetings = await this.postSQlClient.meeting.findMany({
      where: {
        organizationId,
        startTime: { gt: date },
      },
      orderBy: {
        startTime: "asc",
      },
      ...(limit > 0 && { take: limit }),
    });

    return meetings;
  }

  async createMeeting(meet: MeetingDTOs): Promise<MeetingDTOs> {
    const meetperisma = {
      name: meet.name,
      description: meet.description,
      organizationId: meet.organizationId,
      startTime: meet.startTime,
      daily: meet.daily,
      EnableEngagement: meet.EnableEngagement,
      weekly: meet.weekly,
      hostId: meet.hostId,
      meetingDuration: meet.meetingDuration,
      meetingLink: meet.meetingLink,
    };
    const meeting = await this.postSQlClient.meeting.create({ data: meetperisma });
    return meeting;
  }

  async updateMeeting(ids: number, meet: MeetingDTOs): Promise<MeetingDTOs> {
    const meetperisma = {
      name: meet.name,
      description: meet.description,
      organizationId: meet.organizationId,
      startTime: meet.startTime,
      daily: meet.daily,
      EnableEngagement: meet.EnableEngagement,
      weekly: meet.weekly,
      hostId: meet.hostId,
      meetingDuration: meet.meetingDuration,
      meetingLink: meet.meetingLink,
      Engagment: meet.Engagment,
    };

    const meeting: MeetingDTOs = await this.postSQlClient.meeting.update({
      where: { id: ids },
      data: meetperisma,
    });
    return meeting;
  }

  async deleteMeeting(ids: number): Promise<number> {
    const deleted = await this.postSQlClient.$transaction(async (tx: any) => {
      await tx.meetingParticipant.deleteMany({ where: { meetingId: ids } });
      return tx.meeting.delete({ where: { id: ids } });
    });
    return deleted.id;
  }

  async getMeetingbyOrganization(ids: number): Promise<MeetingDTOs[]> {
    const meetings: MeetingDTOs[] = await this.postSQlClient.meeting.findMany({
      where: { organizationId: ids },
    });
    return meetings;
  }

  async getMeetingByid(ids: number): Promise<MeetingDTOs | null> {
    const meeting: MeetingDTOs | null = await this.postSQlClient.meeting.findUnique({
      where: { id: ids },
    });
    return meeting;
  }

  async getMeetingByIdWithDetails(ids: number) {
    return this.postSQlClient.meeting.findUnique({
      where: { id: ids },
      include: {
        organization: true,
        host: true,
        participants: {
          include: { user: true },
        },
      },
    });
  }

  async getParticipantsByMeetingId(meetingId: number) {
    return this.postSQlClient.meetingParticipant.findMany({
      where: { meetingId },
      include: { user: true },
    });
  }
}
