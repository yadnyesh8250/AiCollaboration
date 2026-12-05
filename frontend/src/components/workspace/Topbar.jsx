import React, { useEffect } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useUIStore } from "../../stores/uiStore";
import { useAuthStore } from "../../stores/authStore";
import { api } from "../../services/api/client";
import { getSocket } from "../../services/socket/connection";

/* ══════════════════════════════════════════════════════════════
   A-Collab Slack-Inspired Desktop Topbar (Aubergine #3F0E40)
   Compact 44px Bar with Navigation, Global Search & Actions
   ══════════════════════════════════════════════════════════════ */
export default function Topbar() {
  const { setCommandPalette, setRightPanel, activeRightPanel } = useUIStore();
  const { user } = useAuthStore();
  const { workspaceId } = useParams();
  const queryClient = useQueryClient();

  const { data: workspace } = useQuery({
    queryKey: ["workspace", workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}`).then(res => res.data.workspace),
    enabled: !!workspaceId,
  });

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get("/notifications").then(res => res.data.notifications || []),
  });

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const handle = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });
    socket.on("notification:new", handle);
    return () => socket.off("notification:new", handle);
  }, [queryClient]);

  const unreadCount = notifications.filter(n => !n.isRead).length;
  const isAIOpen = activeRightPanel === "AI_COPILOT";
  const isNotifsOpen = activeRightPanel === "NOTIFICATIONS";

  return (
    <header className="h-11 w-full shrink-0 bg-[#3F0E40] border-b border-[#2C082D] z-30 flex items-center justify-between px-4 select-none">
      
      {/* Left: Desktop Navigation History Buttons */}
      <div className="flex items-center gap-1">
        <button
          onClick={() => window.history.back()}
          className="w-7 h-7 flex items-center justify-center rounded-[6px] text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          title="Back"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
        </button>
        <button
          onClick={() => window.history.forward()}
          className="w-7 h-7 flex items-center justify-center rounded-[6px] text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          title="Forward"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
        </button>
        <button
          onClick={() => setCommandPalette(true)}
          className="w-7 h-7 flex items-center justify-center rounded-[6px] text-white/70 hover:text-white hover:bg-white/10 transition-colors ml-1"
          title="Recent History (⌘K)"
        >
          <span className="material-symbols-outlined text-[18px]">history</span>
        </button>
      </div>

      {/* Center: Slack Desktop Global Search Box */}
      <div className="flex-1 max-w-[560px] mx-4">
        <button
          type="button"
          onClick={() => setCommandPalette(true)}
          className="w-full h-7 bg-white/20 hover:bg-white/25 rounded-[6px] text-white/90 text-xs flex items-center justify-between px-3 cursor-pointer transition-colors shadow-inner group border border-white/10"
        >
          <div className="flex items-center gap-2 truncate">
            <span className="material-symbols-outlined text-[15px] text-white/70 group-hover:text-white">search</span>
            <span className="text-white/80 group-hover:text-white truncate">
              Search {workspace?.name || "A-Collab"}
            </span>
          </div>
          <kbd className="text-[10px] text-white/70 font-mono px-1.5 py-0.5 rounded bg-black/20 shrink-0">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Right: Quick Actions & Status */}
      <div className="flex items-center gap-1.5">
        
        {/* Activity / Notifications Trigger */}
        <button
          onClick={() => setRightPanel(isNotifsOpen ? null : "NOTIFICATIONS")}
          className={`relative w-7 h-7 flex items-center justify-center rounded-[6px] transition-colors ${
            isNotifsOpen ? "bg-white/25 text-white" : "text-white/80 hover:text-white hover:bg-white/10"
          }`}
          title="Activity / Notifications"
        >
          <span className="material-symbols-outlined text-[18px]">notifications</span>
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#BA1A1A] ring-1 ring-[#3F0E40]" />
          )}
        </button>

        {/* CollabAI Copilot Trigger */}
        <button
          onClick={() => setRightPanel(isAIOpen ? null : "AI_COPILOT")}
          className={`flex items-center gap-1 px-2.5 h-7 rounded-[6px] transition-colors text-xs font-semibold ${
            isAIOpen
              ? "bg-[#007A5A] text-white shadow-sm"
              : "bg-white/10 text-white hover:bg-white/20"
          }`}
          title="Contextual CollabAI"
        >
          <span className="material-symbols-outlined text-[15px] text-[#36C5F0]">auto_awesome</span>
          <span>CollabAI</span>
        </button>

        {/* Help button */}
        <button
          onClick={() => setCommandPalette(true)}
          className="w-7 h-7 flex items-center justify-center rounded-[6px] text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          title="Help & Shortcuts"
        >
          <span className="material-symbols-outlined text-[18px]">help_outline</span>
        </button>

        {/* User Avatar with Presence Dot */}
        <div className="ml-1 relative">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.username}
              className="w-7 h-7 rounded-full object-cover ring-1 ring-white/20"
            />
          ) : (
            <div className="w-7 h-7 rounded-full bg-[#611f69] text-white text-xs font-bold flex items-center justify-center ring-1 ring-white/20">
              {(user?.firstName?.[0] || user?.username?.[0] || "U").toUpperCase()}
            </div>
          )}
          <span className="w-2 h-2 rounded-full bg-[#007A5A] ring-1.5 ring-[#3F0E40] absolute bottom-0 right-0" />
        </div>
      </div>

    </header>
  );
}
