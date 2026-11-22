-- MLDIS relational schema. The Express server executes these statements on startup.

CREATE TABLE IF NOT EXISTS departments (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(160) NOT NULL UNIQUE,
  head VARCHAR(160) NULL,
  floor VARCHAR(160) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS doctors (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  specialty VARCHAR(160) NULL,
  department_id VARCHAR(40) NULL,
  availability VARCHAR(80) NULL,
  patient_count INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_doctors_department FOREIGN KEY (department_id) REFERENCES departments(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS staff (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(254) NULL,
  contact_no VARCHAR(40) NULL,
  role VARCHAR(80) NOT NULL,
  department VARCHAR(160) NULL,
  status VARCHAR(60) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tests (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  test_code VARCHAR(40) NULL,
  category VARCHAR(120) NULL,
  price DECIMAL(12,2) NOT NULL DEFAULT 0,
  turnaround VARCHAR(80) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS patients (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  age INT NULL,
  sex VARCHAR(40) NULL,
  phone VARCHAR(60) NULL,
  address TEXT NULL,
  department_id VARCHAR(40) NULL,
  doctor_id VARCHAR(40) NULL,
  visit_type VARCHAR(40) NULL,
  registered DATE NULL,
  status VARCHAR(80) NULL,
  summary TEXT NULL,
  allergies TEXT NULL,
  INDEX idx_patients_registered (registered),
  INDEX idx_patients_status (status),
  CONSTRAINT fk_patients_department FOREIGN KEY (department_id) REFERENCES departments(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_patients_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS medicines (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(120) NULL,
  batch VARCHAR(100) NULL,
  expiry DATE NULL,
  min_stock INT NOT NULL DEFAULT 0,
  unit VARCHAR(80) NULL,
  price DECIMAL(12,2) NOT NULL DEFAULT 0,
  location VARCHAR(120) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dispensary_stock (
  medicine_id VARCHAR(40) PRIMARY KEY,
  stock INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_dispensary_stock_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS central_store_stock (
  medicine_id VARCHAR(40) PRIMARY KEY,
  stock INT NOT NULL DEFAULT 0,
  unit VARCHAR(80) NULL,
  price DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT fk_central_stock_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lab_orders (
  id VARCHAR(40) PRIMARY KEY,
  patient_id VARCHAR(40) NOT NULL,
  test_id VARCHAR(40) NOT NULL,
  doctor_id VARCHAR(40) NULL,
  ordered DATE NULL,
  status VARCHAR(60) NOT NULL DEFAULT 'Pending',
  result TEXT NULL,
  parameter_values TEXT NULL,
  reference_range TEXT NULL,
  technician_id VARCHAR(40) NULL,
  report_id VARCHAR(40) NULL,
  generated_date DATE NULL,
  notes TEXT NULL,
  INDEX idx_lab_orders_status (status),
  INDEX idx_lab_orders_patient (patient_id),
  CONSTRAINT fk_lab_orders_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_lab_orders_test FOREIGN KEY (test_id) REFERENCES tests(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_lab_orders_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_lab_orders_technician FOREIGN KEY (technician_id) REFERENCES staff(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS prescriptions (
  id VARCHAR(40) PRIMARY KEY,
  patient_id VARCHAR(40) NOT NULL,
  doctor_id VARCHAR(40) NULL,
  medicine_id VARCHAR(40) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  batch_no VARCHAR(100) NULL,
  directions TEXT NULL,
  status VARCHAR(60) NOT NULL DEFAULT 'Pending',
  created DATE NULL,
  INDEX idx_prescriptions_patient (patient_id),
  INDEX idx_prescriptions_status (status),
  CONSTRAINT fk_prescriptions_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_prescriptions_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_prescriptions_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bills (
  id VARCHAR(40) PRIMARY KEY,
  patient_id VARCHAR(40) NOT NULL,
  visit_type VARCHAR(40) NULL,
  bill_date DATE NULL,
  subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
  discount DECIMAL(12,2) NOT NULL DEFAULT 0,
  tax DECIMAL(12,2) NOT NULL DEFAULT 0,
  total DECIMAL(12,2) NOT NULL DEFAULT 0,
  payment VARCHAR(50) NULL,
  service_type VARCHAR(40) NULL,
  amount_paid DECIMAL(12,2) NOT NULL DEFAULT 0,
  payment_mode ENUM('UPI','Card','Net Banking') NULL,
  auth_token VARCHAR(120) NULL,
  receipt_id VARCHAR(40) NULL,
  payment_date DATETIME NULL,
  transaction_type VARCHAR(80) NULL,
  duplicate_of VARCHAR(40) NULL,
  INDEX idx_bills_patient (patient_id),
  INDEX idx_bills_date (bill_date),
  CONSTRAINT fk_bills_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_bills_duplicate FOREIGN KEY (duplicate_of) REFERENCES bills(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bill_items (
  bill_id VARCHAR(40) NOT NULL,
  line_no INT NOT NULL,
  name VARCHAR(240) NOT NULL,
  amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (bill_id, line_no),
  CONSTRAINT fk_bill_items_bill FOREIGN KEY (bill_id) REFERENCES bills(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_receipts (
  id VARCHAR(40) PRIMARY KEY,
  patient_id VARCHAR(40) NOT NULL,
  bill_id VARCHAR(40) NOT NULL,
  amount_paid DECIMAL(12,2) NOT NULL,
  payment_mode ENUM('UPI','Card','Net Banking') NOT NULL,
  auth_token VARCHAR(120) NOT NULL,
  payment_date DATETIME NOT NULL,
  transaction_type VARCHAR(80) NOT NULL DEFAULT 'Bill Settlement',
  payment_status ENUM('Pending','Paid','Failed') NOT NULL DEFAULT 'Paid',
  INDEX idx_payment_receipts_patient (patient_id),
  INDEX idx_payment_receipts_bill (bill_id),
  CONSTRAINT fk_payment_receipts_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_payment_receipts_bill FOREIGN KEY (bill_id) REFERENCES bills(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS requisitions (
  id VARCHAR(40) PRIMARY KEY,
  medicine_id VARCHAR(40) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  status VARCHAR(60) NOT NULL DEFAULT 'Requested',
  requested DATE NULL,
  requested_by VARCHAR(120) NULL,
  INDEX idx_requisitions_status (status),
  CONSTRAINT fk_requisitions_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS schedules (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  role VARCHAR(80) NOT NULL,
  department VARCHAR(160) NULL,
  day VARCHAR(40) NULL,
  time VARCHAR(80) NULL,
  location VARCHAR(160) NULL,
  status VARCHAR(60) NULL,
  user_id VARCHAR(80) NULL,
  staff_id VARCHAR(40) NULL,
  doctor_id VARCHAR(40) NULL,
  INDEX idx_schedules_user (user_id),
  INDEX idx_schedules_staff (staff_id),
  INDEX idx_schedules_doctor (doctor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_config (
  id TINYINT UNSIGNED PRIMARY KEY,
  tax_percent DECIMAL(5,2) NOT NULL DEFAULT 5,
  discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  hospital_name VARCHAR(180) NOT NULL DEFAULT 'MediLab Clinical Centre'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity (
  id VARCHAR(40) PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  detail TEXT NULL,
  time VARCHAR(40) NULL,
  kind VARCHAR(60) NULL,
  position_no INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_meta (
  meta_key VARCHAR(80) PRIMARY KEY,
  meta_value TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- Authentication accounts are separate from the staff directory. Passwords are bcrypt hashes only.
CREATE TABLE IF NOT EXISTS user_accounts (
  id VARCHAR(40) PRIMARY KEY,
  staff_id VARCHAR(40) NULL UNIQUE,
  patient_id VARCHAR(40) NULL UNIQUE,
  doctor_id VARCHAR(40) NULL,
  name VARCHAR(180) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  contact_no VARCHAR(40) NULL,
  password_hash VARCHAR(255) NOT NULL,
  force_password_change TINYINT(1) NOT NULL DEFAULT 0,
  role ENUM('Admin','Registration','Doctor','Lab Technician','Dispensary Staff','Store Manager','Billing Clerk','Patient') NOT NULL,
  status ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_accounts_doctor_id (doctor_id),
  CONSTRAINT fk_user_account_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_user_account_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_user_account_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_sessions (
  id CHAR(36) PRIMARY KEY,
  user_id VARCHAR(40) NOT NULL,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  user_agent VARCHAR(500) NULL,
  ip_address VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_auth_sessions_user (user_id),
  INDEX idx_auth_sessions_expiry (expires_at),
  CONSTRAINT fk_auth_session_user FOREIGN KEY (user_id) REFERENCES user_accounts(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(40) NULL,
  action VARCHAR(80) NOT NULL,
  resource VARCHAR(80) NOT NULL,
  resource_id VARCHAR(80) NULL,
  changes_json JSON NULL,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_created (created_at),
  INDEX idx_audit_resource (resource, resource_id),
  INDEX idx_audit_user (user_id),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES user_accounts(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
