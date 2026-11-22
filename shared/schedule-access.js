const normalizeScheduleName = (value = '') => String(value).toLowerCase().replace(/^dr\.?\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim();

function resolveScheduleDoctorId(state, user) {
  const linkedId = String(user?.doctorId || '');
  if (linkedId && (state.doctors || []).some((doctor) => String(doctor.id) === linkedId)) return linkedId;
  const linkedStaff = (state.staff || []).find((staff) => String(staff.id) === String(user?.staffId || ''));
  const names = [user?.name, linkedStaff?.name].map(normalizeScheduleName).filter(Boolean);
  return (state.doctors || []).find((doctor) => names.includes(normalizeScheduleName(doctor.name)))?.id || null;
}

/**
 * Checks whether a schedule entry belongs to the authenticated account.
 * Explicit account/profile IDs take precedence; name+role matching exists only
 * for older demo schedule rows created before profile linking was introduced.
 */
export function isScheduleAssignedToUser(state, user, schedule) {
  if (user?.role === 'Admin') return true;
  if (!user) return false;
  if (user.role === 'Patient') return Boolean(user.patientId && String(schedule?.patientId || '') === String(user.patientId));

  if (schedule?.userId) return Boolean(user.id && String(schedule.userId) === String(user.id));

  if (schedule?.doctorId) {
    const doctorId = resolveScheduleDoctorId(state, user);
    return Boolean(user.role === 'Doctor' && doctorId && String(schedule.doctorId) === String(doctorId));
  }
  if (schedule?.staffId) {
    return Boolean(user.staffId && String(schedule.staffId) === String(user.staffId));
  }

  const linkedStaff = (state.staff || []).find((staff) => String(staff.id) === String(user.staffId || ''));
  const linkedDoctorId = user.role === 'Doctor' ? resolveScheduleDoctorId(state, user) : null;
  const linkedDoctor = (state.doctors || []).find((doctor) => String(doctor.id) === String(linkedDoctorId || ''));
  const allowedNames = new Set([user.name, linkedStaff?.name, linkedDoctor?.name].map(normalizeScheduleName).filter(Boolean));
  return String(schedule?.role || '') === String(user.role || '') && allowedNames.has(normalizeScheduleName(schedule?.name));
}

export function filterSchedulesForUser(state, user) {
  const schedules = Array.isArray(state?.schedules) ? state.schedules : [];
  if (user?.role === 'Admin') return schedules;
  return schedules.filter((schedule) => isScheduleAssignedToUser(state, user, schedule));
}
