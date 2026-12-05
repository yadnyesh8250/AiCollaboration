import React, { useEffect, useState } from "react";
import { Outlet, useParams, useNavigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../services/api/client";
import { useUIStore } from "../../stores/uiStore";
import Sidebar from "../workspace/Sidebar";
import Topbar from "../workspace/Topbar";
import RightDrawer from "../workspace/RightDrawer";
import { getSocket, connectSocket } from "../../services/socket/connection";

/* ══════════════════════════════════════════════════════════════
   A-Collab Slack-Inspired Desktop Workspace Layout (1440 × 900)
   Full-width Aubergine Topbar + Dual-Pane Sidebar + White Canvas
   ══════════════════════════════════════════════════════════════ */
export default function WorkspaceLayout() {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { isCommandPaletteOpen, setCommandPalette } = useUIStore();
  const [cmdQuery, setCmdQuery] = useState("");

  const { error } = useQuery({
    queryKey: ["workspace", workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}`).then((res) => res.data.workspace),
    enabled: !!workspaceId,
    retry: false,
  });

  useEffect(() => {
    if (error && (error.response?.status === 403 || error.response?.status === 404)) {
      navigate("/", { replace: true });
    }
  }, [error, navigate]);

  // Live socket presence tracking
  useEffect(() => {
    if (!workspaceId) return;

    const socket = connectSocket() || getSocket();
    if (!socket) return;

    socket.emit("joinWorkspace", workspaceId);

    return () => {
      socket.emit("leaveWorkspace", workspaceId);
    };
  }, [workspaceId]);

  useEffect(() => {
    if (!workspaceId) return;
    const socket = getSocket();
    if (!socket) return;

    let page = "Dashboard";
    let channelId = null;

    if (location.pathname.includes("/tasks")) {
      page = "Tasks";
    } else if (location.pathname.includes("/chat") || location.pathname.includes("/channels")) {
      page = "Chat";
      const parts = location.pathname.split("/");
      channelId = parts[parts.length - 1];
    } else if (location.pathname.includes("/docs")) {
      page = "Docs";
    } else if (location.pathname.includes("/settings")) {
      page = "Settings";
    }

    socket.emit("page:change", { workspaceId, page, channelId });
  }, [workspaceId, location.pathname]);

  // Keyboard shortcut: Cmd+K / Ctrl+K
  useEffect(() => {
    const handler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommandPalette(true);
      }
      if (e.key === "Escape" && isCommandPaletteOpen) {
        setCommandPalette(false);
        setCmdQuery("");
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [isCommandPaletteOpen, setCommandPalette]);

  const navCommands = [
    { label: "Go to Home", path: "", icon: "🏠", group: "Navigation" },
    { label: "Go to Chat & DMs", path: "/chat", icon: "💬", group: "Navigation" },
    { label: "Go to My Tasks", path: "/tasks", icon: "✅", group: "Navigation" },
    { label: "Go to Documents", path: "/docs", icon: "📄", group: "Navigation" },
    { label: "Go to Workspace Settings", path: "/settings", icon: "⚙️", group: "Navigation" },
  ];

  const filteredCommands = cmdQuery.trim()
    ? navCommands.filter((c) => c.label.toLowerCase().includes(cmdQuery.toLowerCase()))
    : navCommands;

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden font-sans select-none bg-white">
      
      {/* 1. Slack Desktop Full-Width Topbar */}
      <Topbar />

      {/* 2. Workspace Desktop Body */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* Dual-Zone Navigation (Aubergine Rail + Sidebar) */}
        <Sidebar />

        {/* Primary Content Canvas (White Conversation / View Area) */}
        <main className="flex-1 overflow-y-auto bg-white min-w-0 relative">
          <Outlet />
        </main>

        {/* Right-Side Contextual Drawer (Threads, AI, Notifications) */}
        <RightDrawer />
      </div>

      {/* 3. Global Search & Command Palette Modal (⌘K) */}
      {isCommandPaletteOpen && (
        <div
          onClick={() => { setCommandPalette(false); setCmdQuery(""); }}
          className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-20 z-50 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
          >
            {/* Search Header */}
            <div className="flex items-center gap-3 px-4 border-b border-zinc-100 h-12">
              <span className="material-symbols-outlined text-[18px] text-zinc-400">search</span>
              <input
                type="text"
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Search messages, channels, tasks or jump to..."
                className="flex-1 bg-transparent border-0 text-xs placeholder:text-zinc-400 outline-none text-zinc-900"
              />
              <kbd className="text-[10px] text-zinc-400 font-mono border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 rounded">
                ESC
              </kbd>
            </div>

            {/* Results Stream */}
            <div className="p-2 max-h-[340px] overflow-y-auto">
              {filteredCommands.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-400">No results found for "{cmdQuery}"</div>
              ) : (
                <div>
                  <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Quick Navigation
                  </div>
                  {filteredCommands.map((cmd) => (
                    <button
                      key={cmd.label}
                      onClick={() => {
                        navigate(`/workspaces/${workspaceId}${cmd.path}`);
                        setCommandPalette(false);
                        setCmdQuery("");
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 text-xs rounded-lg hover:bg-zinc-100 text-zinc-700 hover:text-zinc-900 transition-colors text-left group cursor-pointer"
                    >
                      <span className="text-sm">{cmd.icon}</span>
                      <span className="flex-1 font-medium">{cmd.label}</span>
                      <span className="material-symbols-outlined text-[14px] text-zinc-300 group-hover:text-zinc-500">
                        arrow_forward
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
