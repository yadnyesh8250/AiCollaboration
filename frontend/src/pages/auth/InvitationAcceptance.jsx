import React, { useState, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { api } from "../../services/api/client";
import { useAuthStore } from "../../stores/authStore";
import aCollabLogo from "../../assets/logo.png";

export default function InvitationAcceptance() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const rawToken = searchParams.get("token") || "";
  const { user } = useAuthStore();

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const cleanToken = rawToken.includes("token=") 
    ? rawToken.split("token=")[1].split("&")[0].trim() 
    : rawToken.trim();

  useEffect(() => {
    if (!cleanToken) {
      setErrorMsg("Invalid or missing invitation token. Please verify your link.");
    }
  }, [cleanToken]);

  const handleAccept = async () => {
    if (!cleanToken) return;
    setIsLoading(true);
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const res = await api.post("/invites/accept", { token: cleanToken });
      setSuccessMsg(res.data.message || "Successfully joined the workspace!");
      setTimeout(() => {
        if (res.data.workspaceId) {
          navigate(`/workspaces/${res.data.workspaceId}`);
        } else {
          navigate("/dashboard");
        }
      }, 1200);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || "Failed to accept the invitation. Please verify the link.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDecline = () => {
    navigate("/dashboard");
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 selection:bg-primary/20 selection:text-white">
      <div className="flex flex-col space-y-2 text-center select-none">
        <img src={aCollabLogo} alt="A-Collab Logo" className="h-10 w-10 mx-auto object-contain shadow-sm rounded-xl" />
        <h3 className="text-lg font-bold tracking-tight text-zinc-900 pt-2">
          Workspace Invitation
        </h3>
        <p className="text-[11px] text-zinc-400 font-medium">
          You have been invited to join an A-Collab workspace
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-[11px] font-semibold text-red-750 leading-relaxed text-center animate-in fade-in">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-[11px] font-semibold text-emerald-750 leading-relaxed text-center animate-in fade-in">
          {successMsg}
        </div>
      )}

      <div className="space-y-5">
        {/* Details Card */}
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-5 space-y-3.5">
          <p className="text-[10px] font-bold text-zinc-450 uppercase tracking-widest select-none">
            Invitation Details
          </p>
          <div className="space-y-1">
            <p className="text-xs text-zinc-650 font-semibold leading-relaxed">
              Signed-in as: <span className="text-zinc-900 font-mono">{user?.email || "Authenticated User"}</span>
            </p>
            <p className="text-[10px] text-zinc-400 font-medium leading-relaxed select-none">
              Click below to join this workspace. You will immediately get access to channels, tasks, and documents.
            </p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="space-y-2">
          <button
            onClick={handleAccept}
            disabled={isLoading || !cleanToken}
            className="flex w-full h-9.5 items-center justify-center rounded-lg bg-primary text-xs font-bold text-white hover:bg-primary-dark transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 cursor-pointer shadow-sm"
          >
            {isLoading ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              "Accept Invitation & Enter Workspace"
            )}
          </button>

          <button
            onClick={handleDecline}
            disabled={isLoading}
            className="flex w-full h-9.5 items-center justify-center rounded-lg border border-zinc-200 bg-white text-xs font-semibold text-zinc-650 hover:text-zinc-950 transition-all duration-150 disabled:pointer-events-none disabled:opacity-50 cursor-pointer shadow-sm"
          >
            Decline
          </button>
        </div>
      </div>
    </div>
  );
}
