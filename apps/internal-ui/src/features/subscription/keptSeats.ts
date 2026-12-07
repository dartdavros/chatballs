// Выбор сохраняемых мест при понижении (кадр 22, «Кому сохранить места»):
// места остаются только у выбранных, сверх нового числа мест выбор не растёт.
import type { SeatOccupant } from "../../types";

/** Выбранные сотрудники в порядке списка; неизвестные идентификаторы отбрасываются. */
export function keptIds(occupants: SeatOccupant[], chosen: number[]): number[] {
  return occupants.filter((occupant) => chosen.includes(occupant.membership_id))
    .map((occupant) => occupant.membership_id);
}

/** Кто останется без места с даты изменения. */
export function releasedOccupants(occupants: SeatOccupant[], chosen: number[]): SeatOccupant[] {
  return occupants.filter((occupant) => !chosen.includes(occupant.membership_id));
}

/** Переключение места: добавление сверх нового числа мест отклоняется. */
export function toggleSeat(occupants: SeatOccupant[], seats: number, chosen: number[], membershipId: number):
  number[] {
  const kept = keptIds(occupants, chosen);
  if (kept.includes(membershipId)) return kept.filter((id) => id !== membershipId);
  return kept.length >= seats ? kept : [...kept, membershipId];
}

/** Свободные места после изменения. */
export function freeSeats(seats: number, kept: number): number {
  return Math.max(0, seats - kept);
}

/** Имена сохраняемых сотрудников по их местам; null — выбор не задан. */
export function keptNames(occupants: SeatOccupant[], memberships: number[] | null): string[] | null {
  if (memberships === null) return null;
  return occupants.filter((occupant) => memberships.includes(occupant.membership_id))
    .map((occupant) => occupant.name);
}
