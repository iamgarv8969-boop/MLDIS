/**
 * Admin-only patient list for the operational overview.
 * Other roles intentionally receive redacted patient rows without registration
 * dates, so this list must never be computed from their scoped state.
 */
export function getRecentPatientsForDashboard(patients, role, limit = 5) {
  if (role !== 'Admin' || !Array.isArray(patients)) return [];
  const safeLimit = Number.isFinite(Number(limit)) ? Math.max(0, Math.trunc(Number(limit))) : 5;
  return patients
    .filter((patient) => patient && typeof patient === 'object')
    .slice()
    .sort((a, b) => String(b?.registered ?? '').localeCompare(String(a?.registered ?? '')))
    .slice(0, safeLimit);
}
