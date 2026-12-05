import type { IOrganizationService } from "../../Domain/InterFaces/IOrganizationService.js";
//@ts-ignore
import { ApplicationError } from "../ErrorHandling/appErrors.js";
import type { IMeetingService } from "../../Domain/InterFaces/IMeetingService.js";
import type { MeetingDTOs, MeetingParticipantDto } from "../../Domain/DTOs/MeetingDTOs/meetingDTOs.js";
//@ts-ignore
import { MeetingValidator } from "./meetingChecks.js";

export class MeetingService {
  private meetingDataStorage: IMeetingService;
  private validation: MeetingValidator;

  constructor(OD: IOrganizationService, MS: IMeetingService) {
    this.meetingDataStorage = MS;
    this.validation = new MeetingValidator(OD);
  }

  async createMeeting(meeting: MeetingDTOs): Promise<MeetingDTOs> {
    const startTime =
      meeting.startTime instanceof Date ? meeting.startTime : new Date(meeting.startTime);

    const validTime = this.validation.isTimeValid(startTime);
    const organization = await this.validation.isOrganizationExists(meeting.organizationId);

    if (!validTime) {
      throw new ApplicationError(400, "Start Time is not Valid");
    }
    if (!organization) {
      throw new ApplicationError(400, "Organization Not Exists");
    }
    return this.meetingDataStorage.createMeeting({ ...meeting, startTime });
  }

  async createMeetingParticipant(
    meeting: MeetingParticipantDto
  ): Promise<MeetingParticipantDto> {
    return this.meetingDataStorage.createMeetingParticpant(meeting);
  }

  async updateMeeting(
    meeting: Partial<MeetingDTOs> & { id: number },
    requestingUserId?: number
  ): Promise<MeetingDTOs> {
    const existing = await this.meetingDataStorage.getMeetingByid(Number(meeting.id));
    if (!existing) {
      throw new ApplicationError(404, "Meeting Not Found");
    }
    if (requestingUserId !== undefined && existing.hostId !== requestingUserId) {
      throw new ApplicationError(403, "Unauthorized");
    }

    const nextStartTime = meeting.startTime
      ? meeting.startTime instanceof Date
        ? meeting.startTime
        : new Date(meeting.startTime)
      : existing.startTime;

    if (Number.isNaN(nextStartTime.getTime())) {
      throw new ApplicationError(400, "Start Time is not valid");
    }

    // Only enforce future startTime if the user actually changed startTime
    if (
      meeting.startTime &&
      nextStartTime.getTime() !== new Date(existing.startTime).getTime() &&
      !this.validation.isTimeValid(nextStartTime)
    ) {
      throw new ApplicationError(400, "Start Time is not valid");
    }

    const orgId = meeting.organizationId
      ? Number(meeting.organizationId)
      : existing.organizationId;
    const organization = await this.validation.isOrganizationExists(orgId);
    if (!organization) {
      throw new ApplicationError(400, "Organization Not Exists");
    }

    const merged: MeetingDTOs = {
      id: existing.id,
      name: meeting.name ?? existing.name,
      description:
        meeting.description !== undefined ? meeting.description : existing.description,
      organizationId: orgId,
      startTime: nextStartTime,
      daily: meeting.daily !== undefined ? Boolean(meeting.daily) : existing.daily,
      weekly: meeting.weekly !== undefined ? Boolean(meeting.weekly) : existing.weekly,
      EnableEngagement:
        meeting.EnableEngagement !== undefined
          ? Boolean(meeting.EnableEngagement)
          : existing.EnableEngagement,
      hostId: existing.hostId,
      meetingDuration:
        meeting.meetingDuration && !Number.isNaN(Number(meeting.meetingDuration))
          ? Number(meeting.meetingDuration)
          : existing.meetingDuration,
      meetingLink: meeting.meetingLink ?? existing.meetingLink,
      Engagment:
        meeting.Engagment !== undefined && !Number.isNaN(Number(meeting.Engagment))
          ? Number(meeting.Engagment)
          : existing.Engagment,
    };

    return this.meetingDataStorage.updateMeeting(existing.id, merged);
  }

  async cancelMeeting(userId: number, meetingId: number): Promise<boolean> {
    const meetingDB: MeetingDTOs | null =
      await this.meetingDataStorage.getMeetingByid(meetingId);
    if (meetingDB == null) {
      throw new ApplicationError(404, "Meeting Not Found");
    }

    const organization = await this.validation.isOrganizationExists(
      meetingDB.organizationId
    );
    if (!organization) {
      throw new ApplicationError(400, "Organization is not Valid");
    }

    if (userId != meetingDB.hostId) {
      throw new ApplicationError(403, "Unauthorized");
    }

    const del: number = await this.meetingDataStorage.deleteMeeting(meetingDB.id);
    return del != 0;
  }
}
