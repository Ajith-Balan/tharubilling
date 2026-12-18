import React, { useState, useEffect } from "react";
import Layout from "../../components/layout/Layout";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../context/Auth";
import axios from "axios";
import AdminMenu from "../../components/layout/AdminMenu";
import { FaEdit, FaSave, FaTrash, FaTimes, FaPlus, FaFileInvoiceDollar, FaEye, FaEyeSlash, FaCopy } from "react-icons/fa";
import { Info, Edit2, Plus, X, Check } from 'lucide-react';
import { toast } from "react-toastify";
import BackButton from "../../components/layout/BackButton";

const Billdetails = () => {
  const [auth] = useAuth();
  const [bills, setBills] = useState([]);
  const [contract, setContract] = useState({});
  const [editId, setEditId] = useState(null);
  const [editedData, setEditedData] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(true);

  // Popover state tracking: stores ID of the bill whose remarks popup is open
  const [openRemarksId, setOpenRemarksId] = useState(null);
  const [isEditingRemarks, setIsEditingRemarks] = useState(false);
  const [remarksInput, setRemarksInput] = useState("");

  const { fileno } = useParams();

  // 1. Identify schema fields to exclude from dynamic column parsing (Added penaltyremarks here)
  const staticKeys = [
    "_id", "einvoicedate", "billno", "billfrom", "billto","type",
    "billpassdt", "status", "_isCustomStatus", "__v", "createdAt", "updatedAt", "fileno", "sendmail", "penaltyremarks", "penalty"
  ];

  // 2. Compute dynamic columns natively by scanning top-level schemas + the customFields object
  const getDynamicKeys = () => {
    const allKeys = new Set();
    
    bills.forEach((bill) => {
      Object.keys(bill).forEach((key) => {
        if (!staticKeys.includes(key) && key !== "customFields") {
          allKeys.add(key);
        }
      });
      if (bill.customFields && typeof bill.customFields === "object") {
        Object.keys(bill.customFields).forEach((key) => {
          if (!staticKeys.includes(key)) {
            allKeys.add(key);
          }
        });
      }
    });

    return Array.from(allKeys).map((key) => {
      const isNumeric = bills.some((bill) => {
        const val = bill[key] !== undefined ? bill[key] : (bill.customFields ? bill.customFields[key] : undefined);
        return val !== undefined && val !== null && val !== "" && !isNaN(Number(val));
      });

      const label = key
        .replace(/([A-Z])/g, " $1")
        .replace(/_/g, " ")
        .replace(/^./, (str) => str.toUpperCase())
        .trim();

      return { key, label, isNumeric };
    });
  };

  const dynamicKeys = getDynamicKeys();

  const fetchBills = async () => {
    try {
      setLoading(true);
      const res = await axios.get(
        `${import.meta.env.VITE_APP_BACKEND}/api/v1/bills/getcontractbills/${fileno}`
      );
      const sortedBills = (res.data.bills || []).sort(
        (a, b) => new Date(b.einvoicedate || b.billfrom || b.month + "-01") - new Date(a.einvoicedate || a.billfrom || a.month + "-01")
      );
      setBills(sortedBills);
    } catch (err) {
      console.error("Error fetching bills:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchContract = async () => {
    try {
      const res = await axios.get(
        `${import.meta.env.VITE_APP_BACKEND}/api/v1/contracts/get-contract-by-fileno/${fileno}`
      );
      const contractData = Array.isArray(res.data) ? res.data[0] : res.data;
      setContract(contractData || {});
    } catch (err) {
      console.error("Error fetching contract:", err);
    }
  };

  useEffect(() => {
    if (auth?.user) {
      fetchBills();
      fetchContract();
    }
  }, [auth?.user, fileno]);

  const formatDate = (date) => {
    if (!date) return "N/A";
    return new Date(date).toLocaleDateString("en-GB").replace(/\//g, "-");
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this bill?")) return;
    try {
      await axios.delete(
        `${import.meta.env.VITE_APP_BACKEND}/api/v1/bills/delete-bill/${id}`
      );
      toast.success("Bill Deleted Successfully");
      fetchBills();
    } catch {
      toast.error("Error deleting bill");
    }
  };

  const handleEditClick = (bill) => {
    setEditId(bill._id);
    
const hasPassedAmount = Number(bill.amountpssd) > 0;

const baseEdits = {
  einvoicedate: bill.einvoicedate ? bill.einvoicedate.split("T")[0] : "",
  billno: bill.billno || "",
  billfrom: bill.billfrom ? bill.billfrom.split("T")[0] : "",
  billto: bill.billto ? bill.billto.split("T")[0] : "",
  billpassdt: bill.billpassdt ? bill.billpassdt.split("T")[0] : "",
  
  // Automatically set status to PASSED if amountpssd > 0
  status: hasPassedAmount ? "PASSED" : (bill.status || ""),
  amountpssd: bill.amountpssd ?? 0,
  
  penalty: bill.penalty ?? 0,
  penaltyremarks: bill.penaltyremarks || "",
  customFields: { ...(bill.customFields || {}) },
  _isCustomStatus: false // Ensures it defaults to the dropdown list view
};

    dynamicKeys.forEach((col) => {
      if (bill.customFields && bill.customFields[col.key] !== undefined) {
        baseEdits.customFields[col.key] = bill.customFields[col.key];
      } else {
        baseEdits[col.key] = bill[col.key] ?? (col.isNumeric ? 0 : "");
      }
    });

    setEditedData(baseEdits);
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    
    if (editedData.customFields && editedData.customFields[name] !== undefined) {
      setEditedData({
        ...editedData,
        customFields: {
          ...editedData.customFields,
          [name]: value
        }
      });
    } else {
      setEditedData({ ...editedData, [name]: value });
    }
  };

  const handleCancelEdit = () => {
    setEditId(null);
  };

  const handleSaveClick = async (id) => {
    if (!window.confirm("Are you sure you want to Update this bill?")) return;
    try {
      await axios.put(
        `${import.meta.env.VITE_APP_BACKEND}/api/v1/bills/update-bill/${id}`,
        editedData
      );
      toast.success("Bill Updated Successfully");
      setEditId(null);
      fetchBills();
    } catch {
      toast.error("Error updating bill");
    }
  };

  // Dedicated direct handler to update penalty remarks via the popup without entering full row edit mode
  const handleDirectRemarksUpdate = async (id, newRemarks) => {
    try {
      const targetBill = bills.find(b => b._id === id);
      if (!targetBill) return;

      const payload = {
        einvoicedate: targetBill.einvoicedate ? targetBill.einvoicedate.split("T")[0] : "",
        billno: targetBill.billno || "",
        billfrom: targetBill.billfrom ? targetBill.billfrom.split("T")[0] : "",
        billto: targetBill.billto ? targetBill.billto.split("T")[0] : "",
        billpassdt: targetBill.billpassdt ? targetBill.billpassdt.split("T")[0] : "",
        status: targetBill.status || "",
        penalty: targetBill.penalty ?? 0,
        penaltyremarks: newRemarks,
        customFields: targetBill.customFields || {}
      };

      await axios.put(
        `${import.meta.env.VITE_APP_BACKEND}/api/v1/bills/update-bill/${id}`,
        payload
      );
      toast.success("Penalty remarks updated successfully");
      setOpenRemarksId(null);
      setIsEditingRemarks(false);
      fetchBills();
    } catch (err) {
      console.error(err);
      toast.error("Error updating penalty remarks");
    }
  };

  const filteredBills = bills;

  const getBillValue = (bill, key) => {
    if (bill[key] !== undefined && bill[key] !== "") return bill[key];
    if (bill.customFields && bill.customFields[key] !== undefined) return bill.customFields[key];
    return undefined;
  };

const nonPvcBills = filteredBills.filter(
  (bill) => String(bill.type || "").toLowerCase() !== "pvc"
);

const totalBillValue = nonPvcBills.reduce((sum, b) => sum + (Number(getBillValue(b, "totalamount")) || 0),0);

const totalNetAmount = nonPvcBills.reduce((sum, b) => sum + (Number(getBillValue(b, "amountpssd")) || 0),0);

  const totalPenalty = filteredBills.reduce((sum, b) => sum + (Number(getBillValue(b, "penalty")) || 0), 0);

  const getContractPeriod = (startDate, endDate) => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
    return months <= 0 ? 1 : months;
  };

  const contractperiod =
    contract.startdate && contract.enddate
      ? getContractPeriod(contract.startdate, contract.enddate)
      : 0;

  const pendingBills = filteredBills.filter((bill) => bill.status === "PENDING");
  const passedBills = filteredBills.filter((bill) => bill.status === "PASSED");
  const billscount = filteredBills.length;

  const lastPassedMonth =
    billscount > 0
      ? `${billscount} `
      : passedBills.length > 0
      ? new Date(passedBills[passedBills.length - 1].billfrom).toLocaleString("default", {
          month: "long",
          year: "numeric",
        })
      : "No bills passed yet";

  const formatCurrency = (num) => {
    if (num === undefined || num === null || isNaN(Number(num)) || num === "") return "-";
    return new Intl.NumberFormat("en-IN", {
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    }).format(num);
  };

  const calculateTotal = (key) => {
    return filteredBills.reduce((sum, item) => sum + (Number(getBillValue(item, key)) || 0), 0);
  };

  if (loading) {
    return (
      <Layout>
        <div className="p-6 animate-pulse">
          <div className="h-10 bg-gray-200 rounded w-64 mb-6"></div>
          <div className="bg-white rounded-xl shadow p-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-14 bg-gray-200 rounded mb-3"></div>
            ))}
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout title="Bill Details Ledger - Manager">
      <div className="flex flex-col lg:flex-row bg-blue-50 min-h-screen font-sans">
        <AdminMenu />
        <main className="flex-1 p-6 overflow-x-hidden">
          <BackButton/>
          
          {/* FIXED HORIZONTAL SCROLL CONTROLS */}
          <div className="fixed bottom-6 right-6 z-50 flex gap-2 shadow-lg rounded-xl bg-white/80 backdrop-blur border border-slate-200 p-1.5">
            <button
              onClick={() => {
                const container = document.getElementById("bulk-ledger-container");
                if (container) container.scrollBy({ left: -300, behavior: "smooth" });
              }}
              className="p-2.5 bg-blue-600 hover:bg-blue-900 text-white rounded-lg transition-colors duration-150 focus:outline-none flex items-center justify-center"
              title="Scroll Left"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
              </svg>
            </button>
            <button
              onClick={() => {
                const container = document.getElementById("bulk-ledger-container");
                if (container) container.scrollBy({ left: 300, behavior: "smooth" });
              }}
              className="p-2.5 bg-blue-600 hover:bg-blue-900 text-white rounded-lg transition-colors duration-150 focus:outline-none flex items-center justify-center"
              title="Scroll Right"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </button>
          </div>
          
          {/* PREMIUM BRANDED HEADER */}
          <div className="bg-blue-100 border border-slate-200 rounded-xl p-6 shadow-sm mb-6">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-slate-200 pb-6 mb-6">
              <div className="space-y-2 max-w-4xl">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    File No: <span className="font-medium text-slate-600">{contract.fileno || "Not Available"}</span>
                  </h1>
                 <div className="flex flex-wrap items-center gap-2 mt-2">

  {/* Status - Always Visible */}
{/* Dynamic Status */}
{(() => {
  const status = (contract.status || "").toLowerCase();

  const statusStyle =
    status === "active"
      ? {
          dot: "bg-green-500",
          badge: "bg-green-50 text-green-700 border-green-200",
        }
      : status === "closed"
      ? {
          dot: "bg-red-500",
          badge: "bg-red-50 text-red-700 border-red-200",
        }
      : status === "completed"
      ? {
          dot: "bg-blue-500",
          badge: "bg-blue-50 text-blue-700 border-blue-200",
        }
      : {
          dot: "bg-slate-400",
          badge: "bg-slate-100 text-slate-700 border-slate-200",
        };

  return (
    <span
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide border ${statusStyle.badge}`}
    >
      <span className={`w-2 h-2 rounded-full ${statusStyle.dot}`} />
      {contract.status || "—"}
    </span>
  );
})()}

  {/* Owner */}
  {contract.owner && (
    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-500 border border-blue-100">
      <i className="ri-user-line"></i>
      {contract.owner}
    </span>
  )}

  {/* Manager Name */}
  {contract.managername && (
    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-500 border border-purple-100">
      <i className="ri-user-star-line"></i>
      {contract.managername}
    </span>
  )}

  {/* Manager Phone */}
  {contract.managerphone && (
    <a
      href={`tel:${contract.managerphone}`}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-500 border border-emerald-100 hover:bg-blue-100 transition-colors"
    >
      <i className="ri-phone-line"></i>
      {contract.managerphone}
    </a>
  )}

</div>
                </div>
                <h2 className="text-lg font-semibold text-blue-600 tracking-wide uppercase">
                  {contract.workname || "Contract Name Not Available"}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-900">Name of the Work:</span> {contract.nameofthework || "—"}
                </p>
               {contract.types && (
  <div className="flex flex-wrap items-center gap-1.5">
    <span className="font-semibold text-slate-900">Work Types:</span>
    {contract.types.split("-").map((type, idx) => (
      <span
        key={idx}
        className="px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 rounded"
      >
        {type}
      </span>
    ))}
  </div>
)}
              </div>
            {auth.user.role !== 3 && (
  <div className="flex flex-wrap sm:flex-nowrap gap-3 shrink-0">
    <Link
      to={`/dashboard/manager/addbills/${contract.fileno}`}
      className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm px-4 py-2.5 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 transition-colors duration-150"
    >
      <FaPlus size={14} />
      <span>Add New Bill Entry</span>
    </Link>

    <Link
      to={`/dashboard/manager/editcon/${contract._id}`}
      className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm px-4 py-2.5 rounded-lg border border-slate-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-500 focus:ring-offset-2 transition-colors duration-150"
    >
      <FaEdit size={14} className="text-white" />
      <span>Edit Contract</span>
    </Link>
  </div>
)}
            </div>

            {/* METADATA LEDGER GRID */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm text-slate-700">
              <div className="space-y-2 border-r border-slate-100 pr-4">
                <div>
                  <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold block">Contract Number</span>
                  {contract.contractNumber || <span className="text-slate-500 italic">N/A</span>}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <span className="text-xs text-slate-400 font-semibold block">Commencement</span>
                    {contract.startdate ? (
                      <span className="font-semibold text-slate-800">
                        {new Date(contract.startdate).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    ) : "N/A"}
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 font-semibold block">Completion</span>
                    {contract.enddate ? (
                      <span className="font-semibold text-slate-800">
                        {new Date(contract.enddate).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    ) : "N/A"}
                  </div>
                </div>
                <div className="pt-1">
                  <span className="text-xs text-slate-400 font-semibold block">Extended Till</span>
                  {contract.extension ? (
                    <span className="font-semibold text-slate-800">
                      {new Date(contract.extension).toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  ) : (
                    <span className="text-slate-400 text-xs">N/A</span>
                  )}
                </div>
              </div>

              <div className="space-y-2 border-r border-slate-100 px-4">
                <div>
                  <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold block">Total Contract Value</span>
                  <span className="text-lg font-extrabold text-slate-900 font-mono">₹ {formatCurrency(contract.contractvalue)}</span> <br />
                  <span className="text-lg font-extrabold text-green-900 font-mono">+ ₹{formatCurrency(contract.extendedvalue)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <span className="text-xs text-slate-400 font-semibold block">Period Value</span>
                    <span className="font-medium text-slate-800 font-mono">₹ {formatCurrency(contract.contractvalue / (contractperiod || 1))}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-400 font-semibold block">Contract Period</span>
                    <span className="font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded text-xs inline-block mt-0.5">{contractperiod} Months</span>
                  </div>
                  <div className="pt-1">
                    <span className="text-xs text-slate-400 font-semibold block mb-0.5">Password</span>
                    <div className="inline-flex items-center gap-2 bg-blue-50 px-2 py-0.5 rounded text-xs mt-0.5">
                      <span className="font-semibold text-blue-600 font-mono tracking-wider">
                        {showPassword ? contract.password || "N/A" : "••••••••"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="text-blue-400 hover:text-blue-600 transition-colors focus:outline-none"
                        title={showPassword ? "Hide Password" : "Show Password"}
                      >
                        {showPassword ? <FaEyeSlash size={12} /> : <FaEye size={12} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (contract.password) {
                            navigator.clipboard.writeText(contract.password);
                          }
                        }}
                        className="text-green-500 hover:text-green-700 transition-colors focus:outline-none"
                        title="Copy Password"
                      >
                        <FaCopy size={11} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pl-4">
                {/* <div>
                  <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold block">Bank Guarantee Details</span>
                  {contract?.bg ? (
                    contract.bg.split(",").map((item, index) => {
                      const [key, value] = item.split(":");
                      return (
                        <span key={index} className="font-semibold text-slate-800 block text-xs">
                          {key}: {value}
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-slate-400 italic text-xs">N/A</span>
                  )}
                </div> */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {/* <div>
                    <span className="text-xs text-slate-400 font-semibold block">BG Validity</span>
                    <span className="font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded text-xs inline-block mt-0.5">{formatDate(contract?.validity)}</span>
                  </div> */}
                  <div>
                    <span className="text-xs text-black font-semibold block">Actual Penalty Total</span>
                    <span className="font-bold text-red-600 font-mono block">₹ {formatCurrency(totalPenalty)}</span>
                    <span className="text-xs font-bold text-red-600">
                      {contract?.contractvalue ? ((totalPenalty / contract.contractvalue) * 100).toFixed(2) : "0.00"}%
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* EXECUTIVE SUMMARY CARDS */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-500">Total Bill Value</p>
                <p className="text-xl font-black text-blue-600 font-mono mt-1">₹ {formatCurrency(totalBillValue)}</p>
                   {filteredBills.type == "pvc" && (
                <p className="text-xs mt-1 text-slate-400">(without pvc) </p>)}
              </div>
              <div className="p-3 bg-blue-50 text-blue-600 rounded-lg hidden sm:block"><FaFileInvoiceDollar size={20} /></div>
            </div>
            <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-500">Net Amount Collected</p>
                <p className="text-xl font-black text-emerald-600 font-mono mt-1">₹ {formatCurrency(totalNetAmount)}</p>
                <p className="text-xs mt-1 text-slate-400">(without pvc) </p>
              </div>
              <div className="p-3 bg-emerald-50 text-blue-500 rounded-lg hidden sm:block"><FaFileInvoiceDollar size={20} /></div>
            </div>
            <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-500">Total Penalty Deducted</p>
                <p className="text-xl font-black text-red-600 font-mono mt-1">₹ {formatCurrency(totalPenalty)}</p>
              </div>
              <div className="p-3 bg-blue-50 text-blue-500 rounded-lg hidden sm:block"><FaFileInvoiceDollar size={20} /></div>
            </div>
            <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-500">Balance to be Billed</p>
                <p className="text-xl font-black text-purple-600 font-mono mt-1">₹ {formatCurrency(contract?.contractvalue - totalBillValue || 0)}</p>
              </div>
              <div className="p-3 bg-blue-50 text-blue-500 rounded-lg hidden sm:block"><FaFileInvoiceDollar size={20} /></div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">
                {billscount > 0 ? "Total Bills" : "Bills"}
              </span>
              <span className="text-sm font-bold px-3 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                {lastPassedMonth}
              </span>
            </div>
            <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Pending Operations Checklist</span>
              <span className="text-sm font-bold text-red-600 bg-red-50 px-3 py-1 rounded-full">{pendingBills.length} Bills Awaiting Approval</span>
            </div>
          </div>

          {/* FINANCIAL LEDGER WORKBOOK TABLE / CONTENT */}
          {filteredBills.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm">
              <p className="text-slate-400 font-medium">No ledger accounts or bill items found.</p>
            </div>
          ) : (
            <>
              {/* Desktop Layout */}
              <div id="bulk-ledger-container" className="hidden xl:block max-h-[600px] overflow-auto bg-white rounded-xl shadow-sm border border-slate-200 scroll-smooth">
                <table className="min-w-full text-xs font-medium text-slate-700 border-collapse">
                  <thead>
                    <tr className="text-white font-bold uppercase tracking-wider">
                      <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center">Date</th>
                      <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center">Bill No.</th>
                      <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center">Period From</th>
                      <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center">Period To</th>      
                     <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center">Type</th>      

                      {/* Dynamic Custom Fields Headings */}
                      {dynamicKeys.map((col) => (
                        <th 
                          key={col.key} 
                          className={`sticky top-0 z-20 bg-blue-600 text-white px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] ${
                            col.isNumeric ? 'text-right' : 'text-center'
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                      <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center">Penalty</th>
                      <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center">Passed Date</th>
                      <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center text-red-700">Balance</th>
                      <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-r border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center">Status</th>
                      {auth.user.role !== 3 &&(  <th className="sticky top-0 z-20 bg-blue-600 px-3 py-3 border-b border-slate-300 shadow-[0_1px_0_0_rgba(226,232,240,1)] text-center min-w-[100px]">Actions</th>)}
                    
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-200 font-mono text-slate-800">
                    {filteredBills.map((bill) => {
                      const isEditing = editId === bill._id;
                      const isPopupOpen = openRemarksId === bill._id;

                      return (
                        <tr key={bill._id} className="hover:bg-slate-50/70 transition-colors">
                          {/* Invoice Date */}
                          <td className="px-2 py-3 border-r border-slate-200 text-center whitespace-nowrap text-slate-500">
                            {isEditing ? (
                              <input type="date" name="einvoicedate" value={editedData.einvoicedate || ""} onChange={handleInputChange} className="border border-slate-300 rounded px-1 py-0.5 text-xs outline-none focus:ring-1 focus:ring-blue-500" />
                            ) : (
                              formatDate(bill.einvoicedate)
                            )}
                          </td>

                          {/* Bill No */}
                          <td className="px-2 py-3 border-r border-slate-200 text-center font-bold text-indigo-600 whitespace-nowrap">
                            {isEditing ? (
                              <input type="text" name="billno" value={editedData.billno || ""} onChange={handleInputChange} className="border border-slate-300 rounded px-1 py-0.5 w-16 text-xs outline-none focus:ring-1 focus:ring-blue-500" />
                            ) : (
                              bill.billno || "N/A"
                            )}
                          </td>

                          {/* Bill From */}
                          <td className="px-2 py-3 border-r border-slate-200 text-center text-slate-500 whitespace-nowrap">
                            {isEditing ? (
                              <input type="date" name="billfrom" value={editedData.billfrom || ""} onChange={handleInputChange} className="border border-slate-300 rounded px-1 py-0.5 text-xs outline-none focus:ring-1 focus:ring-blue-500" />
                            ) : (
                              formatDate(bill.billfrom)
                            )}
                          </td>

                          {/* Bill To */}
                          <td className="px-2 py-3 border-r border-slate-200 text-center text-slate-500 whitespace-nowrap">
                            {isEditing ? (
                              <input type="date" name="billto" value={editedData.billto || ""} onChange={handleInputChange} className="border border-slate-300 rounded px-1 py-0.5 text-xs outline-none focus:ring-1 focus:ring-blue-500" />
                            ) : (
                              formatDate(bill.billto)
                            )}
                          </td>    

                              {/* Bill type */}
                          <td className="px-2 py-3 border-r border-slate-200 text-center text-slate-500 whitespace-nowrap">
                           
                              {bill.type}
                            
                          </td>    

                          {/* Render Breakdown Columns dynamically */}
                          {dynamicKeys.map(col => {
                            const value = getBillValue(bill, col.key);
                            const editValue = editedData.customFields && editedData.customFields[col.key] !== undefined 
                              ? editedData.customFields[col.key] 
                              : (editedData[col.key] ?? "");

                            return (
                              <td key={col.key} className={`px-2 py-3 border-r border-slate-200 ${col.isNumeric ? 'text-right' : 'text-center'}`}>
                                {isEditing ? (
                                  <input
                                    type={col.isNumeric ? "number" : "text"}
                                    name={col.key}
                                    value={editValue}
                                    onChange={handleInputChange}
                                    className="border border-slate-300 rounded px-1 py-0.5 w-20 text-xs outline-none focus:ring-1 focus:ring-blue-500 text-left data-[numeric=true]:text-right"
                                    data-numeric={col.isNumeric}
                                  />
                                ) : (
                                  col.isNumeric ? formatCurrency(value || 0) : (value || "-")
                                )}
                              </td>
                            );
                          })}

                          {/* Penalty + AI Remarks Popover Column */}
                          <td className="relative px-2 py-3 border-r border-slate-200 text-center text-red-500 whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              {isEditing ? (
                                <input type="number" name="penalty" value={editedData.penalty || ""} onChange={handleInputChange} className="w-16 border border-slate-300 rounded px-1 py-0.5 text-xs outline-none focus:ring-1 focus:ring-blue-500" />
                              ) : (
                                <span>{formatCurrency(bill.penalty || 0)}</span>
                              )}

                              {/* AI/Remarks Popover Trigger Icon */}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRemarksId(isPopupOpen ? null : bill._id);
                                  setRemarksInput(bill.penaltyremarks || "");
                                  setIsEditingRemarks(false);
                                }}
                                title={bill.penaltyremarks ? "View Penalty Remarks" : "Add Penalty Remarks"}
                                className={`p-1 rounded-full transition-colors ${
                                  bill.penaltyremarks
                                    ? 'text-amber-600 hover:bg-amber-50 bg-amber-50/50'
                                    : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                <Info className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Classic Popover Modal */}
                            {isPopupOpen && (
                              <div className="absolute right-0 top-full mt-1 z-50 w-72 bg-white rounded-md shadow-lg border border-slate-200 text-left p-3 text-slate-700 font-sans">
                                {/* Header */}
                                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                                    <Info className="w-3.5 h-3.5 text-amber-500" />
                                    <span>Penalty Remarks</span>
                                  </div>
                                  <button
                                    onClick={() => {
                                      setOpenRemarksId(null);
                                      setIsEditingRemarks(false);
                                    }}
                                    className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {/* Content Body */}
                                <div className="text-xs">
                                  {isEditingRemarks ? (
                                    <div className="space-y-2">
                                      <textarea
                                        rows={3}
                                        value={remarksInput}
                                        onChange={(e) => setRemarksInput(e.target.value)}
                                        placeholder="Enter penalty remarks or AI notes..."
                                        className="w-full border border-slate-300 rounded p-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none font-sans"
                                        autoFocus
                                      />
                                      <div className="flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setIsEditingRemarks(false)}
                                          className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded border border-slate-200"
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDirectRemarksUpdate(bill._id, remarksInput)}
                                          className="px-2 py-1 text-[11px] font-medium bg-blue-600 hover:bg-blue-700 text-white rounded flex items-center gap-1"
                                        >
                                          <Check className="w-3 h-3" /> Save
                                        </button>
                                      </div>
                                    </div>
                                  ) : bill.penaltyremarks ? (
                                    <div className="space-y-2">
                                      <p className="bg-slate-50 p-2 rounded border border-slate-100 text-slate-600 whitespace-normal break-words leading-relaxed text-[11px] font-sans">
                                        {bill.penaltyremarks}
                                      </p>
                                      <div className="flex justify-end">
                                        <button
                                          type="button"
                                          onClick={() => setIsEditingRemarks(true)}
                                          className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-700 font-medium pt-1 font-sans"
                                        >
                                          <Edit2 className="w-3 h-3" /> Edit Remarks
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="py-2 text-center">
                                      <p className="text-slate-400 text-[11px] mb-2 font-sans">No remarks added yet.</p>
                                      <button
                                        type="button"
                                        onClick={() => setIsEditingRemarks(true)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors font-sans"
                                      >
                                        <Plus className="w-3 h-3 text-slate-500" /> Add Remarks
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </td>

                          {/* Bill Pass Date */}
                          <td className="px-2 py-3 border-r border-slate-200 text-center text-slate-500 whitespace-nowrap">
                            {isEditing ? (
                              <input type="date" name="billpassdt" value={editedData.billpassdt || ""} onChange={handleInputChange} className="border border-slate-300 rounded px-1 py-0.5 text-xs outline-none focus:ring-1 focus:ring-blue-500" />
                            ) : (
                              formatDate(bill.billpassdt)
                            )}
                          </td>

                          {/* Balance Calculation */}
                          <td className="px-2 py-3 border-r border-slate-200 text-center text-red-500 whitespace-nowrap">
                            {formatCurrency(
                              (Number(bill.totalamount) || 0) -
                              (
                                (Number(bill.amountpssd) || 0) +
                                (Number(bill.tds) || 0) +
                                (Number(bill.gsttds) || 0) +
                                (Number(bill.penalty) || 0) +
                                (Number(bill.other_deductions) || 0) +
                                (Number(bill.cc) || 0) +
                                (Number(bill.Linen_Loss) || 0) +
                                (Number(bill.overpay) || 0) +
                                (Number(bill.electricity) || 0) +
                                (Number(bill.cess) || 0) +
                                (Number(bill.building_cess) || 0) +
                                (Number(bill.labour_cess) || 0) +
                                (Number(bill.sd) || 0) +
                                (Number(bill.deposit) || 0) +
                                (Number(bill.postage) || 0) +
                                (Number(bill.postal_charge) || 0) +
                                (Number(bill.security) || 0) +
                                (Number(bill.postage_bill_copy) || 0) +
                                (Number(bill.welfare_cess) || 0) +
                                (Number(bill.conservency) || 0) +
                                (Number(bill.pg) || 0) +
                                (Number(bill.pg_interest) || 0) +
                                (Number(bill.pf) || 0) +
                                (Number(bill.esi_pfpenalty) || 0) +
                                (Number(bill.berth_charge) || 0) +
                                (Number(bill.Debit_recovery) || 0) +
                                (Number(bill.Water_cess_charge) || 0) +
                                (Number(bill.low_scoring) || 0) +
                                (Number(bill.Material_cost_r) || 0) +
                                (Number(bill.BG_late_fee) || 0) +
                                (Number(bill.short_payment) || 0) 
                              )
                            )}
                          </td>

                          {/* Status Column */}
                          <td className="px-2 py-3 border-r border-slate-200 text-center font-sans">
                            {isEditing ? (
                              <div className="flex flex-col items-center gap-1">
                                {editedData._isCustomStatus ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      name="status"
                                      value={editedData.status || ""}
                                      onChange={handleInputChange}
                                      placeholder="Custom status..."
                                      className="border border-slate-300 rounded text-xs px-1 py-0.5 outline-none focus:ring-1 focus:ring-blue-500 w-28"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setEditedData({ ...editedData, _isCustomStatus: false, status: "" })}
                                      className="text-[10px] text-blue-600 hover:underline"
                                    >
                                      List
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1">
                                    <select
                                      name="status"
                                      value={editedData.status || ""}
                                      onChange={handleInputChange}
                                      className="border border-slate-300 rounded text-xs px-1 py-0.5 bg-white focus:ring-1 focus:ring-blue-500 outline-none"
                                    >
                                      <option value="">-- Select --</option>
                                      <option value="PENDING">PENDING</option>
                                      <option value="Passed to Division">Passed to Division</option>
                                      <option value="Accounts">Accounts</option>
                                      <option value="PASSED">Bill Passed</option>
                                      <option value="CANCELLED">Bill Cancelled</option>
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => setEditedData({ ...editedData, _isCustomStatus: true })}
                                      className="text-[10px] text-blue-600 hover:underline"
                                    >
                                      Custom
                                    </button>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  bill.status === "PASSED"
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    : bill.status === "CANCELLED"
                                      ? "bg-red-50 text-red-700 border border-red-200"
                                      : "bg-amber-50 text-amber-700 border border-amber-200"
                                }`}
                              >
                                {bill.status || "PENDING"}
                              </span>
                            )}
                          </td>

                          {/* Action Buttons */}
                          {auth.user.role !== 3 && (
                          <td className="px-2 py-3 text-center font-sans">
                            <div className="flex justify-center items-center gap-2">
                              {isEditing ? (
                                <>
                                  <button onClick={() => handleSaveClick(bill._id)} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded" title="Save Row"><FaSave size={14} /></button>
                                  <button onClick={handleCancelEdit} className="p-1 text-slate-400 hover:bg-slate-100 rounded" title="Cancel"><FaTimes size={14} /></button>
                                </>
                              ) : (
                                <button onClick={() => handleEditClick(bill)} className="p-1 text-blue-600 hover:bg-blue-50 rounded" title="Edit"><FaEdit size={14} /></button>
                              )}
                              <button onClick={() => handleDelete(bill._id)} className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded" title="Delete"><FaTrash size={14} /></button>
                              <Link
                                to={`/dashboard/manager/editbill/${bill._id}`}
                                className="p-1 text-slate-400 hover:text-green-600 hover:bg-red-50 rounded"
                              >
                                <FaEdit size={14} />
                              </Link>
                            </div>
                          </td>
                           )}
                        </tr>
                      );
                    })}
                  </tbody>

                  {/* Footer Summary Total Row */}
                  <tfoot className="bg-slate-100 font-mono text-slate-900 font-bold border-t-2 border-slate-300">
                    <tr>
                      <td colSpan="5" className="px-3 py-3 text-center font-sans uppercase tracking-wider font-extrabold text-slate-700 bg-slate-200">
                        Total Summary
                      </td>
                      {dynamicKeys.map(col => (
                        <td key={col.key} className={`px-2 py-3 border-r border-slate-200 bg-slate-100 text-slate-900 font-extrabold ${col.isNumeric ? 'text-right' : 'text-center'}`}>
                          {col.isNumeric ? formatCurrency(calculateTotal(col.key)) : "-"}
                        </td>
                      ))}
                      <td colSpan="" className="bg-slate-200"></td>
                    </tr>
                  </tfoot>
                </table>
              </div>


{/* Mobile Excel-Style Single Row Bill Register */}
<div className="block xl:hidden bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">

  {/* Header */}
  <div className="bg-slate-900 px-4 py-3 flex justify-between items-center">
    <div>
      <h3 className="text-sm font-bold text-white tracking-wide">
        BILL REGISTER
      </h3>
      <p className="text-[10px] text-slate-400 mt-1">
        Financial Statement • All Transactions
      </p>
    </div>

    <span className="text-xs font-bold text-emerald-400 bg-emerald-400/10 px-2.5 py-1.5 rounded-md">
      {filteredBills.length} Records
    </span>
  </div>

  {/* Excel Table */}
  <div className="overflow-x-auto overscroll-x-contain">
    <table className="w-full min-w-[950px] border-collapse text-xs">

      <thead>
        <tr className="bg-slate-100 text-slate-600 border-b-2 border-slate-300">

          <th className="sticky left-0 z-20 bg-slate-100 px-3 py-3 text-left border-r border-slate-300 w-[100px]">
            Bill No.
          </th>

          <th className="px-3 py-3 text-left border-r border-slate-200 w-[105px]">
            Date
          </th>

          <th className="px-3 py-3 text-left border-r border-slate-200 w-[110px]">
            Status
          </th>

          <th className="px-3 py-3 text-right border-r border-slate-200 w-[140px]">
            Gross Amount
          </th>

          <th className="px-3 py-3 text-right border-r border-slate-200 w-[140px]">
            Net Collection
          </th>

          <th className="px-3 py-3 text-right border-r border-slate-200 w-[130px]">
            Penalty
          </th>
        

        
          {auth.user.role !== 3 && (
          <th className="px-3 py-3 text-center w-[100px]">
            Actions
          </th>
          )}
        </tr>
      </thead>

      <tbody>
        {filteredBills.map((bill, index) => (
          <tr
            key={bill._id}
            className={`border-b border-slate-200 hover:bg-indigo-50/60 transition-colors ${
              index % 2 === 0 ? "bg-white" : "bg-slate-50"
            }`}
          >

            {/* Bill Number - Sticky */}
            <td className={`sticky left-0 z-10 px-3 py-3 font-bold text-indigo-700 font-mono border-r border-slate-200 whitespace-nowrap ${
              index % 2 === 0 ? "bg-white" : "bg-slate-50"
            }`}>
              #{bill.billno || "N/A"}
            </td>

            {/* Date */}
            <td className="px-3 py-3 text-slate-600 font-mono whitespace-nowrap border-r border-slate-200">
              {formatDate(bill.einvoicedate)}
            </td>

            {/* Status */}
            <td className="px-3 py-3 border-r border-slate-200 whitespace-nowrap">
              <span className={`inline-flex items-center gap-1.5 font-bold text-[10px] uppercase ${
                bill.status === "CANCELLED"
                  ? "text-red-600"
                  : bill.status === "PASSED"
                  ? "text-emerald-600"
                  : "text-amber-600"
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${
                  bill.status === "CANCELLED"
                    ? "bg-red-500"
                    : bill.status === "PASSED"
                    ? "bg-emerald-500"
                    : "bg-amber-500"
                }`} />
                {bill.status || "Processing"}
              </span>
            </td>

            {/* Gross */}
            <td className="px-3 py-3 text-right font-bold text-slate-800 font-mono tabular-nums whitespace-nowrap border-r border-slate-200">
              ₹ {formatCurrency(getBillValue(bill, "totalamount"))}
            </td>

            {/* Net Collection */}
            <td className="px-3 py-3 text-right font-bold text-emerald-600 font-mono tabular-nums whitespace-nowrap border-r border-slate-200">
              ₹ {formatCurrency(getBillValue(bill, "netamount"))}
            </td>

            {/* Penalty */}
            <td className="px-3 py-3 text-right font-semibold text-red-600 font-mono tabular-nums whitespace-nowrap border-r border-slate-200">
              ₹ {formatCurrency(getBillValue(bill, "penalty"))}
            </td>

         

            {/* Actions */}
            {auth.user.role !== 3 && (
              <td className="px-3 py-3">
                <div className="flex justify-center items-center gap-2">

                <Link
                  to={`/dashboard/manager/editbill/${bill._id}`}
                  className="p-2 rounded-md text-blue-600 bg-blue-50 hover:bg-blue-100"
                >
                  <FaEdit size={14} />
                </Link>

                <button
                  onClick={() => handleDelete(bill._id)}
                  className="p-2 rounded-md text-red-500 bg-red-50 hover:bg-red-100"
                >
                  <FaTrash size={13} />
                </button>

              </div>
            </td>
            )}
          </tr>
        ))}

        {filteredBills.length === 0 && (
          <tr>
            <td colSpan={8} className="py-12 text-center text-slate-400">
              No bill records found
            </td>
          </tr>
        )}
      </tbody>

      {/* Footer */}
      {filteredBills.length > 0 && (
        <tfoot>
          <tr className="bg-slate-100 border-t-2 border-slate-300">
            <td colSpan={8} className="px-3 py-3 text-right">
              <span className="text-[10px] font-bold uppercase text-slate-500">
                Total Records: {filteredBills.length}
              </span>
            </td>
          </tr>
        </tfoot>
      )}

    </table>
  </div>

  {/* Scroll Indicator */}
  <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-t border-slate-200">
    <span className="text-[10px] text-slate-400">
      {filteredBills.length} bill records
    </span>
    <span className="text-[10px] text-indigo-500 font-semibold flex items-center gap-1">
      
      Swipe horizontally
    </span>
  </div>

</div>


            </>
          )}
        </main>
      </div>
    </Layout>
  );
};

export default Billdetails;