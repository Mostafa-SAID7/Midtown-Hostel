import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeRoomTypeInventory,
  isBlockedRoom,
  isSellableRoom,
  roomBlockReason,
  type PhysicalRoomLike,
} from '../src/server/modules/inventory.ts';

function room(id: number, overrides: Partial<PhysicalRoomLike> = {}): PhysicalRoomLike {
  return { id, roomTypeId: 1, status: 'available', housekeepingStatus: 'clean', ...overrides };
}

test('an occupied room is never sellable inventory', () => {
  const occupied = room(2, { status: 'occupied' });
  assert.equal(isSellableRoom(occupied), false);

  const inventory = computeRoomTypeInventory(1, [room(1), occupied], []);
  assert.deepEqual(inventory.sellableRoomIds, [1]);
  assert.equal(inventory.totalPhysicalRooms, 2);
  assert.equal(inventory.availableRooms, 1);
  assert.equal(inventory.occupiedRooms, 1);
});

test('out of service, archived, maintenance and inspecting units are blocked', () => {
  const blocked = [
    room(2, { status: 'out_of_service' }),
    room(3, { status: 'archived' }),
    room(4, { housekeepingStatus: 'maintenance' }),
    room(5, { housekeepingStatus: 'inspecting' }),
  ];
  for (const unit of blocked) {
    assert.equal(isBlockedRoom(unit), true, `room ${unit.id} should be blocked`);
    assert.equal(isSellableRoom(unit), false);
  }
  assert.equal(roomBlockReason(blocked[0]), 'room status out_of_service');
  assert.equal(roomBlockReason(blocked[2]), 'housekeeping status maintenance');

  const inventory = computeRoomTypeInventory(1, [room(1), ...blocked], []);
  assert.equal(inventory.totalPhysicalRooms, 1);
  assert.equal(inventory.blockedRooms, 4);
  assert.equal(inventory.availableRooms, 1);
});

test('a dirty unit stays in inventory but is not sellable', () => {
  const dirty = room(2, { housekeepingStatus: 'dirty' });
  assert.equal(isBlockedRoom(dirty), false);
  assert.equal(isSellableRoom(dirty), false);

  const inventory = computeRoomTypeInventory(1, [room(1), dirty], []);
  assert.equal(inventory.totalPhysicalRooms, 2);
  assert.equal(inventory.availableRooms, 1);
  assert.equal(inventory.occupiedRooms, 1);
});

test('a unit held by an overlapping booking is removed from candidates', () => {
  const inventory = computeRoomTypeInventory(
    1,
    [room(1), room(2), room(3)],
    [{ assignedRoomId: 2 }],
  );
  assert.deepEqual(inventory.sellableRoomIds, [1, 3]);
  assert.deepEqual(inventory.assignedRoomIds, [2]);
  assert.equal(inventory.availableRooms, 2);
  assert.equal(inventory.occupiedRooms, 1);
});

test('an allocation without a physical unit reserves capacity', () => {
  const inventory = computeRoomTypeInventory(1, [room(1), room(2)], [{ assignedRoomId: null }]);
  assert.equal(inventory.unassignedAllocations, 1);
  assert.equal(inventory.availableRooms, 1);
  assert.equal(inventory.occupiedRooms, 1);
});

test('availability never goes negative and matches the units handed out', () => {
  const inventory = computeRoomTypeInventory(
    1,
    [room(1), room(2)],
    [{ assignedRoomId: null }, { assignedRoomId: null }, { assignedRoomId: null }],
  );
  assert.equal(inventory.availableRooms, 0);

  const requested = 2;
  const assignable = inventory.sellableRoomIds.slice(inventory.unassignedAllocations);
  assert.equal(
    assignable.length >= requested,
    inventory.availableRooms >= requested,
    'allocation path and quoted availability must agree',
  );

  const spacious = computeRoomTypeInventory(1, [room(1), room(2), room(3)], [{ assignedRoomId: null }]);
  const picked = spacious.sellableRoomIds.slice(spacious.unassignedAllocations, spacious.unassignedAllocations + 2);
  assert.deepEqual(picked, [2, 3]);
  assert.equal(new Set(picked).size, picked.length, 'a unit can never be handed out twice');
});

test('inventory is scoped per room type', () => {
  const inventory = computeRoomTypeInventory(1, [room(1), room(2, { roomTypeId: 2 })], []);
  assert.deepEqual(inventory.sellableRoomIds, [1]);
  assert.equal(inventory.totalPhysicalRooms, 1);
});
