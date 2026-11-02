# MLDIS requirements mapping

This document maps the supplied MLDIS use-case table, data dictionary, staff-account test cases, and the uploaded structured-chart template to the application. The role name `Registration` in the application corresponds to **Registration Staff** in the use-case table.

## 1. Supplied use cases and actors

| Sl. No. | Function / feature (use case) | Actor(s) | Application coverage |
|---:|---|---|---|
| 1 | Login / Registration | Admin, Lab Technician, Dispensary Staff, Patient, Registration Staff | Server-verified login; patient accounts are linked to one Patient ID. |
| 2 | Creating, Deleting User | Admin | Administration → Create login, activate/deactivate, delete. |
| 3 | Generating Bills (invoice) | Admin, Dispensary Staff | Discharge billing and invoice management. |
| 4 | Making Payments | Patients, Dispensary Staff | Payment form supports UPI, Card and Net Banking; authorization is simulated. |
| 5 | Lab and Radiology test booking | Lab Technician, Admin, Registration Staff | Laboratory → Book test; stores Patient ID, Test Code/Test ID, booking date and referring doctor. |
| 6 | Report Generation | Lab Technician, Patient | Technician enters parameter values/reference range and creates report; patients can view their own report/summary. |
| 7 | Order Medicine | Dispensary Staff | Prescription queue, medicine issue, stock decrement and low-stock requisition. |
| 8 | Create Patient ID | Registration Staff | Patient registration creates a unique Patient ID and acknowledgement status/date. |

## 2. Data dictionary mapping

The names below preserve the supplied dictionary. The application uses camelCase API properties and snake_case MySQL columns where appropriate.

| Data item | Supplied fields | Stored / implemented as |
|---|---|---|
| Login Credentials | Username + Password + Role | `user_accounts.email`, bcrypt `password_hash`, `role`; sessions stored in `auth_sessions`. |
| User Account Info | User_ID + Staff_Name + Role + Contact_No + Action_Type (Create/Delete) | `user_accounts.id`, `name`, `role`, `contact_no`; staff link in `staff_id`; create/delete action in `audit_logs`. |
| Patient Registration Info | Patient_Name + Age + Gender + Contact_No + Address | `patients.name`, `age`, `sex`, `phone`, `address`. |
| Patient ID Acknowledgement | Patient_ID + Registration_Date + Status | `patients.id`, `registered`, `status`; shown after registration. |
| Test Booking Request | Patient_ID + Test_Code + Test_Name + Booking_Date + Doctor_Ref | `lab_orders.patient_id`, `test_id`, `ordered`, `doctor_id`; code/name are referenced from `tests.test_code` and `tests.name`. |
| Test Results | Patient_ID + Test_ID + Parameter_Values + Reference_Range + Technician_ID | `lab_orders.patient_id`, `test_id`, `parameter_values`, `reference_range`, `technician_id`. |
| Diagnostic Lab Report | Report_ID + Patient_ID + Patient_Name + Test_Details + Result_Values + Generated_Date | `lab_orders.report_id`, `patient_id`, `test_id`, `result` / `parameter_values`, `generated_date`; patient name and test details are resolved through their linked records. |
| Medicine Order Details | Order_ID + Medicine_ID + Medicine_Name + Quantity + Batch_No | `prescriptions.id`, `medicine_id`, joined medicine name, `quantity`, `batch_no`. |
| Bill / Invoice Details | Bill_ID + Patient_ID + Service_Type (Lab / Pharmacy) + Total_Amount + Payment_Status | `bills.id`, `patient_id`, `service_type`, `total`, `payment`. |
| Payment Authentication | Patient_ID + Bill_ID + Amount + Payment_Mode (UPI / Card / Net Banking) + Auth_Token | `payment_receipts` and `bills` payment fields; generated `auth_token` is a demo reference only. |
| Payment Receipt | Receipt_ID + Patient_ID + Bill_ID + Amount_Paid + Payment_Date + Transaction_Type (Bill Settlement) + Payment_Status (Paid) | `payment_receipts.id`, `patient_id`, `bill_id`, `amount_paid`, `payment_date`, `transaction_type`, `payment_status`. |

## 3. Staff account creation validation cases

The account form disables native browser validation for this form so the application can show the specific messages below. Server-side Zod validation applies the same rules. Email uniqueness is ultimately enforced by the MySQL unique constraint.

| Test case | Input | Expected result |
|---:|---|---|
| 1 | Full Name blank | `Full Name is required` |
| 2 | Full Name = `A` | `Name too short. Enter full name` |
| 3 | Full Name = `Priya Sharma` | Accepted |
| 4 | Work Email blank | `Work Email is required` |
| 5 | Work Email = `priyagmail.com` | `Invalid email format` |
| 6 | Work Email = `priya@mldis.health` | Accepted |
| 7 | Existing registered email | `Email already in use. Please use a different email` |
| 8 | Role not selected | `Please select a Role` |
| 9 | Department not selected for staff | `Please select a Department` |
| 10 | Role = Lab Technician; Department = Laboratory | Accepted |
| 11 | Temporary Password blank | A temporary password is generated and the user must change it on first login. |
| 12 | Temporary Password = `abc` | `Password too weak. Minimum 8 characters required` |
| 13 | Temporary Password = `Admin@1234` | Accepted |
| 14 | Account Active toggle OFF | Account is created Inactive and cannot log in until activated. |
| 15 | All valid fields; Active toggle ON | Account created successfully; confirmation is shown. |

The data dictionary includes Contact_No. Therefore, the account form also requires a contact number. Patient accounts require a Patient ID link and do not require a staff department.

## 4. Structured chart based on the supplied template

The following hierarchy follows the six top-level modules and sub-functions shown in the uploaded PDF template.

```text
MLDIS — MediLab & Drug Store Information System
├── 1.0 User Management
│   ├── 1.1 Verify Login
│   ├── 1.2 Register User
│   └── 1.3 Update / Reset Profile
├── 2.0 Patient Management
│   ├── 2.1 Register Patient
│   ├── 2.2 Update Profile
│   └── 2.3 Search & Verify Patient
├── 3.0 Lab-Test Booking
│   ├── 3.1 Verify Patient
│   ├── 3.2 Select / Schedule Test
│   └── 3.3 View Appointment
├── 4.0 Report Generation
│   ├── 4.1 Capture Results
│   ├── 4.2 Format Report
│   └── 4.3 Store & Print Report
├── 5.0 Order Medicine
│   ├── 5.1 Check Stock
│   ├── 5.2 Update Stock
│   └── 5.3 Cancel Order
└── 6.0 Billing & Payment
    ├── 6.1 Generate Bill
    └── 6.2 Process Making Payment
        ├── 6.2.1 Fetch & Verify Bill
        ├── 6.2.2 Authenticate Payment
        └── 6.2.3 Generate Receipt
```

## 5. Important role and privacy rules

- `Registration` is the application role label for Registration Staff.
- Patient logins must be linked to exactly one Patient ID. Server responses scope patients, reports, invoices and receipts to that Patient ID.
- Patient accounts are read-only for clinical and registration data; payment is handled through the payment endpoint.
- Lab technicians enter results, reference ranges and technician IDs; report status moves through Pending → In Progress → Reported → Verified.
- Payment authentication and receipt generation are simulated in this educational project. No bank, UPI or card network is contacted.
- This project is not validated for real patient data or clinical deployment.
