import type { OrganizationDTOs } from "../../Domain/DTOs/OrganizationDTOs/organizationDTO.js";
import type { IOrganizationService } from "../../Domain/InterFaces/IOrganizationService.js";

export class MeetingValidator {
  private organDataStorage: IOrganizationService;

  constructor(od: IOrganizationService) {
    this.organDataStorage = od;
  }

  isTimeValid(time: string | Date): boolean {
    const start = time instanceof Date ? time : new Date(time);
    if (Number.isNaN(start.getTime())) return false;
    // Allow 2-minute tolerance for "Start Now" meetings created client-side
    return start.getTime() > Date.now() - 2 * 60 * 1000;
  }

  isValidEndTime(start: string | Date, end: string | Date): boolean {
    const startDate = start instanceof Date ? start : new Date(start);
    const endDate = end instanceof Date ? end : new Date(end);

    return this.isTimeValid(startDate) && endDate.getTime() > startDate.getTime();
  }

  async isOrganizationExists(id: number): Promise<boolean> {
    const organ: OrganizationDTOs | null =
      await this.organDataStorage.getOrganizationById(id);
    return organ !== null;
  }
}
