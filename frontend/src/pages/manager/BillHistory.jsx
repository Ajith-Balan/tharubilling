import React, { useState, useEffect, useMemo } from "react";
import Layout from "../../components/layout/Layout";
import { useAuth } from "../../context/Auth";
import axios from "axios";
import {
  FaEdit,
  FaSave,
  FaTrash,
  FaTimes,
  FaSearch,
  FaFilter,
  FaSortAmountDown,
  FaFolderOpen,
  FaCalendarAlt,
  FaFileDownload,
  FaBuilding,
} from "react-icons/fa";
import { toast } from "react-toastify";
import BackButton from "../../components/layout/BackButton";
import * as XLSX from "xlsx";
import { useNavigate, useParams, Link } from "react-router-dom";
import ExcelJS from "exceljs";

const BillHistory = () => {
  const navigate = useNavigate();
  const {id} = useParams()

  const [auth] = useAuth();
  const [contractsMap, setContractsMap] = useState({});
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filter and Sort states
  const [searchQuery, setSearchQuery] = useState("");
  // "All" | "PASSED" | "E-Invoice_Pending" | "NOT_TAKEN" | "PENDING"
  const [statusFilter, setStatusFilter] = useState("All");
  const [ownerFilter, setOwnerFilter] = useState("All"); // "All", "Sub Only", "Remove Sub"
  const [divisionFilter, setDivisionFilter] = useState("All");
  const [sortBy, setSortBy] = useState("date-desc");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [contractTab, setContractTab] = useState("All");
  const [editingBill, setEditingBill] = useState(null);
  const [editData, setEditData] = useState({});

  // Pagination Configuration
  const [currentPage, setCurrentPage] = useState(1);
  const contractsPerPage = 10;

  const loadData = async () => {
    try {
      setLoading(true);

      const [contractsRes, billsRes] = await Promise.all([
        axios.get(`${import.meta.env.VITE_APP_BACKEND}/api/v1/contracts/getcontracts`),
        axios.get(`${import.meta.env.VITE_APP_BACKEND}/api/v1/bills/getbills`),
      ]);

      const contracts = (contractsRes.data.contracts || contractsRes.data || []).sort(
        (a, b) =>
          String(b.fileno || "").localeCompare(String(a.fileno || ""), undefined, {
            numeric: true,
          })
      );

      const mappedContracts = {};
      contracts.forEach((c) => {
        if (c.fileno) {
          mappedContracts[c.fileno] = c;
        }
      });

      setContractsMap(mappedContracts);

      const sortedBills = (billsRes.data.bills || billsRes.data || []).sort(
        (a, b) => new Date(b.einvoicedate) - new Date(a.einvoicedate)
      );
      setBills(sortedBills);
    } catch (err) {
      console.error(err);
      toast.error("Failed to load data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (auth?.user) {
      loadData();
    }
  }, [auth?.user]);







  // ==================== SILENT AUTOMATIC EMAIL TRIGGER ====================
  useEffect(() => {
    const triggerAutoEmails = async () => {
      try {
        await axios.post(`${import.meta.env.VITE_APP_BACKEND}/api/v1/bills/invoiceupdate`);
      } catch (err) {
        console.error("Background automated invoice email check failed:", err);
      }
    };

    if (auth?.user) {
      triggerAutoEmails();
    }
  }, [auth?.user]);
  // ========================================================================

  const formatDate = (date) => {
    if (!date) return "-";
    const d = new Date(date);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleDateString("en-GB").replace(/\//g, "-");
  };

  const formatToInputDate = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "";
    return date.toISOString().split("T")[0];
  };

  const formatCurrency = (num) => {
    if (num === undefined || num === null || isNaN(num)) return "-";
    return new Intl.NumberFormat("en-IN", {
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    }).format(num);
  };

  const uniqueDivisions = useMemo(() => {
    const divisions = new Set();
    Object.values(contractsMap).forEach((contract) => {
      if (contract.division) {
        divisions.add(contract.division);
      }
    });
    return Array.from(divisions).sort();
  }, [contractsMap]);

  // Summary logic for bills filtering
  const filteredAndSortedBills = useMemo(() => {
    let result = [...bills];

 if (searchQuery.trim() !== "") {
  const q = searchQuery.trim().toLowerCase();

  result = result.filter(
    (bill) =>
      String(bill.billno || "").trim().toLowerCase().includes(q) ||
      String(bill.fileno || "").trim().toLowerCase().includes(q)
  );
}

    if (statusFilter === "PENDING" || statusFilter === "NOT_TAKEN") {
      // Do not display existing bills when viewing unbilled/pending-contract views
      result = [];
    } else if (statusFilter === "E-Invoice_Pending") {
      result = result.filter((bill) => {
        const hasEInvoiceDate = Boolean(bill.einvoicedate);
        const rawPassed = String(bill.amountpssd ?? "").trim();

        const isPassedAmountEmpty =
          rawPassed === "" || rawPassed === "0" || Number(rawPassed) === 0;

        const isPendingStatus =
          (bill.status || "pending").toLowerCase() === "pending";

        return hasEInvoiceDate && isPassedAmountEmpty && isPendingStatus;
      });
    } else if (statusFilter === "PASSED") {
      result = result.filter(
        (bill) => (bill.status || "").toUpperCase() === "PASSED"
      );
    }

    if (divisionFilter !== "All") {
      result = result.filter((bill) => {
        const contract = contractsMap[bill.fileno];
        return contract && contract.division === divisionFilter;
      });
    }

    if (ownerFilter !== "All") {
      result = result.filter((bill) => {
        const billFileNo = String(bill.fileno || "").trim().toLowerCase();

        const contract = Object.values(contractsMap).find(
          (c) => String(c.fileno || "").trim().toLowerCase() === billFileNo
        );

        if (!contract) return false;

        const owner = String(contract.owner || "").trim().toLowerCase();
        const isSub = owner === "sub" || owner.includes("sub ");

        if (ownerFilter === "Sub Only") return isSub;
        if (ownerFilter === "Remove Sub") return !isSub;
        return true;
      });
    }

    if (startDate) {
      const start = new Date(startDate);
      start.setHours(0, 0, 0, 0);
      result = result.filter(
        (bill) => bill.einvoicedate && new Date(bill.einvoicedate) >= start
      );
    }
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      result = result.filter(
        (bill) => bill.einvoicedate && new Date(bill.einvoicedate) <= end
      );
    }

    result.sort((a, b) => {
      if (sortBy === "date-desc")
        return new Date(b.einvoicedate || 0) - new Date(a.einvoicedate || 0);
      if (sortBy === "date-asc")
        return new Date(a.einvoicedate || 0) - new Date(b.einvoicedate || 0);
      if (sortBy === "amount-desc")
        return (b.totalamount || 0) - (a.totalamount || 0);
      if (sortBy === "amount-asc")
        return (a.totalamount || 0) - (b.totalamount || 0);
      return 0;
    });

    return result;
  }, [
    bills,
    searchQuery,
    statusFilter,
    divisionFilter,
    sortBy,
    startDate,
    endDate,
    contractsMap,
    ownerFilter,
  ]);

  const contractFilteredBills = useMemo(() => {
    if (contractTab === "All") return filteredAndSortedBills;

    return filteredAndSortedBills.filter((bill) => {
      const contract = contractsMap[bill.fileno] || {};
      return (contract.status || "").toLowerCase() === contractTab.toLowerCase();
    });
  }, [filteredAndSortedBills, contractsMap, contractTab]);

  const groupedBills = useMemo(() => {
    const groups = {};
    contractFilteredBills.forEach((bill) => {
      const key = String(bill.fileno || "").trim();
      if (!groups[key]) {
        groups[key] = [];
      }
      groups[key].push(bill);
    });
    return groups;
  }, [contractFilteredBills]);

  // All bills indexed by normalized fileno (unaffected when filteredAndSortedBills is cleared)
  const allBillsByFileNo = useMemo(() => {
    const map = {};
    bills.forEach((bill) => {
      const key = String(bill.fileno || "").trim().toLowerCase();
      if (!key) return;
      if (!map[key]) map[key] = [];
      map[key].push(bill);
    });
    return map;
  }, [bills]);

  // Summary logic for generating "NOT TAKEN" unbilled month rows using actual contract bills
  const getUnbilledMonthsList = (contract) => {
    if (!contract || (contract.status || "").toLowerCase() !== "active") return [];

    const fileKey = String(contract.fileno || "").trim().toLowerCase();
    const actualContractBills = allBillsByFileNo[fileKey] || [];

    const today = new Date();
    const endMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);

    let startMonth = null;

    if (actualContractBills.length > 0) {
      const sortedByDate = [...actualContractBills].sort(
        (a, b) => new Date(b.billto || 0) - new Date(a.billto || 0)
      );
      const latestBill = sortedByDate[0];

      if (latestBill?.billto) {
        const lastDate = new Date(latestBill.billto);
        startMonth = new Date(lastDate.getFullYear(), lastDate.getMonth() + 1, 1);
      }
    } else if (contract.startdate) {
      const sDate = new Date(contract.startdate);
      if (!isNaN(sDate.getTime())) {
        startMonth = new Date(sDate.getFullYear(), sDate.getMonth(), 1);
      }
    }

    if (!startMonth || startMonth > endMonth) return [];

    const latestBillAmount =
      actualContractBills.length > 0
        ? Number(
            [...actualContractBills].sort(
              (a, b) => new Date(b.billto || 0) - new Date(a.billto || 0)
            )[0]?.netamount || 0
          )
        : 0;

 const getMonthsDifference = (startDate, endDate) => {
  const start = new Date(startDate);
  const end = new Date(endDate);

  return (
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth()) +
    1
  );
};

const totalMonths = getMonthsDifference(
  contract.startdate,
  contract.enddate
);

const monthlyAmount =
  totalMonths > 0
    ? Number(contract.contractvalue || 0) / totalMonths
    : 0;
    
    const pendingList = [];
    let cursor = new Date(startMonth);

    while (cursor <= endMonth) {
      const monthLabel = cursor.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      });

      const firstDay = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
      const lastDay = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);

      pendingList.push({
        id: `pending-${contract.fileno}-${cursor.getFullYear()}-${cursor.getMonth()}`,
        monthLabel,
        billfrom: firstDay,
        billto: lastDay,
        monthlyAmount,
        status: "NOT TAKEN",
      });

      cursor.setMonth(cursor.getMonth() + 1);
    }

    return pendingList;
  };

  const allContracts = useMemo(() => {
    let contracts = Object.values(contractsMap);

    const normalizeFileNo = (value) =>
      String(value || "").trim().toLowerCase();

    const matchesOwner = (contract) => {
      if (ownerFilter === "All") return true;
      const owner = String(contract.owner || "").trim().toLowerCase();
      const isSub = owner === "sub" || owner.includes("sub ");
      return ownerFilter === "Sub Only" ? isSub : !isSub;
    };

    if (statusFilter === "PENDING") {
      // BillHistory logic: contracts with no bills and pendingMonths > 0
      contracts = contracts.filter((contract) => {
        const fileNo = normalizeFileNo(contract.fileno);
        const hasBills = bills.some(
          (bill) => normalizeFileNo(bill.fileno) === fileNo
        );
        if (hasBills) return false;
        if (!contract.startdate) return false;

        const start = new Date(contract.startdate);
        const today = new Date();
        if (isNaN(start.getTime())) return false;

        const pendingMonths =
          (today.getFullYear() - start.getFullYear()) * 12 +
          (today.getMonth() - start.getMonth());

        return pendingMonths > 0;
      });

      if (ownerFilter !== "All") {
        contracts = contracts.filter(matchesOwner);
      }
    } else if (statusFilter === "NOT_TAKEN") {
      // Summary logic for unbilled ("NOT TAKEN") months
      contracts = contracts.filter(
        (contract) => getUnbilledMonthsList(contract).length > 0
      );

      if (ownerFilter !== "All") {
        contracts = contracts.filter(matchesOwner);
      }
    } else {
      // "All" and other bill statuses use Summary filtering logic
      const matchingFileNos = new Set(
        filteredAndSortedBills.map((b) => normalizeFileNo(b.fileno))
      );

      const isDateFiltered = Boolean(startDate || endDate);

      if (
        statusFilter === "E-Invoice_Pending" ||
        statusFilter === "PASSED" ||
        isDateFiltered ||
        ownerFilter !== "All"
      ) {
        contracts = contracts.filter((c) =>
          matchingFileNos.has(normalizeFileNo(c.fileno))
        );
      }
    }

if (searchQuery.trim() !== "") {
  const q = searchQuery.trim().toLowerCase();

  const matchingBillFileNos = new Set(
    filteredAndSortedBills.map((bill) =>
      String(bill.fileno || "").trim().toLowerCase()
    )
  );

  contracts = contracts.filter((c) => {
    const fileNo = normalizeFileNo(c.fileno);

    return (
      fileNo.includes(q) ||
      String(c.workname || "").toLowerCase().includes(q) ||
      matchingBillFileNos.has(fileNo)
    );
  });
}

    if (contractTab !== "All") {
      contracts = contracts.filter(
        (c) =>
          String(c.status || "").toLowerCase() === contractTab.toLowerCase()
      );
    }

    if (divisionFilter !== "All") {
      contracts = contracts.filter((c) => c.division === divisionFilter);
    }

    if (statusFilter === "PENDING") {
      return contracts.sort(
        (a, b) => new Date(a.startdate) - new Date(b.startdate)
      );
    }

    return contracts.sort((a, b) =>
      String(b.fileno || "").localeCompare(String(a.fileno || ""), undefined, {
        numeric: true,
      })
    );
  }, [
    contractsMap,
    bills,
    allBillsByFileNo,
    contractTab,
    divisionFilter,
    searchQuery,
    statusFilter,
    startDate,
    endDate,
    ownerFilter,
    filteredAndSortedBills,
  ]);

  const totalPages = Math.ceil(allContracts.length / contractsPerPage) || 1;

  const paginatedContracts = useMemo(() => {
    const start = (currentPage - 1) * contractsPerPage;
    return allContracts.slice(start, start + contractsPerPage);
  }, [allContracts, currentPage]);

  // const handleExportExcel = () => {
  //   try {
  //     if (contractFilteredBills.length === 0) {
  //       toast.warning("No data matching applied filters to export.");
  //       return;
  //     }

  //     const sortedBillsForExport = [...contractFilteredBills].sort((a, b) => {
  //       const fileA = String(a.fileno || "").trim();
  //       const fileB = String(b.fileno || "").trim();
  //       return fileB.localeCompare(fileA, undefined, {
  //         numeric: true,
  //         sensitivity: "base",
  //       });
  //     });

  //     const formatIfDate = (val, key) => {
  //       if (!val) return "-";
  //       const lowerKey = key.toLowerCase();
  //       if (lowerKey.includes("date") || lowerKey.includes("dt")) {
  //         const parsed = new Date(val);
  //         if (!isNaN(parsed.getTime())) {
  //           return parsed.toISOString().split("T")[0];
  //         }
  //       }
  //       return val;
  //     };

  //     const exportRows = sortedBillsForExport.map((bill) => {
  //       const currentContract = contractsMap[bill.fileno] || {};
  //       const gross = Number(bill.netamount || 0);
  //       const penalty = Number(bill.penalty || 0);

  //       return {
  //         "File No": bill.fileno,
  //         "Work Name": `${currentContract.workname || ""} - ${
  //           currentContract.division || ""
  //         }`,
  //         "Bill No": bill.billno || "" ,
  //         "E-Invoice Date": formatIfDate(bill.einvoicedate, "date"),
  //         "Bill From": formatIfDate(bill.billfrom, "date"),
  //         "Bill To": formatIfDate(bill.billto, "date"),
  //         "Net Amount": Number(bill.netamount || ""),
  //         GST: Number(bill.gst || ""),
  //         "Total Amount": Number(bill.totalamount || ""),
  //         "Amount Passed": Number(bill.amountpssd || ""),
  //         "Passed Date": formatIfDate(bill.billpassdt, "date"),
  //         TDS: Number(bill.tds || ""),
  //         "GST TDS": Number(bill.gsttds || ""),
  //         CC: Number(bill.cc || ""),
  //         SD: Number(bill.sd || ""),
  //         "ESI/PF Penalty": Number(bill.esi_pfpenalty || ""),
  //         Penalty: Number(bill.penalty || ""),
  //         Others: Number(bill.others || ""),
  //         Status: bill.status,
  //         "Penalty %": gross
  //           ? ((penalty / gross) * 100).toFixed(2) + "%"
  //           : "0%",
  //       };
  //     });

  //     const worksheet = XLSX.utils.json_to_sheet(exportRows);
  //     const workbook = XLSX.utils.book_new();
  //     XLSX.utils.book_append_sheet(workbook, worksheet, "Ledger Account Summary");

  //     const colWidths = Object.keys(exportRows[0] || {}).map((key) => ({
  //       wch:
  //         Math.max(
  //           key.length,
  //           ...exportRows.map((row) => String(row[key] ?? "").length)
  //         ) + 3,
  //     }));
  //     worksheet["!cols"] = colWidths;

  //     XLSX.writeFile(
  //       workbook,
  //       `Contract_Complete_Report_${new Date().toISOString().split("T")[0]}.xlsx`
  //     );
  //     toast.success("Excel ledger file generated successfully with all fields!");
  //   } catch (err) {
  //     console.error("Export failure: ", err);
  //     toast.error("Failed to compile Excel file export");
  //   }
  // };



const handleExportExcel = async () => {
  try {
    const actualBills = [...contractFilteredBills];

    // Actual bill rows
    const billRows = actualBills.map((bill) => {
      const contract = contractsMap[bill.fileno || ""] || {};
      const gross = Number(bill.netamount) || 0;
      const penalty = Number(bill.penalty) || 0;

      return {
        "File No": bill.fileno || "",
        "Work Name": contract.workname || "",
        Division: contract.division || "",
        Contact: [contract.managername, contract.managerphone]
          .filter(Boolean)
          .join(" | "),
        "Bill No": bill.billno || "",
        "E-Invoice Date": formatDate(bill.einvoicedate || ""),
        "Bill From": formatDate(bill.billfrom || ""),
        "Bill To": formatDate(bill.billto || ""),
        "Net Amount": Number(bill.netamount) || 0,
        GST: Number(bill.gst) || 0,
        "Total Amount": Number(bill.totalamount) || 0,
        "Amount Passed": Number(bill.amountpssd) || 0,
        "Passed Date": formatDate(bill.billpassdt || ""),
        TDS: Number(bill.tds) || 0,
        "GST TDS": Number(bill.gsttds) || 0,
        CC: Number(bill.cc) || 0,
        SD: Number(bill.sd) || 0,
        "ESI/PF Penalty": Number(bill.esi_pfpenalty) || 0,
        Penalty: penalty,
        Others: Number(bill.others) || 0,
        Status: bill.status || "PENDING",
        "Penalty %": gross
          ? `${((penalty / gross) * 100).toFixed(2)}%`
          : "0%",
        rowType: "ACTUAL",
      };
    });

    // NOT TAKEN rows
    const pendingRows = [];

    if (
      statusFilter === "All" ||
      statusFilter === "NOT_TAKEN" ||
      statusFilter === "PENDING"
    ) {
      allContracts.forEach((contract) => {
        const pendingMonths = getUnbilledMonthsList(contract);

        pendingMonths.forEach((pending) => {
          pendingRows.push({
            "File No": contract.fileno || "",
            "Work Name": contract.workname || "",
            Division: contract.division || "",
            Contact: [contract.managername, contract.managerphone]
              .filter(Boolean)
              .join(" | "),
            "Bill No": pending.monthLabel || "NOT TAKEN",
            "E-Invoice Date": "-",
            "Bill From": formatDate(pending.billfrom || ""),
            "Bill To": formatDate(pending.billto || ""),
            "Net Amount": "",
            GST: "",
            "Total Amount": Number(pending.monthlyAmount) || 0,
            "Amount Passed": "",
            "Passed Date": "-",
            TDS: "",
            "GST TDS": "",
            CC: "",
            SD: "",
            "ESI/PF Penalty": "",
            Penalty: "",
            Others: "",
            Status: "NOT TAKEN",
            "Penalty %": "0%",
            rowType: "PENDING",
          });
        });
      });
    }

    const exportRows = [...billRows, ...pendingRows];

    if (!exportRows.length) {
      toast.warning("No bills or pending records available to export.");
      return;
    }

    // Sort records
    exportRows.sort((a, b) => {
      const fileCompare = String(b["File No"]).localeCompare(
        String(a["File No"]),
        undefined,
        { numeric: true, sensitivity: "base" }
      );

      return fileCompare ||
        String(a["Bill From"]).localeCompare(String(b["Bill From"]));
    });

    const columns = [
      "File No",
      "Work Name",
      "Division",
      "Contact",
      "Bill No",
      "E-Invoice Date",
      "Bill From",
      "Bill To",
      "Net Amount",
      "GST",
      "Total Amount",
      "Amount Passed",
      "Passed Date",
      "TDS",
      "GST TDS",
      "CC",
      "SD",
      "ESI/PF Penalty",
      "Penalty",
      "Others",
      "Status",
      "Penalty %",
    ];

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Tharu & Sons";
    workbook.created = new Date();
    workbook.modified = new Date();

    const worksheet = workbook.addWorksheet("Bill Summary");

    // Simple column configuration
    worksheet.columns = columns.map((key) => ({
      header: key,
      key,
      width: Math.min(
        Math.max(
          key.length + 4,
          ...exportRows.map((row) => String(row[key] ?? "").length + 3)
        ),
        35
      ),
    }));

    // Add rows
    exportRows.forEach((item) => {
      const cleanRow = {};

      columns.forEach((key) => {
        const value = item[key];

        // Prevent invalid Excel cell values
        cleanRow[key] =
          value === null || value === undefined || typeof value === "object"
            ? ""
            : value;
      });

      worksheet.addRow(cleanRow);
    });

    // Freeze first row and first four columns
    worksheet.views = [
      {
        state: "frozen",
        xSplit: 4,
        ySplit: 1,
        topLeftCell: "E2",
      },
    ];

    // Header styling
    const header = worksheet.getRow(1);
    header.height = 30;

    header.eachCell({ includeEmpty: true }, (cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF172554" },
      };

      cell.font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 11,
      };

      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };

      cell.border = {
        top: { style: "thin", color: { argb: "FF94A3B8" } },
        bottom: { style: "thin", color: { argb: "FF94A3B8" } },
        left: { style: "thin", color: { argb: "FF94A3B8" } },
        right: { style: "thin", color: { argb: "FF94A3B8" } },
      };
    });

    // Data styling
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;

      const item = exportRows[rowNumber - 2];
      const isPending = item?.rowType === "PENDING";

      row.height = 23;

      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.font = {
          name: "Arial",
          size: 10,
          bold: isPending,
          color: {
            argb: isPending ? "FF991B1B" : "FF1E293B",
          },
        };

        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: {
            argb: isPending
              ? "FFFECACA"
              : rowNumber % 2 === 0
                ? "FFF8FAFC"
                : "FFFFFFFF",
          },
        };

        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: true,
        };

        cell.border = {
          top: { style: "thin", color: { argb: "FFD1D5DB" } },
          bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
          left: { style: "thin", color: { argb: "FFD1D5DB" } },
          right: { style: "thin", color: { argb: "FFD1D5DB" } },
        };
      });

      // Status cell
      const statusCell = row.getCell(21);

      statusCell.font = {
        bold: true,
        color: {
          argb: isPending ? "FFB91C1C" : "FF166534",
        },
      };

      // Number formatting
      [9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20].forEach((index) => {
        const cell = row.getCell(index);

        if (typeof cell.value === "number") {
          cell.numFmt = '#,##,##0.00';
          cell.alignment = {
            horizontal: "right",
            vertical: "middle",
          };
        }
      });
    });

    // Excel filter
    worksheet.autoFilter = {
      from: "A1",
      to: `V${exportRows.length + 1}`,
    };

    // Generate Excel
    const buffer = await workbook.xlsx.writeBuffer();

    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `Contract_Bill_Report_${new Date()
      .toISOString()
      .slice(0, 10)}.xlsx`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // Revoke after download has started
    setTimeout(() => {
      window.URL.revokeObjectURL(url);
    }, 1000);

    toast.success(
      `Excel exported! ${billRows.length} actual bills and ${pendingRows.length} NOT TAKEN months.`
    );
  } catch (error) {
    console.error("Excel export error:", error);
    toast.error(`Excel export failed: ${error.message || "Unknown error"}`);
  }
};


  const handleSave = async () => {
    try {
      const rawAmount = String(editData.amountpssd ?? "").trim();
      const amount = Number(rawAmount.replace(/,/g, ""));

      const hasPassedAmount =
        rawAmount !== "" && Number.isFinite(amount) && amount > 0;

      const payload = {
        ...editData,
        amountpssd: rawAmount === "" ? "" : amount,
        status: hasPassedAmount ? "PASSED" : "PENDING",
      };

      await axios.put(
        `${import.meta.env.VITE_APP_BACKEND}/api/v1/bills/update-bill/${editingBill}`,
        payload
      );

      toast.success("Bill updated successfully");
      setEditingBill(null);
      setEditData({});
      await loadData();
    } catch (err) {
      console.error("Bill update failed:", err.response?.data || err);
      toast.error(err.response?.data?.message || "Update failed");
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this bill?")) return;

    try {
      await axios.delete(
        `${import.meta.env.VITE_APP_BACKEND}/api/v1/bills/delete-bill/${id}`
      );

      toast.success("Bill deleted");
      loadData();
    } catch (err) {
      toast.error("Delete failed");
    }
  };

  const passedAmount = filteredAndSortedBills.reduce((sum, bill) => {
    const value = String(bill.amountpssd || "").replace(/,/g, "").trim();
    const amount = Number(value);
    return sum + (Number.isFinite(amount) ? amount : 0);
  }, 0);

  const pendingAmount = filteredAndSortedBills
    .filter((b) => b.status !== "PASSED")
    .reduce((sum, bill) => sum + Number(bill.totalamount || 0), 0);

  const totalPenalty = filteredAndSortedBills.reduce((sum, bill) => {
    return sum + Number(bill.penalty || 0);
  }, 0);

  const grandTotal = filteredAndSortedBills.reduce((sum, bill) => {
    const value = String(bill.totalamount || "").replace(/,/g, "").trim();
    const amount = Number(value);
    return sum + (Number.isFinite(amount) ? amount : 0);
  }, 0);

  const formatIndianCurrency = (amount) => {
    if (!Number.isFinite(amount)) return "0";
    if (amount >= 10000000) {
      return `${(amount / 10000000).toFixed(2)} Cr`;
    }
    if (amount >= 100000) {
      return `${(amount / 100000).toFixed(2)} L`;
    }
    return amount.toLocaleString("en-IN");
  };

  const getPendingBillStatus = (contractBillsList, currentFilter) => {
    if (!contractBillsList || contractBillsList.length === 0) return "No Bills";

    let filteredList = contractBillsList;

    if (currentFilter === "E-Invoice_Pending") {
      filteredList = contractBillsList.filter((bill) => bill.status);
    } else if (currentFilter === "PASSED") {
      filteredList = contractBillsList.filter(
        (bill) => (bill.status || "") === "PASSED"
      );
    } else if (currentFilter === "PENDING" || currentFilter === "NOT_TAKEN") {
      filteredList = contractBillsList.filter(
        (bill) => (bill.status || "") === "PENDING"
      );
    }

    if (filteredList.length === 0) return "No Matching Bills";

    const passedBills = filteredList.filter(
      (bill) =>
        bill.amountpssd !== null &&
        bill.amountpssd !== undefined &&
        bill.amountpssd !== "" &&
        bill.amountpssd !== 0 &&
        bill.amountpssd !== "0"
    );

    const sortedBills = [...passedBills].sort(
      (a, b) => new Date(b.billto || 0) - new Date(a.billto || 0)
    );
    const sortedbll = [...filteredList].sort(
      (a, b) => new Date(b.billto || 0) - new Date(a.billto || 0)
    );

    const lastBill = sortedBills[0];
    const lasttbill = sortedbll[0];

    if (!lastBill?.billto) return "No Date Available";

    const lastBillDate = new Date(lastBill.billto);
    const lastBillDte = new Date(lasttbill.billto);
    const today = new Date();

    const lastMonthName = lastBillDate.toLocaleString("en-US", {
      month: "short",
      year: "numeric",
    });

    const yearDiff = today.getFullYear() - lastBillDte.getFullYear();
    const monthDiff = today.getMonth() - lastBillDte.getMonth();
    const pendingMonths = yearDiff * 12 + monthDiff - 1;

    if (pendingMonths <= 0) {
      return `Last Passed: ${lastMonthName} Up to date`;
    }

    return `Last Passed: ${lastMonthName}\n${pendingMonths} ${
      pendingMonths === 1 ? "Month" : "Months"
    } Pending`;
  };


  const exportCount =
  statusFilter === "NOT_TAKEN" || statusFilter === "PENDING"
    ? allContracts.reduce(
        (total, contract) =>
          total + getUnbilledMonthsList(contract).length,
        0
      )
    : contractFilteredBills.length +
      (statusFilter === "All"
        ? allContracts.reduce(
            (total, contract) =>
              total + getUnbilledMonthsList(contract).length,
            0
          )
        : 0);

  return (
    <Layout title="Bill History Categorized - Manager">
      <div className="flex flex-col bg-blue-50 min-h-screen font-sans">
        {loading ? (
          <div className="space-y-4 p-6">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="bg-white rounded-xl h-32 animate-pulse border border-slate-200"
              />
            ))}
          </div>
        ) : (
          <main className="flex-1 p-6 overflow-x-hidden">
            <BackButton />
            {/* ====== FIXED HORIZONTAL SCROLL CONTROLS ====== */}
            <div className="fixed bottom-6 right-6 z-50 flex gap-2 shadow-lg rounded-xl bg-white/80 backdrop-blur border border-slate-200 p-1.5">
              <button
                onClick={() => {
                  const containers = document.querySelectorAll(
                    ".bulk-ledger-container"
                  );
                  containers.forEach((container) =>
                    container.scrollBy({ left: -300, behavior: "smooth" })
                  );
                }}
                className="p-2.5 bg-blue-600 hover:bg-blue-900 text-white rounded-lg transition-colors duration-150 focus:outline-none flex items-center justify-center"
                title="Scroll Left"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={2.5}
                  stroke="currentColor"
                  className="w-4 h-4"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.75 19.5L8.25 12l7.5-7.5"
                  />
                </svg>
              </button>

              <button
                onClick={() => {
                  const containers = document.querySelectorAll(
                    ".bulk-ledger-container"
                  );
                  containers.forEach((container) =>
                    container.scrollBy({ left: 300, behavior: "smooth" })
                  );
                }}
                className="p-2.5 bg-blue-600 hover:bg-blue-900 text-white rounded-lg transition-colors duration-150 focus:outline-none flex items-center justify-center"
                title="Scroll Right"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={2.5}
                  stroke="currentColor"
                  className="w-4 h-4"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M8.25 4.5l7.5 7.5-7.5 7.5"
                  />
                </svg>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
              {/* Pending Bills */}
              <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500">
                  Pending Operations Checklist
                </span>
                <span className="text-sm font-bold text-red-600 bg-red-50 px-3 py-1 rounded-full">
                  {
                    filteredAndSortedBills.filter((b) => b.status !== "PASSED")
                      .length
                  }{" "}
                  Bills
                </span>
              </div>

              {/* Pending Amount */}
              <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500">
                  Pending for Pass Amount
                </span>
                <span className="text-sm font-bold text-orange-600 bg-orange-50 px-3 py-1 rounded-full">
                  ₹ {formatIndianCurrency(pendingAmount)}
                </span>
              </div>

              {/* Passed Amount */}
              <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500">
                  Passed Amount
                </span>
                <span className="text-sm font-bold text-green-600 bg-green-50 px-3 py-1 rounded-full">
                  ₹ {formatIndianCurrency(passedAmount)}
                </span>
              </div>

              {/* Total Penalty */}
              <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500">
                  Total Penalty
                </span>
                <span className="text-sm font-bold text-red-600 bg-red-50 px-3 py-1 rounded-full">
                  ₹ {formatIndianCurrency(totalPenalty)}
                </span>
              </div>

              <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm flex items-center justify-between">
                <span className="text-sm font-medium text-slate-500">
                  Total Bill Amount
                </span>
                <span className="text-sm font-bold text-blue-600 bg-blue-50 px-3 py-1 rounded-full">
                  ₹ {formatIndianCurrency(grandTotal)}
                </span>
              </div>
            </div>

            {/* FILTER & SORT ACTION CONTROLS */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 shadow-sm space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="relative flex-1 max-w-md">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">
                    <FaSearch size={14} />
                  </span>
                  <input
                    type="text"
                    className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-slate-700"
                    placeholder="Type to search Bill No or File No..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                <button
  onClick={handleExportExcel}
  disabled={exportCount === 0}
  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold px-4 py-2 rounded-lg shadow transition-all"
>
  <FaFileDownload size={13} />
  <span>Download Excel ({exportCount})</span>
</button>

                  {/* Division Filter Dropdown */}
                  <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                    <FaBuilding size={11} className="text-slate-400" />
                    <select
                      className="bg-transparent text-xs font-semibold text-slate-600 focus:outline-none cursor-pointer"
                      value={divisionFilter}
                      onChange={(e) => {
                        setDivisionFilter(e.target.value);
                        setCurrentPage(1);
                      }}
                    >
                      <option value="All">All Divisions</option>
                      {uniqueDivisions.map((div) => (
                        <option key={div} value={div}>
                          {div}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Renamed Status Filter Dropdown */}
                  <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                    <FaFilter size={12} className="text-slate-400" />
                    <select
                      className="bg-transparent text-xs font-semibold text-slate-600 focus:outline-none cursor-pointer"
                    
                      value={statusFilter}
                      onChange={(e) => {
                        // navigate(`/dashboard/manager/billdetails/status=${e.target.value}`);
                        setStatusFilter(e.target.value);
                        setCurrentPage(1);
                      }}
                    >
                      <option value="All">All Statuses</option>
                      <option value="PASSED">Bill Passed</option>
                      <option value="E-Invoice_Pending">E-Invoice Pending</option>
                      <option value="NOT_TAKEN">Not Taken (Unbilled Months)</option>
                      <option value="PENDING">Pending (No Bills)</option>
                    </select>
                  </div>

                  <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                    <FaSortAmountDown size={12} className="text-slate-400" />
                    <select
                      className="bg-transparent text-xs font-semibold text-slate-600 focus:outline-none cursor-pointer"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                    >
                      <option value="date-desc">Date: Newest First</option>
                      <option value="date-asc">Date: Oldest First</option>
                      <option value="amount-desc">Amount: High to Low</option>
                      <option value="amount-asc">Amount: Low to High</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* DATE RANGE FILTERS */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
                <div className="flex items-center space-x-2">
                  <FaCalendarAlt className="text-slate-400" />
                  <span>From E-Invoice Date:</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setCurrentPage(1);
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
                      setEndDate(e.target.value);
                      setCurrentPage(1);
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
                    }}
                    className="text-red-500 hover:text-red-700 underline font-semibold cursor-pointer ml-auto"
                  >
                    Clear Range
                  </button>
                )}
              </div>
            </div>

            {/* OWNER FILTER BUTTONS & CONTRACT STATUS TABS */}
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div className="flex items-center bg-white border border-slate-200 p-1 rounded-xl shadow-sm gap-1">
                {[
                  { label: "All", value: "All" },
                  { label: "Sub Only", value: "Sub Only" },
                  { label: "Remove Sub", value: "Remove Sub" },
                ].map((item) => (
                  <button
                    key={item.value}
                    onClick={() => {
                      setOwnerFilter(item.value);
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      ownerFilter === item.value
                        ? "bg-slate-800 text-white shadow"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                {["All", "Active", "Closed", "Completed","Extended"].map((tab) => (
                  <button
                    key={tab}
                    onClick={() => {
                      setContractTab(tab);
                      setCurrentPage(1);
                    }}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      contractTab === tab
                        ? "bg-indigo-600 text-white shadow"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {/* WORKBOOK BUNDLES GRID */}
            {paginatedContracts.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm">
                <p className="text-slate-400 font-medium">
                  No ledger accounts or bill items match your adjustments.
                </p>
              </div>
            ) : (
              paginatedContracts.map((contract) => {
                const fileno = contract.fileno;
                const currentContract = contract || contractsMap[fileno] || {};
                const contractBills = groupedBills[fileno] || [];

                // Summary logic for unbilled ("NOT TAKEN") rows when All or NOT_TAKEN is active
                const pendingMonthsRows =
                  statusFilter === "All" || statusFilter === "NOT_TAKEN"
                    ? getUnbilledMonthsList(currentContract)
                    : [];

                const contractTotals = contractBills.reduce(
                  (acc, bill) => {
                    acc.totalamount += Number(bill.totalamount) || 0;
                    acc.gst +=
                      Number(bill.gst) || Number(bill.totalamount || 0) * 0.18;
                    acc.grossTotal +=
                      Number(bill.totalamount || 0) +
                      Number(bill.gst || Number(bill.totalamount || 0) * 0.18);
                    acc.netamount += Number(bill.netamount) || 0;
                    acc.amountpssd += Number(bill.amountpssd) || 0;
                    acc.tds += Number(bill.tds) || 0;
                    acc.gsttds += Number(bill.gsttds) || 0;
                    acc.cc += Number(bill.cc) || 0;
                    acc.sd += Number(bill.sd) || 0;
                    acc.esi_pfpenalty += Number(bill.esi_pfpenalty) || 0;
                    acc.penalty += Number(bill.penalty) || 0;
                    acc.others += Number(bill.others) || 0;
                    return acc;
                  },
                  {
                    totalamount: 0,
                    gst: 0,
                    grossTotal: 0,
                    netamount: 0,
                    amountpssd: 0,
                    tds: 0,
                    gsttds: 0,
                    cc: 0,
                    sd: 0,
                    esi_pfpenalty: 0,
                    penalty: 0,
                    others: 0,
                  }
                );

                // BillHistory PENDING card view (contracts with no bills & pendingMonths > 0)
                const isBillHistoryPendingView =
                  statusFilter === "PENDING" && contractBills.length === 0;

                return (
                  <div
                    key={fileno}
                    className="mb-10 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden"
                  >
                    <div className="bg-slate-100 px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center space-x-3">
                        <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                          <FaFolderOpen size={18} />
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <h2 className="text-sm font-bold text-slate-800">
                            {currentContract.workname ||
                              "Contract Ledger Account"}
                          </h2>
                          <h2 className="text-sm font-bold text-slate-800">
                            {currentContract.division || ""}
                          </h2>
                          <p className="text-sm text-slate-500 font-mono">
                            File No: {fileno}
                          </p>
                          <span className="text-xs px-2 py-0.5 rounded font-bold bg-green-50 text-green-700 border border-green-200 uppercase">
                            {currentContract.status || "N/A"}
                          </span>  
                         {Number(currentContract.contractvalue).toLocaleString("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
})}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-700 bg-white border border-slate-200 px-3 py-1 rounded-full">
                          {contractBills.length}{" "}
                          {contractBills.length === 1
                            ? "Bill Viewable"
                            : "Bills Viewable"}
                        </span>

                        <span className="text-xs font-bold text-slate-700 bg-white border border-slate-200 px-3 py-1 rounded-full">
                          {currentContract?.status === "Active"
                            ? getPendingBillStatus(contractBills, statusFilter)
                            : ""}
                        </span>
                      </div>
                    </div>

                    {isBillHistoryPendingView ? (
                      (() => {
                        const cStartDate = currentContract?.startdate;
                        let pendingBillsCount = 0;

                        if (cStartDate) {
                          const start = new Date(cStartDate);
                          const today = new Date();
                          pendingBillsCount =
                            (today.getFullYear() - start.getFullYear()) * 12 +
                            (today.getMonth() - start.getMonth());
                        }

                        return (
                          <div className="p-10 text-center">
                            {cStartDate && (
                              <>
                                <p className="mt-2 text-gray-600">
                                  Contract Started :
                                  <span className="font-semibold ml-1">
                                    {new Date(cStartDate).toLocaleDateString(
                                      "en-GB",
                                      {
                                        month: "long",
                                        year: "numeric",
                                      }
                                    )}
                                  </span>
                                </p>

                                <p className="mt-2 text-xl font-bold text-orange-600">
                                  Pending Bills : {pendingBillsCount}
                                </p>
                              </>
                            )}
                          </div>
                        );
                      })()
                    ) : contractBills.length === 0 &&
                      pendingMonthsRows.length === 0 ? (
                      <div className="p-8 text-center text-slate-400 text-sm">
                        No bills or pending months available for this contract.
                      </div>
                    ) : (
                      <>
                        {/* Desktop View Table */}
                        <div className="bulk-ledger-container hidden xl:block max-h-[600px] overflow-auto bg-white rounded-xl shadow-sm border border-slate-200 scroll-smooth">
                          <table className="min-w-full text-[11px] font-medium text-slate-700 border-collapse">
                            <thead>
                              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 whitespace-nowrap">
                                <th className="px-2 py-2.5 border-r border-slate-200 text-center font-bold">
                                  E-Invoice Date
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-center font-bold">
                                  Bill No.
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-center font-bold">
                                  Period From
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-center font-bold">
                                  Period To
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold">
                                  Net Amount
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold">
                                  GST
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold">
                                  Gross Total
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold text-emerald-700">
                                  Amount Passed
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-center font-bold">
                                  Passed Date
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold">
                                  TDS
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold">
                                  GST TDS
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold">
                                  CC Deduction
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold">
                                  Sec. Deposit (SD)
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold text-red-500">
                                  ESI/PF Penalty
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold text-red-600">
                                  Penalty
                                </th>
                                <th className="px-2 py-2.5 border-r border-slate-200 text-right font-bold">
                                  Other Deductions
                                </th>
                                <th className="px-2 py-2 text-center font-bold">
                                  Status
                                </th>
                                {auth.user.role !== 3 && (
                                  <th className="px-2 py-2 text-center font-bold">
                                    Action
                                  </th>
                                )}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 font-mono text-slate-800">
                              {contractBills.map((bill) => {
                                const isEditing = editingBill === bill._id;
                                const gross =
                                  Number(
                                    isEditing ? editData.netamount : bill.netamount
                                  ) || 0;
                                const penaltyAmt =
                                  Number(
                                    isEditing ? editData.penalty : bill.penalty
                                  ) || 0;
                                const calculatedPercentage =
                                  gross > 0
                                    ? ((penaltyAmt / gross) * 100).toFixed(1)
                                    : "0.0";

                                return (
                                  <tr
                                    key={bill._id}
                                    className="hover:bg-slate-50/50 transition-colors whitespace-nowrap"
                                  >
                                    <td className="px-2 py-2 border-r border-slate-200 text-center text-slate-500">
                                      {isEditing ? (
                                        <input
                                          type="date"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-24"
                                          value={formatToInputDate(
                                            editData.einvoicedate
                                          )}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              einvoicedate: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatDate(bill.einvoicedate)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-center font-bold text-indigo-600">
                                      {isEditing ? (
                                        <input
                                          type="text"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-16 text-center"
                                          value={editData.billno || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              billno: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        bill.billno || "N/A"
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-center text-slate-500">
                                      {isEditing ? (
                                        <input
                                          type="date"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-24"
                                          value={formatToInputDate(
                                            editData.billfrom
                                          )}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              billfrom: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatDate(bill.billfrom)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-center text-slate-500">
                                      {isEditing ? (
                                        <input
                                          type="date"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-24"
                                          value={formatToInputDate(
                                            editData.billto
                                          )}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              billto: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatDate(bill.billto)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right font-semibold">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-20 text-right"
                                          value={editData.netamount || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              netamount: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatCurrency(bill.netamount)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-600">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-16 text-right"
                                          value={editData.gst || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              gst: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatCurrency(bill.gst)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right font-bold text-slate-900 bg-slate-50/50">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-20 text-right"
                                          value={editData.totalamount || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              totalamount: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatCurrency(bill.totalamount)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right text-emerald-700 font-bold bg-emerald-50/20">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-20 text-right"
                                          value={editData.amountpssd ?? ""}
                                          onChange={(e) => {
                                            const amount = e.target.value;
                                            const hasPassedAmount =
                                              amount.trim() !== "" &&
                                              Number(amount) > 0;

                                            setEditData((prev) => ({
                                              ...prev,
                                              amountpssd: amount,
                                              status: hasPassedAmount
                                                ? "PASSED"
                                                : "PENDING",
                                            }));
                                          }}
                                        />
                                      ) : (
                                        formatCurrency(bill.amountpssd || 0)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-center text-slate-500">
                                      {isEditing ? (
                                        <input
                                          type="date"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-24"
                                          value={formatToInputDate(
                                            editData.billpassdt
                                          )}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              billpassdt: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatDate(bill.billpassdt)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-600">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-14 text-right"
                                          value={editData.tds || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              tds: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatCurrency(bill.tds || 0)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-600">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-14 text-right"
                                          value={editData.gsttds || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              gsttds: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatCurrency(bill.gsttds || 0)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-600">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-14 text-right"
                                          value={editData.cc || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              cc: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatCurrency(bill.cc || 0)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-600">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-14 text-right"
                                          value={editData.sd || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              sd: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatCurrency(bill.sd || 0)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right text-red-500">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-14 text-right"
                                          value={editData.esi_pfpenalty || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              esi_pfpenalty: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatCurrency(bill.esi_pfpenalty || 0)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right text-red-600 font-bold bg-red-50/10">
                                      {isEditing ? (
                                        <div className="flex flex-col items-end">
                                          <input
                                            type="number"
                                            className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-14 text-right"
                                            value={editData.penalty || ""}
                                            onChange={(e) =>
                                              setEditData({
                                                ...editData,
                                                penalty: e.target.value,
                                              })
                                            }
                                          />
                                          <span className="text-[9px] text-slate-400 font-sans font-normal">
                                            ({calculatedPercentage}%)
                                          </span>
                                        </div>
                                      ) : (
                                        <>
                                          {formatCurrency(penaltyAmt)}{" "}
                                          <span className="text-[9px] text-slate-400 font-sans font-normal">
                                            ({calculatedPercentage}%)
                                          </span>
                                        </>
                                      )}
                                    </td>
                                    <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-600">
                                      {isEditing ? (
                                        <input
                                          type="number"
                                          className="border border-slate-300 rounded px-1 py-0.5 text-[11px] w-14 text-right"
                                          value={editData.other_deductions || ""}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              other_deductions: e.target.value,
                                            })
                                          }
                                        />
                                      ) : (
                                        formatCurrency(bill.other_deductions || 0)
                                      )}
                                    </td>
                                    <td className="px-2 py-2 text-center font-sans">
                                      {isEditing ? (
                                        <select
                                          className="border border-slate-300 rounded text-[11px] p-0.5"
                                          value={editData.status || "PENDING"}
                                          onChange={(e) =>
                                            setEditData({
                                              ...editData,
                                              status: e.target.value,
                                            })
                                          }
                                        >
                                          <option value="PENDING">Pending</option>
                                          <option value="PASSED">
                                            Bill Passed
                                          </option>
                                        </select>
                                      ) : (
                                        <span
                                          className={`inline-block px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
                                            bill.status === "PASSED"
                                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                              : "bg-amber-50 text-amber-700 border border-amber-200"
                                          }`}
                                        >
                                          {bill.status || "PENDING"}
                                        </span>
                                      )}
                                    </td>
                                    {auth.user.role !== 3 && (
                                      <td className="px-2 py-2 text-center">
                                        {isEditing ? (
                                          <div className="flex justify-center gap-2">
                                            <button
                                              onClick={handleSave}
                                              className="text-emerald-600 hover:text-emerald-800"
                                              title="Save"
                                            >
                                              <FaSave size={14} />
                                            </button>
                                            <button
                                              onClick={() => setEditingBill(null)}
                                              className="text-slate-500 hover:text-slate-700"
                                              title="Cancel"
                                            >
                                              <FaTimes size={14} />
                                            </button>
                                          </div>
                                        ) : (
                                          <div className="flex justify-center gap-2">
                                            <button
                                              onClick={() => {
                                                setEditingBill(bill._id);
                                                setEditData({ ...bill });
                                              }}
                                              className="text-blue-600 hover:text-blue-800"
                                              title="Edit Inline"
                                            >
                                              <FaEdit size={14} />
                                            </button>
                                            <button
                                              onClick={() =>
                                                handleDelete(bill._id)
                                              }
                                              className="text-red-600 hover:text-red-800"
                                              title="Delete"
                                            >
                                              <FaTrash size={14} />
                                            </button>
                                             <Link  to={`/dashboard/manager/editbill/${bill._id}`}
                                                  className="p-1 text-slate-400 hover:text-green-600 hover:bg-red-50 rounded" >
                                                  <FaEdit size={14} />
                                              </Link>
                                          </div>
                                        )}
                                      </td>
                                    )}
                                  </tr>
                                );
                              })}

                              {/* Pending / Unbilled Months Rows ("NOT TAKEN") */}
                              {pendingMonthsRows.map((pending, index) => (
                                <tr
                                  key={pending.id}
                                  className="bg-rose-50/40 hover:bg-rose-50/70 transition-colors whitespace-nowrap"
                                >
                                  <td className="px-2 py-2 border-r border-slate-200 text-center text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-center font-bold text-rose-600">
                                    {index + 1}-{pending.monthLabel}
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-center text-slate-500">
                                    {formatDate(pending.billfrom)}
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-center text-slate-500">
                                    {formatDate(pending.billto)}
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right font-semibold text-slate-700">
                                    {pending.monthlyAmount > 0
                                      ? formatCurrency(pending.monthlyAmount)
                                      : "-"}
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-center text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-200 text-right text-slate-400">
                                    -
                                  </td>
                                  <td className="px-2 py-2 text-center font-sans">
                                    <span className="inline-block px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                      {pending.status}
                                    </span>
                                  </td>
                                  {auth.user.role !== 3 && (
                                    <td className="px-2 py-2 text-center text-slate-400">
                                      -
                                    </td>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                            <tfoot className="border-t-2 border-slate-400 bg-slate-100 font-mono text-slate-900 font-bold whitespace-nowrap sticky bottom-0">
                              <tr>
                                <td
                                  colSpan="4"
                                  className="px-2 py-3 border-r border-slate-300 text-center font-sans text-[10px] tracking-wider text-slate-500 uppercase"
                                >
                                  Total Summary
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-indigo-900 bg-slate-200/40">
                                  {formatCurrency(contractTotals.netamount)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-slate-700">
                                  {formatCurrency(contractTotals.gst)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right bg-slate-200/50">
                                  {formatCurrency(contractTotals.totalamount)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-emerald-800 bg-emerald-50 font-extrabold">
                                  {formatCurrency(contractTotals.amountpssd)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-center text-slate-400">
                                  -
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-slate-700">
                                  {formatCurrency(contractTotals.tds)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-slate-700">
                                  {formatCurrency(contractTotals.gsttds)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-slate-700">
                                  {formatCurrency(contractTotals.cc)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-slate-700">
                                  {formatCurrency(contractTotals.sd)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-red-700">
                                  {formatCurrency(contractTotals.esi_pfpenalty)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-red-700 bg-red-50/40">
                                  {formatCurrency(contractTotals.penalty)}
                                </td>
                                <td className="px-2 py-3 border-r border-slate-300 text-right text-slate-700">
                                  {formatCurrency(contractTotals.others)}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>

                        {/* Mobile Excel-Style Single Row Bill Layout */}
                        <div className="block xl:hidden bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                          <div className="bg-slate-900 px-4 py-3 flex items-center justify-between">
                            <div>
                              <h3 className="text-sm font-bold text-white tracking-wide">
                                CONTRACT BILL REGISTER
                              </h3>
                              <p className="text-[10px] text-slate-400 mt-0.5">
                                Financial Statement
                              </p>
                            </div>
                            <span className="text-xs font-bold text-white bg-white/10 px-2.5 py-1 rounded-md">
                              {contractBills.length} Bills
                              {pendingMonthsRows.length > 0
                                ? ` + ${pendingMonthsRows.length} Pending`
                                : ""}
                            </span>
                          </div>

                          <div className="overflow-x-auto overscroll-x-contain">
                            <table className="w-full min-w-[1050px] border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-600 border-b-2 border-slate-300">
                                  <th className="sticky left-0 z-20 bg-slate-100 px-3 py-3 text-left font-bold border-r border-slate-300 w-[110px]">
                                    Bill No.
                                  </th>
                                  <th className="px-3 py-3 text-left font-bold border-r border-slate-200 w-[115px]">
                                    Status
                                  </th>
                                  <th className="px-3 py-3 text-left font-bold border-r border-slate-200 w-[120px]">
                                    E-Invoice Date
                                  </th>
                                  <th className="px-3 py-3 text-left font-bold border-r border-slate-200 w-[110px]">
                                    Period From
                                  </th>
                                  <th className="px-3 py-3 text-left font-bold border-r border-slate-200 w-[110px]">
                                    Period To
                                  </th>
                                  <th className="px-3 py-3 text-right font-bold border-r border-slate-200 w-[130px]">
                                    Base Amount
                                  </th>
                                  <th className="px-3 py-3 text-right font-bold border-r border-slate-200 w-[110px]">
                                    GST (18%)
                                  </th>
                                  <th className="px-3 py-3 text-right font-bold border-r border-slate-200 w-[130px]">
                                    Gross Total
                                  </th>
                                  <th className="px-3 py-3 text-left font-bold border-r border-slate-200 w-[115px]">
                                    Passed Date
                                  </th>
                                  <th className="px-3 py-3 text-right font-bold w-[130px]">
                                    Amount Passed
                                  </th>
                                </tr>
                              </thead>

                              <tbody>
                                {contractBills.map((bill, index) => {
                                  const gross = Number(bill.totalamount) || 0;
                                  const computedGst = Number(
                                    bill.gst || gross * 0.18
                                  );

                                  return (
                                    <tr
                                      key={bill._id}
                                      className={`border-b border-slate-200 transition-colors hover:bg-indigo-50/60 ${
                                        index % 2 === 0
                                          ? "bg-white"
                                          : "bg-slate-50"
                                      }`}
                                    >
                                      <td
                                        className={`sticky left-0 z-10 px-3 py-3 font-bold text-indigo-700 font-mono border-r border-slate-200 ${
                                          index % 2 === 0
                                            ? "bg-white"
                                            : "bg-slate-50"
                                        }`}
                                      >
                                        #{bill.billno || "N/A"}
                                      </td>

                                      <td className="px-3 py-3 border-r border-slate-200">
                                        <span
                                          className={`inline-flex items-center gap-1.5 whitespace-nowrap font-bold text-[10px] uppercase ${
                                            bill.status === "PASSED"
                                              ? "text-emerald-700"
                                              : bill.status === "CANCELLED"
                                              ? "text-red-600"
                                              : "text-amber-600"
                                          }`}
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${
                                              bill.status === "PASSED"
                                                ? "bg-emerald-500"
                                                : bill.status === "CANCELLED"
                                                ? "bg-red-500"
                                                : "bg-amber-500"
                                            }`}
                                          />
                                          {bill.status || "Processing"}
                                        </span>
                                      </td>

                                      <td className="px-3 py-3 whitespace-nowrap text-slate-600 font-mono border-r border-slate-200">
                                        {formatDate(bill.einvoicedate)}
                                      </td>

                                      <td className="px-3 py-3 whitespace-nowrap text-slate-600 font-mono border-r border-slate-200">
                                        {formatDate(bill.billfrom)}
                                      </td>

                                      <td className="px-3 py-3 whitespace-nowrap text-slate-600 font-mono border-r border-slate-200">
                                        {formatDate(bill.billto)}
                                      </td>

                                      <td className="px-3 py-3 text-right whitespace-nowrap font-semibold text-slate-800 font-mono tabular-nums border-r border-slate-200">
                                        ₹ {formatCurrency(gross)}
                                      </td>

                                      <td className="px-3 py-3 text-right whitespace-nowrap text-slate-600 font-mono tabular-nums border-r border-slate-200">
                                        ₹ {formatCurrency(computedGst)}
                                      </td>

                                      <td className="px-3 py-3 text-right whitespace-nowrap font-bold text-indigo-700 font-mono tabular-nums border-r border-slate-200">
                                        ₹ {formatCurrency(gross + computedGst)}
                                      </td>

                                      <td className="px-3 py-3 whitespace-nowrap text-slate-600 font-mono border-r border-slate-200">
                                        {formatDate(bill.billpassdt)}
                                      </td>

                                      <td className="px-3 py-3 text-right whitespace-nowrap font-bold text-emerald-700 font-mono tabular-nums">
                                        ₹ {formatCurrency(bill.amountpssd || 0)}
                                      </td>
                                    </tr>
                                  );
                                })}

                                {pendingMonthsRows.map((pending) => (
                                  <tr
                                    key={pending.id}
                                    className="border-b border-slate-200 bg-rose-50/40 hover:bg-rose-50/70 transition-colors"
                                  >
                                    <td className="sticky left-0 z-10 px-3 py-3 font-bold text-rose-600 font-mono border-r border-slate-200 bg-rose-50">
                                      {pending.monthLabel}
                                    </td>

                                    <td className="px-3 py-3 border-r border-slate-200">
                                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-bold text-[10px] uppercase text-rose-600">
                                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                        {pending.status}
                                      </span>
                                    </td>

                                    <td className="px-3 py-3 whitespace-nowrap text-slate-400 font-mono border-r border-slate-200">
                                      -
                                    </td>

                                    <td className="px-3 py-3 whitespace-nowrap text-slate-600 font-mono border-r border-slate-200">
                                      {formatDate(pending.billfrom)}
                                    </td>

                                    <td className="px-3 py-3 whitespace-nowrap text-slate-600 font-mono border-r border-slate-200">
                                      {formatDate(pending.billto)}
                                    </td>

                                    <td className="px-3 py-3 text-right whitespace-nowrap font-semibold text-slate-800 font-mono tabular-nums border-r border-slate-200">
                                      {pending.monthlyAmount > 0
                                        ? `₹ ${formatCurrency(
                                            pending.monthlyAmount
                                          )}`
                                        : "-"}
                                    </td>

                                    <td className="px-3 py-3 text-right text-slate-400 border-r border-slate-200">
                                      -
                                    </td>
                                    <td className="px-3 py-3 text-right text-slate-400 border-r border-slate-200">
                                      -
                                    </td>
                                    <td className="px-3 py-3 text-left text-slate-400 border-r border-slate-200">
                                      -
                                    </td>
                                    <td className="px-3 py-3 text-right text-slate-400">
                                      -
                                    </td>
                                  </tr>
                                ))}

                                {contractBills.length === 0 &&
                                  pendingMonthsRows.length === 0 && (
                                    <tr>
                                      <td
                                        colSpan={10}
                                        className="py-10 text-center text-slate-400"
                                      >
                                        No contract bills found
                                      </td>
                                    </tr>
                                  )}
                              </tbody>

                              {(contractBills.length > 0 ||
                                pendingMonthsRows.length > 0) && (
                                <tfoot>
                                  <tr className="bg-slate-100 border-t-2 border-slate-300">
                                    <td
                                      colSpan={10}
                                      className="px-3 py-3 text-right"
                                    >
                                      <span className="text-[10px] uppercase font-bold text-slate-500">
                                        Total Records: {contractBills.length}{" "}
                                        Bills ({pendingMonthsRows.length}{" "}
                                        Pending)
                                      </span>
                                    </td>
                                  </tr>
                                </tfoot>
                              )}
                            </table>
                          </div>

                          <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-t border-slate-200">
                            <span className="text-[10px] text-slate-400 font-medium">
                              Showing {contractBills.length} bill records and{" "}
                              {pendingMonthsRows.length} pending months
                            </span>
                            <span className="flex items-center gap-1 text-[10px] text-indigo-500 font-semibold">
                              Swipe to view all columns
                            </span>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}

            {/* Pagination Component */}
            {totalPages > 1 && (
              <div className="flex justify-between items-center mt-6 bg-white p-4 rounded-xl shadow border border-slate-200">
                <button
                  onClick={() =>
                    setCurrentPage((prev) => Math.max(prev - 1, 1))
                  }
                  disabled={currentPage === 1}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed transition font-semibold text-sm cursor-pointer"
                >
                  Previous
                </button>
                <span className="text-sm font-medium text-slate-600">
                  Page{" "}
                  <strong className="text-slate-900">{currentPage}</strong> of{" "}
                  {totalPages}
                </span>
                <button
                  onClick={() =>
                    setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                  }
                  disabled={currentPage === totalPages}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed transition font-semibold text-sm cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </main>
        )}
      </div>
    </Layout>
  );
};

export default BillHistory;
