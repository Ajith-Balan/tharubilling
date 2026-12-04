import React from "react";
import { useNavigate } from "react-router-dom";
import { FaArrowLeft,FaHome } from "react-icons/fa";

const BackButton = ({ label = "" }) => {
  const navigate = useNavigate();

  return (
     <div className="flex">
    <button
      onClick={() => navigate(-1)}
      className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg shadow-lg hover:bg-slate-50 hover:shadow transition-all duration-200"
    >
      <FaArrowLeft className="text-blue-600" />
      <span className="font-medium text-blue-700">{label}</span>
    </button>
     <button
      onClick={() => navigate("/")}
      className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg shadow-lg hover:bg-slate-50 hover:shadow transition-all duration-200"
    >
      <FaHome className="text-blue-600" />
      <span className="font-medium text-blue-700">{label}</span>
    </button>
   </div>
  );
};

export default BackButton;