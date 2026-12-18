
import React, { useState, useEffect, useMemo } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { useAuth } from "../../context/Auth";
import { useParams } from "react-router-dom";
import Layout from "../../components/layout/Layout";
import {
  FaHistory,
  FaPaperPlane,
  FaMoneyBillWave,
  FaChevronLeft,
  FaChevronRight,
} from "react-icons/fa";

// Today's date
const todayStr = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(date.getDate()).padStart(2, "0")}`;
};

// Currency format
const formatINR = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

// Date format
const formatDate = (date) => {
  if (!date) return "";

  const parsed = new Date(date);
  if (isNaN(parsed.getTime())) return "";

  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const Cashbookadmin = () => {
  const [auth] = useAuth();
  const { email } = useParams();

  const fileno = auth?.user?.fileno || "";
  const site = auth?.user?.sitename || auth?.user?.site || "";
  const entryEmail = email || auth?.user?.email || "";

  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    title: "",
    credit: "",
    debit: "",
  });

  const [search, setSearch] = useState("");
  const [currentDate, setCurrentDate] = useState(new Date());

  const monthNames = [
    "January", "February", "March", "April",
    "May", "June", "July", "August",
    "September", "October", "November", "December",
  ];

  // FETCH TRANSACTIONS
  const fetchTransactions = async () => {
    try {
      setLoading(true);

      const res = await axios.get(
        `${import.meta.env.VITE_APP_BACKENDEXP}/api/v2/bills/getsitebills/${email}`
      );

      const data = res.data.bills || res.data;
      setTransactions(Array.isArray(data) ? data : []);
    } catch (error) {
      console.log(error);
      setTransactions([]);
      toast.error("Failed to load transactions");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, [email, fileno]);

  // MONTH NAVIGATION
  const handlePrevMonth = () => {
    setCurrentDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
    );
  };

  const handleNextMonth = () => {
    setCurrentDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
    );
  };

  const selectedYear = currentDate.getFullYear();
  const selectedMonth = currentDate.getMonth();

  const monthStart = new Date(selectedYear, selectedMonth, 1);
  const nextMonthStart = new Date(selectedYear, selectedMonth + 1, 1);

  // PREVIOUS MONTH BALANCE + CURRENT MONTH CALCULATION
  const calculations = useMemo(() => {
    let openingBalance = 0;
    let totalCredit = 0;
    let totalDebit = 0;

    const monthTransactions = [];

    transactions.forEach((item, index) => {
      const itemDate = new Date(item.date);

      if (isNaN(itemDate.getTime())) return;

      const credit = Number(item.credit) || 0;
      const debit = Number(item.debit) || 0;

      // All transactions before selected month
      if (itemDate < monthStart) {
        openingBalance += credit - debit;
      }

      // Selected month's transactions
      if (itemDate >= monthStart && itemDate < nextMonthStart) {
        totalCredit += credit;
        totalDebit += debit;

        monthTransactions.push({
          ...item,
          _key: item._id || `${item.date}-${index}`,
          _originalIndex: index,
          _timestamp: itemDate.getTime(),
        });
      }
    });

    // Calculate running balance in chronological order
    const chronological = [...monthTransactions].sort(
      (a, b) => a._timestamp - b._timestamp ||
        a._originalIndex - b._originalIndex
    );

    let runningBalance = openingBalance;
    const balanceMap = {};

    chronological.forEach((item) => {
      runningBalance +=
        (Number(item.credit) || 0) - (Number(item.debit) || 0);

      balanceMap[item._key] = runningBalance;
    });

    const closingBalance = openingBalance + totalCredit - totalDebit;

    return {
      openingBalance,
      totalCredit,
      totalDebit,
      closingBalance,
      monthTransactions,
      balanceMap,
    };
  }, [transactions, selectedYear, selectedMonth]);

  // SEARCH CURRENT MONTH
  const filteredTransactions = calculations.monthTransactions.filter(
    (item) =>
      item.title?.toLowerCase().includes(search.toLowerCase())
  );

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  // ADD TRANSACTION
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.title.trim()) {
      return toast.error("Enter transaction title");
    }

    const creditVal = Number(form.credit) || 0;
    const debitVal = Number(form.debit) || 0;

    if (creditVal === 0 && debitVal === 0) {
      return toast.error("Enter either a credit or debit amount");
    }

    if (creditVal > 0 && debitVal > 0) {
      return toast.error("Enter either Credit or Debit, not both");
    }

    try {
      setSubmitting(true);

      // IMPORTANT: Include all site details
      const payload = {
        fileno: fileno,
        email: entryEmail,
        site: site,
        date: todayStr(),
        title: form.title.trim(),
        credit: creditVal,
        debit: debitVal,
      };

      const res = await axios.post(
        `${import.meta.env.VITE_APP_BACKENDEXP}/api/v2/bills/createbill`,
        payload
      );

      const newBill = res.data.bill || res.data;

      setTransactions((prev) => [newBill, ...prev]);

      setForm({
        title: "",
        credit: "",
        debit: "",
      });

      toast.success("Transaction added successfully!");
    } catch (error) {
      console.log(error);
      toast.error(
        error?.response?.data?.message || "Failed to add bill"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout title={`Cashbook - ${auth?.user?.name || "User"}`}>
      <div className="min-h-screen bg-slate-100 p-2 sm:p-6 pb-24">

        <div className="max-w-5xl mx-auto space-y-3 sm:space-y-4">

          {/* HEADER */}
          <div className="bg-white p-3 sm:p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row justify-between items-center gap-3">

            <div>
              <h1 className="text-lg sm:text-2xl font-black text-slate-800">
                Cashbook
              </h1>

              <p className="text-[11px] sm:text-xs text-slate-500">
                Name: {transactions.email}
              </p>

              <p className="text-[10px] text-slate-400">
                Site: {site} | File No: {fileno}
              </p>
            </div>

            {/* MONTH SELECTOR */}
            <div className="flex items-center gap-3 bg-slate-100 px-3 py-1.5 rounded-xl">

              <button
                onClick={handlePrevMonth}
                className="p-1.5 text-slate-600 hover:text-blue-600"
              >
                <FaChevronLeft className="text-xs" />
              </button>

              <span className="font-bold text-xs sm:text-sm text-slate-800 min-w-[110px] text-center">
                {monthNames[selectedMonth]} {selectedYear}
              </span>

              <button
                onClick={handleNextMonth}
                className="p-1.5 text-slate-600 hover:text-blue-600"
              >
                <FaChevronRight className="text-xs" />
              </button>

            </div>
          </div>

          {/* BALANCE SUMMARY */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4">

            {/* OPENING BALANCE */}
            <div className="bg-white p-3 rounded-xl shadow-sm">
              <p className="text-[10px] sm:text-xs text-slate-500 font-semibold">
                Opening Balance
              </p>

              <h2 className={`text-sm sm:text-lg font-black mt-1 truncate ${
                calculations.openingBalance >= 0
                  ? "text-blue-600"
                  : "text-red-600"
              }`}>
                {formatINR(calculations.openingBalance)}
              </h2>

              <p className="text-[9px] text-slate-400">
                Previous months
              </p>
            </div>

            {/* CREDIT */}
            <div className="bg-white p-3 rounded-xl shadow-sm">
              <p className="text-[10px] sm:text-xs text-slate-500 font-semibold">
                Monthly Credit
              </p>

              <h2 className="text-sm sm:text-lg font-black text-green-600 mt-1 truncate">
                {formatINR(calculations.totalCredit)}
              </h2>
            </div>

            {/* DEBIT */}
            <div className="bg-white p-3 rounded-xl shadow-sm">
              <p className="text-[10px] sm:text-xs text-slate-500 font-semibold">
                Monthly Debit
              </p>

              <h2 className="text-sm sm:text-lg font-black text-red-600 mt-1 truncate">
                {formatINR(calculations.totalDebit)}
              </h2>
            </div>

            {/* CLOSING BALANCE */}
            <div className="bg-blue-600 p-3 rounded-xl shadow-sm text-white">
              <p className="text-[10px] sm:text-xs text-blue-100 font-semibold">
                Closing Balance
              </p>

              <h2 className="text-sm sm:text-lg font-black mt-1 truncate">
                {formatINR(calculations.closingBalance)}
              </h2>

              <p className="text-[9px] text-blue-100">
                Current balance
              </p>
            </div>

          </div>

          {/* LEDGER */}
          <div className="bg-white rounded-2xl shadow-sm overflow-hidden p-3 sm:p-4 space-y-3">

            <div className="flex justify-between items-center bg-slate-800 text-white p-3 rounded-xl">

              <div className="flex items-center gap-2">
                <FaHistory />

                <span className="font-bold text-xs sm:text-sm">
                  Transactions ({monthNames[selectedMonth]} {selectedYear})
                </span>
              </div>

              <span className="text-[11px] text-slate-300">
                {filteredTransactions.length} items
              </span>

            </div>

            {/* SEARCH */}
            <input
              type="text"
              placeholder="Search this month..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm outline-none focus:border-blue-500"
            />

            {/* OPENING BALANCE ROW */}
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 flex justify-between items-center">
              <div>
                <p className="text-xs font-bold text-blue-800">
                  Previous Month Balance
                </p>

                <p className="text-[10px] text-blue-500">
                  Opening balance
                </p>
              </div>

              <p className="text-sm font-black text-blue-700">
                {formatINR(calculations.openingBalance)}
              </p>
            </div>

            {/* TABLE */}
            <div className="min-h-[220px] max-h-[450px] overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">

              <div className="hidden sm:grid grid-cols-5 bg-slate-50 p-2.5 text-xs font-bold text-slate-600 sticky top-0 z-10">
                <div>Date</div>
                <div>Title</div>
                <div className="text-right">Credit</div>
                <div className="text-right">Debit</div>
                <div className="text-right">Balance</div>
              </div>

              {loading ? (
                <div className="text-center py-10 text-slate-400 text-xs">
                  Loading ledger...
                </div>
              ) : filteredTransactions.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <FaMoneyBillWave className="mx-auto text-3xl mb-2 text-slate-300" />

                  <p className="text-xs font-medium">
                    No transactions found for {monthNames[selectedMonth]} {selectedYear}
                  </p>
                </div>
              ) : (
                filteredTransactions.map((item) => {
                  const credit = Number(item.credit) || 0;
                  const debit = Number(item.debit) || 0;
                  const runningBalance = calculations.balanceMap[item._key] ?? 0;

                  return (
                    <div key={item._key}>

                      {/* DESKTOP */}
                      <div className="hidden sm:grid grid-cols-5 p-2.5 text-xs sm:text-sm items-center hover:bg-slate-50 transition">

                        <div className="text-slate-500 font-medium">
                          {formatDate(item.date)}
                        </div>

                        <div className="text-slate-800 font-bold truncate pr-2">
                          {item.title}
                        </div>

                        <div className="text-right text-green-600 font-semibold">
                          {credit > 0 ? formatINR(credit) : "-"}
                        </div>

                        <div className="text-right text-red-600 font-semibold">
                          {debit > 0 ? formatINR(debit) : "-"}
                        </div>

                        <div className={`text-right font-black ${
                          runningBalance >= 0
                            ? "text-slate-700"
                            : "text-red-600"
                        }`}>
                          {formatINR(runningBalance)}
                        </div>

                      </div>

                      {/* MOBILE */}
                      <div className="sm:hidden p-3 flex justify-between items-center hover:bg-slate-50">

                        <div className="space-y-1">
                          <p className="font-bold text-xs text-slate-800">
                            {item.title}
                          </p>

                          <p className="text-[10px] text-slate-400">
                            {formatDate(item.date)}
                          </p>

                          <p className="text-[10px] text-slate-500">
                            Balance: {formatINR(runningBalance)}
                          </p>
                        </div>

                        <div className="text-right">

                          <p className={`font-black text-xs ${
                            credit > 0
                              ? "text-green-600"
                              : "text-red-600"
                          }`}>
                            {credit > 0
                              ? `+${formatINR(credit)}`
                              : `-${formatINR(debit)}`}
                          </p>

                          <span className="text-[9px] text-slate-400 uppercase tracking-wider">
                            {credit > 0 ? "Credit" : "Debit"}
                          </span>

                        </div>
                      </div>

                    </div>
                  );
                })
              )}

            </div>

            {/* CLOSING BALANCE FOOTER */}
            <div className="bg-slate-800 rounded-xl p-3 flex justify-between items-center text-white">

              <div>
                <p className="text-xs font-bold">
                  Closing Balance
                </p>

                <p className="text-[10px] text-slate-400">
                  Opening + Credit - Debit
                </p>
              </div>

              <p className="text-base sm:text-lg font-black">
                {formatINR(calculations.closingBalance)}
              </p>

            </div>

          </div>

          {/* ADD TRANSACTION */}
          {auth?.user?.role !== 3 && (
            <form
              onSubmit={handleSubmit}
              className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 p-2 sm:p-4 shadow-lg sm:relative sm:rounded-2xl sm:shadow-sm"
            >

              <div className="max-w-5xl mx-auto flex items-center gap-1.5 sm:gap-2">

                <input
                  type="text"
                  name="title"
                  value={form.title}
                  onChange={handleChange}
                  placeholder="Transaction title..."
                  required
                  className="flex-1 min-w-0 border border-slate-200 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-semibold outline-none focus:border-blue-500"
                />

                <input
                  type="number"
                  name="credit"
                  value={form.credit}
                  onChange={handleChange}
                  placeholder="₹ Cr"
                  min="0"
                  step="0.01"
                  className="w-20 sm:w-28 border border-slate-200 rounded-xl px-2 sm:px-3 py-2.5 text-xs sm:text-sm font-semibold outline-none focus:border-green-500 text-green-700"
                />

                <input
                  type="number"
                  name="debit"
                  value={form.debit}
                  onChange={handleChange}
                  placeholder="₹ Dr"
                  min="0"
                  step="0.01"
                  className="w-20 sm:w-28 border border-slate-200 rounded-xl px-2 sm:px-3 py-2.5 text-xs sm:text-sm font-semibold outline-none focus:border-red-500 text-red-600"
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-10 h-10 sm:w-auto sm:px-5 sm:py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-md transition disabled:bg-slate-400 shrink-0"
                  title="Send Transaction"
                >
                  <FaPaperPlane className="text-xs sm:text-sm" />

                  <span className="hidden sm:inline text-xs">
                    {submitting ? "Sending..." : "Add"}
                  </span>
                </button>

              </div>

            </form>
          )}

        </div>
      </div>
    </Layout>
  );
};

export default Cashbookadmin;
