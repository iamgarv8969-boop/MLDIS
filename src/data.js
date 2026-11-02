const today = new Date();
const dateOffset = (days) => {
  const d = new Date(today);
  d.setDate(d.getDate() + days);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const roles = [
  'Admin', 'Registration', 'Doctor', 'Lab Technician',
  'Dispensary Staff', 'Store Manager', 'Billing Clerk', 'Patient'
];

export const initialData = {
  departments: [
    { id: 'DEP-01', name: 'General Medicine', head: 'Dr. Ananya Sen', floor: 'OPD · Ground floor' },
    { id: 'DEP-02', name: 'Radiology', head: 'Dr. Arjun Mehta', floor: 'Diagnostics · Level 1' },
    { id: 'DEP-03', name: 'Pathology', head: 'Dr. Kavita Rao', floor: 'Diagnostics · Level 1' },
    { id: 'DEP-04', name: 'Cardiology', head: 'Dr. Rohan Das', floor: 'OPD · Level 2' },
    { id: 'DEP-05', name: 'Emergency', head: 'Dr. Neel Kapoor', floor: 'Emergency wing' },
  ],
  doctors: [
    { id: 'DOC-001', name: 'Dr. Ananya Sen', specialty: 'General Medicine', department: 'General Medicine', availability: 'Available', patients: 12 },
    { id: 'DOC-002', name: 'Dr. Arjun Mehta', specialty: 'Radiology', department: 'Radiology', availability: 'In consultation', patients: 7 },
    { id: 'DOC-003', name: 'Dr. Kavita Rao', specialty: 'Pathology', department: 'Pathology', availability: 'Available', patients: 18 },
    { id: 'DOC-004', name: 'Dr. Rohan Das', specialty: 'Cardiology', department: 'Cardiology', availability: 'Available', patients: 9 },
  ],
  staff: [
    { id: 'STF-001', name: 'Mira Sharma', email: 'mira@medilab.demo', contactNo: '+91 90000 00001', role: 'Registration', department: 'Front desk', status: 'Active' },
    { id: 'STF-002', name: 'Karan Bose', email: 'karan@medilab.demo', contactNo: '+91 90000 00002', role: 'Lab Technician', department: 'Pathology', status: 'Active' },
    { id: 'STF-003', name: 'Priya Nair', email: 'priya@medilab.demo', contactNo: '+91 90000 00003', role: 'Dispensary Staff', department: 'Dispensary', status: 'Active' },
    { id: 'STF-004', name: 'Rahul Verma', email: 'rahul@medilab.demo', contactNo: '+91 90000 00004', role: 'Store Manager', department: 'Central Store', status: 'Active' },
    { id: 'STF-005', name: 'Aditi Roy', email: 'aditi@medilab.demo', contactNo: '+91 90000 00005', role: 'Billing Clerk', department: 'Finance', status: 'Active' },
  ],
  tests: [
    { id: 'TST-001', code: 'TST-001', name: 'Routine Blood Test (CBC)', category: 'Pathology', price: 450, turnaround: '4 hours' },
    { id: 'TST-002', code: 'TST-002', name: 'Renal Function Test', category: 'Pathology', price: 850, turnaround: '6 hours' },
    { id: 'TST-003', code: 'TST-003', name: 'Lipid Profile', category: 'Pathology', price: 700, turnaround: '6 hours' },
    { id: 'TST-004', code: 'TST-004', name: 'Thyroid Function (TFT)', category: 'Pathology', price: 950, turnaround: '8 hours' },
    { id: 'TST-005', code: 'TST-005', name: 'Peripheral Blood Smear', category: 'Pathology', price: 350, turnaround: '3 hours' },
    { id: 'TST-006', code: 'TST-006', name: 'AMC / ANC Panel', category: 'Pathology', price: 600, turnaround: '5 hours' },
    { id: 'TST-007', code: 'TST-007', name: 'Chest X-Ray', category: 'Radiology', price: 900, turnaround: '2 hours' },
    { id: 'TST-008', code: 'TST-008', name: 'ECG', category: 'Cardiology', price: 500, turnaround: '30 minutes' },
  ],
  patients: [
    { id: 'MLD-2026-001', name: 'Ishita Mukherjee', age: 29, sex: 'Female', phone: '+91 98310 44219', address: 'Demo address, Kolkata', department: 'General Medicine', doctorId: 'DOC-001', visitType: 'OPD', registered: dateOffset(0), status: 'Under Care', summary: 'Persistent fatigue for 2 weeks. Review CBC and thyroid markers.', allergies: 'No known drug allergies' },
    { id: 'MLD-2026-002', name: 'Arjun Chatterjee', age: 46, sex: 'Male', phone: '+91 98743 11782', address: 'Demo address, Kolkata', department: 'Cardiology', doctorId: 'DOC-004', visitType: 'OPD', registered: dateOffset(0), status: 'Under Care', summary: 'Intermittent chest discomfort on exertion. ECG requested.', allergies: 'Penicillin' },
    { id: 'MLD-2026-003', name: 'Sana Khan', age: 34, sex: 'Female', phone: '+91 98308 91542', address: 'Demo address, Kolkata', department: 'General Medicine', doctorId: 'DOC-001', visitType: 'OPD', registered: dateOffset(-1), status: 'Registered', summary: 'Follow-up for annual preventive screening.', allergies: 'No known drug allergies' },
    { id: 'MLD-2026-004', name: 'Dev Patel', age: 58, sex: 'Male', phone: '+91 99031 52177', address: 'Demo address, Kolkata', department: 'Pathology', doctorId: 'DOC-003', visitType: 'IPD', registered: dateOffset(-1), status: 'Under Care', summary: 'Monitoring renal markers; repeat renal function panel.', allergies: 'Sulfa drugs' },
    { id: 'MLD-2026-005', name: 'Meera Iyer', age: 25, sex: 'Female', phone: '+91 98314 20651', address: 'Demo address, Kolkata', department: 'Radiology', doctorId: 'DOC-002', visitType: 'Emergency', registered: dateOffset(0), status: 'Registered', summary: 'Imaging requested following minor fall.', allergies: 'No known drug allergies' },
    { id: 'MLD-2026-006', name: 'Kabir Das', age: 41, sex: 'Male', phone: '+91 97486 77391', address: 'Demo address, Kolkata', department: 'General Medicine', doctorId: 'DOC-001', visitType: 'OPD', registered: dateOffset(-2), status: 'Discharged', summary: 'Routine review completed. Advice and medication discussed.', allergies: 'No known drug allergies' },
  ],
  inventory: [
    { id: 'MED-001', name: 'Paracetamol 500 mg', category: 'Analgesic', batch: 'PCM-2408', expiry: dateOffset(240), stock: 248, minStock: 60, unit: 'tablets', price: 2.5, location: 'Shelf A1' },
    { id: 'MED-002', name: 'Amoxicillin 500 mg', category: 'Antibiotic', batch: 'AMX-2411', expiry: dateOffset(190), stock: 34, minStock: 50, unit: 'capsules', price: 8, location: 'Shelf B2' },
    { id: 'MED-003', name: 'Omeprazole 20 mg', category: 'Gastrointestinal', batch: 'OMP-2410', expiry: dateOffset(320), stock: 126, minStock: 40, unit: 'capsules', price: 5.5, location: 'Shelf A3' },
    { id: 'MED-004', name: 'Cetirizine 10 mg', category: 'Antihistamine', batch: 'CTZ-2409', expiry: dateOffset(160), stock: 22, minStock: 35, unit: 'tablets', price: 3, location: 'Shelf C1' },
    { id: 'MED-005', name: 'Metformin 500 mg', category: 'Antidiabetic', batch: 'MET-2412', expiry: dateOffset(270), stock: 184, minStock: 45, unit: 'tablets', price: 4, location: 'Shelf D2' },
    { id: 'MED-006', name: 'Atorvastatin 10 mg', category: 'Cardiovascular', batch: 'ATV-2410', expiry: dateOffset(290), stock: 78, minStock: 30, unit: 'tablets', price: 6, location: 'Shelf D4' },
  ],
  storeInventory: [
    { id: 'MED-001', name: 'Paracetamol 500 mg', stock: 850, unit: 'tablets', price: 2.2 },
    { id: 'MED-002', name: 'Amoxicillin 500 mg', stock: 400, unit: 'capsules', price: 7.2 },
    { id: 'MED-003', name: 'Omeprazole 20 mg', stock: 500, unit: 'capsules', price: 5 },
    { id: 'MED-004', name: 'Cetirizine 10 mg', stock: 180, unit: 'tablets', price: 2.7 },
    { id: 'MED-005', name: 'Metformin 500 mg', stock: 600, unit: 'tablets', price: 3.6 },
    { id: 'MED-006', name: 'Atorvastatin 10 mg', stock: 240, unit: 'tablets', price: 5.2 },
  ],
  labOrders: [
    { id: 'LAB-2401', patientId: 'MLD-2026-001', testId: 'TST-001', doctorId: 'DOC-001', ordered: dateOffset(0), status: 'Pending', result: '', notes: '' },
    { id: 'LAB-2402', patientId: 'MLD-2026-001', testId: 'TST-004', doctorId: 'DOC-001', ordered: dateOffset(0), status: 'In Progress', result: '', notes: '' },
    { id: 'LAB-2403', patientId: 'MLD-2026-002', testId: 'TST-008', doctorId: 'DOC-004', ordered: dateOffset(0), status: 'Reported', result: 'Sinus rhythm; rate 78 bpm', parameterValues: 'Sinus rhythm; rate 78 bpm', referenceRange: 'Heart rate 60-100 bpm', technicianId: 'STF-002', reportId: 'RPT-2403', generatedDate: dateOffset(0), notes: 'No acute ST-T changes in this demo result.' },
    { id: 'LAB-2404', patientId: 'MLD-2026-004', testId: 'TST-002', doctorId: 'DOC-003', ordered: dateOffset(-1), status: 'Verified', result: 'Creatinine 1.1 mg/dL; eGFR 82 mL/min/1.73m²', parameterValues: 'Creatinine 1.1 mg/dL; eGFR 82 mL/min/1.73m²', referenceRange: 'Creatinine 0.7-1.3 mg/dL; eGFR >60', technicianId: 'STF-002', reportId: 'RPT-2404', generatedDate: dateOffset(-1), notes: 'Values for demonstration only.' },
    { id: 'LAB-2405', patientId: 'MLD-2026-005', testId: 'TST-007', doctorId: 'DOC-002', ordered: dateOffset(0), status: 'Pending', result: '', notes: '' },
    { id: 'LAB-2406', patientId: 'MLD-2026-003', testId: 'TST-003', doctorId: 'DOC-001', ordered: dateOffset(-1), status: 'Verified', result: 'Total cholesterol 178 mg/dL; HDL 52 mg/dL; LDL 104 mg/dL', parameterValues: 'Total cholesterol 178 mg/dL; HDL 52 mg/dL; LDL 104 mg/dL', referenceRange: 'Total cholesterol <200 mg/dL', technicianId: 'STF-002', reportId: 'RPT-2406', generatedDate: dateOffset(-1), notes: 'Demo data; clinician interpretation required.' },
  ],
  prescriptions: [
    { id: 'RX-301', patientId: 'MLD-2026-001', doctorId: 'DOC-001', medicineId: 'MED-003', medicineName: 'Omeprazole 20 mg', quantity: 10, batchNo: 'OMP-2410', directions: 'One capsule daily before breakfast', status: 'Pending', created: dateOffset(0) },
    { id: 'RX-302', patientId: 'MLD-2026-002', doctorId: 'DOC-004', medicineId: 'MED-006', medicineName: 'Atorvastatin 10 mg', quantity: 15, batchNo: 'ATV-2410', directions: 'As directed by the prescribing clinician', status: 'Issued', created: dateOffset(0) },
    { id: 'RX-303', patientId: 'MLD-2026-004', doctorId: 'DOC-003', medicineId: 'MED-005', medicineName: 'Metformin 500 mg', quantity: 30, batchNo: 'MET-2412', directions: 'As directed by the prescribing clinician', status: 'Pending', created: dateOffset(-1) },
  ],
  bills: [
    { id: 'BILL-1001', patientId: 'MLD-2026-006', visitType: 'OPD', date: dateOffset(-2), items: [{ name: 'Consultation', amount: 500 }, { name: 'Routine Blood Test (CBC)', amount: 450 }], subtotal: 950, discount: 0, tax: 47.5, total: 997.5, payment: 'Paid', serviceType: 'Lab', amountPaid: 997.5, paymentMode: 'UPI', authToken: 'DEMO-AUTH-1001', receiptId: 'RCT-1001', paymentDate: `${dateOffset(-2)} 10:30:00`, transactionType: 'Bill Settlement', duplicateOf: null },
  ],
  paymentReceipts: [
    { id: 'RCT-1001', patientId: 'MLD-2026-006', billId: 'BILL-1001', amountPaid: 997.5, paymentMode: 'UPI', authToken: 'DEMO-AUTH-1001', paymentDate: `${dateOffset(-2)} 10:30:00`, transactionType: 'Bill Settlement', paymentStatus: 'Paid' },
  ],
  requisitions: [
    { id: 'REQ-001', medicineId: 'MED-002', medicineName: 'Amoxicillin 500 mg', quantity: 100, status: 'Requested', requested: dateOffset(0), requestedBy: 'Dispensary' },
    { id: 'REQ-002', medicineId: 'MED-004', medicineName: 'Cetirizine 10 mg', quantity: 80, status: 'Requested', requested: dateOffset(-1), requestedBy: 'Dispensary' },
  ],
  schedules: [
    { id: 'SCH-01', name: 'Dr. Ananya Sen', role: 'Doctor', department: 'General Medicine', day: 'Monday', time: '09:00 – 13:00', location: 'OPD 02', status: 'On duty' },
    { id: 'SCH-02', name: 'Dr. Arjun Mehta', role: 'Doctor', department: 'Radiology', day: 'Monday', time: '10:00 – 16:00', location: 'Imaging suite', status: 'On duty' },
    { id: 'SCH-03', name: 'Karan Bose', role: 'Lab Technician', department: 'Pathology', day: 'Monday', time: '08:00 – 16:00', location: 'Lab 01', status: 'On duty' },
    { id: 'SCH-04', name: 'Priya Nair', role: 'Dispensary Staff', department: 'Dispensary', day: 'Monday', time: '09:00 – 17:00', location: 'Pharmacy counter', status: 'On duty' },
    { id: 'SCH-05', name: 'Dr. Kavita Rao', role: 'Doctor', department: 'Pathology', day: 'Tuesday', time: '09:00 – 14:00', location: 'Lab consult room', status: 'Scheduled' },
  ],
  config: { taxPercent: 5, discountPercent: 0, hospitalName: 'MediLab Clinical Centre' },
  activity: [
    { id: 'ACT-01', title: 'Lab report verified', detail: 'Renal Function Test · Dev Patel', time: '09:42 AM', kind: 'lab' },
    { id: 'ACT-02', title: 'New patient registered', detail: 'Ishita Mukherjee · MLD-2026-001', time: '09:18 AM', kind: 'patient' },
    { id: 'ACT-03', title: 'Prescription awaiting issue', detail: 'Omeprazole 20 mg · Dispensary', time: '08:56 AM', kind: 'pharmacy' },
    { id: 'ACT-04', title: 'Stock replenishment requested', detail: 'Amoxicillin 500 mg · 100 units', time: '08:31 AM', kind: 'store' },
  ],
};
