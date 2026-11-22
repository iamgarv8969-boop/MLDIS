import { canAccessBillingPage, canAccessPatientRegistry } from './permissions.js';

const LAB_ROLES = ['Admin', 'Doctor', 'Lab Technician', 'Patient'];
const DISPENSARY_ROLES = ['Admin', 'Dispensary Staff', 'Store Manager'];
const STORE_ROLES = ['Admin', 'Dispensary Staff', 'Store Manager'];

function containsQuery(query, values) {
  return values.some((value) => String(value ?? '').toLocaleLowerCase().includes(query));
}

/**
 * Build role-scoped header-search results from the already-authorized state
 * returned by /api/state. Search never expands the data a role can access.
 */
export function getGlobalSearchResults(db, role, rawQuery, limit = 10) {
  const query = String(rawQuery ?? '').trim().toLocaleLowerCase();
  if (!query || !db || typeof db !== 'object') return [];

  const results = [];
  const add = (type, title, subtitle, page, searchable) => {
    if (containsQuery(query, searchable)) {
      results.push({
        id: `${type}:${results.length}:${String(title)}`,
        type,
        title: String(title || 'Untitled'),
        subtitle: String(subtitle || ''),
        page,
      });
    }
  };

  // Patient Registry is deliberately searchable only by its two authorized roles.
  if (canAccessPatientRegistry(role)) {
    (Array.isArray(db.patients) ? db.patients : []).forEach((patient) => {
      add('Patient', patient.name, `${patient.id || ''} · ${patient.department || 'Department not assigned'} · ${patient.status || 'Status unavailable'}`, 'patients', [
        patient.name, patient.id, patient.phone, patient.department, patient.status, patient.visitType,
      ]);
    });
  }

  if (LAB_ROLES.includes(role)) {
    (Array.isArray(db.labOrders) ? db.labOrders : []).forEach((order) => {
      const patient = (db.patients || []).find((item) => item.id === order.patientId);
      const test = (db.tests || []).find((item) => item.id === order.testId);
      const doctor = (db.doctors || []).find((item) => item.id === order.doctorId);
      add('Lab booking', test?.name || order.id, `${patient?.name || order.patientId || 'Patient'} · ${order.id} · ${order.status || 'Pending'}`, 'laboratory', [
        order.id, patient?.name, patient?.id, test?.name, test?.category, doctor?.name, order.status,
      ]);
    });
    (Array.isArray(db.tests) ? db.tests : []).forEach((test) => {
      add('Test catalogue', test.name, `${test.code || test.id || ''} · ${test.category || 'Diagnostics'} · ${test.turnaround || 'Turnaround not set'}`, 'laboratory', [
        test.name, test.code, test.id, test.category, test.turnaround,
      ]);
    });
  }

  if (DISPENSARY_ROLES.includes(role)) {
    (Array.isArray(db.inventory) ? db.inventory : []).forEach((medicine) => {
      add('Medicine', medicine.name, `${medicine.id || ''} · ${medicine.stock ?? '—'} ${medicine.unit || 'units'} in dispensary stock`, 'dispensary', [
        medicine.name, medicine.id, medicine.category, medicine.batch, medicine.location,
      ]);
    });
  }

  if (['Admin', 'Dispensary Staff'].includes(role)) {
    (Array.isArray(db.prescriptions) ? db.prescriptions : []).forEach((prescription) => {
      const patient = (db.patients || []).find((item) => item.id === prescription.patientId);
      add('Prescription', prescription.medicineName || prescription.id, `${prescription.id} · ${patient?.name || prescription.patientId || 'Patient'} · ${prescription.status || 'Pending'}`, 'dispensary', [
        prescription.id, prescription.patientId, prescription.medicineName, patient?.name, prescription.status,
      ]);
    });
  }

  if (STORE_ROLES.includes(role)) {
    (Array.isArray(db.requisitions) ? db.requisitions : []).forEach((request) => {
      add('Stock request', request.medicineName || request.id, `${request.id} · ${request.quantity ?? '—'} requested · ${request.status || 'Pending'}`, 'store', [
        request.id, request.medicineName, request.status, request.requestedBy,
      ]);
    });
  }

  if (['Admin', 'Store Manager'].includes(role)) {
    (Array.isArray(db.storeInventory) ? db.storeInventory : []).forEach((medicine) => {
      add('Central stock', medicine.name, `${medicine.id || ''} · ${medicine.stock ?? '—'} ${medicine.unit || 'units'} available`, 'store', [
        medicine.id, medicine.name, medicine.unit,
      ]);
    });
  }

  if (canAccessBillingPage(role)) {
    (Array.isArray(db.bills) ? db.bills : []).forEach((bill) => {
      const patient = (db.patients || []).find((item) => item.id === bill.patientId);
      add('Invoice', bill.id, `${patient?.name || bill.patientId || 'Patient'} · ${bill.visitType || 'Visit'} · ${bill.payment || 'Pending'}`, 'billing', [
        bill.id, patient?.name, patient?.id, bill.visitType, bill.payment,
      ]);
    });
    (Array.isArray(db.paymentReceipts) ? db.paymentReceipts : []).forEach((receipt) => {
      add('Payment receipt', receipt.id, `${receipt.billId || ''} · ${receipt.patientId || ''} · ${receipt.paymentStatus || 'Paid'}`, 'billing', [
        receipt.id, receipt.patientId, receipt.billId, receipt.transactionType, receipt.paymentStatus,
      ]);
    });
  }

  return results.slice(0, Math.max(1, Number(limit) || 10));
}
