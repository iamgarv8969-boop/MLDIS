# MLDIS Dashboards - Structured Chart Mapping

This document maps the dashboard cards and actions to the supplied one-page **0.0 MediLab & Drug Store System** structured chart. The chart names are retained as workflow labels; role visibility is based on the MLDIS actor roles already defined in the project.

## Chart process to dashboard mapping

| Structured chart process | Dashboard roles | Dashboard actions / application area |
|---|---|---|
| User Management | Admin | Verify Login, Register User, Update / Reset Profile, Access Status; Administration login-account table includes Reset password, Activate / Deactivate, and Delete actions. |
| Patient Management | Admin, Registration Staff; Doctor receives assigned clinical cases only | Register New Patient, Create Patient ID, Patient Search & Verification, Read Patient Record, Update Patient Profile. The Patient Registry page is restricted to Admin and Registration Staff; Doctor uses assigned case details in the clinical workflow. |
| Lab Booking | Admin, Registration Staff, Doctor, Lab Technician; Patient read-only | Verify Patient, Select / Schedule Test, View Appointment, Scheduled Booking Info; Lab Booking modal and Laboratory worklist. Patient portal sees its own bookings only. |
| Report Generation | Admin, Doctor, Lab Technician; Patient read-only | Capture Results, Test Results & Parameters, Format Diagnostic Report, Store & Print Report; lab-result form, report status, and print view. Patient portal sees and prints its own released reports only. |
| Order Medicine | Admin, Dispensary Staff, Store Manager | Check Drug Availability, Update Inventory Stock, Cancel Order, Stock Status, Issue Refill; Dispensary inventory/prescription tabs and Central Store requisition/stock tabs. Only pending prescriptions can be cancelled. |
| Billing & Payment | Admin, Dispensary Staff, Billing Clerk; Patient own records | Generate Bill, Fetch & Verify Bill, Authenticate Payment, Generate Receipt; Billing & Invoices page. Patient portal sees its own bills and receipts only. Payment authorization remains a simulated demonstration action. |

## Role dashboard composition

- **Admin:** all six processes, with system-wide totals and administration controls.
- **Registration Staff:** Patient Management and Lab Booking.
- **Doctor:** assigned Clinical Case Management, Lab Booking, and Report Generation. The Patient Registry menu and registry page are not available to Doctor accounts.
- **Lab Technician:** Lab Booking and Report Generation.
- **Dispensary Staff:** Order Medicine and Billing & Payment.
- **Store Manager:** Order Medicine and central-store replenishment.
- **Billing Clerk:** Billing & Payment.
- **Patient:** own Lab Booking information, released Report Generation records, and own Billing & Payment information.

## Operational notes

1. Dashboard cards are shortcuts into the application's modules; they do not create duplicate data stores.
2. The **Update Inventory Stock** dashboard shortcut opens the dispensary medicine inventory tab. The Store Manager's **View central inventory** shortcut opens the central stock tab.
3. The **Cancel Order** action is available only while a prescription is Pending. It does not decrement stock.
4. The **Store & Print Report** action is offered for saved Reported / Verified test orders. The report remains in application state and opens a printable browser view.
5. Resetting another user's password issues a one-time temporary password, revokes that user's sessions, and requires a password change at next sign-in. An administrator cannot reset their own password from the account table.
6. Patient records, reports, invoices, and receipts remain scoped to the signed-in Patient ID. The general test catalogue can be read by patients.

## Scope and limitations

The supplied chart defines the six functional processes and their sub-process labels. It does not specify external payment gateways, SMS / email delivery, a real appointment calendar, or clinical diagnostic logic. The MLDIS prototype therefore keeps payment authorization simulated and uses the existing application workflows for booking, inventory, reports, and billing.

## Patient Registry visibility and access

- The **Patient Registry** navigation item and page are visible only to **Admin** and **Registration Staff**.
- Other roles cannot navigate to the registry page through dashboard shortcuts or programmatic page navigation.
- The collection endpoint `GET /api/v1/patients` returns `403 PATIENT_REGISTRY_FORBIDDEN` for roles other than Admin and Registration.
- Doctor, Lab Technician, Dispensary, Billing, Store and Patient workflows may still receive only the patient information required for their assigned tasks through role-scoped application state or linked-record views. This is not access to the Patient Registry.


### Role restriction update

The Billing & Payment workflow is presented to Admin, Billing Clerk, and Patient roles only. Dispensary Staff work only with medicine orders, prescription issuance, stock updates, and requisitions; invoice and payment actions are excluded from their dashboard and API permissions.
