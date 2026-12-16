/**
 * Single source of truth for physical room inventory.
 *
 * Availability quoting (pricingEngine), reservation allocation (bookingService) and
 * manual front-desk assignment (bookingService.assignPhysicalRoomToBooking, used by the
 * admin routes) all go through these helpers, so the same physical unit cannot be sold
 * by one path while another path already treats it as unavailable.
 *
 * Room state model (see rooms.status / rooms.housekeepingStatus in src/db/schema.ts):
 * - status "available": sellable when housekeeping is clean and no active booking holds
 *   the unit for the requested dates.
 * - status "occupied": a guest or a front-desk hold occupies the unit. Never sellable
 *   inventory until the front desk releases it back to "available".
 * - status "out_of_service" / "archived": the unit is out of inventory. Blocked.
 * - housekeeping "maintenance" / "inspecting": the unit cannot be handed to a guest
 *   until housekeeping marks it clean. Blocked.
 * - housekeeping "dirty": still part of inventory, but not sellable until cleaned.
 */

export type PhysicalRoomStatus = 'available' | 'occupied' | 'out_of_service' | 'archived';
export type HousekeepingStatus = 'clean' | 'dirty' | 'inspecting' | 'maintenance';

export const BLOCKED_ROOM_STATUSES: readonly string[] = ['out_of_service', 'archived'];
export const BLOCKED_HOUSEKEEPING_STATUSES: readonly string[] = ['maintenance', 'inspecting'];

export interface PhysicalRoomLike {
  id: number;
  roomTypeId: number;
  status: string;
  housekeepingStatus: string;
}

export interface RoomAllocationLike {
  assignedRoomId: number | null;
}

export function roomBlockReason(room: PhysicalRoomLike): string | null {
  if (BLOCKED_ROOM_STATUSES.includes(room.status)) {
    return `room status ${room.status}`;
  }
  if (BLOCKED_HOUSEKEEPING_STATUSES.includes(room.housekeepingStatus)) {
    return `housekeeping status ${room.housekeepingStatus}`;
  }
  return null;
}

export function isBlockedRoom(room: PhysicalRoomLike): boolean {
  return roomBlockReason(room) !== null;
}

/** A unit the hotel can hand to a new guest right now, ignoring date allocations. */
export function isSellableRoom(room: PhysicalRoomLike): boolean {
  return !isBlockedRoom(room) && room.status === 'available' && room.housekeepingStatus === 'clean';
}

export interface RoomTypeInventory {
  roomTypeId: number;
  /** Units that can ever be sold for this room type (blocked units removed). */
  totalPhysicalRooms: number;
  /** Units removed from inventory entirely (out of service, archived, maintenance, inspecting). */
  blockedRooms: number;
  /** Candidate units for the requested dates, in stable id order. */
  sellableRooms: PhysicalRoomLike[];
  sellableRoomIds: number[];
  /** Units already held by an overlapping active booking. */
  assignedRoomIds: number[];
  /** Active allocations for the requested dates that still have no physical unit. */
  unassignedAllocations: number;
  /** Units not sellable for the requested dates, plus allocations without a unit. */
  occupiedRooms: number;
  /** Units that can still be sold for the requested dates. */
  availableRooms: number;
}

export function computeRoomTypeInventory(
  roomTypeId: number,
  physicalRooms: readonly PhysicalRoomLike[],
  allocations: readonly RoomAllocationLike[],
): RoomTypeInventory {
  const typeRooms = physicalRooms.filter((room) => room.roomTypeId === roomTypeId);
  const serviceableRooms = typeRooms.filter((room) => !isBlockedRoom(room));
  const assignedRoomIds = Array.from(
    new Set(
      allocations
        .map((row) => row.assignedRoomId)
        .filter((id): id is number => id !== null),
    ),
  );
  const assignedSet = new Set(assignedRoomIds);
  const sellableRooms = serviceableRooms
    .filter((room) => isSellableRoom(room) && !assignedSet.has(room.id))
    .sort((a, b) => a.id - b.id);
  const unassignedAllocations = allocations.filter((row) => row.assignedRoomId === null).length;
  const totalPhysicalRooms = serviceableRooms.length;

  return {
    roomTypeId,
    totalPhysicalRooms,
    blockedRooms: typeRooms.length - totalPhysicalRooms,
    sellableRooms,
    sellableRoomIds: sellableRooms.map((room) => room.id),
    assignedRoomIds,
    unassignedAllocations,
    occupiedRooms: Math.max(0, totalPhysicalRooms - sellableRooms.length + unassignedAllocations),
    availableRooms: Math.max(0, sellableRooms.length - unassignedAllocations),
  };
}
