/** Physical positions, seated players, and room membership are separate limits. */
export const TABLE_SEAT_COUNT = 10;
export const DEFAULT_MAX_PLAYERS = 6;
export const MAX_ROOM_MEMBERS = 20;
export const validMaxPlayers = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 2 && value <= TABLE_SEAT_COUNT;
