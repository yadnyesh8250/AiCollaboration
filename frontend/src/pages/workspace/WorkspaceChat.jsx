import React, { useState, useRef, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../services/api/client";
import { getSocket } from "../../services/socket/connection";
import { useAuthStore } from "../../stores/authStore";
import { useUIStore } from "../../stores/uiStore";

/* ==============================================================
   A-Collab Slack-Inspired Desktop Conversation Canvas
   Pure White Background (#FFFFFF) - Consecutive Message Grouping
   Hover Action Toolbar with "Create Task" - Anchored Composer
   ============================================================== */
export default function WorkspaceChat() {
  const { workspaceId, "*": channelSlug } = useParams();
  const { user } = useAuthStore();
  const { setRightPanel } = useUIStore();
  const queryClient = useQueryClient();

  const [inputValue, setInputValue] = useState("");
  const [aiTyping, setAiTyping] = useState(false);
  const [detectedTask, setDetectedTask] = useState(null);
  const [isExtractingTask, setIsExtractingTask] = useState(false);
  const [isStarred, setIsStarred] = useState(false);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  // Right Contextual Drawer: "THREAD" or "DETAILS"
  const [rightPanelType, setRightPanelType] = useState(null); // null | "THREAD" | "DETAILS"
  const [activeThreadMessage, setActiveThreadMessage] = useState(null);
  const [threadReplies, setThreadReplies] = useState([]);
  const [threadInputValue, setThreadInputValue] = useState("");
  const [loadingThread, setLoadingThread] = useState(false);

  // Edit message state
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editInputValue, setEditInputValue] = useState("");

  // Create Task from Message Modal state
  const [taskModalMessage, setTaskModalMessage] = useState(null);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState("MEDIUM");
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");

  // Fetch channels in workspace to match slug
  const { data: channels = [], isLoading: loadingChannels } = useQuery({
    queryKey: ["channels", workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/channels`).then((res) => res.data.channels || []),
    enabled: !!workspaceId,
  });

  // Fetch workspace members for task assignment & DM resolution
  const { data: members = [] } = useQuery({
    queryKey: ["workspaceMembers", workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/members`).then((res) => res.data.members || []),
    enabled: !!workspaceId,
  });

  const activeChannel = channels.find((c) => c.slug === channelSlug) || channels[0];
  const channelId = activeChannel?.id;

  // Determine if this channel is a 1:1 Direct Message
  const isDM = activeChannel?.type === "PRIVATE" && activeChannel?.slug?.startsWith("dm-");
  const dmTargetMember = isDM
    ? members.find((m) => m.user?.id !== user?.id && activeChannel.name?.includes(m.user?.username || m.user?.firstName || "")) || members.find((m) => m.user?.id !== user?.id)
    : null;

  const dmDisplayName = isDM
    ? (dmTargetMember?.user?.firstName ? `${dmTargetMember.user.firstName} ${dmTargetMember.user.lastName || ""}`.trim() : dmTargetMember?.user?.username || activeChannel?.name)
    : activeChannel?.name;

  // Fetch channel messages list
  const { data: messages = [], isLoading: loadingMessages, refetch: refetchMessages } = useQuery({
    queryKey: ["messages", channelId],
    queryFn: () => api.get(`/channels/${channelId}/messages`).then((res) => res.data.messages || []),
    enabled: !!channelId,
  });

  // Fetch thread replies on active thread message change
  useEffect(() => {
    if (!activeThreadMessage) return;

    const fetchThread = async () => {
      try {
        setLoadingThread(true);
        const res = await api.get(`/messages/${activeThreadMessage.id}/thread`);
        if (res.data.success) {
          setThreadReplies(res.data.replies || []);
        }
      } catch (err) {
        console.error("Error fetching thread replies:", err);
      } finally {
        setLoadingThread(false);
      }
    };

    fetchThread();
  }, [activeThreadMessage]);

  // Real-time message & socket listener
  useEffect(() => {
    const socket = getSocket();
    if (!socket || !channelId) return;

    socket.emit("joinChannel", channelId);

    const handleReceiveMessage = (newMessage) => {
      if (newMessage.parentMessageId) {
        if (activeThreadMessage && activeThreadMessage.id === newMessage.parentMessageId) {
          setThreadReplies((prev) => {
            if (prev.some((m) => m.id === newMessage.id)) return prev;
            return [...prev, newMessage];
          });
        }
        queryClient.setQueryData(["messages", channelId], (old = []) => {
          return old.map((m) =>
            m.id === newMessage.parentMessageId
              ? { ...m, _count: { replies: (m._count?.replies || 0) + 1 } }
              : m
          );
        });
        return;
      }

      queryClient.setQueryData(["messages", channelId], (old = []) => {
        if (old.some((m) => m.id === newMessage.id)) return old;
        return [...old, newMessage];
      });
    };

    const handleTyping = (data) => {
      if (data.userId === "ai" && data.channelId === channelId) {
        setAiTyping(true);
      }
    };

    const handleStopTyping = (data) => {
      if (data.userId === "ai" && data.channelId === channelId) {
        setAiTyping(false);
      }
    };

    const handleAiMessageChunk = (data) => {
      if (data.channelId !== channelId) return;
      queryClient.setQueryData(["messages", channelId], (old = []) => {
        const exists = old.find((m) => m.id === data.messageId);
        if (exists) {
          return old.map((m) =>
            m.id === data.messageId ? { ...m, content: m.content + data.chunk } : m
          );
        } else {
          return [
            ...old,
            {
              id: data.messageId,
              channelId: data.channelId,
              senderId: "ai",
              sender: { username: "CollabAI" },
              content: data.chunk,
              messageType: "AI",
              createdAt: new Date().toISOString()
            }
          ];
        }
      });
    };

    const handleAiMessageComplete = (data) => {
      if (data.channelId !== channelId) return;
      setAiTyping(false);
      queryClient.setQueryData(["messages", channelId], (old = []) => {
        const exists = old.find((m) => m.id === data.messageId);
        if (exists) {
          return old.map((m) =>
            m.id === data.messageId ? { ...m, content: data.fullContent } : m
          );
        } else {
          return [
            ...old,
            {
              id: data.messageId,
              channelId: data.channelId,
              senderId: "ai",
              sender: { username: "CollabAI" },
              content: data.fullContent,
              messageType: "AI",
              createdAt: new Date().toISOString()
            }
          ];
        }
      });
    };

    const handleReactionAdded = (reaction) => {
      queryClient.setQueryData(["messages", channelId], (old = []) => {
        return old.map((m) => {
          if (m.id !== reaction.messageId) return m;
          const reactions = m.reactions || [];
          if (reactions.some((r) => r.id === reaction.id)) return m;
          return { ...m, reactions: [...reactions, reaction] };
        });
      });
    };

    const handleReactionRemoved = (data) => {
      queryClient.setQueryData(["messages", channelId], (old = []) => {
        return old.map((m) => {
          if (m.id !== data.messageId) return m;
          const reactions = m.reactions || [];
          return {
            ...m,
            reactions: reactions.filter(
              (r) => !(r.userId === data.userId && r.emoji === data.emoji)
            )
          };
        });
      });
    };

    socket.on("receiveMessage", handleReceiveMessage);
    socket.on("typing", handleTyping);
    socket.on("stopTyping", handleStopTyping);
    socket.on("aiMessageChunk", handleAiMessageChunk);
    socket.on("aiMessageComplete", handleAiMessageComplete);
    socket.on("reactionAdded", handleReactionAdded);
    socket.on("reactionRemoved", handleReactionRemoved);

    return () => {
      socket.emit("leaveChannel", channelId);
      socket.off("receiveMessage", handleReceiveMessage);
      socket.off("typing", handleTyping);
      socket.off("stopTyping", handleStopTyping);
      socket.off("aiMessageChunk", handleAiMessageChunk);
      socket.off("aiMessageComplete", handleAiMessageComplete);
      socket.off("reactionAdded", handleReactionAdded);
      socket.off("reactionRemoved", handleReactionRemoved);
    };
  }, [channelId, queryClient, activeThreadMessage]);

  // Send message mutation
  const sendMessageMutation = useMutation({
    mutationFn: ({ content, parentMessageId }) =>
      api.post(`/channels/${channelId}/messages`, { content, parentMessageId }),
    onSuccess: () => {
      refetchMessages();
    },
  });

  // Edit message mutation
  const editMessageMutation = useMutation({
    mutationFn: ({ id, content }) => api.patch(`/messages/${id}`, { content }),
    onSuccess: () => {
      setEditingMessageId(null);
      refetchMessages();
    }
  });

  // Delete message mutation
  const deleteMessageMutation = useMutation({
    mutationFn: (id) => api.delete(`/messages/${id}`),
    onSuccess: () => {
      refetchMessages();
    }
  });

  // Reactions mutation
  const toggleReactionMutation = useMutation({
    mutationFn: async ({ messageId, emoji, hasReacted }) => {
      if (hasReacted) {
        return api.delete(`/messages/${messageId}/reactions`, { data: { emoji } });
      } else {
        return api.post(`/messages/${messageId}/reactions`, { emoji });
      }
    },
    onSuccess: () => {
      refetchMessages();
    }
  });

  // Create Task from Message mutation
  const createTaskFromMsgMutation = useMutation({
    mutationFn: (taskData) => api.post(`/workspaces/${workspaceId}/tasks`, taskData),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", workspaceId] });
      sendMessageMutation.mutate({
        content: `⚡ **Task Created**: "${taskTitle}"${taskAssigneeId ? " assigned to teammate" : ""}`
      });
      setTaskModalMessage(null);
      alert("Task created successfully!");
    },
    onError: (err) => {
      alert("Failed to create task: " + (err.response?.data?.message || err.message));
    }
  });

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Real-time task extraction detection in input
  useEffect(() => {
    const val = inputValue.trim();
    if (val.length < 8) {
      setDetectedTask(null);
      return;
    }

    const taskTriggers = ["@ ", "please fix", "implement", "update", "due by", "by friday", "task:", "todo:"];
    const isTaskLike = taskTriggers.some((trig) => val.toLowerCase().includes(trig));

    if (isTaskLike && !detectedTask) {
      const timer = setTimeout(async () => {
        try {
          setIsExtractingTask(true);
          const res = await api.post(`/workspaces/${workspaceId}/ai/extract-task`, { text: val });
          if (res.data.success && res.data.data) {
            setDetectedTask(res.data.data);
          }
        } catch (err) {
          // ignore
        } finally {
          setIsExtractingTask(false);
        }
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [inputValue, workspaceId]);

  const handleSend = (e) => {
    e?.preventDefault();
    if (!inputValue.trim() || !channelId) return;
    sendMessageMutation.mutate({ content: inputValue.trim() });
    setInputValue("");
  };

  const handleSendThreadReply = (e) => {
    e?.preventDefault();
    if (!threadInputValue.trim() || !activeThreadMessage) return;

    sendMessageMutation.mutate({
      content: threadInputValue.trim(),
      parentMessageId: activeThreadMessage.id
    });
    setThreadReplies((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        content: threadInputValue.trim(),
        sender: { id: user?.id, username: user?.username },
        createdAt: new Date().toISOString()
      }
    ]);
    setThreadInputValue("");
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !channelId) return;

    try {
      const msgRes = await api.post(`/channels/${channelId}/messages`, {
        content: `Uploaded attachment: ${file.name}`
      });

      if (msgRes.data.success) {
        const messageId = msgRes.data.message.id;
        const formData = new FormData();
        formData.append("file", file);

        await api.post(`/messages/${messageId}/attachments`, formData, {
          headers: { "Content-Type": "multipart/form-data" }
        });
        refetchMessages();
      }
    } catch (err) {
      console.error("Error uploading message file attachment:", err);
      alert("Attachment upload failed.");
    }
  };

  const handleOpenTaskModal = (msg) => {
    setTaskModalMessage(msg);
    const firstLine = msg.content.split("\n")[0].substring(0, 80);
    setTaskTitle(firstLine);
    setTaskDesc(`Source message from @${msg.sender?.username || "user"}:\n"${msg.content}"`);
    setTaskPriority("MEDIUM");
    setTaskAssigneeId("");
    setTaskDueDate("");
  };

  const formatTime = (dateStr) => {
    try {
      return new Date(dateStr).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  // Check if consecutive message from same sender within 5 minutes
  const isConsecutiveMessage = (currentMsg, prevMsg) => {
    if (!prevMsg) return false;
    if (currentMsg.senderId !== prevMsg.senderId) return false;
    if (currentMsg.messageType === "AI" || prevMsg.messageType === "AI") return false;
    const curr = new Date(currentMsg.createdAt).getTime();
    const prev = new Date(prevMsg.createdAt).getTime();
    return curr - prev < 300000; // 5 mins
  };

  const isCodeSnippet = (text) => {
    return text.includes("```") || text.includes("curl ") || text.includes("SELECT ") || text.includes("docker ");
  };

  return (
    <div className="flex flex-col h-full bg-white select-none overflow-hidden">
      
      {/* 1. CONVERSATION HEADER */}
      <header className="h-14 px-5 bg-white border-b border-[#E5E5E5] flex items-center justify-between shrink-0 z-20 shadow-xs">
        {/* Left: Channel or DM Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="material-symbols-outlined text-[#616061] text-[18px]">
              {isDM ? "alternate_email" : activeChannel?.type === "PRIVATE" ? "lock" : "tag"}
            </span>
            <h1 className="font-bold text-[16px] text-[#1D1C1D] tracking-tight truncate">
              {dmDisplayName || "development"}
            </h1>
            <button
              onClick={() => setIsStarred(!isStarred)}
              className={`p-1 rounded hover:bg-zinc-100 transition-colors ${
                isStarred ? "text-amber-500" : "text-zinc-400 hover:text-zinc-700"
              }`}
              title="Star channel"
            >
              <span className="material-symbols-outlined text-[18px]">
                {isStarred ? "star" : "star_border"}
              </span>
            </button>
          </div>

          <div className="h-4 w-px bg-zinc-200 shrink-0" />

          {/* Subtitle / Topic */}
          <div className="hidden md:flex items-center gap-1 text-[#616061] text-xs truncate max-w-md">
            {isDM ? (
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#007A5A]" />
                <span>Active in workspace</span>
              </span>
            ) : (
              <span className="truncate">
                {activeChannel?.description || "Core architecture, code reviews, and deployments"}
              </span>
            )}
          </div>
        </div>

        {/* Right: Actions & Details Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {!isDM && (
            <button
              onClick={() => {
                setRightPanelType(rightPanelType === "DETAILS" ? null : "DETAILS");
              }}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] hover:bg-zinc-100 text-xs font-semibold text-[#1D1C1D] transition-colors"
              title="View members"
            >
              <span className="material-symbols-outlined text-[16px] text-[#616061]">group</span>
              <span>{activeChannel?._count?.members || members.length || 1}</span>
            </button>
          )}

          <button
            onClick={() => alert("Huddle initialized! Microphones active.")}
            className="flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-zinc-100 hover:bg-zinc-200 text-xs font-semibold text-[#1D1C1D] transition-colors"
            title="Start Huddle"
          >
            <span className="material-symbols-outlined text-[15px] text-[#007A5A]">headphones</span>
            <span className="hidden sm:inline">Huddle</span>
          </button>

          <Link
            to={`/workspaces/${workspaceId}/docs`}
            className="w-8 h-8 rounded-[6px] flex items-center justify-center text-[#616061] hover:text-[#1D1C1D] hover:bg-zinc-100 transition-colors"
            title="View Documents & Canvas"
          >
            <span className="material-symbols-outlined text-[18px]">space_dashboard</span>
          </Link>

          <button
            onClick={() => {
              setRightPanelType(rightPanelType === "DETAILS" ? null : "DETAILS");
              setActiveThreadMessage(null);
            }}
            className={`w-8 h-8 rounded-[6px] flex items-center justify-center transition-colors ${
              rightPanelType === "DETAILS"
                ? "bg-[#1164A3] text-white"
                : "text-[#616061] hover:text-[#1D1C1D] hover:bg-zinc-100"
            }`}
            title="Conversation Details"
          >
            <span className="material-symbols-outlined text-[18px]">info</span>
          </button>
        </div>
      </header>

      {/* 2. CONVERSATION BODY */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        
        {/* Main Conversation Stream */}
        <div className="flex-1 flex flex-col min-w-0 bg-white">
          
          {/* Scrollable Timeline */}
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-1">
            
            {/* Topic Notice / Lead Card */}
            <div className="mb-6 p-4 rounded-[8px] bg-[#F8F8F8] border border-[#E5E5E5] flex items-start gap-3">
              <div className="w-8 h-8 rounded-[6px] bg-[#3F0E40] text-white flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">
                  {isDM ? "person" : "tag"}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-sm text-[#1D1C1D]">
                  {isDM ? `Direct Conversation with ${dmDisplayName}` : `Welcome to #${activeChannel?.name || "development"}`}
                </h3>
                <p className="text-xs text-[#616061] mt-0.5 leading-relaxed">
                  {isDM
                    ? "This is the start of your direct message history. Direct messages are private between you two."
                    : activeChannel?.description || "This channel is connected to repository api-services. Commits, PR reviews, and deployments pipe here automatically."}
                </p>
              </div>
            </div>

            {/* Date Divider */}
            <div className="relative flex items-center justify-center my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full bg-[#E5E5E5] h-px" />
              </div>
              <span className="relative bg-white px-3 py-0.5 rounded-full text-xs font-semibold text-[#616061] border border-[#E5E5E5] shadow-xs">
                Today, {new Date().toLocaleDateString([], { month: "long", day: "numeric" })}
              </span>
            </div>

            {/* Messages Feed */}
            {loadingMessages ? (
              <div className="py-12 flex flex-col items-center justify-center text-center gap-2">
                <span className="material-symbols-outlined text-[#007A5A] text-2xl animate-spin">progress_activity</span>
                <span className="text-xs text-[#616061]">Loading conversation feed...</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="py-16 text-center">
                <span className="material-symbols-outlined text-zinc-300 text-4xl mb-2">forum</span>
                <h3 className="font-bold text-sm text-[#1D1C1D]">No messages yet</h3>
                <p className="text-xs text-[#616061] mt-1">
                  Send the first message to kick off conversation in #{activeChannel?.name || "development"}!
                </p>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const prevMsg = idx > 0 ? messages[idx - 1] : null;
                const isGrouped = isConsecutiveMessage(msg, prevMsg);
                const isOwn = user?.id === msg.senderId;
                const isAI = msg.messageType === "AI" || msg.senderId === "ai";
                const isEditing = editingMessageId === msg.id;

                const reactionGroups = (msg.reactions || []).reduce((acc, curr) => {
                  acc[curr.emoji] = acc[curr.emoji] || [];
                  acc[curr.emoji].push(curr);
                  return acc;
                }, {});

                return (
                  <article
                    key={msg.id}
                    className={`group relative px-3 py-1 -mx-2 rounded transition-colors hover:bg-[#F8F8F8] ${
                      isGrouped ? "mt-0" : "mt-2 pt-1.5"
                    }`}
                  >
                    {/* Floating Slack Hover Action Toolbar */}
                    <div className="absolute right-4 -top-3.5 hidden group-hover:flex items-center bg-white shadow-md rounded-[8px] border border-[#E5E5E5] p-0.5 z-10 transition-all">
                      {["👍", "❤️", "🚀", "👀"].map((emoji) => {
                        const hasReacted = (msg.reactions || []).some(
                          (r) => r.userId === user?.id && r.emoji === emoji
                        );
                        return (
                          <button
                            key={emoji}
                            onClick={() => toggleReactionMutation.mutate({ messageId: msg.id, emoji, hasReacted })}
                            className={`w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-100 text-xs transition-colors ${
                              hasReacted ? "bg-[#007A5A]/15 ring-1 ring-[#007A5A]" : ""
                            }`}
                            title={`React with ${emoji}`}
                          >
                            {emoji}
                          </button>
                        );
                      })}

                      <div className="h-3.5 w-px bg-zinc-200 mx-1" />

                      {/* Reply in Thread */}
                      <button
                        onClick={() => {
                          setActiveThreadMessage(msg);
                          setRightPanelType("THREAD");
                        }}
                        className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-100 text-[#616061] hover:text-[#1D1C1D]"
                        title="Reply in thread"
                      >
                        <span className="material-symbols-outlined text-[16px]">chat</span>
                      </button>

                      {/* ⚡ Create Task from Message */}
                      <button
                        onClick={() => handleOpenTaskModal(msg)}
                        className="w-7 h-7 flex items-center justify-center rounded hover:bg-emerald-50 text-[#007A5A]"
                        title="Create Task from this message"
                      >
                        <span className="material-symbols-outlined text-[16px]">bolt</span>
                      </button>

                      {/* Edit Message (if author) */}
                      {isOwn && (
                        <button
                          onClick={() => {
                            setEditingMessageId(msg.id);
                            setEditInputValue(msg.content);
                          }}
                          className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-100 text-[#616061] hover:text-[#1D1C1D]"
                          title="Edit message"
                        >
                          <span className="material-symbols-outlined text-[16px]">edit</span>
                        </button>
                      )}

                      {/* Delete Message (if author) */}
                      {isOwn && (
                        <button
                          onClick={() => {
                            if (confirm("Delete this message?")) {
                              deleteMessageMutation.mutate(msg.id);
                            }
                          }}
                          className="w-7 h-7 flex items-center justify-center rounded hover:bg-red-50 text-red-600"
                          title="Delete message"
                        >
                          <span className="material-symbols-outlined text-[16px]">delete</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-start gap-3">
                      
                      {/* Avatar or Gutter Timestamp for Grouped Messages */}
                      {isGrouped ? (
                        <div className="w-9 shrink-0 flex items-center justify-center">
                          <span className="text-[10px] text-[#616061] opacity-0 group-hover:opacity-100 select-none">
                            {formatTime(msg.createdAt)}
                          </span>
                        </div>
                      ) : (
                        <div className="shrink-0 pt-0.5">
                          {isAI ? (
                            <div className="w-9 h-9 rounded-[8px] bg-[#3F0E40] text-white flex items-center justify-center shadow-xs">
                              <span className="material-symbols-outlined text-[18px] text-[#36C5F0]">auto_awesome</span>
                            </div>
                          ) : msg.sender?.avatarUrl ? (
                            <img
                              className="w-9 h-9 rounded-[8px] object-cover shadow-xs ring-1 ring-zinc-200"
                              src={msg.sender.avatarUrl}
                              alt={msg.sender.username}
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-[8px] bg-[#611f69] text-white font-bold text-xs flex items-center justify-center shadow-xs">
                              {(msg.sender?.firstName || msg.sender?.username || "U").charAt(0).toUpperCase()}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Message Body */}
                      <div className="flex-1 min-w-0">
                        {!isGrouped && (
                          <div className="flex items-baseline gap-2 mb-0.5">
                            <span className="font-bold text-[14px] text-[#1D1C1D] hover:underline cursor-pointer">
                              {isAI
                                ? "CollabAI"
                                : msg.sender?.firstName
                                ? `${msg.sender.firstName} ${msg.sender.lastName || ""}`.trim()
                                : msg.sender?.username || "User"}
                            </span>
                            {isOwn && <span className="text-[11px] text-[#616061]">(you)</span>}
                            {isAI && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 font-bold uppercase">
                                APP
                              </span>
                            )}
                            <span className="text-[11px] text-[#616061]">
                              {formatTime(msg.createdAt)}
                            </span>
                          </div>
                        )}

                        {/* Content or Edit Input */}
                        {isEditing ? (
                          <div className="space-y-2 pt-1">
                            <input
                              type="text"
                              value={editInputValue}
                              onChange={(e) => setEditInputValue(e.target.value)}
                              className="w-full h-8 px-3 rounded-lg border border-[#1164A3] text-xs text-[#1D1C1D] outline-none"
                            />
                            <div className="flex gap-2">
                              <button
                                onClick={() => editMessageMutation.mutate({ id: msg.id, content: editInputValue })}
                                className="px-2.5 py-1 bg-[#007A5A] text-white rounded text-xs font-semibold"
                              >
                                Save
                              </button>
                              <button
                                onClick={() => setEditingMessageId(null)}
                                className="px-2.5 py-1 bg-zinc-200 text-zinc-700 rounded text-xs font-semibold"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : isCodeSnippet(msg.content) ? (
                          <div className="mt-1.5 max-w-2xl bg-[#1E1E24] rounded-lg shadow-xs overflow-hidden text-white">
                            <div className="flex items-center justify-between px-3 py-1 bg-[#17171C] text-zinc-400 text-[11px] font-mono">
                              <span>snippet</span>
                              <button
                                onClick={() => navigator.clipboard.writeText(msg.content.replace(/```/g, ""))}
                                className="hover:text-white flex items-center gap-1 transition-colors"
                              >
                                <span className="material-symbols-outlined text-[13px]">content_copy</span>
                                <span>Copy</span>
                              </button>
                            </div>
                            <pre className="p-3 text-[12px] font-mono text-zinc-200 leading-relaxed overflow-x-auto whitespace-pre-wrap">
                              {msg.content.replace(/```/g, "")}
                            </pre>
                          </div>
                        ) : (
                          <div className="text-[14px] text-[#1D1C1D] leading-[22px] break-words whitespace-pre-wrap">
                            {msg.content}
                          </div>
                        )}

                        {/* Attachments */}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1.5">
                            {msg.attachments.map((file) => (
                              <a
                                key={file.id}
                                href={file.fileUrl || "#"}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-2 p-2 rounded-lg border border-[#E5E5E5] bg-zinc-50 hover:bg-zinc-100 transition-colors max-w-xs"
                              >
                                <span className="material-symbols-outlined text-[18px] text-[#007A5A]">attach_file</span>
                                <span className="text-xs text-[#1D1C1D] font-medium truncate">{file.fileName}</span>
                              </a>
                            ))}
                          </div>
                        )}

                        {/* Reaction Chips */}
                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
                            {Object.entries(reactionGroups).map(([emoji, reacts]) => {
                              const hasReacted = reacts.some((r) => r.userId === user?.id);
                              return (
                                <button
                                  key={emoji}
                                  onClick={() => toggleReactionMutation.mutate({ messageId: msg.id, emoji, hasReacted })}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs transition-colors ${
                                    hasReacted
                                      ? "bg-[#007A5A]/15 text-[#007A5A] ring-1 ring-[#007A5A]"
                                      : "bg-zinc-100 hover:bg-zinc-200 text-[#1D1C1D]"
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  <span className="font-semibold text-[11px]">{reacts.length}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Thread Replies Button */}
                        {(msg._count?.replies > 0 || (activeThreadMessage && activeThreadMessage.id === msg.id)) && (
                          <div className="pt-1.5">
                            <button
                              onClick={() => {
                                setActiveThreadMessage(msg);
                                setRightPanelType("THREAD");
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1164A3] hover:underline"
                            >
                              <span className="material-symbols-outlined text-[15px]">chat</span>
                              <span>{msg._count?.replies || threadReplies.length} replies</span>
                              <span className="text-[11px] text-[#616061]">· View thread</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}

            {/* AI Formulation Indicator */}
            {aiTyping && (
              <div className="px-3 py-1 flex items-center gap-2 text-xs text-[#616061]">
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#007A5A] animate-pulse" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#007A5A] animate-pulse [animation-delay:200ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#007A5A] animate-pulse [animation-delay:400ms]" />
                </span>
                <span><strong className="text-[#1D1C1D]">CollabAI</strong> is typing...</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Floating Smart Task Extraction Banner */}
          {detectedTask && (
            <div className="mx-4 mb-2 p-3 bg-emerald-50 border border-emerald-200 rounded-[8px] flex items-center justify-between shadow-xs animate-in slide-in-from-bottom-2 duration-150">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[#007A5A] text-[20px]">bolt</span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-zinc-900 truncate">
                    Task detected: <span className="text-[#007A5A]">"{detectedTask.title}"</span>
                  </p>
                  <p className="text-[11px] text-zinc-600 truncate">
                    Priority: {detectedTask.priority || "MEDIUM"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    createTaskFromMsgMutation.mutate({
                      title: detectedTask.title,
                      priority: detectedTask.priority || "MEDIUM",
                      status: "TODO"
                    });
                    setDetectedTask(null);
                  }}
                  className="h-7 px-3 bg-[#007A5A] text-white text-xs font-semibold rounded-[6px] hover:bg-[#006248] transition-colors"
                >
                  Create Task
                </button>
                <button
                  type="button"
                  onClick={() => setDetectedTask(null)}
                  className="p-1 text-zinc-400 hover:text-zinc-700"
                >
                  <span className="material-symbols-outlined text-[16px]">close</span>
                </button>
              </div>
            </div>
          )}

          {/* 3. ANCHORED SLACK COMPOSER */}
          <div className="p-4 bg-white border-t border-[#E5E5E5] shrink-0">
            <div className="rounded-[8px] border border-[#D1D5DB] focus-within:border-[#1264A3] focus-within:ring-1 focus-within:ring-[#1264A3] bg-white transition-all shadow-sm overflow-hidden">
              
              {/* Rich Formatting Strip */}
              <div className="flex items-center gap-0.5 px-3 py-1.5 bg-[#F8F8F8] border-b border-[#E5E5E5] text-[#616061]">
                <button
                  type="button"
                  onClick={() => setInputValue(p => p + "**bold**")}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-200 hover:text-[#1D1C1D] transition-colors"
                  title="Bold"
                >
                  <span className="material-symbols-outlined text-[18px]">format_bold</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputValue(p => p + "_italic_")}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-200 hover:text-[#1D1C1D] transition-colors"
                  title="Italic"
                >
                  <span className="material-symbols-outlined text-[18px]">format_italic</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputValue(p => p + "~strike~")}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-200 hover:text-[#1D1C1D] transition-colors"
                  title="Strikethrough"
                >
                  <span className="material-symbols-outlined text-[18px]">strikethrough_s</span>
                </button>
                <div className="h-3.5 w-px bg-zinc-300 mx-1" />
                <button
                  type="button"
                  onClick={() => setInputValue(p => p + "[link](url)")}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-200 hover:text-[#1D1C1D] transition-colors"
                  title="Link"
                >
                  <span className="material-symbols-outlined text-[18px]">link</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputValue(p => p + "\n- ")}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-200 hover:text-[#1D1C1D] transition-colors"
                  title="List"
                >
                  <span className="material-symbols-outlined text-[18px]">format_list_bulleted</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputValue(p => p + "\n```\ncode\n```\n")}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-200 hover:text-[#1D1C1D] transition-colors"
                  title="Code snippet"
                >
                  <span className="material-symbols-outlined text-[18px]">code</span>
                </button>
              </div>

              {/* Textarea Input */}
              <textarea
                ref={textareaRef}
                rows={2}
                className="w-full bg-white text-[#1D1C1D] placeholder:text-zinc-400 text-[14px] leading-relaxed resize-none border-0 focus:outline-none p-3"
                placeholder={isDM ? `Message ${dmDisplayName}...` : `Message #${activeChannel?.name || "development"}...`}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend(e);
                  }
                }}
              />

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                className="hidden"
              />

              {/* Bottom Action Utility Strip */}
              <div className="flex items-center justify-between px-3 py-1.5 bg-white border-t border-zinc-100">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-100 text-[#616061] hover:text-[#1D1C1D] transition-colors"
                    title="Attach file"
                  >
                    <span className="material-symbols-outlined text-[18px]">add_circle</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (inputValue.includes("@ai")) {
                        setInputValue(prev => prev.replace("@ai ", ""));
                      } else {
                        setInputValue(prev => `@ai ${prev}`);
                      }
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-purple-50 text-purple-700 hover:bg-purple-100 text-xs font-semibold transition-colors"
                    title="Ask CollabAI"
                  >
                    <span className="material-symbols-outlined text-[14px] text-purple-600">auto_awesome</span>
                    <span>CollabAI</span>
                  </button>
                </div>

                {/* Send Button */}
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={!inputValue.trim()}
                  className={`w-8 h-8 rounded-[6px] flex items-center justify-center transition-all cursor-pointer ${
                    inputValue.trim()
                      ? "bg-[#007A5A] text-white shadow-xs hover:bg-[#006248]"
                      : "bg-zinc-100 text-zinc-300 cursor-not-allowed"
                  }`}
                  title="Send message (Enter)"
                >
                  <span className="material-symbols-outlined text-[18px]">send</span>
                </button>
              </div>

            </div>
          </div>

        </div>

        {/* 4. CONTEXTUAL RIGHT PANEL */}
        {rightPanelType === "THREAD" && activeThreadMessage && (
          <aside className="w-80 md:w-96 flex flex-col shrink-0 bg-white border-l border-[#E5E5E5] z-20">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#E5E5E5] shrink-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-[#1D1C1D]">Thread</span>
                <span className="text-xs text-[#616061]">#{activeChannel?.name || "channel"}</span>
              </div>
              <button
                onClick={() => {
                  setRightPanelType(null);
                  setActiveThreadMessage(null);
                }}
                className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <div className="p-3 rounded-[8px] bg-[#F8F8F8] border border-[#E5E5E5] space-y-1">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded bg-[#611f69] text-white text-xs font-bold flex items-center justify-center">
                    {(activeThreadMessage.sender?.username || "U")[0].toUpperCase()}
                  </div>
                  <span className="font-bold text-xs text-[#1D1C1D]">{activeThreadMessage.sender?.username}</span>
                  <span className="text-[11px] text-[#616061] ml-auto">{formatTime(activeThreadMessage.createdAt)}</span>
                </div>
                <p className="text-xs text-[#1D1C1D] leading-relaxed whitespace-pre-wrap">{activeThreadMessage.content}</p>
              </div>

              <div className="flex items-center gap-2 py-1">
                <span className="text-xs text-[#616061] font-semibold">{threadReplies.length} replies</span>
                <div className="flex-1 bg-zinc-200 h-px" />
              </div>

              {threadReplies.map((reply) => (
                <div key={reply.id} className="flex items-start gap-2.5 py-1">
                  <div className="w-7 h-7 rounded-[6px] bg-[#611f69] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {(reply.sender?.username || "U")[0].toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="font-bold text-xs text-[#1D1C1D]">{reply.sender?.username}</span>
                      <span className="text-[10px] text-[#616061]">{formatTime(reply.createdAt)}</span>
                    </div>
                    <p className="text-xs text-[#1D1C1D] leading-relaxed whitespace-pre-wrap">{reply.content}</p>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendThreadReply} className="p-3 border-t border-[#E5E5E5] bg-white">
              <div className="rounded-[8px] border border-[#D1D5DB] focus-within:border-[#1264A3] p-2 flex flex-col gap-2">
                <textarea
                  rows={2}
                  className="w-full resize-none border-0 text-xs text-[#1D1C1D] placeholder:text-zinc-400 outline-none"
                  placeholder="Reply to thread..."
                  value={threadInputValue}
                  onChange={(e) => setThreadInputValue(e.target.value)}
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!threadInputValue.trim()}
                    className="px-3 py-1 bg-[#007A5A] text-white text-xs font-semibold rounded hover:bg-[#006248] disabled:opacity-40"
                  >
                    Reply
                  </button>
                </div>
              </div>
            </form>
          </aside>
        )}

        {rightPanelType === "DETAILS" && (
          <aside className="w-80 md:w-96 flex flex-col shrink-0 bg-white border-l border-[#E5E5E5] z-20">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#E5E5E5] shrink-0">
              <span className="font-bold text-sm text-[#1D1C1D]">Details</span>
              <button
                onClick={() => setRightPanelType(null)}
                className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {isDM && dmTargetMember ? (
                <div className="space-y-4">
                  <div className="text-center py-2">
                    {dmTargetMember.user?.avatarUrl ? (
                      <img
                        src={dmTargetMember.user.avatarUrl}
                        alt="Avatar"
                        className="w-16 h-16 rounded-full mx-auto object-cover ring-2 ring-zinc-200 mb-2"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-[#611f69] text-white text-xl font-bold flex items-center justify-center mx-auto mb-2">
                        {(dmTargetMember.user?.firstName || dmTargetMember.user?.username || "U")[0].toUpperCase()}
                      </div>
                    )}
                    <h3 className="font-bold text-base text-[#1D1C1D]">
                      {dmTargetMember.user?.firstName ? `${dmTargetMember.user.firstName} ${dmTargetMember.user.lastName || ""}` : dmTargetMember.user?.username}
                    </h3>
                    <p className="text-xs text-[#616061]">@{dmTargetMember.user?.username}</p>
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 text-[#007A5A] text-xs font-semibold mt-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#007A5A]" />
                      <span>Active</span>
                    </div>
                  </div>

                  <div className="border-t border-[#E5E5E5] pt-3 space-y-2">
                    <span className="text-xs font-bold text-[#1D1C1D]">Contact Information</span>
                    <div className="text-xs text-[#616061]">
                      <span className="block font-medium text-[#1D1C1D]">Email</span>
                      <span>{dmTargetMember.user?.email || "team@acollab.dev"}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <h3 className="font-bold text-sm text-[#1D1C1D]">#{activeChannel?.name}</h3>
                    <p className="text-xs text-[#616061] mt-1 leading-relaxed">
                      {activeChannel?.description || "No topic set for this channel."}
                    </p>
                  </div>

                  <div className="border-t border-[#E5E5E5] pt-3">
                    <span className="text-xs font-bold text-[#1D1C1D] mb-2 block">
                      Members ({members.length})
                    </span>
                    <div className="space-y-1.5">
                      {members.map(m => (
                        <div key={m.id} className="flex items-center gap-2 py-1">
                          <div className="w-6 h-6 rounded bg-[#611f69] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                            {(m.user?.username || "U")[0].toUpperCase()}
                          </div>
                          <span className="text-xs text-[#1D1C1D] font-medium truncate">
                            {m.user?.firstName ? `${m.user.firstName} ${m.user.lastName || ""}` : m.user?.username}
                          </span>
                          <span className="text-[10px] text-[#616061] ml-auto uppercase">{m.role}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}

      </div>

      {/* 5. CREATE TASK FROM MESSAGE MODAL */}
      {taskModalMessage && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#007A5A] text-[20px]">bolt</span>
                <h3 className="text-sm font-bold text-zinc-900">Create Task from Message</h3>
              </div>
              <button
                onClick={() => setTaskModalMessage(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createTaskFromMsgMutation.mutate({
                  title: taskTitle.trim(),
                  description: taskDesc.trim(),
                  priority: taskPriority,
                  assignedTo: taskAssigneeId || null,
                  dueDate: taskDueDate ? new Date(taskDueDate).toISOString() : null,
                  status: "TODO"
                });
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Task Title</label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Description / Source Context</label>
                <textarea
                  rows={3}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  className="w-full p-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Priority</label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent ⚡</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Assignee</label>
                  <select
                    value={taskAssigneeId}
                    onChange={(e) => setTaskAssigneeId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.user?.id}>
                        {m.user?.firstName ? `${m.user.firstName} ${m.user.lastName || ""}` : m.user?.username}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Due Date (Optional)</label>
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-[#007A5A]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTaskModalMessage(null)}
                  className="flex-1 h-9 rounded-lg border border-zinc-300 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createTaskFromMsgMutation.isPending}
                  className="flex-1 h-9 rounded-lg bg-[#007A5A] text-white text-xs font-semibold hover:bg-[#006248] transition-colors"
                >
                  {createTaskFromMsgMutation.isPending ? "Creating..." : "Confirm & Create Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
