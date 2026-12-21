import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useNavigate, useParams } from "react-router-dom";
import {
  FaHistory,
  FaPaperPlane,
  FaMoneyBillWave,
  FaChevronLeft,
  FaChevronRight,
  FaUserCircle,
  FaChevronDown,
  FaSignOutAlt,
  FaWallet,
  FaArrowDown,
  FaArrowUp,
  FaCalendarAlt,
  FaTrashAlt,
  FaExclamationTriangle,
  FaSearch,
  FaBolt,
  FaCheck,
  FaTimes,
} from "react-icons/fa";
import { useAuth } from "../../context/Auth";
import Layout from "../../components/layout/Layout";

// ================= CONSTANTS =================

const API = import.meta.env.VITE_APP_BACKENDEXP;
const TRANSACTION_TYPES = [
  "Accommodation",
  "Advertisement",
  "Bag Stitching Charge",
  "Chemical Purchase",
  "Consumable Purchase",
  "Conveyance",
  "Donation",
  "Electricity",
  "Employee Welfare",
  "Firewood purchase",
  "Food Expenses",
  "FUEL EXPENSE (VEHICLES)",
  "Gift and presents",
  "Godown Rent",
  "Insurance Charges",
  "Laundry Expense",
  "Laundry Rent",
  "Loading & Unloading Expense",
  "Machinery Rent",
  "Medical Expenses",
  "Mess Expenses",
  "Office Expenses",
  "Office Rent",
  "OTHER EXPENSE",
  "Platform Expenses",
  "Pooja Expense",
  "Postage & Courier Charges",
  "POWER & FUEL (DIESEL FOR BOILER)",
  "PRINTING & STATIONERY",
  "REPAIR & MAINTENANCE",
  "Room Rent",
  "Spare Parts Purchase",
  "Staff Room Rent",
  "Staffing Services",
  "Subscription",
  "Tax & License Fee",
  "TELEPHONE & INTERNET CHARGES",
  "Transportation Charges",
  "Travelling Expenses",
  "Uniform Purchase",
  "Vehicle Insurance",
  "Vehicle Rent",
  "Vehicle Repair & Maintenance",
  "Vehicle Running Expense",
  "WASTE DISPOSAL",
  "Water Charges",
  "WORK PROMOTION EXPENSE",
];

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const INITIAL_FORM = { title: "", type: "", credit: "", debit: "" };

// ================= HELPERS =================

const getTodayStr = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const formatINR = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

const parseDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDate = (value) => {
  const d = parseDate(value);
  if (!d) return "";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const toAmount = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const sortTransactions = (items) =>
  [...items].sort((a, b) => {
    const dateDiff = (parseDate(a.date)?.getTime() || 0) - (parseDate(b.date)?.getTime() || 0);
    if (dateDiff !== 0) return dateDiff;

    const createdDiff =
      (parseDate(a.createdAt)?.getTime() || 0) - (parseDate(b.createdAt)?.getTime() || 0);
    if (createdDiff !== 0) return createdDiff;

    return String(a._id || "").localeCompare(String(b._id || ""));
  });

// ================= SEARCHABLE TYPE SELECT =================

const TypeSelector = ({ value, onChange, disabled }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const boxRef = useRef(null);
  const inputRef = useRef(null);

  const filtered = TRANSACTION_TYPES.filter((t) =>
    t.toLowerCase().includes(search.trim().toLowerCase())
  );

  useEffect(() => {
    const onOutsideClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const pickType = (type) => {
    onChange(type);
    setOpen(false);
    setSearch("");
  };

  return (
    <div
      ref={boxRef}
      className="relative min-w-0"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          setSearch("");
        }
        if (e.key === "Enter" && e.target === inputRef.current) {
          e.preventDefault();
          if (filtered.length === 1) pickType(filtered[0]);
        }
      }}
    >
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => {
          setOpen((prev) => !prev);
          setSearch("");
        }}
        className={`w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs sm:text-sm font-bold outline-none transition disabled:opacity-50 ${
          value
            ? "bg-indigo-50 border-indigo-200 text-indigo-700"
            : "bg-slate-50 border-slate-200 text-slate-500"
        } ${open ? "ring-4 ring-indigo-50 border-indigo-500" : "hover:border-indigo-300"}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <FaBolt className="shrink-0 text-indigo-500" />
          <span className="truncate">{value || "Select Type"}</span>
        </span>
        <FaChevronDown
          className={`text-[10px] shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="absolute bottom-full left-0 mb-2 w-full min-w-[220px] bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 p-2">
          <div className="relative">
            <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search type..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div className="mt-2 max-h-52 overflow-y-auto space-y-1">
            {filtered.length > 0 ? (
              filtered.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => pickType(type)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left text-sm transition ${
                    value === type
                      ? "bg-indigo-50 text-indigo-700 font-bold"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {type}
                  {value === type && <FaCheck className="text-xs" />}
                </button>
              ))
            ) : (
              <p className="text-xs text-slate-400 text-center py-4">No matching types</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ================= DASHBOARD =================

const Dashboarduser = () => {
  const navigate = useNavigate();
  const { email: routeEmail } = useParams();
  const [auth, setAuth] = useAuth();

  const [sites, setSites] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [form, setForm] = useState(INITIAL_FORM);
  const [transactionDate, setTransactionDate] = useState(getTodayStr);
  const [search, setSearch] = useState("");
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [profileOpen, setProfileOpen] = useState(false);

  const profileRef = useRef(null);

  const email = routeEmail || auth?.user?.email || "";

  const currentSite = useMemo(() => {
    const target = email.toLowerCase();
    return (
      sites.find((s) => String(s.email || "").toLowerCase() === target) ||
      (sites.length === 1 ? sites[0] : null)
    );
  }, [sites, email]);

  const fileno = currentSite?.fileno || auth?.user?.fileno || "";
  const siteName = currentSite?.sitename || currentSite?.site || auth?.user?.sitename || "";
  const displayName = currentSite?.name || auth?.user?.name || "User";

  // ================= FETCH DATA =================

  const fetchSite = useCallback(async () => {
    if (!email) {
      setSites([]);
      return;
    }
    try {
      const res = await axios.get(
        `${API}/api/v2/expenses/get-site-by-email/${encodeURIComponent(email)}`
      );
      const data = res.data?.sites ?? res.data;
      if (Array.isArray(data)) setSites(data);
      else if (data && typeof data === "object") setSites([data]);
      else setSites([]);
    } catch (err) {
      console.error("Fetch site error:", err);
      setSites([]);
      toast.error("Unable to load site");
    }
  }, [email]);

  const fetchTransactions = useCallback(async () => {
    if (!email) {
      setTransactions([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await axios.get(
        `${API}/api/v2/bills/getsitebills/${encodeURIComponent(email)}`
      );
      const data = res.data?.bills ?? res.data;
      setTransactions(Array.isArray(data) ? sortTransactions(data) : []);
    } catch (err) {
      console.error("Fetch transactions error:", err);
      setTransactions([]);
      toast.error("Failed to load transactions");
    } finally {
      setLoading(false);
    }
  }, [email]);

  useEffect(() => {
    fetchSite();
    fetchTransactions();
  }, [fetchSite, fetchTransactions]);

  useEffect(() => {
    const onOutsideClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  // ================= ACTIONS =================

  const handleLogout = () => {
    setProfileOpen(false);
    setAuth((prev) => ({ ...prev, user: null, token: "" }));
    localStorage.removeItem("auth");
    toast.success("Logout successfully");
    navigate("/");
  };

  const shiftMonth = (delta) => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const selectedYear = currentDate.getFullYear();
  const selectedMonth = currentDate.getMonth();

  const monthTransactions = useMemo(
    () =>
      sortTransactions(
        transactions.filter((item) => {
          const d = parseDate(item.date);
          return d && d.getFullYear() === selectedYear && d.getMonth() === selectedMonth;
        })
      ),
    [transactions, selectedYear, selectedMonth]
  );

  const openingBalance = useMemo(() => {
    const monthStart = new Date(selectedYear, selectedMonth, 1);
    return transactions
      .filter((item) => {
        const d = parseDate(item.date);
        return d && d < monthStart;
      })
      .reduce((sum, item) => sum + toAmount(item.credit) - toAmount(item.debit), 0);
  }, [transactions, selectedYear, selectedMonth]);

  const totalCredit = useMemo(
    () => monthTransactions.reduce((sum, item) => sum + toAmount(item.credit), 0),
    [monthTransactions]
  );

  const totalDebit = useMemo(
    () => monthTransactions.reduce((sum, item) => sum + toAmount(item.debit), 0),
    [monthTransactions]
  );

  const closingBalance = openingBalance + totalCredit - totalDebit;

  const rowsWithBalance = useMemo(() => {
    let running = openingBalance;
    return monthTransactions.map((item) => {
      running += toAmount(item.credit) - toAmount(item.debit);
      return { ...item, runningBalance: running };
    });
  }, [monthTransactions, openingBalance]);

  const latestId = rowsWithBalance[rowsWithBalance.length - 1]?._id;

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rowsWithBalance;
    return rowsWithBalance.filter(
      (item) =>
        String(item.title || "").toLowerCase().includes(q) ||
        String(item.type || "").toLowerCase().includes(q)
    );
  }, [rowsWithBalance, search]);

  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === "credit" && Number(value) > 0) next.debit = "";
      if (name === "debit" && Number(value) > 0) next.credit = "";
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (!email) return toast.error("User email is missing");
    if (!fileno) return toast.error("Site file number is missing");
    if (!form.title.trim()) return toast.error("Enter a transaction title");
    if (!form.type) return toast.error("Select a transaction type");
    if (!transactionDate) return toast.error("Select a transaction date");

    const credit = Number(form.credit || 0);
    const debit = Number(form.debit || 0);

    if (!Number.isFinite(credit) || !Number.isFinite(debit) || credit < 0 || debit < 0) {
      return toast.error("Enter a valid amount");
    }
    if (credit <= 0 && debit <= 0) {
      return toast.error("Enter a credit or debit amount");
    }
    if (credit > 0 && debit > 0) {
      return toast.error("Enter either credit or debit, not both");
    }

    try {
      setSubmitting(true);
      await axios.post(`${API}/api/v2/bills/createbill`, {
        fileno,
        site: siteName,
        email,
        date: transactionDate,
        title: form.title.trim(),
        type: form.type,
        credit,
        debit,
      });

      setForm(INITIAL_FORM);
      await fetchTransactions();

      const savedDate = parseDate(transactionDate);
      if (savedDate) {
        setCurrentDate(new Date(savedDate.getFullYear(), savedDate.getMonth(), 1));
      }
      setSearch("");
      toast.success("Transaction added successfully!");
    } catch (err) {
      console.error("Create transaction error:", err);
      toast.error(err?.response?.data?.message || "Failed to add transaction");
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?._id || deletingId) return;
    const id = deleteTarget._id;

    try {
      setDeletingId(id);
      await axios.delete(`${API}/api/v2/bills/delete-bill/${id}`);
      setTransactions((prev) => prev.filter((item) => item._id !== id));
      toast.success("Transaction deleted successfully");
    } catch (err) {
      console.error("Delete transaction error:", err);
      toast.error(err?.response?.data?.message || "Failed to delete transaction");
    } finally {
      setDeletingId(null);
      setDeleteTarget(null);
    }
  };

  // ================= UI =================

  return (
    <Layout title={`Dashboard - ${auth?.user?.name || "User"}`}>
      <div className="min-h-screen bg-[#f4f6fb] text-slate-800 pb-64 sm:pb-40 relative">
        <div className="max-w-6xl mx-auto px-2.5 sm:px-6 py-4 sm:py-7 space-y-4">
          {/* Header */}
          <div className="relative bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm">
            <div className="absolute top-0 left-0 w-1.5 h-full bg-indigo-600 rounded-l-3xl" />
            <div className="flex items-center justify-between gap-3 p-4 sm:p-6">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <FaWallet className="text-lg sm:text-xl" />
                  </div>
                  <div>
                    <h1 className="text-lg sm:text-2xl font-black tracking-tight text-slate-900">
                      Cashbook
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 font-medium">
                      Transaction Management
                    </p>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-500 mt-3">
                  Welcome, <span className="font-bold text-slate-800">{displayName}</span>
                </p>
                {siteName && <p className="text-[11px] text-slate-400 mt-0.5">{siteName}</p>}
                {fileno && (
                  <p className="text-[11px] text-indigo-600 font-semibold mt-1">
                    File No: {fileno}
                  </p>
                )}
              </div>

              {/* Profile Menu */}
              <div className="relative shrink-0" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => setProfileOpen((prev) => !prev)}
                  className="flex items-center gap-2 bg-slate-50 hover:bg-indigo-50 border border-slate-200 rounded-xl px-3 py-2.5 transition"
                >
                  <FaUserCircle className="text-xl sm:text-2xl text-indigo-600" />
                  <span className="hidden sm:block text-sm font-bold max-w-[120px] truncate">
                    {auth?.user?.name || "Account"}
                  </span>
                  <FaChevronDown
                    className={`text-[10px] text-slate-500 transition-transform ${
                      profileOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 top-full mt-2 w-60 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden">
                    <div className="p-4 bg-gradient-to-br from-indigo-600 to-violet-700 text-white">
                      <p className="font-bold text-sm break-words">{auth?.user?.name}</p>
                      <p className="text-[11px] text-indigo-100 break-all">{email}</p>
                    </div>
                    <div className="p-2">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-red-600 hover:bg-red-50 font-bold text-sm"
                      >
                        <FaSignOutAlt />
                        Logout
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Month Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Overview</p>
              <h2 className="text-lg sm:text-xl font-black text-slate-800 mt-1">Monthly Summary</h2>
            </div>

            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2 py-2 shadow-sm">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="w-8 h-8 rounded-lg hover:bg-indigo-50 text-slate-500 hover:text-indigo-600 flex items-center justify-center"
              >
                <FaChevronLeft className="text-xs" />
              </button>
              <p className="text-center min-w-[115px] text-xs sm:text-sm font-black text-slate-800">
                {MONTH_NAMES[selectedMonth]} {selectedYear}
              </p>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="w-8 h-8 rounded-lg hover:bg-indigo-50 text-slate-500 hover:text-indigo-600 flex items-center justify-center"
              >
                <FaChevronRight className="text-xs" />
              </button>
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            <div className="bg-white border border-green-100 rounded-2xl p-2.5 sm:p-5 shadow-sm">
              <div className="flex items-center gap-1.5 mb-2">
                <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-xl bg-green-50 text-green-600 flex items-center justify-center shrink-0">
                  <FaArrowDown />
                </div>
                <p className="text-[10px] sm:text-sm font-bold text-slate-500">Credit</p>
              </div>
              <h3 className="text-[11px] sm:text-xl font-black text-green-600 break-all">
                {formatINR(totalCredit)}
              </h3>
              <p className="hidden sm:block text-[11px] text-slate-400 mt-1">Total received</p>
            </div>

            <div className="bg-white border border-red-100 rounded-2xl p-2.5 sm:p-5 shadow-sm">
              <div className="flex items-center gap-1.5 mb-2">
                <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <FaArrowUp />
                </div>
                <p className="text-[10px] sm:text-sm font-bold text-slate-500">Debit</p>
              </div>
              <h3 className="text-[11px] sm:text-xl font-black text-red-600 break-all">
                {formatINR(totalDebit)}
              </h3>
              <p className="hidden sm:block text-[11px] text-slate-400 mt-1">Total spent</p>
            </div>

            <div className="bg-gradient-to-br from-indigo-600 to-violet-700 rounded-2xl p-2.5 sm:p-5 shadow-lg shadow-indigo-200 text-white">
              <div className="flex items-center gap-1.5 mb-2">
                <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <FaWallet />
                </div>
                <p className="text-[10px] sm:text-sm font-bold text-indigo-100">Balance</p>
              </div>
              <h3 className="text-[11px] sm:text-xl font-black break-all">
                {formatINR(closingBalance)}
              </h3>
              <p className="hidden sm:block text-[11px] text-indigo-100 mt-1">
                Includes opening balance
              </p>
            </div>
          </div>

          {/* Transaction History */}
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <FaHistory className="text-lg" />
                  </div>
                  <div>
                    <h2 className="font-black text-sm sm:text-lg text-slate-800">
                      Transaction History
                    </h2>
                    <p className="text-[10px] sm:text-xs text-slate-400 mt-0.5">
                      {MONTH_NAMES[selectedMonth]} {selectedYear}
                    </p>
                  </div>
                </div>
                <div className="bg-indigo-50 text-indigo-700 rounded-lg px-3 py-1.5 text-xs font-black">
                  {visibleRows.length} Bills
                </div>
              </div>

              <div className="mt-4 relative">
                <FaSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
                <input
                  type="text"
                  placeholder="Search by title or transaction type..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-10 py-3 text-sm outline-none focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 transition"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <FaTimes />
                  </button>
                )}
              </div>
            </div>

            {/* Opening Balance */}
            <div className="flex items-center justify-between gap-3 px-3 sm:px-5 py-3 bg-blue-50 border-b border-blue-100">
              <div>
                <p className="text-xs sm:text-sm font-black text-blue-800">Opening Balance</p>
                <p className="text-[10px] sm:text-xs text-blue-600 mt-0.5">
                  Previous month&apos;s closing balance
                </p>
              </div>
              <p className="text-xs sm:text-base font-black text-blue-800 whitespace-nowrap">
                {formatINR(openingBalance)}
              </p>
            </div>

            {/* Desktop Header */}
            <div className="hidden sm:grid grid-cols-[90px_minmax(0,2fr)_90px_90px_100px_45px] gap-3 bg-slate-50 px-5 py-3 text-[11px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-100 items-center">
              <div>Date</div>
              <div>Transaction Details</div>
              <div className="text-right">Credit</div>
              <div className="text-right">Debit</div>
              <div className="text-right">Balance</div>
              <div className="text-center">Action</div>
            </div>

            {/* Rows */}
            <div className="divide-y divide-slate-100">
              {loading ? (
                <div className="py-16 text-center">
                  <div className="w-9 h-9 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin mx-auto" />
                  <p className="text-sm text-slate-400 mt-4">Loading transactions...</p>
                </div>
              ) : visibleRows.length === 0 ? (
                <div className="py-16 text-center px-4">
                  <div className="w-16 h-16 rounded-2xl bg-slate-50 flex items-center justify-center mx-auto mb-3">
                    <FaMoneyBillWave className="text-2xl text-slate-300" />
                  </div>
                  <h3 className="font-bold text-slate-700">No Transactions Found</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {search
                      ? "No matching transactions found."
                      : `No bills available for ${MONTH_NAMES[selectedMonth]} ${selectedYear}.`}
                  </p>
                </div>
              ) : (
                visibleRows.map((item) => {
                  const credit = toAmount(item.credit);
                  const debit = toAmount(item.debit);
                  const isLatest = item._id === latestId;

                  return (
                    <div
                      key={item._id}
                      className={`transition-colors hover:bg-slate-50 ${
                        isLatest ? "bg-indigo-50/40" : "bg-white"
                      }`}
                    >
                      {/* Desktop */}
                      <div className="hidden sm:grid grid-cols-[90px_minmax(0,2fr)_90px_90px_100px_45px] gap-3 items-center px-5 py-4">
                        <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold">
                          <FaCalendarAlt className="text-slate-300 shrink-0" />
                          {formatDate(item.date)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-800 break-words">
                            {item.title || "Untitled Transaction"}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            {item.type && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 px-2 py-0.5 rounded-md">
                                <FaBolt className="text-[8px]" />
                                {item.type}
                              </span>
                            )}
                            {isLatest && (
                              <span className="text-[9px] font-black uppercase bg-green-50 text-green-700 px-2 py-0.5 rounded-md">
                                Latest Entry
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right text-sm font-bold text-green-600 break-words">
                          {credit > 0 ? formatINR(credit) : "-"}
                        </div>
                        <div className="text-right text-sm font-bold text-red-600 break-words">
                          {debit > 0 ? formatINR(debit) : "-"}
                        </div>
                        <div className="text-right text-sm font-black text-slate-800 break-words">
                          {formatINR(item.runningBalance)}
                        </div>
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title="Delete transaction"
                            className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition"
                          >
                            <FaTrashAlt className="text-xs" />
                          </button>
                        </div>
                      </div>

                      {/* Mobile */}
                      <div className="sm:hidden px-3 py-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-800 break-words">
                              {item.title || "Untitled"}
                            </p>
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              {item.type && (
                                <span className="text-[9px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-md">
                                  {item.type}
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400">
                                {formatDate(item.date)}
                              </span>
                              {isLatest && (
                                <span className="text-[9px] font-bold bg-green-50 text-green-700 px-2 py-0.5 rounded-md">
                                  Latest
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p
                              className={`text-xs font-black ${
                                credit > 0 ? "text-green-600" : "text-red-600"
                              }`}
                            >
                              {credit > 0 ? `+${formatINR(credit)}` : `-${formatINR(debit)}`}
                            </p>
                            <p className="text-[10px] font-bold text-slate-500 mt-1">
                              Bal: {formatINR(item.runningBalance)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title="Delete transaction"
                            className="w-7 h-7 shrink-0 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center"
                          >
                            <FaTrashAlt className="text-[10px]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {!loading && (
              <div className="bg-slate-50 border-t border-slate-200 px-4 sm:px-5 py-3 flex justify-between items-center">
                <span className="text-xs font-bold text-slate-500">Closing Balance</span>
                <span className="text-xs sm:text-sm font-black text-indigo-700">
                  {formatINR(closingBalance)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Delete Modal */}
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 max-w-sm w-full p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto text-xl">
                <FaExclamationTriangle />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  Delete Transaction?
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 mt-1 px-2 break-words">
                  Are you sure you want to delete{" "}
                  <span className="font-bold text-slate-800">&quot;{deleteTarget.title}&quot;</span>?
                  This action cannot be undone.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  disabled={!!deletingId}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDelete}
                  disabled={!!deletingId}
                  className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-50"
                >
                  {deletingId ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Fixed Transaction Composer */}
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-[0_-8px_30px_rgba(15,23,42,0.08)]">
          <form onSubmit={handleSubmit} className="max-w-6xl mx-auto p-2.5 sm:p-4">
            <div className="flex items-center justify-between mb-2 gap-2">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <FaPaperPlane className="text-[10px]" />
                </div>
                <span className="text-xs font-black text-slate-800">New Transaction</span>
              </div>

              {/* <input
                type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                required
                disabled={submitting}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 outline-none focus:border-indigo-500"
              /> */}
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[180px_minmax(0,1fr)_120px_120px_auto] gap-2 sm:gap-3">
              <div className="col-span-2 sm:col-span-1">
                <TypeSelector
                  value={form.type}
                  disabled={submitting}
                  onChange={(type) => setForm((prev) => ({ ...prev, type }))}
                />
              </div>

              <input
                type="text"
                name="title"
                value={form.title}
                onChange={handleFormChange}
                placeholder="Enter transaction title..."
                required
                disabled={submitting}
                className="col-span-2 sm:col-span-1 min-w-0 bg-slate-50 border border-slate-200 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold outline-none focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 transition"
              />

              <input
                type="number"
                name="credit"
                value={form.credit}
                onChange={handleFormChange}
                placeholder="Credit ₹"
                min="0"
                step="0.01"
                disabled={submitting}
                className="min-w-0 w-full bg-green-50/50 border border-green-200 rounded-xl px-3 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-green-700 outline-none focus:border-green-500 focus:ring-4 focus:ring-green-50"
              />

              <input
                type="number"
                name="debit"
                value={form.debit}
                onChange={handleFormChange}
                placeholder="Debit ₹"
                min="0"
                step="0.01"
                disabled={submitting}
                className="min-w-0 w-full bg-red-50/50 border border-red-200 rounded-xl px-3 py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-red-600 outline-none focus:border-red-500 focus:ring-4 focus:ring-red-50"
              />

              <button
                type="submit"
                disabled={submitting || loading}
                className="col-span-2 sm:col-span-1 px-5 sm:px-7 py-2.5 sm:py-3 rounded-xl sm:rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-black flex items-center justify-center gap-2 shadow-lg shadow-indigo-200 transition-all disabled:opacity-50"
              >
                <FaPaperPlane />
                {submitting ? "Adding..." : "Add"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
};

export default Dashboarduser;