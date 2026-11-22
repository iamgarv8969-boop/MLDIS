import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertCircle, ArrowDownToLine, ArrowRight, ArrowUpRight, BadgeCheck,
  Bell, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  ClipboardCheck, Clock3, Copy, CreditCard, Download, FileBarChart2, FileCheck2,
  FilePlus2, FlaskConical, HeartPulse, Hospital, LayoutDashboard, ListFilter,
  LogOut, Menu, MoreHorizontal, Package, PackagePlus, Pencil, Pill, Plus, Printer, Search,
  Settings2, ShieldCheck, ShoppingCart, Stethoscope, Syringe, Trash2, Truck, UserCog,
  UserPlus, Users, Wallet, X, Zap
} from 'lucide-react';
import { initialData, roles } from './data.js';
import { PATIENT_REGISTRY_ROLES, canAccessPatientRegistry, BILLING_PAGE_ROLES, canAccessBillingPage, canAccessScheduleRoster } from '../shared/permissions.js';
import { isValidFullName, isValidContactNumber } from '../shared/account-validation.js';
import { getRecentPatientsForDashboard } from '../shared/dashboard-utils.js';
import { getGlobalSearchResults } from '../shared/global-search.js';

const navItems = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, groups: roles },
  { id: 'patients', label: 'Patient registry', icon: Users, groups: PATIENT_REGISTRY_ROLES },
  { id: 'laboratory', label: 'Laboratory & reports', icon: FlaskConical, groups: ['Admin', 'Doctor', 'Lab Technician', 'Patient'] },
  { id: 'dispensary', label: 'Dispensary', icon: Pill, groups: ['Admin', 'Dispensary Staff', 'Store Manager'] },
  { id: 'store', label: 'Central store', icon: Package, groups: ['Admin', 'Store Manager', 'Dispensary Staff'] },
  { id: 'billing', label: 'Billing & invoices', icon: CreditCard, groups: BILLING_PAGE_ROLES },
  { id: 'schedules', label: 'Schedules', icon: CalendarDays, groups: ['Admin'] },
  { id: 'administration', label: 'Administration', icon: Settings2, groups: ['Admin'] },
];
const pageMeta = {
  dashboard: ['Overview', 'A live snapshot of today’s clinical and operational activity.'],
  patients: ['Patient registry', 'Registration, case history, clinical handoff and discharge.'],
  laboratory: ['Laboratory & reports', 'Manage investigations from collection through verified report delivery.'],
  dispensary: ['Dispensary', 'Prescription-linked medicine issue and point-of-care stock monitoring.'],
  store: ['Central store', 'Central stock, replenishment requests and dispensary refills.'],
  billing: ['Billing & invoices', 'OPD, IPD and Emergency invoices with transparent totals.'],
  schedules: ['Schedules', 'Organisation-wide staff and doctor rota. Visible to Admin only.'],
  administration: ['Administration', 'Access roles, departments, billing rules and operational defaults.'],
};
const rolePortals = [
  { role: 'Admin', slug: 'admin', label: 'Administrator', title: 'Administrator Login', description: 'Manage staff access, departments, billing rules and overall MediLab operations.', short: 'System control centre', icon: ShieldCheck, tone: 'navy' },
  { role: 'Registration', slug: 'registration', label: 'Registration Staff', title: 'Registration Staff Login', description: 'Register patients, create Patient IDs and route visits to departments and doctors.', short: 'Patient registration desk', icon: UserPlus, tone: 'blue' },
  { role: 'Doctor', slug: 'doctor', label: 'Doctor', title: 'Doctor Login', description: 'Open your clinical inbox, review assigned cases, reports and prescriptions.', short: 'Clinical workspace', icon: Stethoscope, tone: 'teal' },
  { role: 'Lab Technician', slug: 'lab-technician', label: 'Lab Technician', title: 'Laboratory Login', description: 'Manage assigned investigations, enter test parameters and verify reports.', short: 'Laboratory workbench', icon: FlaskConical, tone: 'purple' },
  { role: 'Dispensary Staff', slug: 'dispensary', label: 'Dispensary Staff', title: 'Dispensary Login', description: 'Process prescriptions, issue medicines and monitor dispensary stock.', short: 'Pharmacy counter', icon: Pill, tone: 'orange' },
  { role: 'Store Manager', slug: 'store', label: 'Store Manager', title: 'Central Store Login', description: 'Review replenishment requests and manage central inventory transfers.', short: 'Central inventory', icon: Package, tone: 'green' },
  { role: 'Billing Clerk', slug: 'billing', label: 'Billing Clerk', title: 'Billing Desk Login', description: 'Manage invoices, receive payments and review payment receipts.', short: 'Accounts & invoices', icon: CreditCard, tone: 'amber' },
  { role: 'Patient', slug: 'patient', label: 'Patient', title: 'Patient Portal Login', description: 'View your own investigations, diagnostic reports, invoices and receipts.', short: 'Personal health portal', icon: HeartPulse, tone: 'rose' },
];
const rolePortalByRole = Object.fromEntries(rolePortals.map((portal) => [portal.role, portal]));
const iconByKind = { lab: FlaskConical, patient: UserPlus, pharmacy: Pill, store: Package };
const currency = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0));
const humanDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
// Use local calendar dates. toISOString() uses UTC and can shift dates in India
// (and other time zones) around midnight.
const toLocalISODate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const todayISO = () => toLocalISODate();
const collectionKeys = [
  'departments', 'doctors', 'staff', 'tests', 'patients', 'inventory',
  'storeInventory', 'labOrders', 'prescriptions', 'bills', 'paymentReceipts', 'requisitions',
  'schedules', 'activity',
];
function normalizeState(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const normalized = { ...source };
  for (const key of collectionKeys) {
    normalized[key] = Array.isArray(source[key])
      ? source[key].filter((row) => row && typeof row === 'object' && !Array.isArray(row))
      : [];
  }
  normalized.config = {
    ...initialData.config,
    ...(source.config && typeof source.config === 'object' && !Array.isArray(source.config) ? source.config : {}),
  };
  return normalized;
}
const makeId = (prefix, list) => {
  const max = (list || []).reduce((n, item) => {
    const match = String(item.id || '').match(/(\d+)$/);
    return match ? Math.max(n, Number(match[1])) : n;
  }, 0);
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
};

function scheduleProfileRef(schedule, users = [], db = {}) {
  if (!schedule) return '';
  if (schedule.doctorId) return `doctor:${schedule.doctorId}`;
  if (schedule.staffId) return `staff:${schedule.staffId}`;
  const linkedUser = users.find((user) => String(user.id) === String(schedule.userId || ''));
  if (linkedUser?.doctorId) return `doctor:${linkedUser.doctorId}`;
  if (linkedUser?.staffId) return `staff:${linkedUser.staffId}`;
  const normalizedName = String(schedule.name || '').toLowerCase().replace(/^dr\.?\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  if (schedule.role === 'Doctor') {
    const doctor = (db.doctors || []).find((row) => String(row.name || '').toLowerCase().replace(/^dr\.?\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim() === normalizedName);
    if (doctor) return `doctor:${doctor.id}`;
  }
  const staff = (db.staff || []).find((row) => String(row.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === normalizedName && String(row.role || '') === String(schedule.role || ''));
  return staff ? `staff:${staff.id}` : '';
}
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const escapeHtml = (value = '') => String(value).replace(/[&<>\"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char]));

function StatusBadge({ children }) {
  const value = String(children || 'Pending').toLowerCase();
  let kind = 'neutral';
  if (['verified', 'completed', 'paid', 'active', 'issued', 'on duty', 'fulfilled'].includes(value)) kind = 'success';
  else if (['pending', 'requested', 'registered', 'scheduled', 'in progress', 'under care'].includes(value)) kind = 'warning';
  else if (['reported', 'in consultation'].includes(value)) kind = 'info';
  else if (['discharged', 'inactive', 'cancelled', 'overdue'].includes(value)) kind = 'muted';
  return <span className={`status-badge ${kind}`}><span className="status-dot" />{children}</span>;
}

function Avatar({ name, size = 'md', tone = '' }) {
  return <span className={`avatar avatar-${size} ${tone}`}>{initials(name)}</span>;
}

function Field({ label, children, hint, className = '' }) {
  return <label className={`field ${className}`}><span className="field-label">{label}</span>{children}{hint && <span className="field-hint">{hint}</span>}</label>;
}

function Modal({ title, subtitle, onClose, children, wide = false }) {
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <section className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <header className="modal-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></header>
      {children}
    </section>
  </div>;
}

function App() {
  const [db, setDb] = useState(null);
  const [activePage, setActivePage] = useState('dashboard');
  const [role, setRole] = useState('Admin');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeSearchIndex, setActiveSearchIndex] = useState(0);
  const searchWrapRef = useRef(null);
  const searchInputRef = useRef(null);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState(null);
  // Expanded by default on desktop; off-canvas by default on small screens.
  // This state controls both desktop collapse and mobile navigation visibility.
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth > 700
  );
  const [labFilter, setLabFilter] = useState('All');
  const [patientFilter, setPatientFilter] = useState('All');
  const [billFilter, setBillFilter] = useState('All');
  const [dispensaryInitialTab, setDispensaryInitialTab] = useState('Prescriptions');
  const [storeInitialTab, setStoreInitialTab] = useState('Requests');
  const [savedAt, setSavedAt] = useState('');
  const [storageMode, setStorageMode] = useState('connecting');
  const [authToken, setAuthToken] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [credentialNotice, setCredentialNotice] = useState(null);
  const [forcePassword, setForcePassword] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [dbLoadAttempt, setDbLoadAttempt] = useState(0);
  const versionRef = useRef(0);
  const skipNextSaveRef = useRef(false);
  const saveQueueRef = useRef(Promise.resolve());

  useEffect(() => {
    let mounted = true;
    (async () => {
      const token = sessionStorage.getItem('mldis-access-token') || '';
      if (!token) { if (mounted) setAuthReady(true); return; }
      try {
        const response = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) throw new Error('Your session has expired. Please sign in again.');
        const result = await response.json();
        if (mounted) { setAuthToken(token); setCurrentUser(result.user); setRole(result.user.role); setForcePassword(Boolean(result.user.forcePasswordChange)); }
      } catch {
        sessionStorage.removeItem('mldis-access-token');
      } finally {
        if (mounted) setAuthReady(true);
      }
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!authToken || !currentUser) return undefined;
    let mounted = true;
    setDb(null);
    setStorageMode('connecting');
    setLoginError('');
    (async () => {
      try {
        const healthResponse = await fetch('/api/health');
        if (!healthResponse.ok) throw new Error('Database health check failed.');
        const health = await healthResponse.json();
        const response = await fetch('/api/state', { headers: { Authorization: `Bearer ${authToken}` } });
        if (response.status === 401) throw new Error('Your session has expired. Please sign in again.');
        const version = Number(response.headers.get('X-State-Version') || 0);
        versionRef.current = version;
        let saved = null;
        if (response.ok) saved = await response.json();
        else if (response.status !== 404) {
          const info = await response.json().catch(() => ({}));
          throw new Error(info.error || 'Could not load the clinical workspace.');
        }
        if (mounted) {
          skipNextSaveRef.current = true;
          setStorageMode(health.storage === 'MySQL' ? 'mysql' : 'error');
          setDb(normalizeState(saved || initialData));
        }
      } catch (error) {
        if (mounted && /session has expired/i.test(error.message)) {
          sessionStorage.removeItem('mldis-access-token');
          setAuthToken(''); setCurrentUser(null); setDb(null);
        }
        if (mounted) { setStorageMode('error'); setLoginError(error.message || 'Could not connect to the MLDIS API.'); }
      }
    })();
    return () => { mounted = false; };
  }, [authToken, currentUser, dbLoadAttempt]);

  useEffect(() => {
    if (!currentUser) return;
    setRole(currentUser.role);
  }, [currentUser]);

  useEffect(() => {
    if ((activePage === 'patients' && !canAccessPatientRegistry(role)) ||
        (activePage === 'billing' && !canAccessBillingPage(role))) {
      setActivePage('dashboard');
    }
  }, [activePage, role]);

  useEffect(() => {
    if (!authToken || currentUser?.role !== 'Admin' || !['administration', 'schedules'].includes(activePage)) return undefined;
    let cancelled = false;
    setUsersLoading(true);
    fetch('/api/v1/users', { headers: { Authorization: `Bearer ${authToken}` } })
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || 'Could not load user accounts.');
        if (!cancelled) setUsers(Array.isArray(body.items) ? body.items : []);
      })
      .catch((error) => { if (!cancelled) notify(error.message, 'error'); })
      .finally(() => { if (!cancelled) setUsersLoading(false); });
    return () => { cancelled = true; };
  }, [authToken, currentUser, activePage]);

  useEffect(() => {
    if (!db || !authToken || !currentUser) return undefined;
    if (skipNextSaveRef.current) { skipNextSaveRef.current = false; return undefined; }
    const snapshot = JSON.parse(JSON.stringify(db));
    const tokenAtSchedule = authToken;
    const timer = setTimeout(() => {
      saveQueueRef.current = saveQueueRef.current.catch(() => {}).then(async () => {
        if (sessionStorage.getItem('mldis-access-token') !== tokenAtSchedule) return;
        try {
          const expected = versionRef.current;
          const response = await fetch('/api/state', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAtSchedule}`, 'If-Match': `"${expected}"` },
            body: JSON.stringify(snapshot),
          });
          const result = await response.json().catch(() => ({}));
          if (response.ok) {
            versionRef.current = Number(response.headers.get('X-State-Version') || result.stateVersion || expected + 1);
            setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
            setStorageMode('mysql');
          } else if ([401, 403, 409, 422].includes(response.status)) {
            if (response.status === 401) {
              sessionStorage.removeItem('mldis-access-token');
              setAuthToken(''); setCurrentUser(null); setDb(null);
              return;
            }
            const latest = await fetch('/api/state', { headers: { Authorization: `Bearer ${tokenAtSchedule}` } });
            if (latest.ok) {
              const version = Number(latest.headers.get('X-State-Version') || 0);
              versionRef.current = version;
              const freshState = await latest.json();
              skipNextSaveRef.current = true;
              setDb(normalizeState(freshState));
            }
            setToast({ message: response.status === 409 ? 'Another user saved changes first. Latest data reloaded; please retry your change.' : (result.error || 'This action is not permitted for your account. The latest data was reloaded.'), kind: 'warning' });
            setStorageMode('mysql');
          } else {
            setStorageMode('error');
            setToast({ message: result.error || 'Changes could not be saved to MySQL.', kind: 'error' });
          }
        } catch {
          setStorageMode('error');
          setToast({ message: 'The server could not be reached. Changes are not confirmed as saved.', kind: 'error' });
        }
      });
    }, 450);
    return () => clearTimeout(timer);
  }, [db, authToken, currentUser]);

  const signIn = async (email, password, expectedRole) => {
    setLoginBusy(true); setLoginError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, expectedRole }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Sign-in failed.');
      sessionStorage.setItem('mldis-access-token', result.token);
      setAuthToken(result.token); setCurrentUser(result.user); setRole(result.user.role); setForcePassword(Boolean(result.user.forcePasswordChange)); setAuthReady(true); setLoginError('');
    } catch (error) {
      const message = error?.message || '';
      setLoginError(/failed to fetch|networkerror|load failed/i.test(message)
        ? 'Cannot reach the MLDIS API. In WSL, run npm run dev from the project folder and check the backend terminal for MySQL or .env errors.'
        : (message || 'Sign-in failed.'));
    }
    finally { setLoginBusy(false); }
  };

  const changeFirstPassword = async (currentPassword, newPassword) => {
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Could not change password.');
      const me = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${authToken}` } });
      if (!me.ok) throw new Error('Password changed. Please sign in again.');
      const session = await me.json();
      setCurrentUser(session.user); setForcePassword(false); notify('Password changed successfully.');
    } catch (error) { setLoginError(error.message || 'Could not change password.'); }
  };

  const signOut = async () => {
    const token = authToken;
    try { if (token) await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }); } catch { /* local sign-out still clears this browser session */ }
    sessionStorage.removeItem('mldis-access-token');
    setAuthToken(''); setCurrentUser(null); setDb(null); setUsers([]); setForcePassword(false); setRole('Admin'); setActivePage('dashboard'); setAuthReady(true); setStorageMode('connecting');
  };

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3300);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!searchOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!searchWrapRef.current?.contains(event.target)) setSearchOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setSearchOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [searchOpen]);

  useEffect(() => {
    const focusSearch = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  // Keep search result computation above all conditional returns so React hook order is stable.
  const q = search.trim().toLowerCase();
  const searchResults = useMemo(() => getGlobalSearchResults(db, role, search, 10), [db, role, search]);
  const searchPlaceholder = ({
    Admin: 'Search patients, tests, medicines, bills…',
    Registration: 'Search patients, Patient IDs and tests…',
    Doctor: 'Search assigned investigations and reports…',
    'Lab Technician': 'Search investigations, tests and reports…',
    'Dispensary Staff': 'Search medicines, prescriptions, stock…',
    'Store Manager': 'Search stock, medicine requests…',
    'Billing Clerk': 'Search invoices, receipts and Patient IDs…',
    Patient: 'Search my tests, reports and bills…',
  })[role] || 'Search MLDIS records…';

  const mutate = (updater) => setDb((prev) => {
    if (!prev) return prev;
    const next = JSON.parse(JSON.stringify(prev));
    updater(next);
    return next;
  });
  const notify = (message, kind = 'success') => setToast({ message, kind });
  const activeNav = navItems.find((item) => item.id === activePage) || navItems[0];
  const permittedNav = navItems.filter((item) => item.groups.includes(role));

  const counts = useMemo(() => {
    if (!db) return {};
    return {
      patientsToday: db.patients.filter((p) => p.registered === todayISO()).length,
      pendingTests: db.labOrders.filter((t) => ['Pending', 'In Progress'].includes(t.status)).length,
      reportsReady: db.labOrders.filter((t) => ['Reported', 'Verified'].includes(t.status)).length,
      lowStock: db.inventory.filter((i) => i.stock <= i.minStock).length,
      pendingBills: db.bills.filter((b) => b.payment !== 'Paid').length,
      revenue: db.bills.filter((b) => b.payment === 'Paid').reduce((n, b) => n + b.total, 0),
    };
  }, [db]);

  const setPage = (page) => {
    if (page === 'patients' && !canAccessPatientRegistry(role)) {
      setActivePage('dashboard');
      setSearch('');
      notify('Patient Registry is available only to Admin and Registration Staff.', 'warning');
      return;
    }
    if (page === 'billing' && !canAccessBillingPage(role)) {
      setActivePage('dashboard');
      setSearch('');
      notify('Billing & Invoices is available only to Admin, Billing Clerk and Patient.', 'warning');
      return;
    }
    if (page === 'schedules' && !canAccessScheduleRoster(role)) {
      setActivePage('dashboard');
      setSearch('');
      notify('The full staff schedule is available only to Admin. Your assigned schedule is shown on your dashboard.', 'warning');
      return;
    }
    setActivePage(page);
    setSearch('');
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches) {
      setSidebarOpen(false);
    }
  };

  const addActivity = (data, title, detail, kind) => {
    data.activity.unshift({ id: makeId('ACT-', data.activity), title, detail, kind, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
    data.activity = data.activity.slice(0, 8);
  };

  const resolvePatient = (id) => db.patients.find((p) => p.id === id);
  const resolveTest = (id) => db.tests.find((t) => t.id === id);
  const resolveDoctor = (id) => db.doctors.find((d) => d.id === id);
  const resolveMedicine = (id) => db.inventory.find((m) => m.id === id);

  const addPatient = (form) => {
    const id = `MLD-${new Date().getFullYear()}-${String(Math.max(0, ...db.patients.map((p) => Number(p.id.split('-').at(-1)) || 0)) + 1).padStart(3, '0')}`;
    mutate((data) => {
      data.patients.unshift({ id, name: form.name.trim(), age: Number(form.age), sex: form.sex, phone: form.phone.trim(), address: form.address.trim(), department: form.department, doctorId: form.doctorId, visitType: form.visitType, registered: todayISO(), status: 'Registered', summary: form.summary || 'Initial assessment pending.', allergies: form.allergies || 'Not recorded' });
      (form.testIds || []).forEach((testId) => data.labOrders.unshift({ id: makeId('LAB-', data.labOrders), patientId: id, testId, doctorId: form.doctorId, ordered: todayISO(), status: 'Pending', result: '', notes: '' }));
      addActivity(data, 'New patient registered', `${form.name} · ${id}`, 'patient');
    });
    setModal(null);
    notify(`Patient ID acknowledgement · ${id} · Registered ${humanDate(todayISO())}`);
  };

  const dischargePatient = (patient) => {
    if (patient.status === 'Discharged') { notify('This patient is already discharged.', 'warning'); return; }
    let createdBillId = '';
    mutate((data) => {
      const target = data.patients.find((p) => p.id === patient.id);
      if (target) target.status = 'Discharged';
      const items = [{ name: `${patient.visitType} consultation`, amount: patient.visitType === 'Emergency' ? 900 : patient.visitType === 'IPD' ? 1200 : 500 }];
      data.labOrders.filter((order) => order.patientId === patient.id).forEach((order) => {
        const test = data.tests.find((t) => t.id === order.testId);
        if (test) items.push({ name: test.name, amount: test.price });
      });
      data.prescriptions.filter((rx) => rx.patientId === patient.id && rx.status === 'Issued').forEach((rx) => {
        const medicine = data.inventory.find((m) => m.id === rx.medicineId);
        if (medicine) items.push({ name: `${rx.medicineName} × ${rx.quantity}`, amount: medicine.price * rx.quantity });
      });
      const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
      const discount = subtotal * (Number(data.config.discountPercent) / 100);
      const taxable = Math.max(0, subtotal - discount);
      const tax = taxable * (Number(data.config.taxPercent) / 100);
      const id = makeId('BILL-', data.bills);
      createdBillId = id;
      data.bills.unshift({ id, patientId: patient.id, visitType: patient.visitType, serviceType: 'Lab / Pharmacy', date: todayISO(), items, subtotal, discount, tax, total: taxable + tax, amountPaid: 0, payment: 'Pending', duplicateOf: null });
      addActivity(data, 'Discharge bill generated', `${patient.name} · ${id}`, 'patient');
    });
    notify(`Patient discharged · bill ${createdBillId} created`);
  };

  const saveClinical = (form, patient) => {
    mutate((data) => {
      const target = data.patients.find((p) => p.id === patient.id);
      if (target) target.summary = form.summary;
      if (form.testId) data.labOrders.unshift({ id: makeId('LAB-', data.labOrders), patientId: patient.id, testId: form.testId, doctorId: patient.doctorId, ordered: todayISO(), status: 'Pending', result: '', notes: '' });
      if (form.medicineId) {
        const med = data.inventory.find((m) => m.id === form.medicineId);
        data.prescriptions.unshift({ id: makeId('RX-', data.prescriptions), patientId: patient.id, doctorId: patient.doctorId, medicineId: form.medicineId, medicineName: med?.name || 'Medicine', quantity: Number(form.quantity), batchNo: med?.batch || '', directions: form.directions, status: 'Pending', created: todayISO() });
        addActivity(data, 'Prescription added', `${patient.name} · ${med?.name || 'Medicine'}`, 'pharmacy');
      }
      addActivity(data, 'Case summary updated', `${patient.name} · ${patient.id}`, 'patient');
    });
    setModal(null);
    notify('Clinical note saved and linked orders updated.');
  };

  const saveLabResult = (form, order) => {
    const generatedReportId = order.reportId || makeId('RPT-', db.labOrders.filter((row) => row.reportId).map((row) => ({ id: row.reportId })));
    mutate((data) => {
      const target = data.labOrders.find((t) => t.id === order.id);
      if (target) {
        target.result = form.parameterValues.trim();
        target.parameterValues = form.parameterValues.trim();
        target.referenceRange = form.referenceRange.trim();
        target.technicianId = currentUser.staffId || form.technicianId || '';
        target.reportId = generatedReportId;
        target.generatedDate = todayISO();
        target.notes = form.notes;
        target.status = 'Reported';
      }
      addActivity(data, 'Diagnostic lab report generated', `${generatedReportId} · ${resolvePatient(order.patientId)?.name || order.patientId} · ${resolveTest(order.testId)?.name || 'Investigation'}`, 'lab');
    });
    setModal(null);
    notify(`Report ${generatedReportId} submitted to the doctor inbox.`);
  };

  const saveMedicine = (form, existing) => {
    mutate((data) => {
      if (existing) {
        const target = data.inventory.find((m) => m.id === existing.id);
        if (target) Object.assign(target, { name: form.name, category: form.category, batch: form.batch, expiry: form.expiry, stock: Number(form.stock), minStock: Number(form.minStock), unit: form.unit, price: Number(form.price), location: form.location });
      } else {
        const id = makeId('MED-', data.inventory);
        data.inventory.push({ id, name: form.name, category: form.category, batch: form.batch || 'NEW-BATCH', expiry: form.expiry, stock: Number(form.stock), minStock: Number(form.minStock), unit: form.unit, price: Number(form.price), location: form.location || 'Unassigned' });
        if (!data.storeInventory.some((m) => m.id === id)) data.storeInventory.push({ id, name: form.name, stock: 0, unit: form.unit, price: Number(form.price) });
      }
      addActivity(data, existing ? 'Medicine stock updated' : 'Medicine added to inventory', form.name, 'pharmacy');
    });
    setModal(null);
    notify(existing ? 'Medicine record updated.' : 'Medicine added to dispensary inventory.');
  };

  const issuePrescription = (prescription) => {
    const medicine = db.inventory.find((m) => m.id === prescription.medicineId);
    if (!medicine || medicine.stock < prescription.quantity) {
      notify(`Insufficient stock for ${prescription.medicineName}. Request a store refill.`, 'error');
      return;
    }
    mutate((data) => {
      const rx = data.prescriptions.find((r) => r.id === prescription.id);
      const item = data.inventory.find((m) => m.id === prescription.medicineId);
      if (!rx || rx.status === 'Issued' || !item || item.stock < rx.quantity) return;
      item.stock -= rx.quantity;
      rx.status = 'Issued';
      if (item.stock <= item.minStock && !data.requisitions.some((r) => r.medicineId === item.id && r.status === 'Requested')) {
        data.requisitions.unshift({ id: makeId('REQ-', data.requisitions), medicineId: item.id, medicineName: item.name, quantity: Math.max(item.minStock * 2, 50), status: 'Requested', requested: todayISO(), requestedBy: 'Auto alert' });
        addActivity(data, 'Low-stock requisition created', `${item.name} · central store`, 'store');
      }
      addActivity(data, 'Prescription issued', `${rx.medicineName} · ${resolvePatient(rx.patientId)?.name || rx.patientId}`, 'pharmacy');
    });
    notify(`${prescription.medicineName} issued against prescription.`);
  };

  const requestRefill = (medicineId, quantity) => {
    const medicine = db.inventory.find((m) => m.id === medicineId);
    if (!medicine) return;
    mutate((data) => {
      const existing = data.requisitions.find((r) => r.medicineId === medicineId && r.status === 'Requested');
      if (existing) existing.quantity = Math.max(existing.quantity, Number(quantity));
      else data.requisitions.unshift({ id: makeId('REQ-', data.requisitions), medicineId, medicineName: medicine.name, quantity: Number(quantity), status: 'Requested', requested: todayISO(), requestedBy: 'Manual request' });
      addActivity(data, 'Stock refill requested', `${medicine.name} · ${quantity} units`, 'store');
    });
    notify('Requisition sent to the central store.');
  };

  const fulfillRequisition = (req) => {
    const storeItem = db.storeInventory.find((m) => m.id === req.medicineId);
    if (!storeItem || storeItem.stock < req.quantity) {
      notify(`Central store has insufficient stock for ${req.medicineName}.`, 'error');
      return;
    }
    mutate((data) => {
      const request = data.requisitions.find((r) => r.id === req.id);
      const central = data.storeInventory.find((m) => m.id === req.medicineId);
      const local = data.inventory.find((m) => m.id === req.medicineId);
      if (!request || request.status === 'Fulfilled' || !central || central.stock < request.quantity) return;
      central.stock -= request.quantity;
      if (local) local.stock += request.quantity;
      else data.inventory.push({ id: central.id, name: central.name, stock: request.quantity, minStock: 20, unit: central.unit, price: central.price, category: 'General', batch: 'STORE-REFILL', expiry: todayISO(), location: 'New stock' });
      request.status = 'Fulfilled';
      addActivity(data, 'Stock refill issued', `${request.medicineName} · ${request.quantity} units`, 'store');
    });
    notify('Refill issued and dispensary stock updated.');
  };

  const generateDuplicate = (bill) => {
    const id = makeId('BILL-', db.bills);
    mutate((data) => {
      const original = data.bills.find((b) => b.id === bill.id);
      data.bills.unshift({ ...JSON.parse(JSON.stringify(original)), id, payment: 'Pending', duplicateOf: bill.id, date: todayISO() });
      addActivity(data, 'Duplicate invoice generated', `${bill.id} · copy ${id}`, 'patient');
    });
    notify(`Duplicate invoice created · ${id}`);
  };

  const setBillPaid = (bill) => {
    mutate((data) => { const target = data.bills.find((b) => b.id === bill.id); if (target) target.payment = 'Paid'; });
    notify(`${bill.id} marked as paid.`);
  };

  const printLabReport = (order) => {
    if (!order || !['Reported', 'Verified'].includes(order.status) || !(order.parameterValues || order.result)) {
      notify('Only a saved diagnostic report can be printed.', 'warning');
      return;
    }
    const patient = resolvePatient(order.patientId);
    const test = resolveTest(order.testId);
    const doctor = db.doctors.find((row) => row.id === order.doctorId);
    const technician = db.staff.find((row) => row.id === order.technicianId);
    const reportHtml = `<html><head><title>${escapeHtml(order.reportId || order.id)} - Diagnostic Report</title><style>body{font:14px Arial,sans-serif;color:#1f2937;padding:36px;max-width:820px;margin:auto}h1{margin:0;color:#155e75}h2{margin:24px 0 8px;color:#1d3b52}.muted{color:#64748b}.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:22px 0}.meta div{border:1px solid #dbe3ed;border-radius:7px;padding:10px}.label{display:block;color:#64748b;font-size:11px;margin-bottom:4px}.result{white-space:pre-wrap;border:1px solid #dbe3ed;border-radius:8px;padding:18px;min-height:100px;line-height:1.7}.line{border-top:2px solid #0e9a9a;margin:18px 0}.footer{margin-top:35px;padding-top:12px;border-top:1px solid #dbe3ed;color:#64748b;font-size:11px}@media print{body{padding:0}}</style></head><body><h1>${escapeHtml(db.config.hospitalName || 'MediLab Clinical Centre')}</h1><p class="muted">MediLab & Drug Store Information System</p><div class="line"></div><h2>Diagnostic Laboratory Report</h2><div class="meta"><div><span class="label">Report ID</span><strong>${escapeHtml(order.reportId || order.id)}</strong></div><div><span class="label">Generated date</span><strong>${escapeHtml(humanDate(order.generatedDate || order.ordered))}</strong></div><div><span class="label">Patient</span><strong>${escapeHtml(patient?.name || order.patientId)}</strong></div><div><span class="label">Patient ID</span><strong>${escapeHtml(order.patientId)}</strong></div><div><span class="label">Test</span><strong>${escapeHtml(test?.name || order.testId)}</strong></div><div><span class="label">Test code</span><strong>${escapeHtml(test?.code || order.testId)}</strong></div><div><span class="label">Reporting doctor</span><strong>${escapeHtml(doctor?.name || 'Not recorded')}</strong></div><div><span class="label">Technician</span><strong>${escapeHtml(technician?.name || order.technicianId || 'Not recorded')}</strong></div></div><h2>Parameter values / test results</h2><div class="result">${escapeHtml(order.parameterValues || order.result || 'No result recorded')}</div><h2>Reference range</h2><p>${escapeHtml(order.referenceRange || 'Not recorded')}</p><h2>Technician notes</h2><p>${escapeHtml(order.notes || 'No additional notes')}</p><p><strong>Report status:</strong> ${escapeHtml(order.status)}</p><div class="footer">Demonstration report generated by MLDIS. This printout is not a substitute for clinical interpretation and verification by an authorized professional.</div><script>window.onload=()=>window.print()</script></body></html>`;
    const win = window.open('', '_blank');
    if (!win) { notify('Your browser blocked the print window. Allow pop-ups to print reports.', 'warning'); return; }
    win.opener = null;
    win.document.write(reportHtml);
    win.document.close();
    notify(`Diagnostic report ${order.reportId || order.id} opened for printing.`);
  };

  const generateMedicalSummary = (patient) => {
    const investigations = db.labOrders.filter((o) => o.patientId === patient.id);
    const prescriptions = db.prescriptions.filter((r) => r.patientId === patient.id);
    const doctor = db.doctors.find((d) => d.id === patient.doctorId);
    const content = [
      db.config.hospitalName || 'MediLab Clinical Centre',
      'MEDICAL SUMMARY REPORT · DEMONSTRATION ONLY',
      `Generated: ${new Date().toLocaleString('en-IN')}`,
      '', 'PATIENT DETAILS',
      `Name: ${patient.name}`, `Patient ID: ${patient.id}`, `Age / Sex: ${patient.age} / ${patient.sex}`,
      `Phone: ${patient.phone}`, `Address: ${patient.address || 'Not recorded'}`, `Visit type: ${patient.visitType}`, `Department: ${patient.department}`,
      `Reporting doctor: ${doctor?.name || 'Unassigned'}`, `Encounter status: ${patient.status}`, `Known allergies: ${patient.allergies || 'Not recorded'}`,
      '', 'CASE SUMMARY', patient.summary || 'No case summary recorded.',
      '', 'INVESTIGATION RESULTS',
      ...(investigations.length ? investigations.map((o) => { const test = db.tests.find((t) => t.id === o.testId); return `• ${test?.name || o.testId} | Status: ${o.status} | Ordered: ${humanDate(o.ordered)}\n  Result: ${o.result || 'No result entered'}${o.notes ? `\n  Notes: ${o.notes}` : ''}`; }) : ['No investigations ordered.']),
      '', 'PRESCRIPTIONS',
      ...(prescriptions.length ? prescriptions.map((r) => `• ${r.medicineName} · Qty ${r.quantity} · ${r.status}\n  Directions: ${r.directions}`) : ['No prescriptions recorded.']),
      '', 'IMPORTANT NOTICE',
      'This is a generated demo summary. Verify all source records and results. It is not a substitute for assessment, interpretation or approval by a licensed clinician.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `MLDIS-summary-${patient.id}.txt`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Medical summary generated for ${patient.name}.`);
  };

  const receiveCentralStock = (form) => {
    mutate((data) => {
      const item = data.storeInventory.find((m) => m.id === form.medicineId);
      if (item) { item.stock += Number(form.quantity); if (form.unitCost !== '') item.price = Number(form.unitCost); }
      addActivity(data, 'Central stock received', `${item?.name || 'Medicine'} · ${form.quantity} units`, 'store');
    });
    setModal(null);
    notify('Central stock received and recorded.');
  };

  const updateAccountStatus = async (user, status) => {
    try {
      const response = await fetch(`/api/v1/users/${encodeURIComponent(user.id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`, 'If-Match': `\"${versionRef.current}\"` },
        body: JSON.stringify({ status }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Could not update account status.');
      versionRef.current = Number(response.headers.get('X-State-Version') || result.stateVersion || versionRef.current + 1);
      setUsers((rows) => rows.map((row) => row.id === user.id ? { ...row, ...result.item } : row));
      notify(`Account ${status.toLowerCase()}.`);
    } catch (error) { notify(error.message, 'error'); }
  };

  const resetAccountPassword = async (user) => {
    if (user.id === currentUser?.id) {
      notify('You cannot reset your own password from this session. Use the password-change screen instead.', 'warning');
      return;
    }
    if (!window.confirm(`Reset the password for ${user.name} (${user.email})? Their existing sessions will be signed out.`)) return;
    try {
      const randomBytes = new Uint8Array(12);
      window.crypto.getRandomValues(randomBytes);
      const temporaryPassword = `Mdl-${Array.from(randomBytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}!`;
      const response = await fetch(`/api/v1/users/${encodeURIComponent(user.id)}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`, 'If-Match': `\"${versionRef.current}\"` },
        body: JSON.stringify({ password: temporaryPassword }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Could not reset account password.');
      versionRef.current = Number(response.headers.get('X-State-Version') || result.stateVersion || versionRef.current + 1);
      setUsers((rows) => rows.map((row) => row.id === user.id ? { ...row, forcePasswordChange: true } : row));
      setCredentialNotice({ email: user.email, password: temporaryPassword, active: user.status === 'Active', forcePasswordChange: true, isReset: true });
      notify(`Temporary password reset for ${user.email}.`);
    } catch (error) {
      notify(error.message || 'Could not reset account password.', 'error');
    }
  };

  const deleteAccount = async (user) => {
    if (!window.confirm(`Delete login account for ${user.name} (${user.email})? The linked staff profile will be deactivated.`)) return;
    try {
      const response = await fetch(`/api/v1/users/${encodeURIComponent(user.id)}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${authToken}`, 'If-Match': `\"${versionRef.current}\"` },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Could not delete account.');
      versionRef.current = Number(response.headers.get('X-State-Version') || result.stateVersion || versionRef.current + 1);
      setUsers((rows) => rows.filter((row) => row.id !== user.id));
      notify('Login account deleted.');
    } catch (error) { notify(error.message, 'error'); }
  };

  const deleteSchedule = async (schedule) => {
    if (role !== 'Admin') { notify('Only Admin can delete schedules.', 'error'); return; }
    if (!window.confirm(`Delete the schedule for ${schedule.name} (${schedule.day}, ${schedule.time})? This cannot be undone.`)) return;
    try {
      const response = await fetch(`/api/v1/schedules/${encodeURIComponent(schedule.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}`, 'If-Match': `\"${versionRef.current}\"` },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Could not delete schedule.');
      versionRef.current = Number(response.headers.get('X-State-Version') || result.stateVersion || versionRef.current + 1);
      setDb((previous) => previous ? { ...previous, schedules: previous.schedules.filter((row) => String(row.id) !== String(schedule.id)) } : previous);
      notify(`Schedule ${schedule.id} deleted.`);
    } catch (error) {
      notify(error.message || 'Could not delete schedule.', 'error');
    }
  };

  const handleFormSave = async (event) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (modal.type === 'payment') {
      const bill = modal.item;
      try {
        const response = await fetch(`/api/v1/bills/${encodeURIComponent(bill.id)}/payments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`, 'If-Match': `\"${versionRef.current}\"` },
          body: JSON.stringify({ amount: Number(form.amount), paymentMode: form.paymentMode }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || result.details?.[0]?.message || 'Payment could not be recorded.');
        versionRef.current = Number(response.headers.get('X-State-Version') || result.stateVersion || versionRef.current + 1);
        setDb((previous) => {
          if (!previous) return previous;
          const next = structuredClone(previous);
          const index = next.bills.findIndex((row) => row.id === result.bill.id);
          if (index >= 0) next.bills[index] = result.bill;
          else next.bills.unshift(result.bill);
          next.paymentReceipts = [result.item, ...(next.paymentReceipts || []).filter((row) => row.id !== result.item.id)];
          return next;
        });
        setModal(null);
        notify(`Payment recorded. Receipt ${result.item.id} · authorization is simulated.`);
      } catch (error) { notify(error.message || 'Payment failed.', 'error'); }
      return;
    }
    if (modal.type === 'patient') {
      const testIds = Array.from(event.currentTarget.querySelectorAll('input[name="testIds"]:checked')).map((el) => el.value);
      addPatient({ ...form, testIds });
    } else if (modal.type === 'labBooking') {
      const test = db.tests.find((row) => row.id === form.testId);
      const patient = db.patients.find((row) => row.id === form.patientId);
      if (!patient || !test) { notify('Select a valid patient and test.', 'error'); return; }
      mutate((data) => {
        data.labOrders.unshift({ id: makeId('LAB-', data.labOrders), patientId: patient.id, testId: test.id, doctorId: form.doctorId || '', ordered: form.bookingDate || todayISO(), status: 'Pending', result: '', parameterValues: '', referenceRange: '', technicianId: '', reportId: '', generatedDate: '', notes: '' });
        addActivity(data, 'Lab / radiology test booked', `${patient.id} · ${test.code} · ${test.name}`, 'lab');
      });
      setModal(null); notify(`Test booking created for ${patient.id} · ${test.code}.`);
    } else if (modal.type === 'clinical') saveClinical(form, modal.item);
    else if (modal.type === 'labResult') saveLabResult(form, modal.item);
    else if (modal.type === 'medicine') saveMedicine(form, modal.item);
    else if (modal.type === 'staff') {
      mutate((data) => {
        data.staff.unshift({ id: makeId('STF-', data.staff), name: form.name, email: form.email, role: form.role, department: form.department, status: 'Active' });
      });
      setModal(null); notify('Staff profile created. A separate login must be created to grant system access.');
    } else if (modal.type === 'account') {
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
      const selectedRole = String(form.role || '').trim();
      const fullName = String(form.name || '').trim().replace(/\s+/g, ' ');
      const email = String(form.email || '').trim().toLowerCase();
      const contactNo = String(form.contactNo || '').trim();
      const password = String(form.password || '');
      const validDepartments = new Set(['Front desk', 'General Medicine', 'Radiology', 'Pathology', 'Laboratory', 'Dispensary', 'Central Store', 'Finance', 'Administration', ...db.departments.map((department) => department.name)]);

      if (!fullName) { notify('Full Name is required', 'error'); return; }
      if (fullName.split(/\s+/).length < 2) { notify('Name too short. Enter full name', 'error'); return; }
      if (!isValidFullName(fullName)) { notify('Full Name contains invalid characters. Use letters, spaces, hyphens, apostrophes or initials.', 'error'); return; }
      if (!email) { notify('Work Email is required', 'error'); return; }
      if (!emailPattern.test(email)) { notify('Invalid email format', 'error'); return; }
      if (users.some((user) => String(user.email || '').trim().toLowerCase() === email)) { notify('Email already in use. Please use a different email', 'error'); return; }
      if (!selectedRole || !roles.includes(selectedRole)) { notify('Please select a Role', 'error'); return; }
      if (!contactNo) { notify('Contact No is required', 'error'); return; }
      if (!isValidContactNumber(contactNo)) { notify('Contact No must contain exactly 10 digits. Do not include +91, spaces or symbols.', 'error'); return; }
      if (selectedRole !== 'Patient' && !String(form.department || '').trim()) { notify('Please select a Department', 'error'); return; }
      if (selectedRole !== 'Patient' && !validDepartments.has(String(form.department || '').trim())) { notify('Please select a valid Department', 'error'); return; }
      if (selectedRole === 'Patient' && !form.patientId) { notify('Please select a Patient ID', 'error'); return; }
      if (selectedRole === 'Patient' && !db.patients.some((patient) => String(patient.id) === String(form.patientId))) { notify('Please select a valid Patient ID', 'error'); return; }
      if (selectedRole === 'Patient' && form.staffId) { notify('Patient accounts cannot be linked to a staff profile.', 'error'); return; }
      if (selectedRole !== 'Patient' && form.patientId) { notify('Only Patient accounts can be linked to a Patient ID.', 'error'); return; }
      if (form.staffId && !db.staff.some((staff) => String(staff.id) === String(form.staffId))) { notify('Please select a valid staff profile.', 'error'); return; }
      if (selectedRole === 'Doctor' && !form.doctorId) { notify('Please select a Doctor profile', 'error'); return; }
      if (selectedRole === 'Doctor' && !db.doctors.some((doctor) => String(doctor.id) === String(form.doctorId))) { notify('Please select a valid Doctor profile.', 'error'); return; }
      if (selectedRole !== 'Doctor' && form.doctorId) { notify('Only Doctor accounts can be linked to a Doctor profile.', 'error'); return; }
      if (password && (password.length < 8 || password.length > 128 || !password.trim())) { notify('Password too weak. Minimum 8 characters required', 'error'); return; }
      try {
        const response = await fetch('/api/v1/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`, 'If-Match': `\"${versionRef.current}\"` },
          body: JSON.stringify({ name: fullName, email, password, role: selectedRole, department: selectedRole === 'Patient' ? '' : String(form.department || '').trim(), contactNo, staffId: selectedRole === 'Patient' ? null : (form.staffId || null), patientId: selectedRole === 'Patient' ? (form.patientId || null) : null, doctorId: selectedRole === 'Doctor' ? (form.doctorId || null) : null, status: form.status === 'on' ? 'Active' : 'Inactive' }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) { const detail = result.details?.[0]?.message; throw Object.assign(new Error(detail || result.error || 'Could not create login account.'), { status: response.status }); }
        versionRef.current = Number(response.headers.get('X-State-Version') || result.stateVersion || versionRef.current + 1);
        setUsers((rows) => [result.item, ...rows]);
        const linkedStaff = result.item?.staff;
        if (linkedStaff) mutate((data) => {
          const index = data.staff.findIndex((row) => String(row.id) === String(linkedStaff.id));
          if (index >= 0) data.staff[index] = linkedStaff;
          else data.staff.unshift(linkedStaff);
        });
        setModal(null);
        if (result.item?.temporaryPassword) setCredentialNotice({ email: result.item.email, password: result.item.temporaryPassword, active: result.item.status === 'Active', forcePasswordChange: result.item.forcePasswordChange });
        notify(`Secure login created for ${result.item?.email || form.email}.`);
      } catch (error) {
        if (error.status === 409) {
          try {
            const latest = await fetch('/api/state', { headers: { Authorization: `Bearer ${authToken}` } });
            if (latest.ok) {
              versionRef.current = Number(latest.headers.get('X-State-Version') || versionRef.current);
              skipNextSaveRef.current = true;
              setDb(normalizeState(await latest.json()));
            }
          } catch { /* Keep the creation error visible to the operator. */ }
        }
        notify(error.message || 'Could not create login account.', 'error');
      }
    } else if (modal.type === 'department') {
      mutate((data) => data.departments.push({ id: makeId('DEP-', data.departments), name: form.name, head: form.head, floor: form.floor }));
      setModal(null); notify('Department added.');
    } else if (modal.type === 'schedule') {
      if (role !== 'Admin') { notify('Only Admin can create or manage staff schedules.', 'error'); return; }
      const [profileType, profileId] = String(form.profileRef || '').split(':');
      const profile = profileType === 'doctor'
        ? db.doctors.find((row) => String(row.id) === profileId)
        : profileType === 'staff' ? db.staff.find((row) => String(row.id) === profileId) : null;
      const linkedAccount = profileType === 'doctor'
        ? users.find((user) => String(user.doctorId || '') === profileId && (user.status === 'Active' || String(user.id) === String(modal.item?.userId || '')))
        : users.find((user) => String(user.staffId || '') === profileId && (user.status === 'Active' || String(user.id) === String(modal.item?.userId || '')));
      if (!profile || !linkedAccount) { notify('Select a valid login account linked to the selected staff or doctor profile.', 'error'); return; }
      const scheduleRole = profileType === 'doctor' ? 'Doctor' : profile.role;
      const schedulePayload = {
        name: profile.name,
        role: scheduleRole,
        department: profile.department || '',
        day: String(form.day || '').trim(),
        time: String(form.time || '').trim(),
        location: String(form.location || '').trim(),
        status: String(form.status || 'Scheduled').trim(),
        userId: linkedAccount.id,
        staffId: profileType === 'staff' ? profile.id : '',
        doctorId: profileType === 'doctor' ? profile.id : '',
      };
      if (!schedulePayload.day || !schedulePayload.time) { notify('Weekday and shift hours are required.', 'error'); return; }
      if (modal.item) {
        try {
          const response = await fetch(`/api/v1/schedules/${encodeURIComponent(modal.item.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`, 'If-Match': `\"${versionRef.current}\"` },
            body: JSON.stringify(schedulePayload),
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.error || 'Could not update schedule.');
          versionRef.current = Number(response.headers.get('X-State-Version') || result.stateVersion || versionRef.current + 1);
          setDb((previous) => previous ? { ...previous, schedules: previous.schedules.map((row) => String(row.id) === String(modal.item.id) ? result.item : row) } : previous);
          setModal(null);
          notify(`Schedule updated for ${profile.name}.`);
        } catch (error) {
          notify(error.message || 'Could not update schedule.', 'error');
        }
      } else {
        mutate((data) => data.schedules.unshift({
          id: makeId('SCH-', data.schedules), ...schedulePayload,
        }));
        setModal(null); notify(`Schedule assigned to ${profile.name}.`);
      }
    } else if (modal.type === 'settings') {
      mutate((data) => { data.config.taxPercent = Number(form.taxPercent); data.config.discountPercent = Number(form.discountPercent); data.config.hospitalName = form.hospitalName; });
      setModal(null); notify('Billing configuration saved.');
    } else if (modal.type === 'centralStock') {
      receiveCentralStock(form);
    }
  };

  if (!authReady) return <div className="app-loading"><div className="brand-mark large"><Activity size={27} /></div><h2>Checking session</h2><p>Verifying your secure workspace…</p><div className="loading-track"><span /></div></div>;
  if (!authToken || !currentUser) return <LoginScreen onSignIn={signIn} busy={loginBusy} error={loginError} clearError={() => setLoginError('')} />;
  if (forcePassword || currentUser.forcePasswordChange) return <PasswordChangeScreen onSubmit={changeFirstPassword} onSignOut={signOut} error={loginError} clearError={() => setLoginError('')} />;
  if (!db) return <div className="app-loading"><div className="brand-mark large"><Activity size={27} /></div><h2>{storageMode === 'error' ? 'Could not load MediLab' : 'Loading MediLab'}</h2><p role="status">{loginError || 'Preparing your clinical workspace…'}</p>{storageMode !== 'error' && <div className="loading-track"><span /></div>}{storageMode === 'error' && <button className="button button-primary" onClick={() => { setLoginError(''); setDbLoadAttempt((attempt) => attempt + 1); }}>Retry connection</button>}<button className="button button-outline" onClick={signOut}>Sign out</button></div>;

  const openNewPatient = () => setModal({ type: 'patient' });
  const openClinical = (patient) => setModal({ type: 'clinical', item: patient });
  const openLabResult = (order) => setModal({ type: 'labResult', item: order });
  const openDispensaryInventory = () => { setDispensaryInitialTab('Inventory'); setPage('dispensary'); };
  const openStoreInventory = () => { setStoreInitialTab('Stock'); setPage('store'); };
  const matches = (...parts) => !q || parts.some((part) => String(part ?? '').toLowerCase().includes(q));
  const openSearchResult = (result) => {
    if (!result) return;
    setActivePage(result.page);
    setSearchOpen(false);
    // Keep the search phrase so the destination worklist is filtered to the selected record.
    setSearch(search);
    setActiveSearchIndex(0);
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches) setSidebarOpen(false);
  };

  return <div className={`app-shell ${sidebarOpen ? 'sidebar-visible' : 'sidebar-hidden'}`}>
    <aside id="primary-navigation" className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`} aria-label="Primary navigation">
      <div className="brand"><div className="brand-mark"><Activity size={22} strokeWidth={2.6} /></div><div className="brand-copy"><strong>MediLab<span>+</span></strong><small>CLINICAL INFORMATION SYSTEM</small></div><button className="mobile-close icon-button" onClick={() => setSidebarOpen(false)} aria-label="Collapse navigation" title="Collapse navigation"><X size={18} /></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="main-nav">
        {permittedNav.map((item) => {
          const Icon = item.icon;
          const active = item.id === activePage;
          return <button key={item.id} className={`nav-link ${active ? 'active' : ''}`} onClick={() => setPage(item.id)}><Icon size={18} strokeWidth={active ? 2.3 : 1.8} /><span>{item.label}</span>{item.id === 'laboratory' && counts.pendingTests > 0 && <b className="nav-count">{counts.pendingTests}</b>}</button>;
        })}
      </nav>
      <div className="sidebar-spacer" />
      <div className="support-card"><div className="support-icon"><ShieldCheck size={18} /></div><strong>Secure workspace</strong><p>Demo data only. Clinical decisions require verified records.</p><button onClick={() => notify('Use the administration area to review demo settings.', 'info')}>Workspace guide <ArrowRight size={13} /></button></div>
      <div className="sidebar-profile"><Avatar name={currentUser.name} size="sm" /><div className="profile-copy"><strong>{currentUser.name}</strong><small>{rolePortalByRole[currentUser.role]?.label || currentUser.role} access</small></div><button className="mini-icon" title="Administration" onClick={() => role === 'Admin' ? setPage('administration') : notify('Administration is available to Admin accounts only.', 'info')}><MoreHorizontal size={18} /></button></div>
    </aside>
    {sidebarOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}

    <main className="main-area">
      <header className="topbar">
        <div className="topbar-left"><button className="mobile-menu icon-button" onClick={() => setSidebarOpen((open) => !open)} aria-label={sidebarOpen ? 'Collapse navigation' : 'Open navigation'} aria-expanded={sidebarOpen} aria-controls="primary-navigation" title={sidebarOpen ? 'Collapse navigation' : 'Open navigation'}><Menu size={20} /></button><div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{activeNav.label}</strong></div></div>
        <div className="topbar-actions"><div className={`search-wrap ${searchOpen && q ? 'search-open' : ''}`} ref={searchWrapRef}><Search size={17} /><input ref={searchInputRef} value={search} onChange={(e) => { setSearch(e.target.value); setSearchOpen(true); setActiveSearchIndex(0); }} onFocus={() => setSearchOpen(true)} onKeyDown={(event) => { if (event.key === 'Enter' && searchResults.length) { event.preventDefault(); openSearchResult(searchResults[Math.min(activeSearchIndex, searchResults.length - 1)]); } else if (event.key === 'ArrowDown' && searchResults.length) { event.preventDefault(); setActiveSearchIndex((index) => Math.min(index + 1, searchResults.length - 1)); } else if (event.key === 'ArrowUp' && searchResults.length) { event.preventDefault(); setActiveSearchIndex((index) => Math.max(0, index - 1)); } else if (event.key === 'Escape') setSearchOpen(false); }} placeholder={searchPlaceholder} aria-label="Search MLDIS records" aria-autocomplete="list" aria-expanded={searchOpen && Boolean(q)} aria-controls="global-search-results" /><kbd>Ctrl K</kbd>{search && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => { setSearch(''); setSearchOpen(false); searchInputRef.current?.focus(); }}><X size={14}/></button>}{searchOpen && q && <div className="global-search-results" id="global-search-results" role="listbox" aria-label="Search results">{searchResults.length ? searchResults.map((result, index) => <button type="button" role="option" aria-selected={index === activeSearchIndex} key={result.id} className={`global-search-result ${index === activeSearchIndex ? 'selected' : ''}`} onMouseEnter={() => setActiveSearchIndex(index)} onClick={() => openSearchResult(result)}><span className="global-search-result-icon"><Search size={14}/></span><span className="global-search-result-copy"><strong>{result.title}</strong><small>{result.subtitle}</small></span><span className="global-search-result-type">{result.type}</span></button>) : <div className="global-search-empty"><strong>No matching records</strong><span>Try a patient name, ID, test, medicine, invoice or receipt.</span></div>}</div>}</div><button className="notification-button" onClick={() => setPage('dashboard')} aria-label="Notifications"><Bell size={18} /><i /></button><button className="logout-button" onClick={signOut} title="Sign out"><LogOut size={15}/><span>Sign out</span></button><Avatar name={currentUser.name} size="sm" tone="teal" /></div>
      </header>

      <div className="page-content">
        <div className="page-heading"><div><div className="eyebrow">MEDILAB OPERATIONS <span>•</span> {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()}</div><h1>{pageMeta[activePage][0]}</h1><p>{pageMeta[activePage][1]}</p></div><div className="heading-actions">{activePage === 'patients' && role !== 'Billing Clerk' && <button className="button button-primary" onClick={openNewPatient}><Plus size={16} /> Register patient</button>}{activePage === 'schedules' && <button className="button button-primary" onClick={() => setModal({ type: 'schedule' })}><Plus size={16} /> Add schedule</button>}{activePage === 'administration' && <button className="button button-primary" onClick={() => setModal({ type: 'staff' })}><UserPlus size={16} /> Add staff</button>}{activePage === 'laboratory' && role === 'Lab Technician' && <span className="access-chip"><ShieldCheck size={14} /> Lab access</span>}{activePage === 'dashboard' && <span className="synced-chip"><span /> {storageMode === 'mysql' ? (savedAt ? `MySQL saved ${savedAt}` : 'MySQL connected') : storageMode === 'connecting' ? 'Connecting to database…' : 'Sync error · not saved'}</span>}</div></div>

        {activePage === 'dashboard' && <Dashboard db={db} counts={counts} role={role} currentUser={currentUser} doctorId={resolveCurrentDoctorId(db, currentUser, role)} setPage={setPage} openNewPatient={openNewPatient} openClinical={openClinical} openLabBooking={() => setModal({ type: 'labBooking' })} openLabResult={openLabResult} openMedicine={(item) => setModal({ type: 'medicine', item })} openNewMedicine={() => setModal({ type: 'medicine' })} openDispensaryInventory={openDispensaryInventory} openStoreInventory={openStoreInventory} printLabReport={printLabReport} notify={notify} />}
        {activePage === 'patients' && canAccessPatientRegistry(role) && <PatientsPage db={db} role={role} doctorId={resolveCurrentDoctorId(db, currentUser, role)} searchMatches={matches} openNewPatient={openNewPatient} openClinical={openClinical} dischargePatient={dischargePatient} patientFilter={patientFilter} setPatientFilter={setPatientFilter} setPage={setPage} notify={notify} generateSummary={generateMedicalSummary} />}
        {activePage === 'laboratory' && <LaboratoryPage db={db} role={role} searchMatches={matches} labFilter={labFilter} setLabFilter={setLabFilter} openLabResult={openLabResult} printLabReport={printLabReport} openBooking={() => setModal({ type: 'labBooking' })} mutate={mutate} notify={notify} addActivity={addActivity} />}
        {activePage === 'dispensary' && <DispensaryPage db={db} role={role} initialTab={dispensaryInitialTab} searchMatches={matches} issuePrescription={issuePrescription} openMedicine={(item) => setModal({ type: 'medicine', item })} openNewMedicine={() => setModal({ type: 'medicine' })} requestRefill={requestRefill} mutate={mutate} notify={notify} />}
        {activePage === 'store' && <StorePage db={db} initialTab={storeInitialTab} searchMatches={matches} fulfillRequisition={fulfillRequisition} mutate={mutate} notify={notify} openCentralStock={() => setModal({ type: 'centralStock' })} />}
        {activePage === 'billing' && canAccessBillingPage(role) && <BillingPage db={db} role={role} searchMatches={matches} billFilter={billFilter} setBillFilter={setBillFilter} onPay={(bill) => setModal({ type: 'payment', item: bill })} generateDuplicate={generateDuplicate} notify={notify} />}
        {activePage === 'schedules' && role === 'Admin' && <SchedulesPage db={db} searchMatches={matches} openNew={() => setModal({ type: 'schedule' })} openEdit={(item) => setModal({ type: 'schedule', item })} onDelete={deleteSchedule} />}
        {activePage === 'administration' && <AdministrationPage db={db} users={users} usersLoading={usersLoading} currentUser={currentUser} openStaff={() => setModal({ type: 'staff' })} openAccount={() => setModal({ type: 'account' })} openDepartment={() => setModal({ type: 'department' })} openSettings={() => setModal({ type: 'settings' })} updateAccountStatus={updateAccountStatus} resetAccountPassword={resetAccountPassword} deleteAccount={deleteAccount} />}

        <footer className="page-footer"><span>© {new Date().getFullYear()} MediLab Clinical Centre <span className="footer-dot">•</span> MLDIS v1.0</span><span><span className="footer-status" /> Local demo environment <span className="footer-dot">•</span> Not for live patient care</span></footer>
      </div>
    </main>

    {modal && <AppModal modal={modal} db={db} users={users} currentUser={currentUser} onClose={() => setModal(null)} onSubmit={handleFormSave} />}
    {credentialNotice && <CredentialModal notice={credentialNotice} onClose={() => setCredentialNotice(null)} />}
    {toast && <div className={`toast toast-${toast.kind}`}><span className="toast-icon">{toast.kind === 'error' ? <AlertCircle size={17} /> : toast.kind === 'warning' ? <AlertCircle size={17} /> : toast.kind === 'info' ? <Activity size={17} /> : <CheckCircle2 size={17} />}</span><span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={16} /></button></div>}
  </div>;
}

function resolveCurrentDoctorId(db, currentUser, role) {
  if (role !== 'Doctor') return null;
  if (currentUser?.role === 'Admin') return db.doctors[0]?.id || null; // Admin-only visual preview.
  if (currentUser?.doctorId && db.doctors.some((doctor) => String(doctor.id) === String(currentUser.doctorId))) return currentUser.doctorId;
  const normalizeName = (value = '') => String(value).toLowerCase().replace(/^dr\.?\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const linkedStaff = db.staff.find((staff) => String(staff.id) === String(currentUser?.staffId || ''));
  const names = [normalizeName(currentUser?.name), normalizeName(linkedStaff?.name)].filter(Boolean);
  return db.doctors.find((doctor) => names.includes(normalizeName(doctor.name)))?.id || null;
}

function Dashboard({ db, counts, role, currentUser, doctorId, setPage, openNewPatient, openClinical, openLabBooking, openLabResult, openMedicine, openNewMedicine, openDispensaryInventory, openStoreInventory, printLabReport, notify }) {
  const doctorScoped = (rows) => role === 'Doctor' ? rows.filter((row) => doctorId && row.doctorId === doctorId) : rows;
  const doctorPatients = role === 'Doctor' ? db.patients.filter((patient) => doctorId && patient.doctorId === doctorId) : db.patients;
  const primaryDoctorPatient = doctorPatients.find((patient) => patient.status !== 'Discharged') || doctorPatients[0] || null;
  const openDoctorCase = () => primaryDoctorPatient ? openClinical(primaryDoctorPatient) : setPage('laboratory');
  const doctorOrders = doctorScoped(db.labOrders);
  const doctorPrescriptions = doctorScoped(db.prescriptions);
  const pendingOrders = doctorOrders.filter((o) => ['Pending', 'In Progress'].includes(o.status));
  const criticalStock = db.inventory.filter((m) => m.stock <= m.minStock);
  // The API redacts registration dates for non-admin roles. The recent-patient
  // operational list is only used by Admin, so never sort redacted patient rows.
  const recentPatients = getRecentPatientsForDashboard(db.patients, role, 5);
  const barData = [38, 56, 43, 76, 63, 89, 68];
  const pendingRx = doctorPrescriptions.filter((r) => r.status === 'Pending');
  const openReqs = db.requisitions.filter((r) => r.status === 'Requested');
  const reported = doctorOrders.filter((o) => o.status === 'Reported');
  const verified = doctorOrders.filter((o) => o.status === 'Verified');
  const activeCases = db.patients.filter((p) => p.status !== 'Discharged');
  const unpaid = db.bills.filter((b) => b.payment !== 'Paid');
  const unpaidTotal = unpaid.reduce((sum, b) => sum + b.total, 0);
  let metrics = [];
  if (role === 'Admin') metrics = [
    ['Patients registered today', counts.patientsToday, `${db.patients.length} total records`, Users, "Today's visits", 'blue', 'patients'],
    ['Tests awaiting action', counts.pendingTests, `${counts.reportsReady} reports ready`, FlaskConical, 'Lab queue', 'amber', 'laboratory'],
    ['Low-stock medicines', counts.lowStock, 'Replenishment may be needed', Package, 'Stock watch', 'rose', 'dispensary'],
    ['Collected revenue', currency(counts.revenue || 0), `${counts.pendingBills} invoices outstanding`, Wallet, 'Paid invoices', 'green', 'billing', true],
  ];
  else if (role === 'Registration') metrics = [
    ['Registered today', counts.patientsToday, 'New visit records', UserPlus, 'Registration desk', 'blue', 'patients'],
    ['Awaiting triage', db.patients.filter(p => p.status === 'Registered').length, 'Not yet under care', Clock3, 'Needs attention', 'amber', 'patients'],
    ['Active encounters', activeCases.length, 'Registered or under care', Users, 'Patient flow', 'green', 'patients'],
    ['Departments', db.departments.length, 'Available for assignment', Hospital, 'Care routing', 'rose', 'laboratory'],
  ];
  else if (role === 'Doctor') metrics = [
    ['Assigned active cases', doctorPatients.filter(p => p.status !== 'Discharged').length, doctorId ? (db.doctors.find((d) => d.id === doctorId)?.name || 'Assigned cases') : 'No doctor profile linked', Stethoscope, 'Clinical inbox', 'blue', 'patients'],
    ['Reports to review', reported.length, 'Awaiting verification', FileCheck2, 'Result inbox', 'amber', 'laboratory'],
    ['Tests in progress', pendingOrders.length, 'Diagnostic requests', FlaskConical, 'Investigations', 'rose', 'laboratory'],
    ['Prescriptions pending', pendingRx.length, 'Awaiting dispensary issue', Pill, 'Medication orders', 'green', 'patients'],
  ];
  else if (role === 'Lab Technician') metrics = [
    ['Pending collection', db.labOrders.filter(o => o.status === 'Pending').length, 'Not started yet', ClipboardCheck, 'Collection queue', 'amber', 'laboratory'],
    ['Processing', db.labOrders.filter(o => o.status === 'In Progress').length, 'Work in progress', Activity, 'Bench workflow', 'blue', 'laboratory'],
    ['Reports to verify', reported.length, 'Ready for verification', FileCheck2, 'Quality review', 'rose', 'laboratory'],
    ['Verified reports', verified.length, 'Delivered to doctors', BadgeCheck, 'Completed', 'green', 'laboratory'],
  ];
  else if (role === 'Dispensary Staff') metrics = [
    ['Pending prescriptions', pendingRx.length, 'Awaiting issue', ClipboardCheck, 'Prescription queue', 'blue', 'dispensary'],
    ['Low-stock items', criticalStock.length, 'At / below minimum', AlertCircle, 'Stock watch', 'rose', 'dispensary'],
    ['Medicine SKUs', db.inventory.length, 'Dispensary catalogue', Pill, 'Stock catalogue', 'green', 'dispensary'],
    ['Open refill requests', openReqs.length, 'Sent to central store', Truck, 'Replenishment', 'amber', 'store'],
  ];
  else if (role === 'Store Manager') metrics = [
    ['Open requisitions', openReqs.length, 'Awaiting issue from store', Truck, 'Refill worklist', 'amber', 'store'],
    ['Central stock SKUs', db.storeInventory.length, 'Central catalogue', Package, 'Inventory', 'blue', 'store'],
    ['Central stock units', db.storeInventory.reduce((sum, m) => sum + m.stock, 0).toLocaleString('en-IN'), 'Across central SKUs', PackagePlus, 'Stock on hand', 'green', 'store'],
    ['Dispensary low stock', criticalStock.length, 'Replenishment signals', AlertCircle, 'Supply needs', 'rose', 'dispensary'],
  ];
  else if (role === 'Billing Clerk') metrics = [
    ['Outstanding invoices', unpaid.length, 'Awaiting payment', CreditCard, 'Receivables', 'amber', 'billing'],
    ['Outstanding amount', currency(unpaidTotal), 'Open invoice balance', Wallet, 'Payments due', 'rose', 'billing', true],
    ['Collected revenue', currency(counts.revenue || 0), 'Paid invoices', CheckCircle2, 'Payments received', 'green', 'billing', true],
    ['Invoices generated', db.bills.length, 'Includes duplicate copies', FileBarChart2, 'Billing ledger', 'blue', 'billing'],
  ];
  if (role === 'Patient') metrics = [
    ['My investigations', db.labOrders.length, 'Your lab and radiology bookings', FlaskConical, 'My reports', 'blue', 'laboratory'],
    ['Reports ready', db.labOrders.filter((o) => ['Reported', 'Verified'].includes(o.status)).length, 'Available results', FileCheck2, 'Reports', 'green', 'laboratory'],
    ['My invoices', db.bills.length, 'Bills linked to your patient ID', FileBarChart2, 'Billing', 'purple', 'billing'],
    ['Outstanding balance', currency(db.bills.filter((b) => b.payment !== 'Paid').reduce((sum, b) => sum + Number(b.total || 0) - Number(b.amountPaid || 0), 0)), 'Due for payment', Wallet, 'Payments', 'amber', 'billing', true],
  ];
  const action = role === 'Patient' ? { label: 'View my reports', icon: FlaskConical, click: () => setPage('laboratory') }
    : role === 'Admin' || role === 'Registration' ? { label: 'New registration', icon: UserPlus, click: openNewPatient }
    : role === 'Doctor' ? { label: 'Open clinical inbox', icon: Stethoscope, click: openDoctorCase }
    : role === 'Lab Technician' ? { label: 'Open lab worklist', icon: FlaskConical, click: () => setPage('laboratory') }
    : role === 'Dispensary Staff' ? { label: 'Issue prescription', icon: Pill, click: () => setPage('dispensary') }
    : role === 'Store Manager' ? { label: 'Review requisitions', icon: Truck, click: () => setPage('store') }
    : { label: 'Review invoices', icon: CreditCard, click: () => setPage('billing') };
  const ActionIcon = action.icon;
  return <>
    <div className="welcome-strip"><div className="welcome-copy"><span className="welcome-kicker"><Zap size={13} /> {currentUser?.name || role} · {rolePortalByRole[role]?.label.toUpperCase() || role.toUpperCase()} WORKSPACE</span><h2>Good evening, {String(currentUser?.name || role).trim().split(/\s+/)[0]} <span>✦</span></h2><p>{role === 'Admin' ? 'Here’s what is happening across your clinical workspace today.' : `Your ${rolePortalByRole[role]?.label.toLowerCase() || role.toLowerCase()} dashboard and assigned work for today.`}</p></div><div className="welcome-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-cross"><Plus size={29} /></div><div className="art-pill"><HeartPulse size={22} /></div><span className="art-spark spark-a">✦</span><span className="art-spark spark-b">✧</span></div><button className="welcome-cta" onClick={action.click}><ActionIcon size={16} /> {action.label} <ArrowRight size={15} /></button></div>
    <div className="stat-grid">{metrics.map(([label, value, note, icon, trend, tone, page, compact]) => <StatCard key={label} label={label} value={value} note={note} icon={icon} trend={trend} tone={tone} onClick={() => role === 'Doctor' && page === 'patients' ? openDoctorCase() : setPage(page)} compact={compact} />)}</div>
    <StructuredWorkflowDashboard db={db} role={role} currentUser={currentUser} doctorId={doctorId} setPage={setPage} openNewPatient={openNewPatient} openClinical={openClinical} openLabBooking={openLabBooking} openLabResult={openLabResult} openMedicine={openMedicine} openNewMedicine={openNewMedicine} openDispensaryInventory={openDispensaryInventory} openStoreInventory={openStoreInventory} printLabReport={printLabReport} notify={notify} />
    <PersonalSchedulePanel db={db} role={role} currentUser={currentUser} />

    {role === 'Admin' && <>
    <div className="dashboard-grid dashboard-grid-main">
      <section className="panel operations-panel"><div className="panel-heading"><div><h3>Clinical operations</h3><p>Patient flow and diagnostic turnaround</p></div><button className="text-button" onClick={() => setPage('patients')}>View registry <ArrowRight size={14} /></button></div><div className="operations-summary"><div className="operations-donut"><div className="donut-inner"><strong>{db.patients.filter((p) => p.status !== 'Discharged').length}</strong><span>Active cases</span></div></div><div className="operations-legend"><div><span className="legend-dot dot-blue"/><div><strong>{db.patients.filter((p) => p.status === 'Registered').length}</strong><small>New registrations</small></div></div><div><span className="legend-dot dot-teal"/><div><strong>{db.patients.filter((p) => p.status === 'Under Care').length}</strong><small>Under care</small></div></div><div><span className="legend-dot dot-gray"/><div><strong>{db.patients.filter((p) => p.status === 'Discharged').length}</strong><small>Discharged</small></div></div></div><div className="weekly-chart"><div className="chart-top"><span>Weekly patient volume</span><strong>Last 7 days <ChevronDown size={13} /></strong></div><div className="chart-bars">{barData.map((h, i) => <div className="chart-bar-col" key={i}><div className={`chart-bar ${i === 5 ? 'highlight' : ''}`} style={{ height: `${h}%` }} /><small>{['M','T','W','T','F','S','S'][i]}</small></div>)}</div></div></div><div className="panel-bottom-note"><span className="note-icon"><Activity size={15}/></span><span><strong>Operational health looks steady</strong><small>Follow pending diagnostic requests to keep patient flow moving.</small></span><button onClick={() => setPage('laboratory')}><ArrowUpRight size={17}/></button></div></section>
      <section className="panel lab-queue-panel"><div className="panel-heading"><div><h3>Laboratory queue</h3><p>Investigations requiring attention</p></div><button className="round-arrow" onClick={() => setPage('laboratory')} aria-label="Open laboratory"><ArrowUpRight size={17}/></button></div><div className="queue-list">{pendingOrders.slice(0, 4).map((order) => { const patient = db.patients.find((p) => p.id === order.patientId); const test = db.tests.find((t) => t.id === order.testId); return <div className="queue-item" key={order.id}><div className="queue-icon"><FlaskConical size={17}/></div><div className="queue-copy"><strong>{test?.name || 'Investigation'}</strong><small>{patient?.name || order.patientId} <span>·</span> {order.id}</small></div><StatusBadge>{order.status}</StatusBadge></div>; })}{pendingOrders.length === 0 && <EmptyState title="Queue is clear" detail="No investigations are waiting for action." />}</div><button className="panel-wide-link" onClick={() => setPage('laboratory')}>Open lab workflow <ArrowRight size={15}/></button></section>
    </div>

    <div className="dashboard-grid dashboard-grid-secondary"><section className="panel patients-panel"><div className="panel-heading"><div><h3>Recent patients</h3><p>Latest registrations and patient status</p></div><button className="text-button" onClick={() => setPage('patients')}>View all <ArrowRight size={14} /></button></div><div className="table-wrap"><table><thead><tr><th>Patient</th><th>Patient ID</th><th>Department</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>{recentPatients.map((p) => <tr key={p.id}><td><div className="person-cell"><Avatar name={p.name} size="sm"/><span><strong>{p.name}</strong><small>{p.age} yrs · {p.sex}</small></span></div></td><td><span className="mono-id">{p.id}</span></td><td>{p.department}</td><td><StatusBadge>{p.status}</StatusBadge></td><td><button className="row-action" aria-label={`Open ${p.name}`} onClick={() => openClinical(p)}><ChevronRight size={16}/></button></td></tr>)}</tbody></table></div></section>
      <section className="panel stock-panel"><div className="panel-heading"><div><h3>Inventory watch</h3><p>Items at or below minimum stock</p></div><button className="round-arrow" onClick={() => setPage('dispensary')} aria-label="Open dispensary"><ArrowUpRight size={17}/></button></div><div className="stock-watch-list">{criticalStock.slice(0, 4).map((m) => <div className="stock-watch-item" key={m.id}><div className="stock-pill-icon"><Pill size={16}/></div><div className="stock-watch-copy"><strong>{m.name}</strong><small>{m.stock} {m.unit} remaining</small></div><div className="stock-level"><div className="stock-level-track"><span style={{ width: `${Math.min(100, m.stock / Math.max(m.minStock, 1) * 100)}%` }} /></div><small>Min {m.minStock}</small></div></div>)}{criticalStock.length === 0 && <EmptyState title="Stock levels healthy" detail="No items are below their reorder threshold." />}</div><button className="panel-wide-link" onClick={() => setPage('store')}>Review stock requests <ArrowRight size={15}/></button></section></div>

    <div className="bottom-quick-actions"><div className="quick-intro"><div className="quick-spark"><Zap size={17}/></div><div><strong>Quick actions</strong><small>Common tasks for your shift</small></div></div><button onClick={openNewPatient}><span className="quick-icon blue"><UserPlus size={17}/></span><span><strong>Register patient</strong><small>Start a new visit</small></span><ArrowRight size={15}/></button><button onClick={() => setPage('laboratory')}><span className="quick-icon purple"><FileCheck2 size={17}/></span><span><strong>Review reports</strong><small>Verify test results</small></span><ArrowRight size={15}/></button><button onClick={() => setPage('dispensary')}><span className="quick-icon orange"><Pill size={17}/></span><span><strong>Issue medicine</strong><small>Fulfil prescriptions</small></span><ArrowRight size={15}/></button><button onClick={() => setPage('billing')}><span className="quick-icon green"><CreditCard size={17}/></span><span><strong>Manage billing</strong><small>Invoices & payments</small></span><ArrowRight size={15}/></button></div>
    </>}
  </>;
}

function StructuredWorkflowDashboard({ db, role, currentUser, doctorId, setPage, openNewPatient, openClinical, openLabBooking, openLabResult, openMedicine, openNewMedicine, openDispensaryInventory, openStoreInventory, printLabReport, notify }) {
  const patientId = String(currentUser?.patientId || '');
  const ownPatients = role === 'Patient'
    ? db.patients.filter((patient) => String(patient.id) === patientId)
    : role === 'Doctor'
      ? db.patients.filter((patient) => doctorId && String(patient.doctorId) === String(doctorId))
      : db.patients;
  const ownOrders = role === 'Patient'
    ? db.labOrders.filter((order) => String(order.patientId) === patientId)
    : role === 'Doctor'
      ? db.labOrders.filter((order) => doctorId && String(order.doctorId) === String(doctorId))
      : role === 'Lab Technician'
        ? db.labOrders.filter((order) => !order.technicianId || String(order.technicianId) === String(currentUser?.staffId || ''))
        : db.labOrders;
  const ownBills = role === 'Patient' ? db.bills.filter((bill) => String(bill.patientId) === patientId) : db.bills;
  const ownReceipts = role === 'Patient' ? db.paymentReceipts.filter((receipt) => String(receipt.patientId) === patientId) : db.paymentReceipts;
  const ownPrescriptions = role === 'Doctor'
    ? db.prescriptions.filter((prescription) => doctorId && String(prescription.doctorId) === String(doctorId))
    : db.prescriptions;
  const activePatients = ownPatients.filter((patient) => patient.status !== 'Discharged');
  const pendingBookings = ownOrders.filter((order) => ['Pending', 'In Progress'].includes(order.status));
  const reportableOrders = ownOrders.filter((order) => ['Reported', 'Verified'].includes(order.status));
  const pendingResults = ownOrders.filter((order) => ['Pending', 'In Progress'].includes(order.status));
  const pendingPrescriptions = ownPrescriptions.filter((prescription) => prescription.status === 'Pending');
  const lowStock = db.inventory.filter((medicine) => Number(medicine.stock) <= Number(medicine.minStock));
  const openRequisitions = db.requisitions.filter((request) => request.status === 'Requested');
  const pendingBills = ownBills.filter((bill) => bill.payment !== 'Paid');
  const dueAmount = pendingBills.reduce((sum, bill) => sum + Math.max(0, Number(bill.total || 0) - Number(bill.amountPaid || 0)), 0);
  const reportToPrint = [...reportableOrders].sort((a, b) => String(b.generatedDate || b.ordered || '').localeCompare(String(a.generatedDate || a.ordered || '')))[0];
  const resultToCapture = pendingResults[0];
  const primaryPatient = activePatients[0] || ownPatients[0];
  const generatedCount = ownOrders.filter((order) => Boolean(order.reportId)).length;
  const bookingCount = ownOrders.length;
  const stockTarget = lowStock[0] || db.inventory[0] || null;

  const card = (title, description, icon, tone, count, countLabel, steps, primaryLabel, primaryAction, secondaryLabel, secondaryAction) => ({
    title, description, icon, tone, count, countLabel, steps, primaryLabel, primaryAction, secondaryLabel, secondaryAction,
  });
  const cardsByRole = {
    Admin: [
      card('User Management', 'Control login credentials, staff profiles and access status.', UserCog, 'blue', db.staff.length, 'staff profiles', [
        ['Verify Login', 'Check credentials and assigned role.', 'Server verified'],
        ['Register User', 'Create a staff login and link its profile.', 'Admin action'],
        ['Update / Reset Profile', 'Manage account details and password reset.', 'Admin action'],
        ['Access Status', 'Activate or deactivate account access.', 'Live status'],
      ], 'Manage users', () => setPage('administration')),
      card('Patient Management', 'Register, verify, search and maintain patient records.', Users, 'teal', db.patients.length, 'patient records', [
        ['Register New Patient', 'Capture patient details and care assignment.', 'Registration'],
        ['Create Patient ID', 'Generate a unique ID when registration is saved.', 'Automatic'],
        ['Patient Search & Verification', 'Find a patient record and validate the ID.', 'Search'],
        ['Update Patient Profile', 'Review and update the patient case record.', 'Record update'],
      ], 'Register patient', openNewPatient, 'Open patient registry', () => setPage('patients')),
      card('Lab Booking', 'Validate the patient and schedule diagnostic investigations.', FlaskConical, 'purple', bookingCount, 'bookings', [
        ['Verify Patient', 'Select a valid Patient ID before booking.', 'Validation'],
        ['Select / Schedule Test', 'Choose test code, test name and booking date.', 'Booking'],
        ['View Appointment', 'Review the scheduled investigation.', 'Appointment'],
        ['Scheduled Booking Info', 'Track pending and active bookings.', `${pendingBookings.length} pending`],
      ], 'Book lab / radiology test', openLabBooking, 'View appointments', () => setPage('laboratory')),
      card('Report Generation', 'Capture measured values and prepare diagnostic reports.', FileBarChart2, 'violet', generatedCount, 'reports generated', [
        ['Capture Results', 'Enter test result values for a booked investigation.', `${pendingResults.length} to process`],
        ['Test Results & Parameters', 'Record parameter values and reference ranges.', 'Data entry'],
        ['Format Diagnostic Report', 'Save the report with a generated Report ID.', 'Report format'],
        ['Store & Print Report', 'Keep the report in the patient record and print a copy.', `${reportableOrders.length} available`],
      ], 'Open report workflow', () => setPage('laboratory'), 'Print latest report', () => reportToPrint ? printLabReport(reportToPrint) : notify('No saved diagnostic report is available to print.', 'info')),
      card('Order Medicine', 'Check availability, update dispensary stock and manage orders.', Pill, 'orange', pendingPrescriptions.length, 'orders awaiting issue', [
        ['Check Drug Availability', 'Compare prescribed quantity with available stock.', `${lowStock.length} low-stock items`],
        ['Update Inventory Stock', 'Maintain medicine quantity, batch and reorder level.', 'Inventory'],
        ['Cancel Order', 'Cancel an unissued pending medicine order.', 'Pending only'],
      ], 'Open medicine orders', () => setPage('dispensary'), 'Update inventory stock', () => stockTarget ? openMedicine(stockTarget) : openNewMedicine()),
      card('Billing & Payment', 'Generate invoices, verify due amounts and record receipts.', CreditCard, 'green', pendingBills.length, 'bills awaiting payment', [
        ['Generate Bill', 'A discharge creates the linked invoice.', 'On discharge'],
        ['Fetch & Verify Bill', 'Check Bill ID, patient and amount due.', 'Bill lookup'],
        ['Authenticate Payment', 'Record payment mode and demo authorization status.', 'Demo payment'],
        ['Generate Receipt', 'Create a payment receipt after successful settlement.', `${ownReceipts.length} receipts`],
      ], 'Open billing & payment', () => setPage('billing')),
    ],
    Registration: [
      card('Patient Management', 'Registration details, unique Patient ID and profile verification.', UserPlus, 'teal', db.patients.filter((patient) => patient.registered === todayISO()).length, 'registered today', [
        ['Register New Patient', 'Enter name, age, gender, contact and address.', 'New record'],
        ['Create Patient ID', 'The application generates the ID when saved.', 'Automatic'],
        ['Patient Search & Verification', 'Find an existing record by name or Patient ID.', 'Search'],
        ['Update Patient Profile', 'Open and review registration details.', 'Profile'],
      ], 'Register new patient', openNewPatient, 'Search patients', () => setPage('patients')),
      card('Lab Booking', 'Validate a patient and schedule lab or radiology tests.', CalendarDays, 'purple', bookingCount, 'scheduled bookings', [
        ['Verify Patient', 'Confirm the Patient ID against registration records.', 'Required'],
        ['Select / Schedule Test', 'Choose the test code and a booking date.', 'Booking'],
        ['View Appointment', 'Open the current appointment list.', 'Calendar'],
        ['Scheduled Booking Info', 'Follow booking status and referring doctor.', `${pendingBookings.length} active`],
      ], 'Schedule a test', openLabBooking, 'View appointments', () => setPage('laboratory')),
    ],
    Doctor: [
      card('Clinical Case Management', 'Review assigned cases and update clinical case details without opening the Patient Registry.', Stethoscope, 'teal', activePatients.length, 'assigned active cases', [
        ['Patient Search & Verification', 'Open records linked to your doctor profile.', 'Assigned only'],
        ['Read Patient Record', 'Review demographics and prior investigations.', 'Clinical review'],
        ['Update Patient Profile', 'Save the clinical case summary.', 'Case summary'],
      ], 'Open assigned patient', () => primaryPatient ? openClinical(primaryPatient) : setPage('laboratory'), 'View assigned investigations', () => setPage('laboratory')),
      card('Lab Booking', 'Create investigation requests from an assigned clinical case.', FlaskConical, 'purple', pendingBookings.length, 'open test requests', [
        ['Verify Patient', 'Open the assigned case before requesting a test.', 'Assigned only'],
        ['Select / Schedule Test', 'Add a diagnostic investigation from the case.', 'Test request'],
        ['View Appointment', 'Review the investigation status and appointment.', 'Status'],
      ], 'Open a clinical case', () => primaryPatient ? openClinical(primaryPatient) : setPage('laboratory'), 'View test requests', () => setPage('laboratory')),
      card('Report Generation', 'Review diagnostic reports linked to your patients.', FileCheck2, 'violet', reportableOrders.length, 'reports available', [
        ['Read Test Results', 'Review recorded parameter values and reference range.', 'Clinical review'],
        ['View Diagnostic Report', 'Open the investigation report from the lab worklist.', 'Report'],
        ['Print Report Copy', 'Print an available diagnostic report.', 'Print'],
      ], 'Review reports', () => setPage('laboratory'), 'Print latest report', () => reportToPrint ? printLabReport(reportToPrint) : notify('No saved report is available to print.', 'info')),
    ],
    'Lab Technician': [
      card('Lab Booking', 'Review the bookings and appointments sent to the laboratory.', CalendarDays, 'purple', bookingCount, 'visible bookings', [
        ['View Appointment', 'Open the scheduled investigation worklist.', 'Worklist'],
        ['Verify Patient ID', 'Confirm the patient attached to the booking.', 'Patient check'],
        ['Review Test Details & ID', 'Confirm the requested investigation code.', 'Test check'],
      ], 'Open lab bookings', () => setPage('laboratory')),
      card('Report Generation', 'Capture results, format the diagnostic report and print it.', FileBarChart2, 'violet', generatedCount, 'reports generated', [
        ['Capture Results', 'Enter measured parameter values for the test.', `${pendingResults.length} to capture`],
        ['Enter Reference Range', 'Record the test reference range and technician ID.', 'Required fields'],
        ['Format Diagnostic Report', 'Save a Report ID and generated date.', 'Save report'],
        ['Store & Print Report', 'Persist the report and open a printable copy.', `${reportableOrders.length} available`],
      ], 'Capture test results', () => resultToCapture ? openLabResult(resultToCapture) : setPage('laboratory'), 'Print latest report', () => reportToPrint ? printLabReport(reportToPrint) : notify('No saved diagnostic report is available to print.', 'info')),
    ],
    'Dispensary Staff': [
      card('Order Medicine', 'Check drug availability, update inventory and manage order status.', Pill, 'orange', pendingPrescriptions.length, 'pending prescriptions', [
        ['Check Drug Availability', 'Compare each order quantity with dispensary stock.', `${lowStock.length} low-stock items`],
        ['Update Inventory Stock', 'Edit stock, batch, expiry and reorder details.', 'Inventory'],
        ['Cancel Order', 'Cancel a pending order before it is issued.', 'Pending only'],
      ], 'Open medicine orders', () => setPage('dispensary'), 'Update inventory stock', openDispensaryInventory),
    ],
    'Store Manager': [
      card('Order Medicine', 'Monitor drug availability and refill requests from dispensary.', Package, 'green', openRequisitions.length, 'open stock requests', [
        ['Check Drug Availability', 'Compare requested quantity with central stock.', 'Availability'],
        ['Update Inventory Stock', 'Receive and maintain central store quantities.', 'Stock update'],
        ['Issue Refill', 'Fulfil requests and transfer stock to dispensary.', 'Stock transfer'],
      ], 'Review order requests', () => setPage('store'), 'View central inventory', openStoreInventory),
    ],
    'Billing Clerk': [
      card('Billing & Payment', 'Generate, verify and settle patient invoices.', CreditCard, 'green', pendingBills.length, 'outstanding bills', [
        ['Generate Bill', 'Discharge workflow creates an invoice automatically.', 'On discharge'],
        ['Fetch & Verify Bill', 'Confirm Bill ID, Patient ID and due amount.', 'Bill lookup'],
        ['Authenticate Payment', 'Record payment mode and simulated authorization.', 'Payment'],
        ['Generate Receipt', 'Issue a receipt record after successful payment.', `${ownReceipts.length} receipts`],
      ], 'Open billing & payment', () => setPage('billing')),
    ],
    Patient: [
      card('Lab Booking', 'View the scheduled bookings linked to your Patient ID.', CalendarDays, 'purple', bookingCount, 'my bookings', [
        ['View Scheduled Booking Info', 'Check test name, booking date and current status.', 'Personal record'],
        ['View Appointment', 'Open your investigation list.', 'View only'],
      ], 'View my bookings', () => setPage('laboratory')),
      card('Report Generation', 'Read and print diagnostic reports released to your account.', FileCheck2, 'violet', reportableOrders.length, 'reports available', [
        ['View Diagnostic Report', 'Open your saved lab result and report status.', 'Personal record'],
        ['Store & Print Report', 'Print a report available for your Patient ID.', 'Print'],
      ], 'View my reports', () => setPage('laboratory'), 'Print latest report', () => reportToPrint ? printLabReport(reportToPrint) : notify('No released diagnostic report is available to print.', 'info')),
      card('Billing & Payment', 'Fetch your invoice, review the due amount and view receipts.', Wallet, 'green', pendingBills.length, 'bills due', [
        ['Fetch & Verify Bill', 'Check your Bill ID and outstanding amount.', 'Personal record'],
        ['Process Payment', 'Record a simulated payment using the available methods.', 'Demo payment'],
        ['Generate Receipt', 'View the receipt after payment is recorded.', `${ownReceipts.length} receipts`],
      ], 'Open my billing', () => setPage('billing')),
    ],
  };
  const cards = cardsByRole[role] || [];
  const roleLabel = rolePortalByRole[role]?.label || role;
  if (!cards.length) return null;
  return <section className="structured-workflows" aria-label={`${roleLabel} structured workflows`}>
    <div className="structured-workflows-heading">
      <div><span className="eyebrow">FUNCTIONAL MAP · STRUCTURED CHART</span><h3>{role === 'Admin' ? 'System workflow overview' : `${roleLabel} workflow`}</h3><p>Dashboard actions follow the processes and sub-processes in your MediLab & Drug Store System structured chart.</p></div>
      <span className="workflow-role-chip"><ShieldCheck size={14}/>{roleLabel}</span>
    </div>
    <div className="structured-workflow-grid">
      {cards.map((workflow) => {
        const Icon = workflow.icon;
        return <article className={`structured-workflow-card workflow-${workflow.tone}`} key={workflow.title}>
          <div className="structured-workflow-card-top"><span className="structured-workflow-icon"><Icon size={19}/></span><div className="structured-workflow-title"><h4>{workflow.title}</h4><p>{workflow.description}</p></div><div className="structured-workflow-count"><strong>{workflow.count}</strong><small>{workflow.countLabel}</small></div></div>
          <ol className="structured-workflow-steps">{workflow.steps.map(([label, detail, state], index) => <li key={label}><span className="structured-step-number">{String(index + 1).padStart(2, '0')}</span><span className="structured-step-copy"><strong>{label}</strong><small>{detail}</small></span><span className="structured-step-state">{state}</span></li>)}</ol>
          <div className="structured-workflow-actions"><button className="button button-primary" onClick={workflow.primaryAction}><ArrowRight size={14}/>{workflow.primaryLabel}</button>{workflow.secondaryLabel && <button className="button button-outline" onClick={workflow.secondaryAction}>{workflow.secondaryLabel}</button>}</div>
        </article>;
      })}
    </div>
    {role === 'Patient' && !patientId && <div className="info-note warning-note"><span><AlertCircle size={16}/></span><p><strong>Patient account not linked</strong> Ask the registration team to link this login to your Patient ID before using bookings, reports or billing.</p></div>}
  </section>;
}

function StatCard({ label, value, note, icon: Icon, trend, tone, onClick, compact }) {
  return <button className={`stat-card tone-${tone}`} onClick={onClick}><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={19}/></span></div><div className={`stat-value ${compact ? 'stat-value-compact' : ''}`}>{value}</div><div className="stat-bottom"><span>{note}</span><span className="stat-trend"><ArrowUpRight size={13}/></span></div><div className="stat-footline"><span>{trend}</span><span className="footline-dash" /></div></button>;
}

function PatientsPage({ db, role, doctorId, searchMatches, openNewPatient, openClinical, dischargePatient, patientFilter, setPatientFilter, setPage, notify, generateSummary }) {
  const patients = db.patients.filter((p) => (role !== 'Doctor' || Boolean(doctorId && p.doctorId === doctorId)) && (patientFilter === 'All' || p.status === patientFilter) && searchMatches(p.name, p.id, p.phone, p.department, p.status, p.visitType));
  return <>
    <div className="filter-toolbar"><div className="filter-tabs">{['All', 'Registered', 'Under Care', 'Discharged'].map((s) => <button key={s} className={patientFilter === s ? 'selected' : ''} onClick={() => setPatientFilter(s)}>{s}<span>{s === 'All' ? db.patients.length : db.patients.filter((p) => p.status === s).length}</span></button>)}</div><div className="toolbar-right"><button className="button button-outline" onClick={() => notify('Registry export is available in the production implementation.', 'info')}><Download size={15}/> Export</button>{!['Billing Clerk', 'Patient'].includes(role) && <button className="button button-primary" onClick={openNewPatient}><Plus size={16}/> Register patient</button>}</div></div>
    <div className="panel full-panel"><div className="table-panel-heading"><div><h3>Patient records <span className="count-chip">{patients.length}</span></h3><p>Patient demographics and current encounter status</p></div><div className="table-heading-right"><span className="privacy-label"><ShieldCheck size={14}/> Confidential records</span><button className="icon-button subtle" aria-label="Filter"><ListFilter size={17}/></button></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Patient details</th><th>Patient ID</th><th>Department / Doctor</th><th>Visit type</th><th>Registered</th><th>Status</th><th>Actions</th></tr></thead><tbody>{patients.map((p) => { const doc = db.doctors.find((d) => d.id === p.doctorId); return <tr key={p.id}><td><div className="person-cell"><Avatar name={p.name} size="sm"/><span><strong>{p.name}</strong><small>{p.age} yrs · {p.sex} · {p.phone}</small></span></div></td><td><span className="mono-id">{p.id}</span></td><td><span className="cell-primary">{p.department}</span><small className="cell-secondary">{doc?.name || 'Unassigned'}</small></td><td><span className="visit-type">{p.visitType}</span></td><td>{humanDate(p.registered)}</td><td><StatusBadge>{p.status}</StatusBadge></td><td><div className="action-row">{role !== 'Patient' && <button className="button button-xs button-outline" onClick={() => openClinical(p)}>{role === 'Doctor' ? 'Open case' : 'Details'}</button>}<button className="button button-xs button-outline summary-action" title="Generate medical summary" onClick={() => generateSummary(p)}><FileBarChart2 size={12}/> {role === 'Patient' ? 'My report' : 'Summary'}</button>{!['Doctor', 'Billing Clerk', 'Patient'].includes(role) && p.status !== 'Discharged' && <button className="button button-xs button-soft" onClick={() => dischargePatient(p)}>Discharge</button>}{p.status === 'Discharged' && <button className="row-action" onClick={() => setPage('billing')} title="View billing"><ArrowUpRight size={15}/></button>}</div></td></tr>; })}{patients.length === 0 && <tr><td colSpan="7"><EmptyState title="No matching patients" detail="Try adjusting your search or status filter."/></td></tr>}</tbody></table></div><div className="table-footer"><span>Showing <strong>{patients.length}</strong> of <strong>{db.patients.length}</strong> patient records</span><div className="pagination"><button disabled><ChevronLeft size={15}/></button><button className="page-current">1</button><button disabled><ChevronRight size={15}/></button></div></div></div>
    <div className="info-note"><span><ShieldCheck size={16}/></span><p><strong>Privacy reminder</strong> Patient data here is seeded demo information. Avoid entering identifiable real patient information into this prototype.</p></div>
  </>;
}

function LaboratoryPage({ db, role, searchMatches, labFilter, setLabFilter, openLabResult, printLabReport, openBooking, mutate, notify, addActivity }) {
  const orders = db.labOrders.filter((o) => (labFilter === 'All' || o.status === labFilter) && (() => { const p = db.patients.find((x) => x.id === o.patientId); const t = db.tests.find((x) => x.id === o.testId); const d = db.doctors.find((x) => x.id === o.doctorId); return searchMatches(o.id, p?.name, p?.id, t?.name, t?.category, d?.name, o.status); })());
  const setOrderStatus = (order, status) => {
    mutate((data) => { const target = data.labOrders.find((x) => x.id === order.id); if (target) target.status = status; if (status === 'Verified') addActivity(data, 'Lab report verified', `${db.patients.find((p) => p.id === order.patientId)?.name || order.patientId} · ${db.tests.find((t) => t.id === order.testId)?.name || 'Test'}`, 'lab'); });
    notify(status === 'Verified' ? 'Verified report delivered to the doctor inbox.' : `Investigation marked ${status.toLowerCase()}.`);
  };
  return <>
    <div className="module-summary-grid"><MiniSummary label="Awaiting collection" value={db.labOrders.filter((o) => o.status === 'Pending').length} icon={Clock3} tone="amber"/><MiniSummary label="In progress" value={db.labOrders.filter((o) => o.status === 'In Progress').length} icon={Activity} tone="blue"/><MiniSummary label="Reported" value={db.labOrders.filter((o) => o.status === 'Reported').length} icon={FileCheck2} tone="purple"/><MiniSummary label="Verified today / total" value={db.labOrders.filter((o) => o.status === 'Verified').length} icon={BadgeCheck} tone="green"/></div>
    <div className="panel full-panel"><div className="table-panel-heading"><div><h3>Investigation worklist</h3><p>Accession, processing, result entry and verification</p></div><div className="table-heading-right"><span className="live-pulse"><i/> Workflow active</span>{['Admin', 'Registration', 'Lab Technician'].includes(role) && <button className="button button-primary" onClick={openBooking}><Plus size={15}/> Book test</button>}</div></div><div className="filter-toolbar compact-toolbar"><div className="filter-tabs">{['All', 'Pending', 'In Progress', 'Reported', 'Verified'].map((s) => <button key={s} className={labFilter === s ? 'selected' : ''} onClick={() => setLabFilter(s)}>{s}<span>{s === 'All' ? db.labOrders.length : db.labOrders.filter((o) => o.status === s).length}</span></button>)}</div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Accession / Patient</th><th>Investigation</th><th>Requested by</th><th>Date</th><th>Result / report</th><th>Status</th><th>Report copy</th><th>Workflow</th></tr></thead><tbody>{orders.map((o) => { const p = db.patients.find((x) => x.id === o.patientId); const t = db.tests.find((x) => x.id === o.testId); const d = db.doctors.find((x) => x.id === o.doctorId); return <tr key={o.id}><td><span className="cell-primary">{o.id}</span><small className="cell-secondary">{p?.name || o.patientId}</small></td><td><span className="cell-primary">{t?.name || 'Unknown test'}</span><small className="cell-secondary"><span className="category-pill">{t?.code || o.testId}</span> · {t?.category || 'Diagnostics'}{t?.turnaround ? ` · ${t.turnaround}` : ''}</small></td><td>{d?.name || '—'}</td><td>{humanDate(o.ordered)}</td><td>{o.result ? <button className="result-preview" onClick={() => role === 'Patient' ? notify(`Report ${o.reportId || o.id}: ${o.result}`, 'info') : openLabResult(o)}>{o.result.length > 42 ? `${o.result.slice(0, 42)}…` : o.result}<ArrowUpRight size={13}/></button> : <span className="muted-text">No result entered</span>}</td><td><StatusBadge>{o.status}</StatusBadge></td><td>{['Reported', 'Verified'].includes(o.status) && o.result ? <button className="button button-xs button-outline" onClick={() => printLabReport(o)}><Printer size={13}/> Print report</button> : <span className="muted-text">Not ready</span>}</td><td><div className="action-row">{role !== 'Patient' && o.status === 'Pending' && <button className="button button-xs button-outline" onClick={() => setOrderStatus(o, 'In Progress')}>Start</button>}{role !== 'Patient' && ['Pending', 'In Progress', 'Reported'].includes(o.status) && <button className="button button-xs button-primary" onClick={() => openLabResult(o)}>{o.status === 'Reported' ? 'Edit result' : 'Enter result'}</button>}{o.status === 'Reported' && role !== 'Doctor' && role !== 'Patient' && <button className="button button-xs button-soft" onClick={() => setOrderStatus(o, 'Verified')}><Check size={13}/> Verify</button>}{o.status === 'Verified' && <span className="verified-label"><CheckCircle2 size={14}/> Sent to doctor</span>}{role === 'Doctor' && o.status === 'Reported' && <button className="button button-xs button-soft" onClick={() => notify('Report is ready for clinical review.', 'info')}>Review</button>}</div></td></tr>; })}{orders.length === 0 && <tr><td colSpan="8"><EmptyState title="No investigations found" detail="Try another filter or search term."/></td></tr>}</tbody></table></div><div className="table-footer"><span>Showing <strong>{orders.length}</strong> investigation records</span><span className="table-footer-note"><span className="footer-status"/> Updated automatically when results are saved</span></div></div>
    <section className="panel reference-panel"><div className="panel-heading"><div><h3>Investigation catalogue</h3><p>Available diagnostic services and indicative turnaround times</p></div><span className="count-chip">{db.tests.filter((t) => searchMatches(t.name, t.code, t.id, t.category, t.turnaround)).length} services</span></div><div className="test-catalogue-grid">{db.tests.filter((t) => searchMatches(t.name, t.code, t.id, t.category, t.turnaround)).map((t) => <div className="test-catalogue-card" key={t.id}><div className="test-catalogue-icon"><FlaskConical size={16}/></div><div><strong>{t.name}</strong><small>{t.category} <span>·</span> {t.turnaround}</small></div><span>{currency(t.price)}</span></div>)}</div><p className="medical-disclaimer">Catalogue prices and demo results are illustrative only, and are not intended for medical diagnosis.</p></section>
  </>;
}

function DispensaryPage({ db, role, initialTab = 'Prescriptions', searchMatches, issuePrescription, openMedicine, openNewMedicine, requestRefill, mutate, notify }) {
  const [tab, setTab] = useState(initialTab);
  useEffect(() => setTab(initialTab), [initialTab]);
  const prescriptions = db.prescriptions.filter((r) => searchMatches(r.id, r.patientId, r.medicineName, db.patients.find((p) => p.id === r.patientId)?.name, r.status));
  const inventory = db.inventory.filter((m) => searchMatches(m.name, m.id, m.category, m.batch, m.location));
  const cancelPendingOrder = (prescription) => {
    if (prescription.status !== 'Pending') return;
    if (!window.confirm(`Cancel medicine order ${prescription.id} for ${prescription.medicineName}?`)) return;
    mutate((data) => {
      const target = data.prescriptions.find((row) => row.id === prescription.id);
      if (target?.status === 'Pending') target.status = 'Cancelled';
    });
    notify(`Medicine order ${prescription.id} cancelled.`);
  };
  return <>
    <div className="module-summary-grid"><MiniSummary label="Pending prescriptions" value={db.prescriptions.filter((r) => r.status === 'Pending').length} icon={ClipboardCheck} tone="blue"/><MiniSummary label="Issued today / total" value={db.prescriptions.filter((r) => r.status === 'Issued').length} icon={CheckCircle2} tone="green"/><MiniSummary label="Items below minimum" value={db.inventory.filter((m) => m.stock <= m.minStock).length} icon={AlertCircle} tone="rose"/><MiniSummary label="Open refill requests" value={db.requisitions.filter((r) => r.status === 'Requested').length} icon={Truck} tone="amber"/></div>
    <div className="panel full-panel"><div className="table-panel-heading"><div><h3>Dispensary management</h3><p>Stock availability and prescription-linked dispensing</p></div><div className="heading-actions"><button className="button button-outline" onClick={() => setTab(tab === 'Prescriptions' ? 'Inventory' : 'Prescriptions')}><ListFilter size={15}/>{tab === 'Prescriptions' ? 'View inventory' : 'View prescriptions'}</button>{role !== 'Doctor' && <button className="button button-primary" onClick={openNewMedicine}><Plus size={16}/> Add medicine</button>}</div></div><div className="subtabs"><button className={tab === 'Prescriptions' ? 'active' : ''} onClick={() => setTab('Prescriptions')}><ClipboardCheck size={15}/> Prescriptions <span>{db.prescriptions.filter((r) => r.status === 'Pending').length}</span></button><button className={tab === 'Inventory' ? 'active' : ''} onClick={() => setTab('Inventory')}><Package size={15}/> Medicine inventory <span>{db.inventory.length}</span></button></div>
      {tab === 'Prescriptions' ? <><div className="table-wrap"><table className="data-table"><thead><tr><th>Prescription / patient</th><th>Medicine</th><th>Directions</th><th>Quantity</th><th>Stock available</th><th>Status</th><th>Action</th></tr></thead><tbody>{prescriptions.map((r) => { const p = db.patients.find((x) => x.id === r.patientId); const med = db.inventory.find((m) => m.id === r.medicineId); return <tr key={r.id}><td><span className="cell-primary">{r.id}</span><small className="cell-secondary">{p?.name || r.patientId}</small></td><td><span className="cell-primary">{r.medicineName}</span><small className="cell-secondary">Medicine ID {r.medicineId} · Batch {r.batchNo || med?.batch || '—'} · {humanDate(r.created)} · {r.doctorId}</small></td><td className="directions-cell">{r.directions}</td><td><strong>{r.quantity}</strong></td><td><span className={med && med.stock >= r.quantity ? 'stock-enough' : 'stock-low'}>{med?.stock ?? 0} {med?.unit || ''}</span></td><td><StatusBadge>{r.status}</StatusBadge></td><td>{r.status === 'Pending' ? <div className="action-row"><button className="button button-xs button-primary" disabled={!med || med.stock < r.quantity} onClick={() => issuePrescription(r)}><ShoppingCart size={13}/> Issue medicine</button><button className="button button-xs button-outline" onClick={() => cancelPendingOrder(r)}>Cancel order</button></div> : r.status === 'Cancelled' ? <StatusBadge>Cancelled</StatusBadge> : <span className="verified-label"><CheckCircle2 size={14}/> Issued</span>}</td></tr>; })}{prescriptions.length === 0 && <tr><td colSpan="7"><EmptyState title="No prescriptions match" detail="Prescriptions added by the doctor appear here."/></td></tr>}</tbody></table></div><div className="table-footer"><span>Prescription issue decrements dispensary stock and may trigger an automatic store requisition.</span></div></> : <><div className="table-wrap"><table className="data-table"><thead><tr><th>Medicine / SKU</th><th>Category / batch</th><th>On hand</th><th>Reorder level</th><th>Unit price</th><th>Expiry</th><th>Stock status</th><th>Action</th></tr></thead><tbody>{inventory.map((m) => <tr key={m.id}><td><span className="cell-primary">{m.name}</span><small className="cell-secondary">{m.id} · {m.location}</small></td><td>{m.category}<small className="cell-secondary">Batch {m.batch}</small></td><td><strong>{m.stock}</strong> <span className="muted-text">{m.unit}</span></td><td>{m.minStock} {m.unit}</td><td>{currency(m.price)}</td><td>{humanDate(m.expiry)}</td><td><StatusBadge>{m.stock <= m.minStock ? 'Pending' : 'Active'}</StatusBadge></td><td><div className="action-row"><button className="button button-xs button-outline" onClick={() => openMedicine(m)}>Edit</button>{m.stock <= m.minStock && <button className="button button-xs button-soft" onClick={() => requestRefill(m.id, Math.max(m.minStock * 2, 50))}>Refill</button>}</div></td></tr>)}</tbody></table></div><div className="table-footer"><span>Stock values update when medicines are issued or refills are received.</span></div></>}
    </div><div className="info-note warning-note"><span><AlertCircle size={16}/></span><p><strong>Prescription safety</strong> Only dispense against a valid prescription. The demo does not enforce controlled-drug rules, expiry locks, or pharmacist review.</p></div>
  </>;
}

function StorePage({ db, initialTab = 'Requests', searchMatches, fulfillRequisition, mutate, notify, openCentralStock }) {
  const [tab, setTab] = useState(initialTab);
  useEffect(() => setTab(initialTab), [initialTab]);
  const requests = db.requisitions.filter((r) => searchMatches(r.id, r.medicineName, r.status, r.requestedBy));
  const central = db.storeInventory.filter((m) => searchMatches(m.id, m.name, m.unit));
  return <>
    <div className="module-summary-grid"><MiniSummary label="Open requisitions" value={db.requisitions.filter((r) => r.status === 'Requested').length} icon={Truck} tone="amber"/><MiniSummary label="Fulfilled requests" value={db.requisitions.filter((r) => r.status === 'Fulfilled').length} icon={CheckCircle2} tone="green"/><MiniSummary label="Central SKUs" value={db.storeInventory.length} icon={Package} tone="blue"/><MiniSummary label="Total central units" value={db.storeInventory.reduce((sum, m) => sum + m.stock, 0).toLocaleString('en-IN')} icon={PackagePlus} tone="purple"/></div>
    <div className="panel full-panel"><div className="table-panel-heading"><div><h3>Central store</h3><p>Receive stock requests and issue replenishment to the dispensary</p></div><div className="table-heading-right"><span className="live-pulse"><i/> Internal stock ledger</span>{tab === 'Stock' && <button className="button button-primary" onClick={openCentralStock}><Plus size={15}/> Receive stock</button>}</div></div><div className="subtabs"><button className={tab === 'Requests' ? 'active' : ''} onClick={() => setTab('Requests')}><Truck size={15}/> Requisitions <span>{db.requisitions.filter((r) => r.status === 'Requested').length}</span></button><button className={tab === 'Stock' ? 'active' : ''} onClick={() => setTab('Stock')}><Package size={15}/> Central inventory <span>{db.storeInventory.length}</span></button></div>
      {tab === 'Requests' ? <><div className="table-wrap"><table className="data-table"><thead><tr><th>Requisition</th><th>Medicine</th><th>Requested quantity</th><th>Request source</th><th>Date</th><th>Central availability</th><th>Status / action</th></tr></thead><tbody>{requests.map((r) => { const storeItem = db.storeInventory.find((m) => m.id === r.medicineId); return <tr key={r.id}><td><span className="mono-id">{r.id}</span></td><td><span className="cell-primary">{r.medicineName}</span><small className="cell-secondary">{r.medicineId}</small></td><td><strong>{r.quantity}</strong> <span className="muted-text">{storeItem?.unit || ''}</span></td><td>{r.requestedBy}</td><td>{humanDate(r.requested)}</td><td><span className={storeItem && storeItem.stock >= r.quantity ? 'stock-enough' : 'stock-low'}>{storeItem?.stock ?? 0} available</span></td><td>{r.status === 'Requested' ? <button className="button button-xs button-primary" disabled={!storeItem || storeItem.stock < r.quantity} onClick={() => fulfillRequisition(r)}><ArrowDownToLine size={13}/> Issue refill</button> : <StatusBadge>{r.status}</StatusBadge>}</td></tr>; })}{requests.length === 0 && <tr><td colSpan="7"><EmptyState title="No matching requisitions" detail="Manual and low-stock requests will appear here."/></td></tr>}</tbody></table></div><div className="table-footer"><span>Issuing a refill subtracts central stock and updates the dispensary inventory atomically in the demo state.</span></div></> : <><div className="table-wrap"><table className="data-table"><thead><tr><th>SKU / medicine</th><th>Central stock</th><th>Unit</th><th>Reference cost</th><th>Dispensary on hand</th><th>Transfer suggestion</th></tr></thead><tbody>{central.map((m) => { const local = db.inventory.find((x) => x.id === m.id); return <tr key={m.id}><td><span className="cell-primary">{m.name}</span><small className="cell-secondary">{m.id}</small></td><td><strong>{m.stock.toLocaleString('en-IN')}</strong></td><td>{m.unit}</td><td>{currency(m.price)}</td><td>{local?.stock ?? 0}</td><td>{local && local.stock <= local.minStock ? <button className="button button-xs button-outline" onClick={() => { mutate((data) => data.requisitions.unshift({ id: makeId('REQ-', data.requisitions), medicineId: m.id, medicineName: m.name, quantity: Math.max((local.minStock || 20) * 2, 50), status: 'Requested', requested: todayISO(), requestedBy: 'Manual request' })); notify('Manual requisition created.'); setTab('Requests'); }}>Create request</button> : <span className="muted-text">Adequate stock</span>}</td></tr>; })}</tbody></table></div><div className="table-footer"><span>Central store stock shown separately from dispensary quantities.</span></div></>}
    </div><div className="info-note"><span><Truck size={16}/></span><p><strong>Replenishment process</strong> Automatic alerts are created when a prescription issue brings stock to the configured minimum threshold. Store staff must manually issue the refill.</p></div>
  </>;
}

function BillingPage({ db, role, searchMatches, billFilter, setBillFilter, onPay, generateDuplicate, notify }) {
  const bills = db.bills.filter((b) => (billFilter === 'All' || b.payment === billFilter) && (() => { const p = db.patients.find((x) => x.id === b.patientId); return searchMatches(b.id, p?.name, p?.id, b.visitType, b.payment); })());
  const totalBilled = db.bills.reduce((sum, b) => sum + b.total, 0);
  const paid = db.bills.filter((b) => b.payment === 'Paid').reduce((sum, b) => sum + b.total, 0);
  const outstanding = db.bills.filter((b) => b.payment !== 'Paid').reduce((sum, b) => sum + Math.max(0, Number(b.total || 0) - Number(b.amountPaid || 0)), 0);
  const printInvoice = (bill) => {
    const patient = db.patients.find((p) => p.id === bill.patientId);
    const contents = `<html><head><title>${escapeHtml(bill.id)} · Receipt</title><style>body{font:14px Arial,sans-serif;color:#1f2937;padding:36px;max-width:780px;margin:auto}h1{margin:0 0 5px;color:#155e75}p{margin:6px 0}.muted{color:#64748b}.line{border-top:1px solid #dbe3ed;margin:24px 0}table{width:100%;border-collapse:collapse;margin-top:18px}td,th{text-align:left;padding:11px;border-bottom:1px solid #e2e8f0}td:last-child,th:last-child{text-align:right}.total{font-size:18px;font-weight:bold;text-align:right;margin-top:20px}.footer{margin-top:36px;color:#64748b;font-size:12px}</style></head><body><h1>MediLab Clinical Centre</h1><p class="muted">MediLab & Drug Store Information System</p><div class="line"></div><h2>Invoice / Receipt: ${escapeHtml(bill.id)}</h2><p><b>Patient:</b> ${escapeHtml(patient?.name || bill.patientId)} (${escapeHtml(bill.patientId)})</p><p><b>Visit type:</b> ${escapeHtml(bill.visitType)} &nbsp; <b>Date:</b> ${escapeHtml(humanDate(bill.date))}</p><p><b>Payment status:</b> ${escapeHtml(bill.payment)}</p><p><b>Service type:</b> ${escapeHtml(bill.serviceType || 'Lab / Pharmacy')}</p><p><b>Amount paid:</b> ${currency(bill.amountPaid || 0)} &nbsp; <b>Receipt:</b> ${escapeHtml(bill.receiptId || '—')} &nbsp; <b>Mode:</b> ${escapeHtml(bill.paymentMode || '—')}</p><table><thead><tr><th>Description</th><th>Amount</th></tr></thead><tbody>${bill.items.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${currency(item.amount)}</td></tr>`).join('')}<tr><td>Subtotal</td><td>${currency(bill.subtotal)}</td></tr><tr><td>Discount</td><td>− ${currency(bill.discount)}</td></tr><tr><td>Tax</td><td>${currency(bill.tax)}</td></tr></tbody></table><div class="total">Total: ${currency(bill.total)}</div><p class="footer">Demo invoice only. Not a tax invoice or proof of payment for actual clinical services.</p><script>window.onload=()=>window.print()</script></body></html>`;
    const win = window.open('', '_blank');
    if (!win) { notify('Your browser blocked the print window. Allow pop-ups to print invoices.', 'warning'); return; }
    win.opener = null;
    win.document.write(contents); win.document.close();
  };
  return <>
    <div className="module-summary-grid billing-summary"><MiniSummary label="Total billed" value={currency(totalBilled)} icon={FileBarChart2} tone="blue" sub="All generated invoices"/><MiniSummary label="Payments collected" value={currency(paid)} icon={Wallet} tone="green" sub="Paid invoices"/><MiniSummary label="Outstanding balance" value={currency(outstanding)} icon={CreditCard} tone="amber" sub="Awaiting payment"/><MiniSummary label="Total invoices" value={db.bills.length} icon={FilePlus2} tone="purple" sub="Includes duplicate copies"/></div>
    <div className="panel full-panel"><div className="table-panel-heading"><div><h3>Invoices & payments</h3><p>Invoices are generated when a patient is discharged</p></div><div className="table-heading-right">{role !== 'Patient' && <button className="button button-outline" onClick={() => notify('Invoice export is a production integration point.', 'info')}><Download size={15}/> Export ledger</button>}</div></div><div className="filter-toolbar compact-toolbar"><div className="filter-tabs">{['All', 'Pending', 'Paid'].map((s) => <button key={s} className={billFilter === s ? 'selected' : ''} onClick={() => setBillFilter(s)}>{s}<span>{s === 'All' ? db.bills.length : db.bills.filter((b) => b.payment === s).length}</span></button>)}</div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Invoice / date</th><th>Patient</th><th>Visit type</th><th>Subtotal</th><th>Tax / discount</th><th>Total due</th><th>Payment</th><th>Actions</th></tr></thead><tbody>{bills.map((b) => { const p = db.patients.find((x) => x.id === b.patientId); return <tr key={b.id}><td><span className="cell-primary mono-id">{b.id}</span><small className="cell-secondary">{humanDate(b.date)}{b.duplicateOf && <span className="duplicate-note"> · Copy of {b.duplicateOf}</span>}</small></td><td><span className="cell-primary">{p?.name || b.patientId}</span><small className="cell-secondary">{b.patientId}</small></td><td><span className="visit-type">{b.visitType}</span><small className="cell-secondary">{b.serviceType || 'Lab / Pharmacy'}</small></td><td>{currency(b.subtotal)}</td><td><span className="cell-primary">{currency(b.tax)}</span><small className="cell-secondary">Discount {currency(b.discount)}</small></td><td><strong>{currency(b.total)}</strong></td><td><StatusBadge>{b.payment}</StatusBadge></td><td><div className="action-row"><button className="icon-button tiny" title="Print invoice" onClick={() => printInvoice(b)}><Printer size={15}/></button>{role !== 'Patient' && <button className="icon-button tiny" title="Generate duplicate" onClick={() => generateDuplicate(b)}><Copy size={15}/></button>}{b.payment !== 'Paid' && <button className="button button-xs button-soft" onClick={() => onPay(b)}>{role === 'Patient' ? 'Make payment' : 'Record payment'}</button>}</div></td></tr>; })}{bills.length === 0 && <tr><td colSpan="8"><EmptyState title="No invoices found" detail="A bill is automatically created when a patient is discharged."/></td></tr>}</tbody></table></div><div className="table-footer"><span>Showing <strong>{bills.length}</strong> invoices</span><span className="table-footer-note">Tax and discount values use the current admin configuration at discharge.</span></div></div>
    <div className="panel full-panel"><div className="table-panel-heading"><div><h3>Payment receipts</h3><p>Receipt_ID, Patient_ID, Bill_ID, Amount_Paid, Payment_Date and settlement status</p></div><span className="count-chip">{db.paymentReceipts.length} receipts</span></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Receipt ID</th><th>Patient ID</th><th>Bill ID</th><th>Amount paid</th><th>Payment date</th><th>Transaction type</th><th>Payment status</th></tr></thead><tbody>{db.paymentReceipts.filter((receipt) => searchMatches(receipt.id, receipt.patientId, receipt.billId, receipt.transactionType, receipt.paymentStatus)).map((receipt) => <tr key={receipt.id}><td><span className="mono-id">{receipt.id}</span></td><td>{receipt.patientId}</td><td>{receipt.billId}</td><td><strong>{currency(receipt.amountPaid)}</strong><small className="cell-secondary">{receipt.paymentMode}</small></td><td>{humanDate(String(receipt.paymentDate || '').slice(0, 10))}</td><td>{receipt.transactionType || 'Bill Settlement'}</td><td><StatusBadge>{receipt.paymentStatus}</StatusBadge></td></tr>)}{db.paymentReceipts.length === 0 && <tr><td colSpan="7"><EmptyState title="No payment receipts yet" detail="A receipt is created after a payment is successfully recorded."/></td></tr>}</tbody></table></div><div className="table-footer"><span>Authorization tokens are retained with the receipt record for demo traceability.</span><span className="table-footer-note">Demo payment only; no real payment network is contacted.</span></div></div>
    <div className="billing-note-grid"><div className="billing-note"><div className="billing-note-icon"><Hospital size={17}/></div><div><strong>OPD, IPD & Emergency</strong><p>Visit type is captured during registration and reflected in the generated invoice.</p></div></div><div className="billing-note"><div className="billing-note-icon"><Copy size={17}/></div><div><strong>Duplicate invoices</strong><p>Use the copy action to create a traceable duplicate linked to the original invoice.</p></div></div></div>
  </>;
}

function PersonalSchedulePanel({ db, role, currentUser }) {
  if (role === 'Admin') return null;
  // Admin's role-preview switch is visual only. Do not expose all schedules
  // from the admin-loaded state while previewing a different workspace.
  if (currentUser?.role !== role) {
    return <section className="panel full-panel"><div className="panel-heading"><div><h3>My schedule</h3><p>Personal schedule information is shown only after signing in to the assigned account.</p></div><CalendarDays size={19}/></div><EmptyState title="Sign in to view a personal schedule" detail="Admin workspace previews do not load another user's private roster."/></section>;
  }
  if (role === 'Patient') {
    const appointments = [...(db.labOrders || [])].sort((a, b) => String(a.ordered || '').localeCompare(String(b.ordered || '')));
    return <section className="panel full-panel"><div className="table-panel-heading"><div><h3>My appointments</h3><p>Only laboratory and radiology bookings linked to your Patient ID</p></div><span className="count-chip">{appointments.length} bookings</span></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Investigation</th><th>Booking date</th><th>Booking ID</th><th>Status</th></tr></thead><tbody>{appointments.map((order) => { const test = db.tests.find((row) => String(row.id) === String(order.testId)); return <tr key={order.id}><td><strong>{test?.name || order.testId}</strong></td><td>{humanDate(order.ordered)}</td><td><span className="mono-id">{order.id}</span></td><td><StatusBadge>{order.status}</StatusBadge></td></tr>; })}{appointments.length === 0 && <tr><td colSpan="4"><EmptyState title="No appointments found" detail="Your confirmed laboratory and radiology bookings will appear here."/></td></tr>}</tbody></table></div></section>;
  }
  const schedules = db.schedules || [];
  return <section className="panel full-panel"><div className="table-panel-heading"><div><h3>My work schedule</h3><p>Only shifts assigned to your linked staff or doctor profile are shown</p></div><span className="count-chip">{schedules.length} shifts</span></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Day</th><th>Shift hours</th><th>Department</th><th>Location</th><th>Status</th></tr></thead><tbody>{schedules.map((schedule) => <tr key={schedule.id}><td><strong>{schedule.day || '—'}</strong></td><td><span className="time-chip"><Clock3 size={13}/>{schedule.time || 'Not set'}</span></td><td>{schedule.department || '—'}</td><td>{schedule.location || '—'}</td><td><StatusBadge>{schedule.status || 'Scheduled'}</StatusBadge></td></tr>)}{schedules.length === 0 && <tr><td colSpan="5"><EmptyState title="No schedule assigned yet" detail="Your administrator has not assigned a shift to your account. Contact Admin if you think this is incorrect."/></td></tr>}</tbody></table></div></section>;
}

function SchedulesPage({ db, searchMatches, openNew, openEdit, onDelete }) {
  const [day, setDay] = useState('All days');
  const days = ['All days', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const schedules = db.schedules.filter((s) => (day === 'All days' || s.day === day) && searchMatches(s.name, s.role, s.department, s.day, s.location));
  return <>
    <div className="schedule-banner">
      <div className="schedule-banner-icon"><CalendarDays size={21}/></div>
      <div><h3>Admin schedule roster</h3><p>Only Admin can view and manage the complete staff rota. Each staff member sees only their own assigned shifts on their dashboard.</p></div>
      <div className="schedule-date"><strong>{humanDate(todayISO())}</strong><span>Current workspace date</span></div>
    </div>
    <div className="panel full-panel">
      <div className="table-panel-heading"><div><h3>Staff & doctor schedules</h3><p>Filter the rota by weekday, department or staff member</p></div><button className="button button-primary" onClick={openNew}><Plus size={16}/> Add schedule</button></div>
      <div className="filter-toolbar compact-toolbar"><div className="filter-tabs">{days.map((d) => <button key={d} className={day === d ? 'selected' : ''} onClick={() => setDay(d)}>{d}</button>)}</div></div>
      <div className="table-wrap"><table className="data-table">
        <thead><tr><th>Staff member</th><th>Role</th><th>Department</th><th>Day</th><th>Shift hours</th><th>Location</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{schedules.map((s) => <tr key={s.id}>
          <td><div className="person-cell"><Avatar name={s.name} size="sm"/><span><strong>{s.name}</strong><small>{s.id}</small></span></div></td>
          <td>{s.role}</td><td>{s.department || '—'}</td><td>{s.day || '—'}</td>
          <td><span className="time-chip"><Clock3 size={13}/>{s.time || 'Not set'}</span></td>
          <td>{s.location || '—'}</td><td><StatusBadge>{s.status || 'Scheduled'}</StatusBadge></td>
          <td><div className="table-actions"><button type="button" className="icon-button tiny" title={`Edit schedule ${s.id}`} aria-label={`Edit schedule ${s.id}`} onClick={() => openEdit(s)}><Pencil size={14}/></button><button type="button" className="icon-button tiny schedule-delete-button" title={`Delete schedule ${s.id}`} aria-label={`Delete schedule ${s.id}`} onClick={() => onDelete(s)}><Trash2 size={14}/></button></div></td>
        </tr>)}{schedules.length === 0 && <tr><td colSpan="8"><EmptyState title="No schedule entries found" detail="Change the weekday or add a new schedule."/></td></tr>}</tbody>
      </table></div>
      <div className="table-footer"><span><strong>{schedules.length}</strong> rota entries shown</span><span className="table-footer-note">Use Edit to change assignment or shift details. Deleting a schedule removes it from the assignee's personal schedule.</span></div>
    </div>
    <div className="schedule-coverage">
      <div><span className="coverage-icon doctors"><Stethoscope size={16}/></span><span><strong>{db.schedules.filter((s) => s.role === 'Doctor').length}</strong><small>Doctor shifts listed</small></span></div>
      <div><span className="coverage-icon lab"><FlaskConical size={16}/></span><span><strong>{db.schedules.filter((s) => s.role === 'Lab Technician').length}</strong><small>Lab shifts listed</small></span></div>
      <div><span className="coverage-icon pharmacy"><Pill size={16}/></span><span><strong>{db.schedules.filter((s) => s.role === 'Dispensary Staff').length}</strong><small>Dispensary shifts listed</small></span></div>
      <div><span className="coverage-icon admin"><UserCog size={16}/></span><span><strong>{db.schedules.length}</strong><small>Total schedule entries</small></span></div>
    </div>
  </>;
}

function AdministrationPage({ db, users, usersLoading, currentUser, openStaff, openAccount, openDepartment, openSettings, updateAccountStatus, resetAccountPassword, deleteAccount }) {
  return <><div className="admin-overview"><div className="admin-welcome"><div className="admin-welcome-icon"><Settings2 size={22}/></div><div><span className="eyebrow">SYSTEM CONTROL CENTRE</span><h2>Administration & configuration</h2><p>Manage team access, service departments, billing rules and shared operational settings.</p></div></div><div className="admin-metrics"><div><strong>{users.length || db.staff.length}</strong><span>Login accounts</span></div><div><strong>{db.departments.length}</strong><span>Departments</span></div><div><strong>{roles.length}</strong><span>Access roles</span></div></div></div>
    <div className="admin-card-grid"><section className="panel admin-card"><div className="admin-card-icon blue"><Users size={18}/></div><div className="admin-card-copy"><h3>Staff & access roles</h3><p>Create and deactivate login accounts; assign a specific role and department. Patient logins are linked to one Patient ID.</p></div><div className="admin-card-foot"><span>{users.filter((u) => u.status === 'Active').length} active logins</span><div className="action-row"><button className="button button-outline" onClick={openStaff}>Add profile</button><button className="button button-primary" onClick={openAccount}>Create login <Plus size={14}/></button></div></div></section><section className="panel admin-card"><div className="admin-card-icon purple"><Hospital size={18}/></div><div className="admin-card-copy"><h3>Departments</h3><p>Maintain clinical units and department-level ownership.</p></div><div className="admin-card-foot"><span>{db.departments.length} departments configured</span><button className="button button-outline" onClick={openDepartment}>Add department <Plus size={14}/></button></div></section><section className="panel admin-card"><div className="admin-card-icon green"><Wallet size={18}/></div><div className="admin-card-copy"><h3>Billing rules</h3><p>Set global tax and discount defaults used for new discharge bills.</p></div><div className="admin-card-foot"><span>Tax {db.config.taxPercent}% · Discount {db.config.discountPercent}%</span><button className="button button-outline" onClick={openSettings}>Configure <Settings2 size={14}/></button></div></section><section className="panel admin-card"><div className="admin-card-icon amber"><CalendarDays size={18}/></div><div className="admin-card-copy"><h3>Staff schedules</h3><p>Shared rota for doctors, lab technicians and dispensary staff.</p></div><div className="admin-card-foot"><span>{db.schedules.length} schedule entries</span><span className="role-label">Open Schedules from navigation</span></div></section></div>
    <div className="admin-split"><section className="panel full-panel"><div className="table-panel-heading"><div><h3>Login accounts</h3><p>Active state controls whether this account can sign in. Temporary credentials are shown once only.</p></div><button className="text-button" onClick={openAccount}>Create login <ArrowRight size={14}/></button></div><div className="table-wrap"><table className="data-table"><thead><tr><th>User / account</th><th>Login email</th><th>Role</th><th>Linked record</th><th>Status</th><th>Action</th></tr></thead><tbody>{usersLoading && <tr><td colSpan="6">Loading login accounts…</td></tr>}{!usersLoading && users.map((u) => <tr key={u.id}><td><div className="person-cell"><Avatar name={u.name} size="sm"/><span><strong>{u.name}</strong><small>{u.id}</small></span></div></td><td>{u.email}<small className="cell-secondary">{u.forcePasswordChange ? 'Must change password at first login' : 'Password configured'}</small></td><td><span className="role-label">{rolePortalByRole[u.role]?.label || u.role}</span></td><td>{u.patientId ? `Patient · ${u.patientId}` : u.doctorId ? `Doctor · ${u.doctorId}` : u.staffId ? `Staff · ${u.staffId}` : '—'}</td><td><StatusBadge>{u.status}</StatusBadge></td><td><div className="action-row"><button className="button button-xs button-outline" disabled={u.id === currentUser?.id} onClick={() => updateAccountStatus(u, u.status === 'Active' ? 'Inactive' : 'Active')}>{u.status === 'Active' ? 'Deactivate' : 'Activate'}</button><button className="button button-xs button-outline" disabled={u.id === currentUser?.id || u.status !== 'Active'} onClick={() => resetAccountPassword(u)}>Reset password</button><button className="button button-xs button-soft" disabled={u.id === currentUser?.id} onClick={() => deleteAccount(u)}>Delete</button></div></td></tr>)}{!usersLoading && users.length === 0 && <tr><td colSpan="6"><EmptyState title="No accounts found" detail="Create a login account to grant a staff member or patient access."/></td></tr>}</tbody></table></div></section><section className="panel department-panel"><div className="panel-heading"><div><h3>Clinical departments</h3><p>Service units and points of care</p></div><button className="icon-button subtle" onClick={openDepartment}><Plus size={17}/></button></div><div className="department-list">{db.departments.map((d, i) => <div className="department-item" key={d.id}><span className={`department-icon dept-${i % 4}`}><Hospital size={16}/></span><span><strong>{d.name}</strong><small>{d.head}</small><small>{d.floor}</small></span><span className="department-code">{d.id}</span></div>)}</div></section></div>
    <div className="info-note warning-note"><span><AlertCircle size={16}/></span><p><strong>Account lifecycle</strong> Deactivating an account blocks future sign-ins and revokes sessions. Deleting a user removes the login and deactivates its linked staff profile. Deleting is not available for the account currently signed in.</p></div>
  </>;
}

function MiniSummary({ label, value, icon: Icon, tone, sub }) {
  return <div className="mini-summary"><span className={`mini-summary-icon ${tone}`}><Icon size={17}/></span><span className="mini-summary-copy"><small>{label}</small><strong>{value}</strong>{sub && <em>{sub}</em>}</span></div>;
}
function EmptyState({ title, detail }) { return <div className="empty-state"><div className="empty-state-icon"><FileCheck2 size={19}/></div><strong>{title}</strong><p>{detail}</p></div>; }

function AppModal({ modal, db, users = [], currentUser, onClose, onSubmit }) {
  const item = modal.item;
  const [checkedTests, setCheckedTests] = useState([]);
  const [accountRole, setAccountRole] = useState('');
  const patient = item && modal.type === 'clinical' ? item : null;
  const labOrder = item && modal.type === 'labResult' ? item : null;
  const isMedicineEdit = modal.type === 'medicine' && !!item;
  const titleMap = { patient: 'Register a patient', clinical: `Clinical case · ${item?.name || ''}`, labResult: `Investigation report · ${item?.id || ''}`, medicine: isMedicineEdit ? 'Edit medicine record' : 'Add medicine to inventory', staff: 'Create staff profile', account: 'Create secure login account', department: 'Add clinical department', schedule: modal.item ? `Edit schedule · ${item?.id || ''}` : 'Add schedule entry', settings: 'Billing configuration', centralStock: 'Receive central stock', payment: `Pay invoice · ${item?.id || ''}`, labBooking: 'Book laboratory / radiology test' };
  const subtitleMap = { patient: 'Create a unique patient record and optionally request initial investigations.', clinical: 'Update the case summary, order a test or write a medicine prescription.', labResult: 'Enter parameter values, reference range and technician details for doctor review and verification.', medicine: 'Maintain stock quantity, reorder level, batch and pricing details.', staff: 'Create a staff directory profile without login credentials.', account: 'Creates a server-verified account, hashes its password, assigns a role and links a staff or patient record. Minimum password length: 8 characters.', department: 'Add a clinical unit to the registration and administration lists.', schedule: modal.item ? 'Update the assigned staff member, weekday, shift hours, location or status. The assignee will see the updated shift on their dashboard.' : 'Assign a shift to one active staff or doctor login. Only Admin sees the full roster; the assigned user sees their own shift.', settings: 'Defaults apply to bills generated after this configuration is saved.', centralStock: 'Record a delivery or purchase received into the central store.', payment: 'Enter a payment amount and choose a supported demo payment method. No real bank or payment gateway is contacted.', labBooking: 'Select Patient ID, Test Code / Test Name, Booking Date and referring doctor.' };
  return <Modal title={titleMap[modal.type]} subtitle={subtitleMap[modal.type]} onClose={onClose} wide={['patient', 'clinical', 'labResult', 'medicine'].includes(modal.type)}>
    <form className="modal-form" noValidate={modal.type === 'account'} onSubmit={onSubmit}>
      {modal.type === 'patient' && <>
        <div className="form-section-label"><span>01</span> Patient information</div><div className="form-grid two-col"><Field label="Full name *"><input name="name" placeholder="e.g. Riya Banerjee" required autoFocus/></Field><Field label="Age *"><input type="number" name="age" min="0" max="120" placeholder="Age in years" required/></Field><Field label="Sex"><select name="sex" defaultValue="Female"><option>Female</option><option>Male</option><option>Other</option><option>Prefer not to say</option></select></Field><Field label="Contact number *"><input name="phone" placeholder="+91 98xxx xxxxx" required/></Field><Field label="Address *"><input name="address" placeholder="Street, area, city" required maxLength={2000}/></Field><Field label="Visit type"><select name="visitType" defaultValue="OPD"><option>OPD</option><option>IPD</option><option>Emergency</option></select></Field><Field label="Known allergies"><input name="allergies" placeholder="e.g. No known allergies"/></Field></div>
        <div className="form-section-label"><span>02</span> Care assignment</div><div className="form-grid two-col"><Field label="Department *"><select name="department" required defaultValue={db.departments[0]?.name}>{db.departments.map((d) => <option key={d.id}>{d.name}</option>)}</select></Field><Field label="Reporting doctor *"><select name="doctorId" required defaultValue={db.doctors[0]?.id}>{db.doctors.map((d) => <option value={d.id} key={d.id}>{d.name} · {d.specialty}</option>)}</select></Field><Field label="Initial case note" className="span-two"><textarea name="summary" rows="2" placeholder="Chief complaint or reason for visit…"/></Field></div>
        <div className="form-section-label"><span>03</span> Initial investigations <em>Optional</em></div><div className="test-checkbox-grid">{db.tests.map((t) => <label className="test-check" key={t.id}><input name="testIds" type="checkbox" value={t.id} checked={checkedTests.includes(t.id)} onChange={(e) => setCheckedTests((prev) => e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id))}/><span><strong>{t.name}</strong><small>{t.category} · {currency(t.price)}</small></span><span className="custom-checkbox"><Check size={12}/></span></label>)}</div>
      </>}
      {modal.type === 'clinical' && <><div className="modal-patient-banner"><Avatar name={patient?.name} size="lg" tone="teal"/><div><strong>{patient?.name}</strong><span>{patient?.id} · {patient?.age} yrs · {patient?.sex}</span><span>{patient?.department} · {patient?.visitType}</span></div><StatusBadge>{patient?.status}</StatusBadge></div><Field label="Clinical summary / case notes *"><textarea name="summary" rows="4" defaultValue={patient?.summary || ''} required placeholder="Symptoms, examination, assessment and follow-up…"/></Field><div className="form-section-label"><span>01</span> Order an investigation <em>Optional</em></div><Field label="Test catalogue"><select name="testId" defaultValue=""><option value="">No new test</option>{db.tests.map((t) => <option value={t.id} key={t.id}>{t.name} · {currency(t.price)}</option>)}</select></Field><div className="form-section-label"><span>02</span> Prescribe a medicine <em>Optional</em></div><div className="form-grid two-col"><Field label="Medicine"><select name="medicineId" defaultValue=""><option value="">No medicine</option>{db.inventory.map((m) => <option value={m.id} key={m.id}>{m.name} · {m.stock} {m.unit} available</option>)}</select></Field><Field label="Quantity"><input type="number" name="quantity" min="1" defaultValue="10"/></Field><Field label="Directions / instructions" className="span-two"><textarea name="directions" rows="2" defaultValue="As directed by the prescribing clinician"/></Field></div><p className="form-footnote"><ShieldCheck size={14}/> Prescription availability is checked again before dispensary issue. Clinical content should be authored by a licensed clinician.</p></>}
      {modal.type === 'labResult' && <><div className="modal-patient-banner"><div className="queue-icon"><FlaskConical size={19}/></div><div><strong>{db.tests.find((t) => t.id === labOrder?.testId)?.name || 'Investigation'}</strong><span>{db.patients.find((p) => p.id === labOrder?.patientId)?.name || labOrder?.patientId} · Patient ID {labOrder?.patientId}</span><span>Requested {humanDate(labOrder?.ordered)} · {db.doctors.find((d) => d.id === labOrder?.doctorId)?.name || 'Doctor'}</span></div><StatusBadge>{labOrder?.status}</StatusBadge></div><div className="form-grid two-col"><Field label="Report ID"><input value={labOrder?.reportId || 'Generated when saved'} readOnly/></Field><Field label="Technician ID *"><select name="technicianId" required defaultValue={labOrder?.technicianId || currentUser?.staffId || ''}><option value="">Select laboratory technician</option>{db.staff.filter((staff) => staff.role === 'Lab Technician' && staff.status !== 'Inactive').map((staff) => <option key={staff.id} value={staff.id}>{staff.id} · {staff.name}</option>)}</select></Field><Field label="Reference Range"><input name="referenceRange" defaultValue={labOrder?.referenceRange || ''} placeholder="e.g. 70–100 mg/dL"/></Field><Field label="Generated Date"><input value={todayISO()} readOnly/></Field></div><Field label="Parameter Values / Result *"><textarea name="parameterValues" rows="5" defaultValue={labOrder?.parameterValues || labOrder?.result || ''} required placeholder="Enter measured parameter values and observations…"/></Field><Field label="Technician notes / interpretation"><textarea name="notes" rows="3" defaultValue={labOrder?.notes || ''} placeholder="Sample quality, method or notes for reviewer…"/></Field><p className="form-footnote"><AlertCircle size={14}/> Saving creates a Diagnostic Lab Report with a Report ID and generated date, then submits it as “Reported”. A separate verification step is required before completion.</p></>}
      {modal.type === 'medicine' && <><div className="form-grid two-col"><Field label="Medicine name *"><input name="name" required defaultValue={item?.name || ''} placeholder="e.g. Paracetamol 500 mg"/></Field><Field label="Category *"><input name="category" required defaultValue={item?.category || ''} placeholder="e.g. Analgesic"/></Field><Field label="Batch number"><input name="batch" defaultValue={item?.batch || ''} placeholder="Batch / lot"/></Field><Field label="Expiry date *"><input type="date" name="expiry" required defaultValue={item?.expiry || ''}/></Field><Field label="Current stock *"><input type="number" name="stock" required min="0" defaultValue={item?.stock ?? 0}/></Field><Field label="Minimum stock *"><input type="number" name="minStock" required min="0" defaultValue={item?.minStock ?? 20}/></Field><Field label="Unit *"><select name="unit" defaultValue={item?.unit || 'tablets'}><option>tablets</option><option>capsules</option><option>bottles</option><option>strips</option><option>vials</option><option>units</option></select></Field><Field label="Unit price (₹) *"><input name="price" type="number" min="0" step="0.01" required defaultValue={item?.price ?? 0}/></Field><Field label="Storage location"><input name="location" defaultValue={item?.location || ''} placeholder="e.g. Shelf A1"/></Field></div><p className="form-footnote"><Package size={14}/> Current stock is for dispensary inventory. New medicine SKUs are added to the central store catalogue with zero on-hand units.</p></>}
      {modal.type === 'staff' && <div className="form-grid two-col"><Field label="Full name *"><input name="name" required placeholder="Staff member name"/></Field><Field label="Email address *"><input name="email" type="email" required placeholder="staff@medilab.demo"/></Field><Field label="Workspace role *"><select name="role" required defaultValue="Registration">{roles.filter((r) => !['Admin', 'Patient'].includes(r)).map((r) => <option key={r} value={r}>{rolePortalByRole[r]?.label || r}</option>)}</select></Field><Field label="Department *"><select name="department" required defaultValue="Front desk">{['Front desk', 'General Medicine', 'Radiology', 'Pathology', 'Dispensary', 'Central Store', 'Finance', 'Administration', ...db.departments.map((d) => d.name)].filter((v, i, a) => a.indexOf(v) === i).map((d) => <option key={d}>{d}</option>)}</select></Field><div className="span-two role-note"><ShieldCheck size={15}/><span>This creates a staff directory profile only. Use “Create login” to create a password-protected account with server-enforced permissions.</span></div></div>}
      {modal.type === 'account' && <><div className="settings-callout"><div className="settings-callout-icon"><ShieldCheck size={18}/></div><div><strong>Staff / patient login account</strong><p>Blank temporary password is auto-generated and must be changed at first login. Passwords are stored as bcrypt hashes.</p></div></div><div className="form-grid two-col"><Field label="Full Name *"><input name="name" required maxLength="180" placeholder="Priya Sharma" autoComplete="name" aria-describedby="account-name-hint"/><span className="field-hint" id="account-name-hint">Enter the person's full name. Letters, spaces, hyphens and apostrophes are allowed.</span></Field><Field label="Work Email *"><input name="email" type="email" required maxLength="254" placeholder="priya@mldis.health" autoComplete="email"/></Field><Field label="Contact No *"><input name="contactNo" type="tel" inputMode="numeric" autoComplete="tel-national" required minLength="10" maxLength="10" pattern="[0-9]{10}" title="Enter exactly 10 digits. Do not include +91, spaces or symbols." placeholder="9876543210"/><span className="field-hint">Enter exactly 10 digits. Do not enter +91, spaces or symbols.</span></Field><Field label="Temporary Password"><input name="password" type="password" minLength="8" maxLength="128" autoComplete="new-password" placeholder="Leave blank to auto-generate"/><span className="field-hint">Leave blank to generate a temporary password, or enter 8-128 characters.</span></Field><Field label="Role *"><select name="role" required defaultValue="" onChange={(event) => setAccountRole(event.currentTarget.value)}><option value="">Please select a Role</option>{roles.filter((r) => r !== 'Patient').map((r) => <option key={r} value={r}>{rolePortalByRole[r]?.label || r}</option>)}<option value="Patient">Patient</option></select></Field><Field label={accountRole === 'Patient' ? 'Department (not required for patients)' : 'Department * (staff only)'}><select name="department" required={accountRole !== 'Patient'} disabled={accountRole === 'Patient'} defaultValue=""><option value="">Please select a Department</option>{['Front desk', 'General Medicine', 'Radiology', 'Pathology', 'Laboratory', 'Dispensary', 'Central Store', 'Finance', 'Administration', ...db.departments.map((d) => d.name)].filter((v, i, a) => a.indexOf(v) === i).map((d) => <option key={d}>{d}</option>)}</select></Field><Field label="Link Patient ID (Patient role only)"><select name="patientId" required={accountRole === 'Patient'} disabled={accountRole !== 'Patient'} defaultValue=""><option value="">Select a patient record</option>{db.patients.map((p) => <option value={p.id} key={p.id}>{p.id} · {p.name}</option>)}</select></Field><Field label="Link existing staff profile (optional)"><select name="staffId" disabled={accountRole === 'Patient'} defaultValue=""><option value="">Create a new linked profile</option>{db.staff.map((s) => <option value={s.id} key={s.id}>{s.name} · {s.id}</option>)}</select></Field><Field label="Link Doctor profile (required for Doctor role)"><select name="doctorId" required={accountRole === 'Doctor'} disabled={accountRole !== 'Doctor'} defaultValue=""><option value="">Select a Doctor profile</option>{db.doctors.map((doctor) => <option value={doctor.id} key={doctor.id}>{doctor.name} · {doctor.id} · {doctor.department}</option>)}</select></Field><Field label="Account active"><label className="toggle-field"><input type="checkbox" name="status" defaultChecked/><span>Active account (untick to block login)</span></label></Field></div></>}
      {modal.type === 'department' && <div className="form-grid"><Field label="Department name *"><input name="name" required placeholder="e.g. Dermatology"/></Field><Field label="Department head"><input name="head" placeholder="Doctor / department lead"/></Field><Field label="Location / floor"><input name="floor" placeholder="e.g. OPD · Level 2"/></Field></div>}
      {modal.type === 'schedule' && (() => {
        const selectedProfileRef = scheduleProfileRef(item, users, db);
        const doctors = db.doctors.filter((doctor) => users.some((user) => String(user.doctorId || '') === String(doctor.id) && user.status === 'Active') || selectedProfileRef === `doctor:${doctor.id}`);
        const staffRows = db.staff.filter((staff) => users.some((user) => String(user.staffId || '') === String(staff.id) && user.status === 'Active') || selectedProfileRef === `staff:${staff.id}`);
        return <div className="form-grid two-col">
          <Field label="Assign schedule to *"><select name="profileRef" required defaultValue={selectedProfileRef}><option value="">Select an active staff / doctor login</option><optgroup label="Doctors">{doctors.map((doctor) => { const account = users.find((user) => String(user.doctorId || '') === String(doctor.id)); return <option key={doctor.id} value={`doctor:${doctor.id}`}>{doctor.name} · {doctor.department}{account?.status === 'Inactive' ? ' · Inactive login' : ''}</option>; })}</optgroup><optgroup label="Staff">{staffRows.map((staff) => { const account = users.find((user) => String(user.staffId || '') === String(staff.id)); return <option key={staff.id} value={`staff:${staff.id}`}>{staff.name} · {rolePortalByRole[staff.role]?.label || staff.role}{account?.status === 'Inactive' ? ' · Inactive login' : ''}</option>; })}</optgroup></select></Field>
          <Field label="Weekday *"><select name="day" required defaultValue={item?.day || 'Monday'}>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => <option key={d}>{d}</option>)}</select></Field>
          <Field label="Shift hours *"><input name="time" required defaultValue={item?.time || ''} placeholder="09:00 – 17:00"/></Field>
          <Field label="Location / room"><input name="location" defaultValue={item?.location || ''} placeholder="Clinic or department location"/></Field>
          <Field label="Status"><select name="status" defaultValue={item?.status || 'Scheduled'}><option>Scheduled</option><option>On Duty</option><option>On Leave</option><option>Cancelled</option></select></Field>
          <div className="span-two role-note"><ShieldCheck size={15}/><span>Only Admin can add, edit or delete schedule entries. The assigned user sees the saved shift on their own dashboard; other users cannot view it.</span></div>
        </div>;
      })()}
      {modal.type === 'settings' && <><div className="settings-callout"><div className="settings-callout-icon"><CreditCard size={18}/></div><div><strong>Global billing defaults</strong><p>Applied at the time a patient is discharged and a new bill is generated. Existing invoices do not change.</p></div></div><div className="form-grid two-col"><Field label="Facility name *"><input name="hospitalName" required defaultValue={db.config.hospitalName}/></Field><Field label="Tax rate (%) *"><input name="taxPercent" type="number" min="0" max="100" step="0.1" required defaultValue={db.config.taxPercent}/></Field><Field label="Global discount (%) *"><input name="discountPercent" type="number" min="0" max="100" step="0.1" required defaultValue={db.config.discountPercent}/></Field></div></>}
      {modal.type === 'labBooking' && <div className="form-grid two-col"><Field label="Patient ID *"><select name="patientId" required defaultValue=""><option value="">Select patient</option>{db.patients.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.name}</option>)}</select></Field><Field label="Test Code / Test Name *"><select name="testId" required defaultValue=""><option value="">Select investigation</option>{db.tests.map((t) => <option key={t.id} value={t.id}>{t.code || t.id} · {t.name}</option>)}</select></Field><Field label="Booking Date *"><input name="bookingDate" type="date" required defaultValue={todayISO()}/></Field><Field label="Doctor Ref"><select name="doctorId" defaultValue=""><option value="">No referring doctor selected</option>{db.doctors.map((d) => <option key={d.id} value={d.id}>{d.id} · {d.name}</option>)}</select></Field></div>}
      {modal.type === 'payment' && <><div className="settings-callout"><div className="settings-callout-icon"><CreditCard size={18}/></div><div><strong>Invoice {item?.id}</strong><p>Balance due: {currency(Math.max(0, Number(item?.total || 0) - Number(item?.amountPaid || 0)))} · Patient {item?.patientId}</p></div></div><div className="form-grid two-col"><Field label="Amount to pay (₹) *"><input name="amount" type="number" min="0.01" max={Math.max(0, Number(item?.total || 0) - Number(item?.amountPaid || 0))} step="0.01" required defaultValue={Math.max(0, Number(item?.total || 0) - Number(item?.amountPaid || 0)).toFixed(2)}/></Field><Field label="Payment mode *"><select name="paymentMode" defaultValue="UPI"><option>UPI</option><option>Card</option><option>Net Banking</option></select></Field></div><p className="form-footnote"><ShieldCheck size={14}/> This creates a simulated internal authorization token and receipt. It does not debit a real account.</p></>}
      {modal.type === 'centralStock' && <><div className="settings-callout"><div className="settings-callout-icon"><PackagePlus size={18}/></div><div><strong>Central store stock receipt</strong><p>Receiving stock updates central inventory only. Dispensing stock is updated after a refill request is issued.</p></div></div><div className="form-grid two-col"><Field label="Medicine SKU *"><select name="medicineId" required defaultValue={db.storeInventory[0]?.id}>{db.storeInventory.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.stock} units on hand</option>)}</select></Field><Field label="Quantity received *"><input name="quantity" type="number" min="1" step="1" required defaultValue="100"/></Field><Field label="Reference unit cost (₹)"><input name="unitCost" type="number" min="0" step="0.01" placeholder="Leave blank to keep current cost"/></Field></div></>}
      <div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary"><Check size={16}/>{modal.type === 'patient' ? 'Register patient' : modal.type === 'clinical' ? 'Save clinical note' : modal.type === 'labResult' ? 'Submit report' : modal.type === 'medicine' ? 'Save medicine' : modal.type === 'staff' ? 'Create staff profile' : modal.type === 'account' ? 'Create secure login' : modal.type === 'department' ? 'Add department' : modal.type === 'schedule' ? (modal.item ? 'Update schedule' : 'Save schedule') : modal.type === 'centralStock' ? 'Record stock receipt' : modal.type === 'payment' ? 'Confirm payment' : modal.type === 'labBooking' ? 'Book investigation' : 'Save configuration'}</button></div>
    </form>
  </Modal>;
}


function PasswordChangeScreen({ onSubmit, onSignOut, error, clearError }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setLocalError('');
    if (newPassword.length < 8) { setLocalError('Password too weak. Minimum 8 characters required.'); return; }
    if (newPassword !== confirmPassword) { setLocalError('New password and confirmation do not match.'); return; }
    setBusy(true);
    try { await onSubmit(currentPassword, newPassword); }
    finally { setBusy(false); }
  };
  return <div className="login-shell"><section className="login-card">
    <div className="brand-mark large"><ShieldCheck size={27}/></div>
    <div className="login-eyebrow">ACCOUNT SECURITY</div><h1>Change your password</h1>
    <p className="login-description">Your account was issued a temporary password. Set a new password before entering the MLDIS workspace.</p>
    <form className="login-form" onSubmit={submit}>
      <label><span>Temporary / current password</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => { setCurrentPassword(e.target.value); clearError?.(); setLocalError(''); }} required/></label>
      <label><span>New password</span><input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(e) => { setNewPassword(e.target.value); clearError?.(); setLocalError(''); }} required/></label>
      <label><span>Confirm new password</span><input type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(e) => { setConfirmPassword(e.target.value); clearError?.(); setLocalError(''); }} required/></label>
      {(localError || error) && <div role="alert" className="login-error">{localError || error}</div>}
      <button className="button button-primary login-submit" type="submit" disabled={busy}>{busy ? 'Updating password…' : 'Save new password'} <ArrowRight size={16}/></button>
    </form>
    <div className="login-security"><ShieldCheck size={15}/><span>Use at least 8 characters. Your password is stored as a secure hash.</span></div>
    <button className="button button-outline login-submit" type="button" onClick={onSignOut}>Sign out</button>
  </section></div>;
}

function CredentialModal({ notice, onClose }) {
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const value = `Email: ${notice.email}\nTemporary password: ${notice.password}`;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return <Modal title={notice.isReset ? 'Temporary password reset' : 'Login credentials created'} subtitle="This password is shown only once. Copy it and share it securely with the account holder." onClose={onClose}>
    <div className="credential-notice">
      <div className="settings-callout"><div className="settings-callout-icon"><ShieldCheck size={18}/></div><div><strong>{notice.active ? (notice.isReset ? 'Password reset · account active' : 'Account active') : (notice.isReset ? 'Password reset · account inactive' : 'Account created but inactive')}</strong><p>{notice.active ? (notice.forcePasswordChange ? 'The user must change this temporary password at first login.' : 'The account can sign in with these credentials.') : 'The user cannot sign in until an administrator activates the account.'}</p></div></div>
      <Field label="Login email"><input readOnly value={notice.email}/></Field>
      <Field label={notice.isReset ? 'New temporary password' : 'Temporary password'}><div className="credential-password"><input readOnly type={visible ? 'text' : 'password'} value={notice.password}/><button className="icon-button" type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <X size={16}/> : <ShieldCheck size={16}/>}</button></div></Field>
      <div className="modal-actions"><button type="button" className="button button-outline" onClick={copy}><Copy size={15}/>{copied ? 'Copied' : 'Copy credentials'}</button><button type="button" className="button button-primary" onClick={onClose}>Done <Check size={15}/></button></div>
      {!copied && <p className="form-footnote">Keep credentials private. Do not send them in a public chat or email group.</p>}
    </div>
  </Modal>;
}


function LoginScreen({ onSignIn, busy, error, clearError }) {
  const portalFromUrl = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('portal') : '';
  const initialPortal = rolePortals.find((portal) => portal.slug === portalFromUrl || portal.role === portalFromUrl)?.role || '';
  const [selectedRole, setSelectedRole] = useState(initialPortal);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const selectedPortal = rolePortalByRole[selectedRole];
  const SelectedRoleIcon = selectedPortal?.icon;
  const submit = (event) => { event.preventDefault(); onSignIn(email.trim(), password, selectedRole); };
  const choosePortal = (role) => {
    setSelectedRole(role);
    setEmail(''); setPassword(''); clearError();
    const portal = rolePortalByRole[role];
    if (portal) {
      const url = new URL(window.location.href);
      url.searchParams.set('portal', portal.slug);
      window.history.replaceState({}, '', url);
    }
  };
  const backToPortals = () => {
    setSelectedRole(''); setPassword(''); clearError();
    const url = new URL(window.location.href);
    url.searchParams.delete('portal');
    window.history.replaceState({}, '', url);
  };
  return <div className="login-shell">
    <section className={`login-card ${selectedPortal ? 'login-role-card' : 'login-picker-card'}`}>
      <div className="brand-mark large"><Activity size={27} /></div>
      <div className="login-eyebrow">MEDILAB CLINICAL INFORMATION SYSTEM</div>
      {!selectedPortal ? <>
        <h1>Choose your workspace</h1>
        <p className="login-description login-picker-description">Select the role assigned to your account. Each workspace has its own secure sign-in.</p>
        <div className="role-login-grid">
          {rolePortals.map((portal) => {
            const Icon = portal.icon;
            return <button type="button" key={portal.role} className={`role-login-card role-tone-${portal.tone}`} onClick={() => choosePortal(portal.role)}>
              <span className="role-login-icon"><Icon size={20}/></span>
              <span className="role-login-copy"><strong>{portal.label}</strong><small>{portal.short}</small></span>
              <ArrowRight size={16} className="role-login-arrow"/>
            </button>;
          })}
        </div>
        <div className="login-security"><ShieldCheck size={15}/><span>Role access is verified by the server. Your account must be assigned to the selected workspace.</span></div>
      </> : <>
        <button type="button" className="login-back-link" onClick={backToPortals}><ChevronLeft size={15}/> Change workspace</button>
        <div className={`selected-role-mark role-tone-${selectedPortal.tone}`}><SelectedRoleIcon size={22}/></div>
        <div className="login-role-caption">SECURE {selectedPortal.label.toUpperCase()} ACCESS</div>
        <h1>{selectedPortal.title}</h1>
        <p className="login-description">{selectedPortal.description}</p>
        <form onSubmit={submit} className="login-form">
          <label><span>Email address</span><input type="email" autoComplete="username" value={email} onChange={(e) => { setEmail(e.target.value); clearError(); }} placeholder="Enter your registered email" required /></label>
          <label><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); clearError(); }} placeholder="Enter your password" required /></label>
          {error && <div role="alert" className="login-error">{error}</div>}
          <button className="button button-primary login-submit" type="submit" disabled={busy}>{busy ? 'Signing in…' : `Sign in to ${selectedPortal.label}`} <ArrowRight size={16}/></button>
        </form>
        <div className="login-security"><ShieldCheck size={15}/><span>Server-verified role permissions. Patient accounts can only access records linked to their Patient ID.</span></div>
      </>}
      <div className="login-foot">Secure demo environment · Contact your MLDIS administrator for account access.</div>
    </section>
  </div>;
}

export default App;
