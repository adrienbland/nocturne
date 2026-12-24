/** Game servers: what each one used minute by minute, and who played how long. */
export const GAMES_SCHEMA = `
  -- at: minutes since 1970; cpu: percent of one core; mem: KiB; players: NULL when unknown.
  CREATE TABLE game_samples (
    server TEXT NOT NULL,
    at INTEGER NOT NULL,
    cpu INTEGER NOT NULL,
    mem INTEGER NOT NULL,
    players INTEGER,
    PRIMARY KEY (server, at)
  ) WITHOUT ROWID;
  -- name '': somebody was there, whoever it was.
  CREATE TABLE game_play (
    server TEXT NOT NULL,
    day TEXT NOT NULL,
    name TEXT NOT NULL,
    minutes INTEGER NOT NULL,
    PRIMARY KEY (server, day, name)
  ) WITHOUT ROWID;
`;
