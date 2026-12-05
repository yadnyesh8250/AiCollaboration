import React, { useState, useEffect } from "react";
import { Link, useLocation, useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "../../stores/authStore";
import { useUIStore } from "../../stores/uiStore";
import { api } from "../../services/api/client";
import { getSocket } from "../../services/socket/connection";

/* ══════════════════════════════════════════════════════════════
   A-Collab Slack-Inspired Desktop Navigation & Sidebar Shell
   Aubergine Rail (#3F0E40) + Channel/DM Sidebar (#350D36)
   ══════════════════════════════════════════════════════════════ */
export default function Sidebar() {
  const location = useLocation();
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const { user, setUser, clearAuth, refreshToken } = useAuthStore();
  const { isSidebarCollapsed, toggleSidebar, setRightPanel, activeRightPanel } = useUIStore();
  const [isWorkspaceDropdownOpen, setIsWorkspaceDropdownOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const queryClient = useQueryClient();

  // Channel creation state
  const [isChannelModalOpen, setIsChannelModalOpen] = useState(false);
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelSlug, setNewChannelSlug] = useState("");
  const [newChannelDesc, setNewChannelDesc] = useState("");
  const [newChannelType, setNewChannelType] = useState("PUBLIC");

  // Profile modal state
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [profileTab, setProfileTab] = useState("profile");
  const [profileUsername, setProfileUsername] = useState("");
  const [profileFirstName, setProfileFirstName] = useState("");
  const [profileLastName, setProfileLastName] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [profileAvatarUrl, setProfileAvatarUrl] = useState("");
  const [profileStatus, setProfileStatus] = useState("Online");
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    if (user) {
      setProfileUsername(user.username || "");
      setProfileFirstName(user.firstName || "");
      setProfileLastName(user.lastName || "");
      setProfileBio(user.bio || "");
      setProfileAvatarUrl(user.avatarUrl || "");
      setProfileStatus(user.status || "Online");
    }
  }, [user]);

  // Real-time presence tracking
  const [onlineUsers, setOnlineUsers] = useState({});

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const handleUserOnline = ({ userId }) => setOnlineUsers(p => ({ ...p, [userId]: { status: "ONLINE" } }));
    const handleUserOffline = ({ userId }) => setOnlineUsers(p => { const n = { ...p }; delete n[userId]; return n; });
    const handlePresenceUpdate = ({ userId, currentPage, status }) => setOnlineUsers(p => ({ ...p, [userId]: { status, currentPage } }));
    socket.on("userOnline", handleUserOnline);
    socket.on("userOffline", handleUserOffline);
    socket.on("presence:update", handlePresenceUpdate);
    return () => {
      socket.off("userOnline", handleUserOnline);
      socket.off("userOffline", handleUserOffline);
      socket.off("presence:update", handlePresenceUpdate);
    };
  }, [workspaceId]);

  // Data queries
  const { data: orgs = [] } = useQuery({
    queryKey: ["organizations"],
    queryFn: () => api.get("/organizations").then(res => res.data.organizations || []),
  });

  const { data: channels = [] } = useQuery({
    queryKey: ["channels", workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/channels`).then(res => res.data.channels || []),
    enabled: !!workspaceId,
  });

  const { data: workspaces = [] } = useQuery({
    queryKey: ["workspaces", orgs[0]?.id],
    queryFn: () => api.get(`/organizations/${orgs[0]?.id}/workspaces`).then(res => res.data.workspaces || []),
    enabled: !!orgs[0]?.id,
  });

  const { data: members = [] } = useQuery({
    queryKey: ["workspaceMembers", workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/members`).then(res => res.data.members || []),
    enabled: !!workspaceId,
  });

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get("/notifications").then(res => res.data.notifications || []),
  });

  const unreadCount = notifications.filter(n => !n.isRead).length;
  const activeWorkspace = workspaces.find(w => w.id === workspaceId) || workspaces[0];

  // Mutations
  const createChannelMutation = useMutation({
    mutationFn: (data) => api.post(`/workspaces/${workspaceId}/channels`, data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["channels", workspaceId] });
      setIsChannelModalOpen(false);
      setNewChannelName("");
      setNewChannelSlug("");
      setNewChannelDesc("");
      setNewChannelType("PUBLIC");
      if (res.data?.channel?.slug) {
        navigate(`/workspaces/${workspaceId}/channels/${res.data.channel.slug}`);
      }
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: (data) => api.patch("/users/profile", data),
    onSuccess: (res) => {
      setUser(res.data.user);
      setIsProfileModalOpen(false);
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: (data) => api.patch("/users/change-password", data),
    onSuccess: () => {
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      alert("Password updated successfully.");
    },
  });

  const logoutMutation = useMutation({
    mutationFn: () => api.post("/auth/logout", { refreshToken }),
    onSuccess: () => clearAuth(),
    onError: () => clearAuth(),
  });

  const handleChannelNameChange = (e) => {
    const val = e.target.value;
    setNewChannelName(val);
    setNewChannelSlug(val.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""));
  };

  const handleCreateChannel = (e) => {
    e.preventDefault();
    if (!newChannelName.trim() || !newChannelSlug.trim()) return;
    createChannelMutation.mutate({
      name: newChannelName.trim(),
      slug: newChannelSlug.trim(),
      description: newChannelDesc.trim() || null,
      type: newChannelType,
    });
  };

  // Direct message resolution
  const handleOpenDM = async (targetUserId) => {
    try {
      const res = await api.post(`/workspaces/${workspaceId}/channels/direct`, { targetUserId });
      if (res.data?.success && res.data.channel) {
        queryClient.invalidateQueries({ queryKey: ["channels", workspaceId] });
        navigate(`/workspaces/${workspaceId}/channels/${res.data.channel.slug}`);
      }
    } catch (err) {
      console.error("Failed to open DM:", err);
    }
  };

  // Active route helpers
  const base = `/workspaces/${workspaceId}`;
  const isNavActive = (path, exact = false) => {
    if (exact) return location.pathname === base || location.pathname === `${base}/`;
    return location.pathname === `${base}${path}` || (path !== "" && location.pathname.startsWith(`${base}${path}`));
  };
  const isChannelActive = (slug) => location.pathname.includes(`/channels/${slug}`);

  // Other members in workspace for DM list
  const otherMembers = members.filter(m => m.user?.id !== user?.id);

  // User initials & status color
  const userInitials = (user?.firstName?.[0] || user?.username?.[0] || "U").toUpperCase();
  const workspaceInitials = (activeWorkspace?.name || "AC").substring(0, 2).toUpperCase();

  return (
    <>
      <div className="flex h-full shrink-0 z-30 select-none">
        
        {/* ══════════════════════════════════════════════════════════════
            1. LEFT RAIL — Slack Aubergine Navigation Bar (#3F0E40)
            ══════════════════════════════════════════════════════════════ */}
        <nav className="w-[68px] bg-[#3F0E40] border-r border-[#2C082D] flex flex-col items-center justify-between py-3 h-full shrink-0">
          
          {/* Top: Active Workspace Square Icon */}
          <div className="flex flex-col items-center gap-4 w-full">
            <button
              onClick={() => setIsWorkspaceDropdownOpen(p => !p)}
              className="w-10 h-10 rounded-[10px] bg-[#611f69] border border-white/20 text-white font-bold flex items-center justify-center text-sm shadow-md hover:ring-2 hover:ring-white/40 transition-all cursor-pointer group relative"
              title={activeWorkspace?.name || "Workspace"}
            >
              <span>{workspaceInitials}</span>
              {/* Green indicator if active */}
              <span className="w-2 h-2 rounded-full bg-[#007A5A] ring-2 ring-[#3F0E40] absolute -bottom-0.5 -right-0.5" />
            </button>

            {/* Navigation Rail Buttons */}
            <div className="flex flex-col items-center gap-2 w-full px-1">
              {[
                { path: "", icon: "cottage", label: "Home", exact: true },
                { path: "/chat", icon: "chat", label: "DMs" },
                {
                  action: () => setRightPanel(activeRightPanel === "NOTIFICATIONS" ? null : "NOTIFICATIONS"),
                  icon: "notifications",
                  label: "Activity",
                  badge: unreadCount,
                  isActive: activeRightPanel === "NOTIFICATIONS"
                },
                { path: "/tasks", icon: "check_circle", label: "Tasks" },
                { path: "/docs", icon: "description", label: "Docs" },
                {
                  action: () => setRightPanel(activeRightPanel === "AI_COPILOT" ? null : "AI_COPILOT"),
                  icon: "auto_awesome",
                  label: "CollabAI",
                  isActive: activeRightPanel === "AI_COPILOT",
                  sparkle: true
                },
                { path: "/settings", icon: "settings", label: "More" },
              ].map((item, idx) => {
                const active = item.isActive !== undefined ? item.isActive : isNavActive(item.path, item.exact);

                if (item.action) {
                  return (
                    <button
                      key={idx}
                      onClick={item.action}
                      className={`w-12 h-12 flex flex-col items-center justify-center rounded-[10px] transition-all relative group ${
                        active
                          ? "bg-white/20 text-white font-semibold"
                          : "text-[#BCABB9] hover:bg-white/10 hover:text-white"
                      }`}
                      title={item.label}
                    >
                      <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                      <span className="text-[10px] font-medium leading-none mt-1">{item.label}</span>
                      {item.badge > 0 && (
                        <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#BA1A1A] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#3F0E40]">
                          {item.badge > 9 ? "9+" : item.badge}
                        </span>
                      )}
                      {item.sparkle && (
                        <span className="absolute top-1 right-2 w-1.5 h-1.5 rounded-full bg-[#36C5F0]" />
                      )}
                    </button>
                  );
                }

                return (
                  <Link
                    key={idx}
                    to={`${base}${item.path}`}
                    className={`w-12 h-12 flex flex-col items-center justify-center rounded-[10px] transition-all relative group ${
                      active
                        ? "bg-white/20 text-white font-semibold"
                        : "text-[#BCABB9] hover:bg-white/10 hover:text-white"
                    }`}
                    title={item.label}
                  >
                    <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                    <span className="text-[10px] font-medium leading-none mt-1">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Bottom: User Profile & Presence Dot */}
          <div className="relative">
            <button
              onClick={() => setIsProfileMenuOpen(p => !p)}
              className="w-10 h-10 rounded-full relative cursor-pointer ring-2 ring-transparent hover:ring-white/30 transition-all flex items-center justify-center"
              title={user?.firstName || user?.username || "Your Profile"}
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.username}
                  className="w-9 h-9 rounded-full object-cover"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-[#611f69] border border-white/20 text-white font-bold text-xs flex items-center justify-center">
                  {userInitials}
                </div>
              )}
              {/* Online Presence Dot */}
              <span className="w-2.5 h-2.5 rounded-full bg-[#007A5A] ring-2 ring-[#3F0E40] absolute bottom-0 right-0" />
            </button>

            {/* Profile Context Popover Menu */}
            {isProfileMenuOpen && (
              <div className="absolute left-14 bottom-0 w-60 bg-white rounded-xl shadow-2xl border border-zinc-200 py-1 z-50 text-zinc-800 animate-in fade-in duration-150">
                <div className="px-4 py-3 border-b border-zinc-100">
                  <p className="text-sm font-semibold text-zinc-900 truncate">
                    {user?.firstName ? `${user.firstName} ${user.lastName || ""}` : user?.username}
                  </p>
                  <p className="text-xs text-zinc-500 truncate">{user?.email}</p>
                  <div className="flex items-center gap-1.5 mt-2">
                    <span className="w-2 h-2 rounded-full bg-[#007A5A]" />
                    <span className="text-xs text-zinc-600 font-medium">{profileStatus}</span>
                  </div>
                </div>

                <div className="py-1">
                  <button
                    onClick={() => { setIsProfileModalOpen(true); setIsProfileMenuOpen(false); }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-zinc-700 hover:bg-zinc-50 flex items-center gap-2"
                  >
                    <span className="material-symbols-outlined text-[16px] text-zinc-400">person</span>
                    Profile & Account
                  </button>
                  <button
                    onClick={() => { setRightPanel("AI_COPILOT"); setIsProfileMenuOpen(false); }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-zinc-700 hover:bg-zinc-50 flex items-center gap-2"
                  >
                    <span className="material-symbols-outlined text-[16px] text-[#007A5A]">auto_awesome</span>
                    CollabAI Copilot
                  </button>
                </div>

                <div className="border-t border-zinc-100 pt-1">
                  <button
                    onClick={() => {
                      if (confirm("Sign out of A-Collab?")) logoutMutation.mutate();
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2"
                  >
                    <span className="material-symbols-outlined text-[16px]">logout</span>
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* ══════════════════════════════════════════════════════════════
            2. CHANNEL & DM SIDEBAR — Slack Sidebar Pane (#350D36)
            ══════════════════════════════════════════════════════════════ */}
        <aside className="w-[240px] bg-[#350D36] border-r border-[#2C082D] text-[#D1D2D3] flex flex-col justify-between h-full shrink-0 select-none overflow-hidden">
          
          <div className="flex flex-col flex-1 min-h-0 overflow-y-auto no-scrollbar">
            
            {/* Workspace Header Strip */}
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#2C082D]/80 shrink-0">
              <button
                onClick={() => setIsWorkspaceDropdownOpen(p => !p)}
                className="flex items-center gap-1.5 text-white font-bold text-[15px] hover:bg-white/10 px-2 py-1 rounded-[6px] transition-colors truncate max-w-[170px]"
                title={activeWorkspace?.name || "Workspace"}
              >
                <span className="truncate">{activeWorkspace?.name || "A-Collab Corp"}</span>
                <span className="material-symbols-outlined text-[16px] text-[#BCABB9] shrink-0">expand_more</span>
              </button>

              {/* Compose New Message Button */}
              <button
                onClick={() => navigate(`/workspaces/${workspaceId}/chat`)}
                className="w-8 h-8 rounded-full bg-white text-[#3F0E40] hover:bg-white/90 flex items-center justify-center shadow-sm transition-all cursor-pointer shrink-0"
                title="New message"
              >
                <span className="material-symbols-outlined text-[18px]">edit_square</span>
              </button>
            </div>

            {/* Workspace Switcher Dropdown */}
            {isWorkspaceDropdownOpen && workspaces.length > 0 && (
              <div className="mx-3 mt-1 bg-white rounded-xl shadow-xl border border-zinc-200 py-1 z-40 text-zinc-800">
                <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Switch Workspace
                </div>
                {workspaces.map(ws => (
                  <button
                    key={ws.id}
                    onClick={() => {
                      navigate(`/workspaces/${ws.id}`);
                      setIsWorkspaceDropdownOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2 text-xs text-left hover:bg-zinc-50 transition-colors ${
                      ws.id === workspaceId ? "bg-zinc-100 font-semibold text-[#007A5A]" : "text-zinc-700"
                    }`}
                  >
                    <span className="w-5 h-5 rounded-[6px] bg-[#3F0E40] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {(ws.name || "W")[0].toUpperCase()}
                    </span>
                    <span className="truncate">{ws.name}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Quick Links */}
            <div className="px-3 pt-3 pb-1">
              <Link
                to={`${base}/chat`}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-[6px] text-xs font-medium text-[#BCABB9] hover:bg-white/10 hover:text-white transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">forum</span>
                <span>Threads</span>
              </Link>
              <Link
                to={`${base}/tasks`}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-[6px] text-xs font-medium text-[#BCABB9] hover:bg-white/10 hover:text-white transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">assignment</span>
                <span>Assigned Tasks</span>
              </Link>
            </div>

            {/* ── Section: Channels ── */}
            <div className="px-3 pt-3">
              <div className="flex items-center justify-between px-2 mb-1 group">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[#BCABB9]">
                  Channels
                </span>
                <button
                  onClick={() => setIsChannelModalOpen(true)}
                  className="w-5 h-5 flex items-center justify-center rounded hover:bg-white/15 text-[#BCABB9] hover:text-white transition-colors cursor-pointer"
                  title="Create channel"
                >
                  <span className="material-symbols-outlined text-[16px]">add</span>
                </button>
              </div>

              <div className="flex flex-col gap-0.5">
                {channels.map(ch => {
                  const active = isChannelActive(ch.slug);
                  return (
                    <Link
                      key={ch.id}
                      to={`${base}/channels/${ch.slug}`}
                      className={`flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[13px] transition-colors truncate ${
                        active
                          ? "bg-[#1164A3] text-white font-semibold shadow-xs"
                          : "text-[#D1D2D3] hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[15px] opacity-70 shrink-0">
                        {ch.type === "PRIVATE" ? "lock" : "tag"}
                      </span>
                      <span className="truncate">{ch.name}</span>
                    </Link>
                  );
                })}

                {channels.length === 0 && (
                  <button
                    onClick={() => setIsChannelModalOpen(true)}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-xs text-[#BCABB9] hover:bg-white/10 hover:text-white transition-colors w-full text-left"
                  >
                    <span className="material-symbols-outlined text-[16px]">add_circle</span>
                    <span>Add channels</span>
                  </button>
                )}
              </div>
            </div>

            {/* ── Section: Direct Messages ── */}
            <div className="px-3 pt-5 pb-6">
              <div className="flex items-center justify-between px-2 mb-1 group">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[#BCABB9]">
                  Direct Messages
                </span>
                <button
                  onClick={() => navigate(`${base}/chat`)}
                  className="w-5 h-5 flex items-center justify-center rounded hover:bg-white/15 text-[#BCABB9] hover:text-white transition-colors cursor-pointer"
                  title="Open chat"
                >
                  <span className="material-symbols-outlined text-[16px]">add</span>
                </button>
              </div>

              <div className="flex flex-col gap-0.5">
                {/* Self item */}
                <div className="flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[13px] text-[#BCABB9] select-none">
                  <span className="w-2 h-2 rounded-full bg-[#007A5A] shrink-0" />
                  <span className="truncate">{user?.firstName || user?.username || "You"}</span>
                  <span className="text-[11px] text-[#BCABB9]/60 ml-auto">(you)</span>
                </div>

                {/* Teammates */}
                {otherMembers.slice(0, 8).map(m => {
                  const isOnline = onlineUsers[m.user?.id]?.status === "ONLINE";
                  const memberName = m.user?.firstName
                    ? `${m.user.firstName} ${m.user.lastName || ""}`.trim()
                    : m.user?.username || "Member";

                  return (
                    <button
                      key={m.id}
                      onClick={() => handleOpenDM(m.user?.id)}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-[13px] text-[#D1D2D3] hover:bg-white/10 hover:text-white transition-colors text-left truncate cursor-pointer group"
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isOnline ? "bg-[#007A5A]" : "border border-[#BCABB9]/60"
                        }`}
                      />
                      <span className="truncate">{memberName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        </aside>
      </div>

      {/* ══ Profile & Account Modal ══ */}
      {isProfileModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-md bg-white rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
              <h3 className="text-sm font-bold text-zinc-900">Your Account & Status</h3>
              <button
                onClick={() => setIsProfileModalOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="flex border-b border-zinc-100">
              {["profile", "status"].map(tab => (
                <button
                  key={tab}
                  onClick={() => setProfileTab(tab)}
                  className={`flex-1 py-2.5 text-xs font-semibold capitalize transition-colors ${
                    profileTab === tab ? "text-[#007A5A] border-b-2 border-[#007A5A]" : "text-zinc-400 hover:text-zinc-600"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="p-6">
              {profileTab === "profile" ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateProfileMutation.mutate({
                      username: profileUsername,
                      firstName: profileFirstName,
                      lastName: profileLastName,
                      bio: profileBio,
                      avatarUrl: profileAvatarUrl,
                    });
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Username</label>
                    <input
                      className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                      value={profileUsername}
                      onChange={e => setProfileUsername(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">First Name</label>
                      <input
                        className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                        value={profileFirstName}
                        onChange={e => setProfileFirstName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">Last Name</label>
                      <input
                        className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                        value={profileLastName}
                        onChange={e => setProfileLastName(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Avatar URL</label>
                    <input
                      className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                      value={profileAvatarUrl}
                      onChange={e => setProfileAvatarUrl(e.target.value)}
                      placeholder="https://..."
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={updateProfileMutation.isPending}
                    className="w-full h-9 rounded-lg bg-[#007A5A] text-white text-xs font-semibold hover:bg-[#006248] transition-colors"
                  >
                    {updateProfileMutation.isPending ? "Saving..." : "Save Changes"}
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Status</label>
                    <select
                      className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                      value={profileStatus}
                      onChange={e => setProfileStatus(e.target.value)}
                    >
                      <option value="Online">🟢 Online</option>
                      <option value="Away">🟡 Away</option>
                      <option value="Do Not Disturb">🔴 Do Not Disturb</option>
                      <option value="Offline">⚫ Invisible</option>
                    </select>
                    <button
                      onClick={() => updateProfileMutation.mutate({ status: profileStatus })}
                      disabled={updateProfileMutation.isPending}
                      className="w-full h-9 rounded-lg bg-[#007A5A] text-white text-xs font-semibold hover:bg-[#006248] transition-colors mt-3"
                    >
                      Update Status
                    </button>
                  </div>

                  <div className="border-t border-zinc-100 pt-4">
                    <h4 className="text-xs font-bold text-zinc-900 mb-2">Change Password</h4>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (newPassword !== confirmPassword) return alert("Passwords do not match.");
                        changePasswordMutation.mutate({ oldPassword, newPassword });
                      }}
                      className="space-y-2"
                    >
                      <input
                        type="password"
                        className="w-full h-8 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none"
                        placeholder="Current password"
                        value={oldPassword}
                        onChange={e => setOldPassword(e.target.value)}
                      />
                      <input
                        type="password"
                        className="w-full h-8 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none"
                        placeholder="New password"
                        value={newPassword}
                        onChange={e => setNewPassword(e.target.value)}
                      />
                      <input
                        type="password"
                        className="w-full h-8 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none"
                        placeholder="Confirm new password"
                        value={confirmPassword}
                        onChange={e => setConfirmPassword(e.target.value)}
                      />
                      <button
                        type="submit"
                        disabled={changePasswordMutation.isPending}
                        className="w-full h-8 rounded-lg bg-zinc-800 text-white text-xs font-semibold hover:bg-zinc-900 transition-colors"
                      >
                        {changePasswordMutation.isPending ? "Updating..." : "Change Password"}
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══ Create Channel Modal ══ */}
      {isChannelModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
              <h3 className="text-sm font-bold text-zinc-900">Create Channel</h3>
              <button
                onClick={() => setIsChannelModalOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <form onSubmit={handleCreateChannel} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Channel Name</label>
                <input
                  className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                  placeholder="e.g. general, announcements"
                  value={newChannelName}
                  onChange={handleChannelNameChange}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Slug</label>
                <input
                  className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs font-mono text-zinc-900 outline-none"
                  value={newChannelSlug}
                  onChange={e => setNewChannelSlug(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Description <span className="text-zinc-400 font-normal">(optional)</span>
                </label>
                <input
                  className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none"
                  placeholder="What's this channel for?"
                  value={newChannelDesc}
                  onChange={e => setNewChannelDesc(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Visibility</label>
                <select
                  className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none"
                  value={newChannelType}
                  onChange={e => setNewChannelType(e.target.value)}
                >
                  <option value="PUBLIC"># Public — anyone in workspace</option>
                  <option value="PRIVATE">🔒 Private — invite only</option>
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsChannelModalOpen(false)}
                  className="flex-1 h-9 rounded-lg border border-zinc-300 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createChannelMutation.isPending}
                  className="flex-1 h-9 rounded-lg bg-[#007A5A] text-white text-xs font-semibold hover:bg-[#006248] transition-colors"
                >
                  {createChannelMutation.isPending ? "Creating..." : "Create Channel"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
