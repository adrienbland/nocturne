/** Runs of the simulations kept to be compared: their settings, their curves, no picture. */
export const LAB_SIMS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS lab_sim_runs (
    id TEXT PRIMARY KEY,
    place TEXT NOT NULL,
    name TEXT NOT NULL,
    params_json TEXT NOT NULL,
    curves_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS lab_sim_runs_place ON lab_sim_runs(place, created_at);
`;
