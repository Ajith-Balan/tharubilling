import React, { useState, useEffect, useRef, useMemo } from "react";
import Layout from "../../components/layout/Layout";
import { useAuth } from "../../context/Auth";
import axios from "axios";
import { toast } from "react-toastify";
import {
  FaCheckCircle,
  FaClipboardCheck,
  FaTimesCircle,
  FaSearch,
  FaFilter,
  FaSortAmountDown,
  FaBuilding,
  FaFolderOpen,
  FaBell,
  FaFileExcel,
  FaCalendarAlt,
  FaUndo,
} from "react-icons/fa";
import ExcelJS from "exceljs";
import { useNavigate, useSearchParams } from "react-router-dom";
import BackButton from "../../components/layout/BackButton";

// Helper: Parse zero-time local date to prevent timezone shift issues
const parseZeroTimeDate = (dateStr) => {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

// 1. Date-Wise Progress (Time Elapsed)
const getDateCompletionPercentage = (contract) => {
  if (!contract || !contract.startdate || !contract.enddate) return 0;

  const startDay = parseZeroTimeDate(contract.startdate);
  const origEndDay = parseZeroTimeDate(contract.enddate);
  if (!startDay || !origEndDay) return 0;

  const today = new Date();
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (todayDay < startDay) return 0;

  const hasExtension =
    contract.extension && !isNaN(new Date(contract.extension).getTime());
  const extEndDay = hasExtension ? parseZeroTimeDate(contract.extension) : null;
  const effectiveEndDay = extEndDay || origEndDay;

  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const originalDurationDays = Math.max(
    1,
    Math.floor((origEndDay - startDay) / MS_PER_DAY)
  );

  if (todayDay >= effectiveEndDay) {
    if (!extEndDay) return 100;
    const totalExtendedDays = Math.max(
      1,
      Math.floor((extEndDay - startDay) / MS_PER_DAY)
    );
    return Math.max(
      100,
      Math.round((totalExtendedDays / originalDurationDays) * 100)
    );
  }

  const elapsedDays = Math.floor((todayDay - startDay) / MS_PER_DAY);
  const activeDurationDays = Math.max(
    1,
    Math.floor((effectiveEndDay - startDay) / MS_PER_DAY)
  );

  return Math.max(0, Math.round((elapsedDays / activeDurationDays) * 100));
};

const getContractMonths = (startDate, endDate) => {
  if (!startDate || !endDate) return "";

  const start = new Date(startDate);
  const end = new Date(endDate);

  if (isNaN(start) || isNaN(end) || end < start) return "";

  return (
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth())
  );
};

// 2. Billing Metrics (Finds billto, calculates daily rate, and Billable To Date)
const getContractBillingMetrics = (contract, contractBills = []) => {
  if (!contract || !contract.startdate || !contract.enddate) {
    return {
      lastBillToDate: null,
      actualBilledAmount: 0,
      currentBillableValue: 0,
      balanceToBill: 0,
      requiredDailyRate: 0,
      billableToDatePercentage: 0,
      isExpired: false,
    };
  }

  const startDay = parseZeroTimeDate(contract.startdate);
  const origEndDay = parseZeroTimeDate(contract.enddate);
  const extEndDay = parseZeroTimeDate(contract.extension);
  const effectiveEndDay = extEndDay || origEndDay;

  const today = new Date();
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const isExpired = effectiveEndDay ? todayDay >= effectiveEndDay : false;

  const totalContractValue = Number(contract.contractvalue || 0);

  const actualBilledAmount = contractBills.reduce(
    (sum, bill) => sum + (Number(bill.totalamount) || 0),
    0
  );

  // Extract latest bill date prioritizing `billto`
  let lastBillToDate = null;
  contractBills.forEach((bill) => {
    const rawDate =
      bill.billto ||
      bill.billpassdt ||
      bill.billdate ||
      bill.date ||
      bill.createdAt;
    const parsedDate = parseZeroTimeDate(rawDate);
    if (parsedDate && (!lastBillToDate || parsedDate > lastBillToDate)) {
      lastBillToDate = parsedDate;
    }
  });

  let currentBillableValue = actualBilledAmount;
  let requiredDailyRate = 0;

  if (startDay && effectiveEndDay && totalContractValue > 0) {
    const MS_PER_DAY = 1000 * 60 * 60 * 24;
    const totalContractDays =
      Math.max(1, Math.floor((effectiveEndDay - startDay) / MS_PER_DAY)) + 1;

    requiredDailyRate = totalContractValue / totalContractDays;

    if (!isExpired) {
      const calculationEndDay =
        todayDay < effectiveEndDay ? todayDay : effectiveEndDay;
      const unbilledStartDay = lastBillToDate
        ? new Date(
            lastBillToDate.getFullYear(),
            lastBillToDate.getMonth(),
            lastBillToDate.getDate() + 1
          )
        : startDay;

      let unbilledDays = 0;
      if (unbilledStartDay <= calculationEndDay) {
        unbilledDays =
          Math.floor((calculationEndDay - unbilledStartDay) / MS_PER_DAY) + 1;
      }

      currentBillableValue =
        actualBilledAmount + unbilledDays * requiredDailyRate;
    }
  }

  const balanceToBill = Math.max(
    0,
    totalContractValue + Number(contract.extendedvalue || 0) - currentBillableValue
  );

  const billableToDatePercentage =
    totalContractValue > 0
      ? Math.round((currentBillableValue / totalContractValue) * 100)
      : 0;

  return {
    lastBillToDate,
    actualBilledAmount,
    currentBillableValue,
    balanceToBill,
    requiredDailyRate,
    billableToDatePercentage,
    isExpired,
  };
};

const sortByFileNoDesc = (list = []) =>
  [...list].sort(
    (a, b) =>
      parseInt(b.fileno?.replace(/\D/g, "") || "0", 10) -
      parseInt(a.fileno?.replace(/\D/g, "") || "0", 10)
  );

const Contracts = () => {
  const [auth] = useAuth();
  const [contracts, setContracts] = useState([]);
  const [bills, setBills] = useState([]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Initialize Search, Filter, Sort & Pagination States from URL
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get("q") || "");
  const [statusFilter, setStatusFilter] = useState(
    () => searchParams.get("status") || "All"
  );
  const [divisionFilter, setDivisionFilter] = useState(
    () => searchParams.get("division") || "All"
  );
  const [railway, setRailway] = useState(
    () => searchParams.get("railway") || "All"
  );
  const [subFilter, setSubFilter] = useState(() => searchParams.get("sub") || "All");
  const [startDate, setStartDate] = useState(() => searchParams.get("from") || "");
  const [endDate, setEndDate] = useState(() => searchParams.get("to") || "");
  const [sortBy, setSortBy] = useState(() => searchParams.get("sort") || "all");
  const [currentPage, setCurrentPage] = useState(() => {
    const p = Number(searchParams.get("page"));
    return Number.isInteger(p) && p > 0 ? p : 1;
  });

  // Separate loading states so totals & top summary render immediately without blocking
  const [contractsLoading, setContractsLoading] = useState(true);
  const [billsLoading, setBillsLoading] = useState(true);
  const [showNotifications, setShowNotifications] = useState(false);
  const notificationRef = useRef(null);

  // Pagination States
  const itemsPerPage = 100;

  // Keep existing URL filters when adding/updating one, and remove it when set to default
  const updateUrlParams = (updates) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);

        Object.entries(updates).forEach(([key, value]) => {
          const isDefault =
            value === undefined ||
            value === null ||
            value === "" ||
            (key === "status" && value === "All") ||
            (key === "division" && value === "All") ||
            (key === "railway" && value === "All") ||
            (key === "sub" && value === "All") ||
            (key === "sort" && (value === "all" || value === "")) ||
            (key === "page" && Number(value) === 1);

          if (isDefault) {
            next.delete(key);
          } else {
            next.set(key, String(value));
          }
        });

        return next;
      },
      { replace: false }
    );
  };

  // Sync states when URL changes (initial load, direct URL, or browser Back/Forward)
  useEffect(() => {
    setSearchTerm(searchParams.get("q") || "");
    setStatusFilter(searchParams.get("status") || "All");
    setDivisionFilter(searchParams.get("division") || "All");
    setRailway(searchParams.get("railway") || "All");
    setSubFilter(searchParams.get("sub") || "All");
    setStartDate(searchParams.get("from") || "");
    setEndDate(searchParams.get("to") || "");
    setSortBy(searchParams.get("sort") || "all");

    const p = Number(searchParams.get("page"));
    setCurrentPage(Number.isInteger(p) && p > 0 ? p : 1);
  }, [searchParams]);

  const hasActiveFilters =
    searchTerm.trim() !== "" ||
    statusFilter !== "All" ||
    divisionFilter !== "All" ||
    railway !== "All" ||
    subFilter !== "All" ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    (sortBy !== "all" && sortBy !== "") ||
    currentPage > 1;

  const handleResetAllFilters = () => {
    setSearchTerm("");
    setStatusFilter("All");
    setDivisionFilter("All");
    setRailway("All");
    setSubFilter("All");
    setStartDate("");
    setEndDate("");
    setSortBy("all");
    setCurrentPage(1);
    setSearchParams({}, { replace: false });
  };

  const formatDate = (date) => {
    if (!date) return "N/A";
    const d = parseZeroTimeDate(date);
    if (!d) return "N/A";
    return d.toLocaleDateString("en-GB").replace(/\//g, "-");
  };

  const fetchContracts = async (signal) => {
    try {
      setContractsLoading(true);
      const res = await axios.get(
        `${import.meta.env.VITE_APP_BACKEND}/api/v1/contracts/getcontracts`,
        { signal }
      );
      if (signal?.aborted) return;
      setContracts(sortByFileNoDesc(res.data?.contracts || []));
    } catch (err) {
      if (axios.isCancel(err) || err.name === "CanceledError") return;
      console.error("Error fetching contracts:", err);
      toast.error("Failed to load contracts");
    } finally {
      if (!signal?.aborted) {
        setContractsLoading(false);
      }
    }
  };

  const fetchBills = async (signal) => {
    try {
      setBillsLoading(true);
      const res = await axios.get(
        `${import.meta.env.VITE_APP_BACKEND}/api/v1/bills/getbills`,
        { signal }
      );
      if (signal?.aborted) return;
      setBills(res.data?.bills || []);
    } catch (err) {
      if (axios.isCancel(err) || err.name === "CanceledError") return;
      console.error("Error fetching bills:", err);
      toast.error("Failed to load bills");
    } finally {
      if (!signal?.aborted) {
        setBillsLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchContracts(controller.signal);
    fetchBills(controller.signal);
    return () => controller.abort();
  }, [auth?.user]);

  const billsByFileNo = useMemo(() => {
    const map = new Map();
    for (const bill of bills) {
      if (!bill?.fileno) continue;
      if (!map.has(bill.fileno)) {
        map.set(bill.fileno, []);
      }
      map.get(bill.fileno).push(bill);
    }
    return map;
  }, [bills]);

  const metricsByFileNo = useMemo(() => {
    const map = new Map();
    for (const contract of contracts) {
      const key = contract.fileno || contract._id;
      const contractBills = contract.fileno
        ? billsByFileNo.get(contract.fileno) || []
        : [];
      map.set(key, getContractBillingMetrics(contract, contractBills));
    }
    return map;
  }, [contracts, billsByFileNo]);

  const contractNotifications = useMemo(() => {
    return contracts
      .filter((contract) => contract.status === "Active")
      .map((contract) => {
        const key = contract.fileno || contract._id;
        const metrics = metricsByFileNo.get(key);
        return {
          fileno: contract.fileno,
          contractNumber: contract.contractNumber,
          percentage: metrics?.billableToDatePercentage ?? 0,
        };
      })
      .filter((item) => item.percentage >= 100);
  }, [contracts, metricsByFileNo]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target)
      ) {
        setShowNotifications(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const uniqueDivisions = useMemo(
    () =>
      Array.from(
        new Set(contracts.map((c) => c.division).filter(Boolean))
      ).sort(),
    [contracts]
  );

  const uniqueRailways = useMemo(
    () =>
      Array.from(
        new Set(contracts.map((c) => c.railway).filter(Boolean))
      ).sort(),
    [contracts]
  );

  const sortedContracts = useMemo(() => {
    const searchLower = searchTerm.trim().toLowerCase();
    const start = startDate ? new Date(`${startDate}T00:00:00`) : null;
    const end = endDate ? new Date(`${endDate}T23:59:59.999`) : null;

    const filtered = contracts.filter((contract) => {
      if (
        statusFilter !== "All" &&
        contract.status?.toLowerCase() !== statusFilter.toLowerCase()
      ) {
        return false;
      }

      if (subFilter === "sub" && contract.owner?.toLowerCase() !== "sub") {
        return false;
      }

      if (
        subFilter === "removeSub" &&
        contract.owner?.toLowerCase() === "sub"
      ) {
        return false;
      }

      if (divisionFilter !== "All" && contract.division !== divisionFilter) {
        return false;
      }

      if (railway !== "All" && contract.railway !== railway) {
        return false;
      }

      if (start && (!contract.startdate || new Date(contract.startdate) < start)) {
        return false;
      }
      if (end && (!contract.startdate || new Date(contract.startdate) > end)) {
        return false;
      }

      if (!searchLower) return true;

      return [
        contract.fileno,
        contract.railway,
        contract.division,
        contract.workname,
        contract.managername,
        contract.owner,
        contract.contractNumber,
      ].some((field) => String(field || "").toLowerCase().includes(searchLower));
    });

    if (sortBy === "date-desc") {
      return [...filtered].sort(
        (a, b) => new Date(b.startdate || 0) - new Date(a.startdate || 0)
      );
    }
    if (sortBy === "date-asc") {
      return [...filtered].sort(
        (a, b) => new Date(a.startdate || 0) - new Date(b.startdate || 0)
      );
    }
    if (sortBy === "value-desc") {
      return [...filtered].sort(
        (a, b) => (Number(b.contractvalue) || 0) - (Number(a.contractvalue) || 0)
      );
    }
    if (sortBy === "value-asc") {
      return [...filtered].sort(
        (a, b) => (Number(a.contractvalue) || 0) - (Number(b.contractvalue) || 0)
      );
    }
    return filtered;
  }, [
    contracts,
    searchTerm,
    statusFilter,
    subFilter,
    divisionFilter,
    railway,
    startDate,
    endDate,
    sortBy,
  ]);

  const statusCounts = useMemo(() => {
    let active = 0;
    let extended = 0;
    let completed = 0;
    let closed = 0;

    for (const c of sortedContracts) {
      const st = c.status?.toLowerCase();
      if (st === "active") active++;
      else if (st === "extended") extended++;
      else if (st === "completed") completed++;
      else if (st === "closed") closed++;
    }

    return {
      all: sortedContracts.length,
      active,
      extended,
      completed,
      closed,
    };
  }, [sortedContracts]);

  const aggregateMetrics = useMemo(() => {
    return sortedContracts.reduce(
      (acc, contract) => {
        const key = contract.fileno || contract._id;
        const metrics = metricsByFileNo.get(key);
        if (!metrics) return acc;

        acc.totalBilled += metrics.actualBilledAmount;
        acc.totalBillableToDate += metrics.currentBillableValue;
        acc.totalBalanceToBill += metrics.balanceToBill;

        return acc;
      },
      { totalBilled: 0, totalBillableToDate: 0, totalBalanceToBill: 0 }
    );
  }, [sortedContracts, metricsByFileNo]);

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentDisplayedContracts = sortedContracts.slice(
    indexOfFirstItem,
    indexOfLastItem
  );
  const totalPages = Math.ceil(sortedContracts.length / itemsPerPage);

  const statusClasses = {
    Active: "bg-white text-green-900",
    Completed: "bg-blue-300 text-blue-900",
    Closed: "bg-red-300 text-red-900",
    Pending: "bg-yellow-300 text-yellow-900",
  };

  const statusBadge = {
    Active: "bg-green-100 text-green-800 border-green-300",
    Completed: "bg-blue-100 text-blue-800 border-blue-300",
    Closed: "bg-red-100 text-red-800 border-red-300",
    Pending: "bg-yellow-100 text-yellow-800 border-yellow-300",
  };

  const exportToExcel = async () => {
    try {
      const workbook = new ExcelJS.Workbook();

      workbook.creator = "THARU & SONS";
      workbook.lastModifiedBy = "THARU & SONS";
      workbook.created = new Date();
      workbook.modified = new Date();

      const COLORS = {
        yellow: "FFC000",
        green: "C6E0B4",
        red: "FF0000",
        blue: "0000FF",
        grey: "D9E1F2",
      };

      const border = {
        top: { style: "thin", color: { argb: "000000" } },
        left: { style: "thin", color: { argb: "000000" } },
        bottom: { style: "thin", color: { argb: "000000" } },
        right: { style: "thin", color: { argb: "000000" } },
      };

      const moneyFormat = "#,##0";

      const safeNumber = (value) => {
        const n = Number(value);
        return Number.isFinite(n) ? n : 0;
      };

      const formatExcelDate = (value) => {
        if (!value) return "";
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return value;
        return d;
      };

      const makeSheetName = (name, usedNames) => {
        let base = String(name || "Contract")
          .replace(/[:\\/?*\[\]]/g, "-")
          .replace(/^'+|'+$/g, "")
          .substring(0, 31);

        if (!base) base = "Contract";

        let result = base;
        let counter = 1;

        while (usedNames.has(result)) {
          const suffix = `-${counter++}`;
          result = base.substring(0, 31 - suffix.length) + suffix;
        }

        usedNames.add(result);
        return result;
      };

      const exportContracts = sortedContracts || [];

      const contractFileNos = new Set(
        exportContracts.map((contract) => contract.fileno)
      );

      const exportBills = (bills || []).filter((bill) =>
        contractFileNos.has(bill.fileno)
      );

      const usedSheetNames = new Set(["Contracts", "Bills"]);
      const contractSheetMap = new Map();

      exportContracts.forEach((contract) => {
        const fileNo = contract.fileno || contract._id;
        const workName = contract.workname || fileNo || "Contract";
        const sheetName = makeSheetName(workName, usedSheetNames);
        contractSheetMap.set(fileNo, sheetName);
      });

      const contractsWS = workbook.addWorksheet("Contracts");

      contractsWS.views = [{ state: "frozen", ySplit: 1 }];

      contractsWS.columns = [
        { width: 8 },
        { width: 18 },
        { width: 18 },
        { width: 32 },
        { width: 38 },
        { width: 25 },
        { width: 15 },
        { width: 14 },
        { width: 15 },
        { width: 15 },
        { width: 15 },
        { width: 18 },
        { width: 18 },
        { width: 14 },
        { width: 18 },
        { width: 18 },
        { width: 14 },
        { width: 16 },
        { width: 16 },
        { width: 16 },
        { width: 16 },
        { width: 16 },
        { width: 14 },
        { width: 17 },
        { width: 17 },
      ];

      const contractHeaders = [
        "Sl",
        "Railway",
        "Division",
        "Name of Work",
        "Train Name/Nos.",
        "Contract No.",
        "Date",
        "Duration",
        "Start",
        "End",
        "Extension",
        "Contract Value",
        "Extended Value",
        "Work Complete",
        "Maximum Penalty",
        "Actual Penalty",
        "% Penalty",
        "Unbilled",
        "Actual Billed",
        "Billed + Unbilled",
        "Balance to be Billed",
        "Status",
        "Owner",
        "Manager Name",
        "Manager Phone",
      ];

      const headerRow = contractsWS.addRow(contractHeaders);
      headerRow.height = 25;

      headerRow.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: COLORS.yellow },
        };
        cell.font = { bold: true, color: { argb: COLORS.blue }, size: 10 };
        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: false,
        };
        cell.border = border;
      });

      exportContracts.forEach((contract) => {
        const contractBills = exportBills.filter(
          (bill) => bill.fileno === contract.fileno
        );

        const metrics = getContractBillingMetrics(contract, contractBills);

        const contractRailway = contract.railway || "";
        const contractDivision = contract.division || "";
        const workName = contract.workname || "";
        const trainName = contract.trainname || "";

        const contractValue = safeNumber(contract.contractvalue);
        const extendedValue = safeNumber(contract.extendedvalue);
        const totalValue = contractValue + extendedValue;
        const maximumPenalty = totalValue * 0.1;

        const actualPenalty = contractBills.reduce(
          (sum, bill) => sum + Number(bill.penalty || 0),
          0
        );

        const penaltyPercentage =
          maximumPenalty > 0 ? actualPenalty / contractValue : 0;

        const row = contractsWS.addRow([
          contract.fileno,
          contractRailway,
          contractDivision,
          workName,
          trainName,
          contract.contractNumber || "",
          formatExcelDate(contract.date || ""),
          getContractMonths(contract.startdate, contract.enddate) + " Months",
          formatExcelDate(contract.startdate),
          formatExcelDate(contract.enddate),
          formatExcelDate(contract.extension),
          totalValue,
          extendedValue,
          metrics.billableToDatePercentage,
          maximumPenalty,
          actualPenalty,
          penaltyPercentage,
          Math.round(metrics.currentBillableValue - metrics.actualBilledAmount),
          Math.round(metrics.actualBilledAmount),
          Math.round(metrics.currentBillableValue),
          Math.round(metrics.balanceToBill),
          contract.status || "",
          contract.owner || "",
          contract.managername || "",
          contract.managerphone || "",
        ]);

        row.height = 22;

        row.eachCell((cell) => {
          cell.border = border;
          cell.alignment = { vertical: "middle", wrapText: false };
        });

        const status = String(contract.status || "").toLowerCase();

        if (status === "completed") {
          row.eachCell((cell) => {
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: COLORS.yellow },
            };
          });

          row.getCell(21).font = { color: { argb: COLORS.red }, bold: true };
        }

        row.getCell(12).numFmt = moneyFormat;
        row.getCell(13).numFmt = moneyFormat;
        row.getCell(15).numFmt = moneyFormat;
        row.getCell(16).numFmt = moneyFormat;
        row.getCell(18).numFmt = moneyFormat;
        row.getCell(19).numFmt = moneyFormat;
        row.getCell(20).numFmt = moneyFormat;
        row.getCell(21).numFmt = moneyFormat;
        row.getCell(17).numFmt = "0.00%";

        const sheetName = contractSheetMap.get(contract.fileno);

        if (sheetName) {
          row.getCell(4).value = {
            text: workName,
            hyperlink: `#'${sheetName}'!A1`,
          };
          row.getCell(4).font = {
            color: { argb: COLORS.blue },
            underline: true,
            bold: true,
          };
        }
      });

      exportContracts.forEach((contract) => {
        const fileNo = contract.fileno || contract._id;
        const sheetName = contractSheetMap.get(fileNo);
        const ws = workbook.addWorksheet(sheetName);

        ws.columns = Array.from({ length: 16 }, (_, idx) => ({
          width: idx === 0 ? 14 : 18,
        }));

        ws.getCell("A1").value = {
          text: `File No. ${fileNo}`,
          hyperlink: "#'Contracts'!A1",
        };
        ws.getCell("A1").font = {
          bold: true,
          color: { argb: COLORS.blue },
          size: 12,
        };

        ws.getCell("N1").value = {
          text: "CONTRACTS",
          hyperlink: "#'Contracts'!A1",
        };
        ws.getCell("N1").font = {
          bold: true,
          color: { argb: "FFFF00" },
          underline: true,
        };
        ws.getCell("N1").fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "008000" },
        };

        ws.mergeCells("E1:J1");
        ws.getCell("E1").value = "THARU & SONS";
        ws.getCell("E1").font = { bold: true, size: 18 };
        ws.getCell("E1").alignment = { horizontal: "center" };

        ws.mergeCells("E2:J2");
        ws.getCell("E2").value = `${contract.railway || ""}-${
          contract.division || ""
        }`;
        ws.getCell("E2").font = {
          bold: true,
          color: { argb: COLORS.red },
          size: 16,
        };
        ws.getCell("E2").alignment = { horizontal: "center" };

        ws.getCell("A4").value = "Name of the Work :";
        ws.getCell("A4").font = { bold: true };
        ws.mergeCells("B4:P4");
        ws.getCell("B4").value = contract.nameofthework || "";
        ws.getCell("B4").font = { bold: true };

        ws.getCell("A6").value = "Contract Agreement No:";
        ws.getCell("B6").value = contract.contractNumber || fileNo;
        ws.getCell("D6").value = "Date";
        ws.getCell("E6").value = formatExcelDate(contract.date || "");
        ws.getCell("A7").value = "LOA No:";
        ws.getCell("B7").value = contract.loa || "";
        ws.getCell("A8").value = "Period:";
        ws.getCell("B8").value =
          getContractMonths(contract.startdate, contract.enddate) + " Months";
        ws.getCell("A9").value = "Date of Commencement:";
        ws.getCell("B9").value = formatExcelDate(contract.startdate);
        ws.getCell("A10").value = "Date of Completion:";
        ws.getCell("B10").value = formatExcelDate(
          contract.extension || contract.enddate
        );
        ws.getCell("A11").value = "Total Contract Value";
        ws.getCell("B11").value =
          safeNumber(contract.contractvalue) +
          safeNumber(contract.extendedvalue);
        ws.getCell("B11").numFmt = moneyFormat;

        ws.getCell("F8").value = "Work Executed (%)";
        ws.getCell("G8").value = safeNumber(
          getContractBillingMetrics(
            contract,
            exportBills.filter((bill) => bill.fileno === fileNo)
          ).billableToDatePercentage
        );
        ws.getCell("G8").numFmt = "0";
        ws.getCell("F8").font = { bold: true };
        ws.getCell("F8").border = border;
        ws.getCell("G8").border = border;

        ws.getCell("F11").value = "Monthly Bill";
        ws.getCell("G11").value = safeNumber(
          contract.contractvalue /
            Math.max(1, getContractMonths(contract.startdate, contract.enddate))
        );
        ws.getCell("G11").numFmt = moneyFormat;
        ws.getCell("F11").font = { bold: true };
        ws.getCell("F11").border = border;
        ws.getCell("G11").border = border;

        ws.getCell("J12").value = "Maximum Applicable Penalty";
        ws.getCell("K12").value =
          (safeNumber(contract.contractvalue) +
            safeNumber(contract.extendedvalue)) *
          0.1;
        ws.getCell("K12").numFmt = moneyFormat;

        ws.getCell("J13").value = "Penalty Imposed Till Date";
        ws.getCell("K13").value = safeNumber(contract.penalty);
        ws.getCell("K13").numFmt = moneyFormat;

        ws.getCell("L13").value =
          safeNumber(contract.contractvalue) +
            safeNumber(contract.extendedvalue) >
          0
            ? safeNumber(contract.penalty) /
              ((safeNumber(contract.contractvalue) +
                safeNumber(contract.extendedvalue)) *
                0.1)
            : 0;
        ws.getCell("L13").numFmt = "0.00%";

        ["J12", "K12", "J13", "K13", "L13"].forEach((address) => {
          ws.getCell(address).fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: COLORS.green },
          };
          ws.getCell(address).border = border;
        });

        const contractBills = exportBills.filter(
          (bill) => bill.fileno === fileNo
        );

        const fixedColumnKeys = [
          "einvoicedate",
          "billno",
          "billfrom",
          "billto",
          "netamount",
          "gst",
          "totalamount",
          "cheque",
          "billpassdt",
          "amountpssd",
          "tds",
          "gsttds",
          "balance",
        ];

        const ALL_COLUMNS = [
          { key: "einvoicedate", label: "Date", type: "date" },
          { key: "billno", label: "Bill No.", type: "string" },
          { key: "billfrom", label: "From", type: "date" },
          { key: "billto", label: "To", type: "date" },
          { key: "netamount", label: "Amount", type: "number" },
          { key: "gst", label: "GST", type: "number" },
          { key: "totalamount", label: "Total", type: "number" },
          { key: "cheque", label: "Cheque", type: "string" },
          { key: "billpassdt", label: "Date", type: "date" },
          { key: "amountpssd", label: "Amount Passed", type: "number" },
          { key: "tds", label: "TDS", type: "number" },
          { key: "gsttds", label: "GST-TDS", type: "number" },
          { key: "penalty", label: "Penalty", type: "number" },
          { key: "overpay", label: "Overpay", type: "number" },
          { key: "electricity", label: "Electricity", type: "number" },
          { key: "cess", label: "Cess", type: "number" },
          { key: "building_cess", label: "Building Cess", type: "number" },
          { key: "labour_cess", label: "Labour Cess", type: "number" },
          { key: "sd", label: "SD", type: "number" },
          { key: "deposit", label: "Deposit", type: "number" },
          { key: "postage", label: "Postal", type: "number" },
          { key: "postal_charge", label: "Postal Charge", type: "number" },
          { key: "cc", label: "CC", type: "number" },
          { key: "security", label: "Security", type: "number" },
          { key: "postage_bill_copy", label: "Postage Bill Copy", type: "number" },
          { key: "welfare_cess", label: "Welfare Cess", type: "number" },
          { key: "conservency", label: "Conservancy", type: "number" },
          { key: "pg", label: "PG", type: "number" },
          { key: "pg_interest", label: "PG Interest", type: "number" },
          { key: "esi", label: "ESI", type: "number" },
          { key: "pf", label: "PF", type: "number" },
          { key: "esi_pfpenalty", label: "ESI/PF Penalty", type: "number" },
          { key: "Linen_Loss", label: "Linen Loss", type: "number" },
          { key: "berth_charge", label: "Berth Charge", type: "number" },
          { key: "other_deductions", label: "Other Deductions", type: "number" },
          { key: "Debit_recovery", label: "Debit Recovery", type: "number" },
          { key: "Water_cess_charge", label: "Water Cess Charge", type: "number" },
          { key: "low_scoring", label: "Low Scoring", type: "number" },
          { key: "Material_cost_r", label: "Material Cost R", type: "number" },
          { key: "BG_late_fee", label: "BG Late Fee", type: "number" },
          { key: "ESI_PF_R", label: "ESI PF R", type: "number" },
          { key: "short_payment", label: "Short Payment", type: "number" },
          { key: "balance", label: "Balance", type: "number" },
        ];

        const activeColumns = ALL_COLUMNS.filter((col) => {
          if (fixedColumnKeys.includes(col.key)) {
            return true;
          }
          return contractBills.some((bill) => {
            const val = bill[col.key];
            if (col.type === "number") return safeNumber(val) !== 0;
            return (
              val !== undefined && val !== null && String(val).trim() !== ""
            );
          });
        });

        const billStartRow = 16;
        const billHeaderRow = ws.getRow(billStartRow);

        activeColumns.forEach((col, index) => {
          const cell = billHeaderRow.getCell(index + 1);
          cell.value = col.label;
          cell.font = { bold: true };
          cell.alignment = { horizontal: "center", vertical: "middle" };
          cell.border = border;
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: COLORS.grey },
          };
        });

        contractBills.forEach((bill, billIdx) => {
          const row = ws.getRow(billStartRow + 1 + billIdx);
          const passedAmount = safeNumber(bill.amountpssd);
          const isUnpassed = !bill.amountpssd || passedAmount === 0;

          activeColumns.forEach((col, colIdx) => {
            const cell = row.getCell(colIdx + 1);
            const rawVal = bill[col.key];

            if (col.key === "balance") {
              const total = safeNumber(bill.totalamount);
              const totalDeductions = [
                "tds",
                "gsttds",
                "penalty",
                "overpay",
                "electricity",
                "cess",
                "building_cess",
                "labour_cess",
                "sd",
                "deposit",
                "postage",
                "postal_charge",
                "cc",
                "security",
                "postage_bill_copy",
                "welfare_cess",
                "conservency",
                "pg",
                "pg_interest",
                "esi",
                "pf",
                "esi_pfpenalty",
                "Linen_Loss",
                "berth_charge",
                "other_deductions",
                "Debit_recovery",
                "Water_cess_charge",
                "low_scoring",
                "Material_cost_r",
                "BG_late_fee",
                "ESI_PF_R",
                "short_payment",
              ].reduce((sum, key) => sum + safeNumber(bill[key]), 0);

              cell.value = total - passedAmount - totalDeductions;
              cell.alignment = { horizontal: "right", vertical: "middle" };
              cell.numFmt = moneyFormat;
            } else if (col.key === "amountpssd") {
              cell.value = passedAmount;
              cell.alignment = { horizontal: "right", vertical: "middle" };
              cell.numFmt = moneyFormat;
            } else if (col.type === "date") {
              cell.value = formatExcelDate(rawVal || "");
              cell.alignment = { horizontal: "center", vertical: "middle" };
            } else if (col.type === "number") {
              cell.value = safeNumber(rawVal);
              cell.alignment = { horizontal: "right", vertical: "middle" };
              cell.numFmt = moneyFormat;
            } else {
              cell.value = rawVal || (col.key === "cheque" ? "TFR" : "");
              cell.alignment = { horizontal: "center", vertical: "middle" };
            }

            if (isUnpassed) {
              cell.font = { color: { argb: "FFFF0000" } };
            }

            cell.border = border;
          });

          row.height = 20;
        });

        ws.eachRow((row) => {
          row.eachCell((cell) => {
            if (!cell.border) {
              cell.border = border;
            }
            cell.alignment = { ...cell.alignment, vertical: "middle" };
          });
        });

        ws.views = [{ state: "frozen", ySplit: billStartRow }];
        ws.pageSetup = {
          orientation: "landscape",
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        };
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Tharu_Sons_Contracts_Bills_${
        new Date().toISOString().split("T")[0]
      }.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast.success("Excel exported successfully");
    } catch (error) {
      console.error("Excel export error:", error);
      toast.error("Failed to export Excel");
    }
  };

  const unbilledTotal = Math.max(
    0,
    aggregateMetrics.totalBillableToDate - aggregateMetrics.totalBilled
  );

  return (
    <Layout title="Contract & Bill Management - Manager">
      <div className="flex flex-col lg:flex-row bg-gray-100 min-h-screen">
        <main className="flex-1 p-3 sm:p-4 lg:p-6">
          <BackButton />

          {/* Header */}
          <div className="mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <h1 className="text-2xl font-bold text-gray-800">
              Contract Details
            </h1>

            <div className="flex flex-wrap items-center gap-2.5">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-3.5 py-2.5 rounded-xl font-semibold transition duration-200 text-sm cursor-pointer"
                >
                  <FaUndo className="text-xs" />
                  <span>Reset All</span>
                </button>
              )}

              <button
                onClick={exportToExcel}
                disabled={contractsLoading || billsLoading}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-4 py-2.5 rounded-xl font-semibold shadow transition duration-200 text-sm cursor-pointer"
              >
                <FaFileExcel className="text-lg" />
                <span>Export Excel ({sortedContracts.length})</span>
              </button>
            </div>
          </div>

          {/* Totals & Status Summary (Shown Immediately Without Full-Page Blocking) */}
          <div className="space-y-4 text-slate-800 mb-4">
            {/* Status Filter Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              <button
                onClick={() => {
                  setStatusFilter("All");
                  setCurrentPage(1);
                  updateUrlParams({ status: "All", page: 1 });
                }}
                className="flex items-center justify-between p-2.5 sm:p-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 transition text-left cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FaFolderOpen className="text-blue-500 text-sm sm:text-base shrink-0" />
                  <span className="text-xs font-semibold text-blue-500 truncate">
                    All Contracts
                  </span>
                </div>
                <span className="text-sm sm:text-base font-bold text-blue-700 ml-1">
                  {contractsLoading ? "..." : statusCounts.all}
                </span>
              </button>

              <button
                onClick={() => {
                  setStatusFilter("Active");
                  setCurrentPage(1);
                  updateUrlParams({ status: "Active", page: 1 });
                }}
                className="flex items-center justify-between p-2.5 sm:p-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 transition text-left cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FaCheckCircle className="text-blue-500 text-sm sm:text-base shrink-0" />
                  <span className="text-xs font-semibold text-blue-900 truncate">
                    Active Contracts
                  </span>
                </div>
                <span className="text-sm sm:text-base font-bold text-blue-700 ml-1">
                  {contractsLoading ? "..." : statusCounts.active}
                </span>
              </button>

              <button
                onClick={() => {
                  setStatusFilter("extended");
                  setCurrentPage(1);
                  updateUrlParams({ status: "extended", page: 1 });
                }}
                className="flex items-center justify-between p-2.5 sm:p-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 transition text-left cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FaClipboardCheck className="text-blue-500 text-sm sm:text-base shrink-0" />
                  <span className="text-xs font-semibold text-blue-900 truncate">
                    Extended
                  </span>
                </div>
                <span className="text-sm sm:text-base font-bold text-blue-700 ml-1">
                  {contractsLoading ? "..." : statusCounts.extended}
                </span>
              </button>

              <button
                onClick={() => {
                  setStatusFilter("Completed");
                  setCurrentPage(1);
                  updateUrlParams({ status: "Completed", page: 1 });
                }}
                className="flex items-center justify-between p-2.5 sm:p-3 rounded-xl bg-cyan-50 hover:bg-blue-100 border border-blue-200 transition text-left cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FaClipboardCheck className="text-blue-600 text-sm sm:text-base shrink-0" />
                  <span className="text-xs font-semibold text-blue-900 truncate">
                    Completed
                  </span>
                </div>
                <span className="text-sm sm:text-base font-bold text-blue-700 ml-1">
                  {contractsLoading ? "..." : statusCounts.completed}
                </span>
              </button>

              <button
                onClick={() => {
                  setStatusFilter("Closed");
                  setCurrentPage(1);
                  updateUrlParams({ status: "Closed", page: 1 });
                }}
                className="flex items-center justify-between p-2.5 sm:p-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 transition text-left cursor-pointer active:scale-95 col-span-2 sm:col-span-1"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FaTimesCircle className="text-blue-500 text-sm sm:text-base shrink-0" />
                  <span className="text-xs font-semibold text-blue-900 truncate">
                    Closed
                  </span>
                </div>
                <span className="text-sm sm:text-base font-bold text-blue-700 ml-1">
                  {contractsLoading ? "..." : statusCounts.closed}
                </span>
              </button>
            </div>

            {/* Financial Metrics Viewable Content */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="p-3 sm:p-3.5 rounded-xl bg-white border border-blue-200 border-l-4 border-l-blue-500 shadow-sm">
                <p className="text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Total Billed
                </p>
                <h2 className="text-base sm:text-lg font-bold text-slate-800 mt-0.5">
                  {billsLoading
                    ? "Calculating..."
                    : `₹${Math.round(aggregateMetrics.totalBilled).toLocaleString(
                        "en-IN"
                      )}`}
                </h2>
                <p className="text-[10px] text-slate-400 mt-1">Actual Billed</p>
              </div>

              <div className="p-3 sm:p-3.5 rounded-xl bg-white border border-blue-200 border-l-4 border-l-blue-500 shadow-sm">
                <p className="text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Unbilled Amount
                </p>
                <h2 className="text-base sm:text-lg font-bold text-slate-800 mt-0.5">
                  {billsLoading
                    ? "Calculating..."
                    : `₹${Math.round(unbilledTotal).toLocaleString("en-IN")}`}
                </h2>
                <p className="text-[10px] text-slate-400 mt-1">Till Now</p>
              </div>

              <div className="p-3 sm:p-3.5 rounded-xl bg-white border border-blue-200 border-l-4 border-l-blue-500 shadow-sm">
                <p className="text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Current Total Billed
                </p>
                <h2 className="text-base sm:text-lg font-bold text-slate-800 mt-0.5">
                  {billsLoading
                    ? "Calculating..."
                    : `₹${Math.round(
                        aggregateMetrics.totalBillableToDate
                      ).toLocaleString("en-IN")}`}
                </h2>
                <p className="text-[10px] text-slate-400 mt-1">
                  Billed + Unbilled
                </p>
              </div>

              <div className="p-3 sm:p-3.5 rounded-xl bg-white border border-blue-200 border-l-4 border-l-blue-500 shadow-sm">
                <p className="text-[11px] sm:text-xs font-medium text-slate-500 uppercase tracking-wide truncate">
                  Balance To Bill
                </p>
                <h2 className="text-base sm:text-lg font-bold text-slate-800 mt-0.5">
                  {billsLoading
                    ? "Calculating..."
                    : `₹${Math.round(
                        aggregateMetrics.totalBalanceToBill
                      ).toLocaleString("en-IN")}`}
                </h2>
                <p className="text-[10px] text-slate-400 mt-1">
                  Remaining Value
                </p>
              </div>
            </div>
          </div>

          {/* Notifications */}
          <div className="flex justify-end mb-4">
            <div className="relative" ref={notificationRef}>
              <button
                onClick={() => setShowNotifications((prev) => !prev)}
                className="relative flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-white shadow-md border hover:bg-gray-100 transition"
              >
                <FaBell className="text-lg sm:text-xl text-gray-700" />
                {contractNotifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[11px] font-bold rounded-full w-5 h-5 flex items-center justify-center">
                    {contractNotifications.length}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-3 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-gray-200 z-50 overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 bg-blue-600 text-white">
                    <h3 className="font-semibold text-lg">Notifications</h3>
                    <span className="bg-white text-blue-600 px-2 py-1 rounded-full text-xs font-bold">
                      {contractNotifications.length}
                    </span>
                  </div>
                  {contractNotifications.length === 0 ? (
                    <div className="py-10 text-center text-gray-500">
                      🎉 No notifications
                    </div>
                  ) : (
                    <div className="max-h-96 overflow-y-auto">
                      {contractNotifications.map((item) => (
                        <div
                          key={item.fileno}
                          className="flex items-start gap-3 px-5 py-4 border-b last:border-b-0 hover:bg-gray-50 transition"
                        >
                          <div className="flex-shrink-0 w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
                            🔔
                          </div>
                          <div className="flex-1">
                            <h4 className="font-semibold text-purple-700">
                              {item.fileno}{" "}
                              {item.contractNumber && `- ${item.contractNumber}`}
                            </h4>
                            <p className="text-sm text-gray-600 mt-1">
                              Billable amount reached{" "}
                              <span className="font-bold text-red-600">
                                {item.percentage}%
                              </span>
                              .
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="px-5 py-3 bg-gray-50 text-center text-xs text-gray-500">
                    Total Notifications: {contractNotifications.length}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Search, Filter & Sort Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-4 lg:grid-cols-5 gap-3 mb-6">
            <div className="relative">
              <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  const nextQ = e.target.value;
                  setSearchTerm(nextQ);
                  setCurrentPage(1);
                  updateUrlParams({ q: nextQ, page: 1 });
                }}
                placeholder="Search contracts..."
                className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-xl bg-white shadow-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
              />
            </div>

            <div className="relative flex items-center bg-white border border-slate-300 rounded-xl shadow-sm px-3 py-2">
              <FaBuilding className="text-slate-500 mr-2 text-sm" />
              <select
                value={railway}
                onChange={(e) => {
                  const nextRailway = e.target.value;
                  setRailway(nextRailway);
                  setCurrentPage(1);
                  updateUrlParams({ railway: nextRailway, page: 1 });
                }}
                className="bg-transparent font-medium text-slate-700 outline-none cursor-pointer text-sm w-full"
              >
                <option value="All">All Zones</option>
                {uniqueRailways.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative flex items-center bg-white border border-slate-300 rounded-xl shadow-sm px-3 py-2">
              <FaBuilding className="text-slate-500 mr-2 text-sm" />
              <select
                value={divisionFilter}
                onChange={(e) => {
                  const nextDivision = e.target.value;
                  setDivisionFilter(nextDivision);
                  setCurrentPage(1);
                  updateUrlParams({ division: nextDivision, page: 1 });
                }}
                className="bg-transparent font-medium text-slate-700 outline-none cursor-pointer text-sm w-full"
              >
                <option value="All">All Divisions</option>
                {uniqueDivisions.map((div) => (
                  <option key={div} value={div}>
                    {div}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative flex items-center bg-white border border-slate-300 rounded-xl shadow-sm px-3 py-2">
              <FaFilter className="text-slate-500 mr-2 text-sm" />
              <select
                value={statusFilter}
                onChange={(e) => {
                  const nextStatus = e.target.value;
                  setStatusFilter(nextStatus);
                  setCurrentPage(1);
                  updateUrlParams({ status: nextStatus, page: 1 });
                }}
                className="bg-transparent font-medium text-slate-700 outline-none cursor-pointer text-sm w-full"
              >
                <option value="All">All Statuses</option>
                <option value="Active">Active</option>
                <option value="extended">Extended</option>
                <option value="Completed">Completed</option>
                <option value="Closed">Closed</option>
              </select>
            </div>

            <div className="relative flex items-center bg-white border border-slate-300 rounded-xl shadow-sm px-3 py-2">
              <FaSortAmountDown className="text-slate-500 mr-2 text-sm" />
              <select
                value={sortBy}
                onChange={(e) => {
                  const nextSort = e.target.value;
                  setSortBy(nextSort);
                  setCurrentPage(1);
                  updateUrlParams({ sort: nextSort, page: 1 });
                }}
                className="bg-transparent font-medium text-slate-700 outline-none cursor-pointer text-sm w-full"
              >
                <option value="all">Select</option>
                <option value="date-desc">Newest Contract First</option>
                <option value="date-asc">Oldest Contract First</option>
                <option value="value-desc">Value: High to Low</option>
                <option value="value-asc">Value: Low to High</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-4">
            {/* DATE RANGE FILTERS */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
              <div className="flex items-center space-x-2">
                <FaCalendarAlt className="text-slate-400" />
                <span>From Date:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    setStartDate(nextFrom);
                    setCurrentPage(1);
                    updateUrlParams({ from: nextFrom, page: 1 });
                  }}
                  className="border border-slate-200 rounded-md p-1 bg-slate-50 focus:bg-white focus:outline-none text-slate-700 font-mono"
                />
              </div>
              <div className="flex items-center space-x-2">
                <span>To Date:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    const nextTo = e.target.value;
                    setEndDate(nextTo);
                    setCurrentPage(1);
                    updateUrlParams({ to: nextTo, page: 1 });
                  }}
                  className="border border-slate-200 rounded-md p-1 bg-slate-50 focus:bg-white focus:outline-none text-slate-700 font-mono"
                />
              </div>
              {(startDate || endDate) && (
                <button
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                    setCurrentPage(1);
                    updateUrlParams({ from: "", to: "", page: 1 });
                  }}
                  className="text-red-500 hover:text-red-700 underline font-semibold cursor-pointer ml-auto"
                >
                  Clear Range
                </button>
              )}
            </div>

            <div className="flex items-center p-1 rounded-xl shadow-sm gap-1">
              {[
                { label: "All", value: "All" },
                { label: "Sub Only", value: "sub" },
                { label: "Remove Sub", value: "removeSub" },
              ].map((item) => (
                <button
                  key={item.value}
                  onClick={() => {
                    setSubFilter(item.value);
                    setCurrentPage(1);
                    updateUrlParams({ sub: item.value, page: 1 });
                  }}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                    subFilter === item.value
                      ? "bg-slate-800 text-white shadow"
                      : "text-slate-600 bg-white hover:bg-slate-100"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Counter */}
          <div className="mb-4 flex justify-between items-center">
            <span className="text-sm text-gray-500">
              Showing {sortedContracts.length > 0 ? indexOfFirstItem + 1 : 0}-
              {Math.min(indexOfLastItem, sortedContracts.length)} of{" "}
              {sortedContracts.length}
            </span>
          </div>

          {contractsLoading ? (
            <div className="bg-white rounded-xl shadow border border-gray-200 p-4 animate-pulse mb-8">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-12 bg-gray-200 rounded mb-3"></div>
              ))}
            </div>
          ) : currentDisplayedContracts.length === 0 ? (
            <div className="bg-white text-center py-12 rounded-xl shadow border border-gray-200 text-gray-500 mb-8">
              No contracts matched your current filters or search query terms.
            </div>
          ) : (
            <div className="mb-8">
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto bg-white rounded-xl shadow border border-gray-200">
                <table className="min-w-full text-sm text-gray-700">
                  <thead className="bg-blue-500 border-b text-white">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold border-r">
                        File No
                      </th>
                      <th className="px-4 py-3 text-left font-semibold border-r">
                        Division
                      </th>
                      <th className="px-4 py-3 text-left font-semibold border-r">
                        Name of Work
                      </th>
                      <th className="px-4 py-3 text-left font-semibold border-r">
                        Manager
                      </th>
                      <th className="px-4 py-3 text-left font-semibold border-r">
                        Contract Number
                      </th>
                      <th className="px-4 py-3 text-left font-semibold border-r">
                        Contract Value
                      </th>
                      <th className="px-4 py-3 text-left font-semibold border-r">
                        Started On
                      </th>
                      <th className="px-4 py-3 text-left font-semibold border-r">
                        Validity / Progress
                      </th>
                      <th className="px-4 py-3 text-left font-semibold border-r">
                        Extension
                      </th>
                      <th className="px-4 py-3 text-center font-semibold">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {currentDisplayedContracts.map((contract) => {
                      const key = contract.fileno || contract._id;
                      const metrics =
                        metricsByFileNo.get(key) ||
                        getContractBillingMetrics(contract, []);
                      const datePercentage =
                        getDateCompletionPercentage(contract);

                      const getDateColor = (pct) => {
                        if (pct >= 100) return "bg-purple-600";
                        if (pct >= 75) return "bg-red-500";
                        if (pct >= 50) return "bg-orange-500";
                        return "bg-indigo-600";
                      };

                      const getBillableColor = (pct) => {
                        if (pct >= 100) return "bg-emerald-600";
                        if (pct >= 75) return "bg-teal-500";
                        if (pct >= 50) return "bg-blue-500";
                        return "bg-sky-500";
                      };

                      return (
                        <tr
                          key={contract._id}
                          className={`transition-colors cursor-pointer ${
                            statusClasses[contract.status] ||
                            "bg-slate-200 text-slate-800"
                          }`}
                          onClick={() =>
                            navigate(
                              `/dashboard/manager/bills/${contract.fileno}`
                            )
                          }
                        >
                          <td className="px-4 py-3 border-r font-semibold text-blue-700">
                            {contract.fileno || "N/A"}
                          </td>
                          <td className="px-4 py-3 font-medium border-r">
                            {contract.division || "N/A"}
                          </td>
                          <td className="px-4 py-3 border-r capitalize">
                            {contract.workname || "N/A"}
                          </td>
                          <td className="px-4 py-3 border-r">
                            <div className="flex text-center flex-col gap-1">
                              <p className="font-medium capitalize">
                                {contract.managername || "N/A"}
                              </p>
                              {contract.owner && (
                                <p className="capitalize bg-green-500 px-2 text-white text-xs rounded">
                                  {contract.owner}
                                </p>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r break-all whitespace-normal">
                            {contract.contractNumber || "N/A"}
                          </td>
                          <td className="px-4 py-3 border-r">
                            ₹
                            {Number(
                              contract.contractvalue || 0
                            ).toLocaleString("en-IN")}
                          </td>
                          <td className="px-4 py-3 border-r whitespace-nowrap overflow-hidden text-ellipsis">
                            {formatDate(contract.startdate)}
                          </td>
                          <td className="px-4 py-3 border-r">
                            <div
                              className="min-w-[220px] space-y-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div>
                                <div className="flex justify-between text-xs mb-1">
                                  <span className="font-medium text-slate-500">
                                    Timeline ({formatDate(contract.enddate)})
                                  </span>
                                  <span className="font-semibold text-slate-700">
                                    {datePercentage}%
                                  </span>
                                </div>
                                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full ${getDateColor(
                                      datePercentage
                                    )} transition-all duration-500`}
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        datePercentage
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>

                              <div>
                                <div className="flex justify-between text-xs mb-1">
                                  <span className="font-medium text-slate-500">
                                    Billable To Date
                                  </span>
                                  <span className="font-semibold text-emerald-700">
                                    {metrics.billableToDatePercentage}%
                                  </span>
                                </div>
                                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full ${getBillableColor(
                                      metrics.billableToDatePercentage
                                    )} transition-all duration-500`}
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        metrics.billableToDatePercentage
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-1 pt-1">
                                <span className="inline-block px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 rounded-full text-xs font-semibold">
                                  Billed: ₹
                                  {metrics.actualBilledAmount.toLocaleString(
                                    "en-IN"
                                  )}
                                </span>
                              </div>

                              {!metrics.isExpired && (
                                <div className="pt-1.5 border-t border-slate-100 text-[11px] space-y-1 text-slate-600">
                                  {metrics.lastBillToDate && (
                                    <div className="flex justify-between items-center">
                                      <span className="text-slate-400">
                                        Last Bill To:
                                      </span>
                                      <span className="font-semibold text-slate-700">
                                        {formatDate(metrics.lastBillToDate)}
                                      </span>
                                    </div>
                                  )}
                                  <div className="flex justify-between items-center">
                                    <span className="text-slate-400">
                                      Unbilled:
                                    </span>
                                    <span className="font-medium text-slate-700">
                                      ₹
                                      {Math.round(
                                        metrics.currentBillableValue -
                                          metrics.actualBilledAmount
                                      ).toLocaleString("en-IN")}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className="text-slate-400">
                                      Billed + Unbilled:
                                    </span>
                                    <span className="font-semibold text-slate-800">
                                      ₹
                                      {Math.round(
                                        metrics.currentBillableValue
                                      ).toLocaleString("en-IN")}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className="text-slate-400">
                                      Balance:
                                    </span>
                                    <span className="font-semibold text-emerald-700">
                                      ₹
                                      {Math.round(
                                        metrics.balanceToBill
                                      ).toLocaleString("en-IN")}
                                    </span>
                                  </div>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 border-r whitespace-nowrap text-center font-small font-semibold">
                            {contract.extension && (
                              <span>{formatDate(contract.extension)}</span>
                            )}

                            {Number(contract.extendedvalue) > 0 && (
                              <div className="underline">
                                ₹
                                {Number(contract.extendedvalue).toLocaleString(
                                  "en-IN"
                                )}{" "}
                                <br />
                                Total: ₹
                                {Number(contract.contractvalue || 0) +
                                  Number(contract.extendedvalue)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center font-bold">
                            {contract.status || "N/A"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 md:hidden">
                {currentDisplayedContracts.map((contract) => {
                  const key = contract.fileno || contract._id;
                  const contractBills = contract.fileno
                    ? billsByFileNo.get(contract.fileno) || []
                    : [];
                  const metrics =
                    metricsByFileNo.get(key) ||
                    getContractBillingMetrics(contract, contractBills);
                  const datePercentage = getDateCompletionPercentage(contract);

                  const getDateColor = (pct) => {
                    if (pct >= 100) return "bg-purple-600";
                    if (pct >= 75) return "bg-red-500";
                    if (pct >= 50) return "bg-orange-500";
                    return "bg-indigo-600";
                  };

                  let progressColor = "bg-green-500";
                  if (metrics.billableToDatePercentage >= 100)
                    progressColor = "bg-purple-600";
                  else if (metrics.billableToDatePercentage >= 75)
                    progressColor = "bg-orange-500";
                  else if (metrics.billableToDatePercentage >= 50)
                    progressColor = "bg-yellow-500";

                  const contractValue = Number(contract.contractvalue || 0);
                  const penalty = contractBills.reduce(
                    (sum, bill) => sum + Number(bill.penalty || 0),
                    0
                  );

                  return (
                    <div
                      key={contract._id}
                      className="bg-white rounded-2xl p-3.5 shadow-sm hover:shadow-md border border-slate-200 active:scale-[0.98] transition cursor-pointer flex flex-col justify-between"
                      onClick={() =>
                        navigate(`/dashboard/manager/bills/${contract.fileno}`)
                      }
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-100">
                          <span className="font-bold text-purple-700 text-base">
                            {contract.fileno || "N/A"}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              statusBadge[contract.status] ||
                              "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {contract.status || "N/A"}
                          </span>
                        </div>

                        <h4
                          className="font-semibold text-slate-800 text-xs line-clamp-2 mb-2 capitalize"
                          title={contract.workname}
                        >
                          {contract.workname || "N/A"}
                        </h4>

                        <div className="text-[11px] text-slate-600 space-y-1 mb-3 bg-slate-50 p-2 rounded-xl border border-slate-100">
                          <div className="flex justify-between">
                            <span className="text-slate-400">Division:</span>
                            <span className="font-medium text-slate-700">
                              {contract.division || "N/A"}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Manager:</span>
                            <span className="font-medium text-slate-700 capitalize">
                              {contract.managername || "N/A"}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Contract No:</span>
                            <span className="font-medium text-slate-700">
                              {contract.contractNumber || "N/A"}
                            </span>
                          </div>
                          {metrics.lastBillToDate && (
                            <div className="flex justify-between">
                              <span className="text-slate-400">
                                Last Bill To:
                              </span>
                              <span className="font-medium text-slate-700">
                                {formatDate(metrics.lastBillToDate)}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="mb-3">
                          <div className="flex justify-between text-[11px] mb-1 font-semibold text-slate-700">
                            <span>
                              Billable To Date: ₹
                              {Math.round(
                                metrics.currentBillableValue
                              ).toLocaleString("en-IN")}
                            </span>
                            <span className="text-purple-700">
                              {metrics.billableToDatePercentage}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${progressColor} transition-all duration-300`}
                              style={{
                                width: `${Math.min(
                                  100,
                                  metrics.billableToDatePercentage
                                )}%`,
                              }}
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="font-medium text-slate-500">
                              Timeline ({formatDate(contract.enddate)})
                            </span>
                            <span className="font-semibold text-slate-700">
                              {datePercentage}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${getDateColor(
                                datePercentage
                              )} transition-all duration-500`}
                              style={{
                                width: `${Math.min(100, datePercentage)}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 text-[11px] space-y-1.5">
                        <div className="flex justify-between items-center">
                          <span className="text-slate-400">Actual Billed:</span>
                          <span className="font-semibold text-blue-700">
                            ₹
                            {metrics.actualBilledAmount.toLocaleString("en-IN")}
                          </span>
                        </div>

                        <div className="flex justify-between items-center">
                          <span className="text-slate-400">
                            Contract Value:
                          </span>
                          <span className="font-bold text-slate-800">
                            ₹{contractValue.toLocaleString("en-IN")}
                          </span>
                        </div>

                        {penalty > 0 && (
                          <div className="flex justify-between items-center text-red-600">
                            <span>Penalty:</span>
                            <span className="font-bold">
                              ₹{penalty.toLocaleString("en-IN")}
                            </span>
                          </div>
                        )}

                        {contract.extension && (
                          <div className="flex justify-between items-center text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            <span>Extension:</span>
                            <span>{formatDate(contract.extension)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex justify-between items-center mt-6 bg-white p-4 rounded-xl shadow border border-gray-200">
                  <button
                    onClick={() => {
                      const nextPage = Math.max(currentPage - 1, 1);
                      setCurrentPage(nextPage);
                      updateUrlParams({ page: nextPage });
                    }}
                    disabled={currentPage === 1}
                    className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed transition font-semibold text-sm cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="text-sm font-medium text-slate-600">
                    Page <strong className="text-slate-900">{currentPage}</strong>{" "}
                    of {totalPages}
                  </span>
                  <button
                    onClick={() => {
                      const nextPage = Math.min(currentPage + 1, totalPages);
                      setCurrentPage(nextPage);
                      updateUrlParams({ page: nextPage });
                    }}
                    disabled={currentPage === totalPages}
                    className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed transition font-semibold text-sm cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </Layout>
  );
};

export default Contracts;
