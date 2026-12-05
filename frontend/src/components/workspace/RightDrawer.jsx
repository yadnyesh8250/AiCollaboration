import React, { useState, useEffect, useRef } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUIStore } from "../../stores/uiStore";
import { useAuthStore } from "../../stores/authStore";
import { api } from "../../services/api/client";

/* ==============================================================
   A-Collab Contextual Right Drawer
   Supports: CollabAI Copilot ("AI_COPILOT") & Activity ("NOTIFICATIONS")
   ============================================================== */
export default function RightDrawer() {
  const { workspaceId } = useParams();
  const { user } = useAuthStore();
  const { activeRightPanel, setRightPanel, copilotPrompt, clearCopilotPrompt } = useUIStore();
  const queryClient = useQueryClient();

  // AI Copilot state
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const messagesEndRef = useRef(null);

  // Notifications query
  const { data: notifications = [], refetch: refetchNotifications } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get("/notifications").then((res) => res.data.notifications || []),
    enabled: activeRightPanel === "NOTIFICATIONS",
  });

  const markNotificationReadMutation = useMutation({
    mutationFn: (id) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => api.patch("/notifications/read-all"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Fetch or initialize conversation for AI
  useEffect(() => {
    if (!workspaceId || activeRightPanel !== "AI_COPILOT") return;

    const initConversation = async () => {
      try {
        setIsThinking(true);
        const res = await api.get(`/workspaces/${workspaceId}/ai/conversations`);
        const conversations = res.data.conversations || [];

        if (conversations.length > 0) {
          setActiveConversationId(conversations[0].id);
          setMessages([
            { id: "greet", sender: "AI", text: `Hello! I am CollabAI. Ask me anything about tasks, documents, or team workflows!\n\nHere are some things I can do:\n• [What is blocking sprint?]\n• [Plan sprint]\n• [Workspace health]` }
          ]);
        } else {
          const createRes = await api.post(`/workspaces/${workspaceId}/ai/conversations`, {
            title: "CollabAI Helper"
          });
          setActiveConversationId(createRes.data.conversation.id);
          setMessages([
            { id: "greet", sender: "AI", text: "Hello! I am CollabAI. Ask me anything about tasks, documents, or team workflows!\n\nHere are some things I can do:\n• [What is blocking sprint?]\n• [Plan sprint]\n• [Workspace health]" }
          ]);
        }
      } catch (err) {
        console.error("Failed to initialize AI conversation:", err);
        setMessages([
          { id: "err", sender: "AI", text: "Failed to connect to the AI service. Please make sure the backend server is running." }
        ]);
      } finally {
        setIsThinking(false);
      }
    };

    initConversation();
  }, [workspaceId, activeRightPanel]);

  // Handle external copilot prompts
  useEffect(() => {
    if (copilotPrompt && activeRightPanel === "AI_COPILOT") {
      handleDirectPrompt(copilotPrompt);
      clearCopilotPrompt();
    }
  }, [copilotPrompt, activeRightPanel]);

  useEffect(() => {
    if (activeRightPanel === "AI_COPILOT") {
      scrollToBottom();
    }
  }, [messages, isThinking, activeRightPanel]);

  const handleDirectPrompt = async (promptText) => {
    if (!promptText.trim()) return;

    const userMsgId = Date.now();
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, sender: user?.username || "You", text: promptText.trim() }
    ]);
    setIsThinking(true);

    try {
      const res = await api.post(`/workspaces/${workspaceId}/ai/query`, {
        query: promptText.trim(),
        conversationId: activeConversationId
      });

      if (res.data.success) {
        setMessages((prev) => [
          ...prev,
          { id: Date.now() + 1, sender: "AI", text: res.data.response }
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: Date.now() + 1, sender: "AI", text: res.data.message || "Failed to generate AI response." }
        ]);
      }
    } catch (err) {
      console.error("AI query error:", err);
      setMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, sender: "AI", text: "Error contacting CollabAI service." }
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    if (!inputValue.trim() || isThinking) return;
    const text = inputValue;
    setInputValue("");
    handleDirectPrompt(text);
  };

  const handleQuickAction = (actionText) => {
    handleDirectPrompt(actionText);
  };

  if (!activeRightPanel) return null;

  // 1. NOTIFICATIONS DRAWER
  if (activeRightPanel === "NOTIFICATIONS") {
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return (
      <aside className="w-80 md:w-96 flex flex-col shrink-0 bg-white border-l border-[#E5E5E5] z-30 animate-in slide-in-from-right duration-150">
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#E5E5E5] shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-[#1D1C1D]">Activity & Inbox</span>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#BA1A1A] text-white text-[11px] font-bold">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={() => markAllReadMutation.mutate()}
                className="text-xs font-semibold text-[#007A5A] hover:underline"
              >
                Mark all read
              </button>
            )}
            <button
              onClick={() => setRightPanel(null)}
              className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {notifications.length === 0 ? (
            <div className="py-16 text-center text-zinc-400 text-xs">
              <span className="material-symbols-outlined text-3xl mb-1 text-zinc-300">notifications_paused</span>
              <p>All caught up! No recent notifications.</p>
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.isRead) markNotificationReadMutation.mutate(n.id);
                }}
                className={`p-3 rounded-lg border transition-colors cursor-pointer ${
                  n.isRead
                    ? "bg-white border-[#E5E5E5] text-zinc-600 hover:bg-zinc-50"
                    : "bg-emerald-50/50 border-emerald-200 text-zinc-900 shadow-xs"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="material-symbols-outlined text-[16px] text-[#007A5A]">
                      {n.type === "TASK" ? "check_circle" : n.type === "MENTION" ? "alternate_email" : "notifications"}
                    </span>
                    <h4 className="text-xs font-bold text-[#1D1C1D] truncate">{n.title || "Notification"}</h4>
                  </div>
                  {!n.isRead && (
                    <span className="w-2 h-2 rounded-full bg-[#007A5A] shrink-0 mt-1" />
                  )}
                </div>
                <p className="text-xs text-zinc-600 mt-1 line-clamp-2 leading-relaxed">{n.content}</p>
                <span className="text-[10px] text-zinc-400 mt-2 block">
                  {new Date(n.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })} at {new Date(n.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                </span>
              </div>
            ))
          )}
        </div>
      </aside>
    );
  }

  // 2. COLLABAI COPILOT DRAWER
  return (
    <aside className="w-80 md:w-96 flex flex-col shrink-0 bg-white border-l border-[#E5E5E5] z-30 animate-in slide-in-from-right duration-150">
      {/* Header */}
      <div className="h-14 px-4 border-b border-[#E5E5E5] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-[6px] bg-[#3F0E40] text-white flex items-center justify-center">
            <span className="material-symbols-outlined text-[16px] text-[#36C5F0]">auto_awesome</span>
          </div>
          <div>
            <p className="text-xs font-bold text-[#1D1C1D]">CollabAI Copilot</p>
            <p className="text-[10px] text-[#616061]">Contextual Workspace Assistant</p>
          </div>
        </div>
        <button
          onClick={() => setRightPanel(null)}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700"
        >
          <span className="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8F8F8]">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col gap-1 ${msg.sender === "AI" ? "items-start" : "items-end"}`}
          >
            <span className="text-[10px] text-zinc-400 font-semibold px-1">
              {msg.sender === "AI" ? "CollabAI" : msg.sender}
            </span>
            <div
              className={`text-xs max-w-[90%] rounded-xl px-3.5 py-2.5 leading-relaxed ${
                msg.sender === "AI"
                  ? "bg-white border border-[#E5E5E5] text-[#1D1C1D] shadow-xs"
                  : "bg-[#007A5A] text-white font-medium"
              }`}
            >
              <p className="whitespace-pre-wrap">{msg.text}</p>
            </div>
          </div>
        ))}

        {isThinking && (
          <div className="flex items-center gap-1.5 p-3 rounded-xl bg-white border border-[#E5E5E5] w-fit shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#007A5A] animate-pulse" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#007A5A] animate-pulse [animation-delay:200ms]" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#007A5A] animate-pulse [animation-delay:400ms]" />
            <span className="text-[11px] text-zinc-500 font-medium ml-1">Formulating response...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggestion Quick Chips */}
      <div className="px-3 py-2 bg-white border-t border-[#E5E5E5] flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {[
          "What is blocking sprint?",
          "Plan sprint",
          "Workspace health",
        ].map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => handleQuickAction(chip)}
            className="px-2.5 py-1 rounded-full border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-[#1D1C1D] text-[11px] font-semibold shrink-0 transition-colors"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <form onSubmit={handleSend} className="p-3 border-t border-[#E5E5E5] bg-white shrink-0">
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Ask CollabAI about tasks, docs..."
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            disabled={isThinking}
            className="flex-1 h-9 px-3 rounded-lg border border-zinc-300 text-xs text-[#1D1C1D] outline-none focus:border-[#007A5A]"
          />
          <button
            type="submit"
            disabled={isThinking || !inputValue.trim()}
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#007A5A] text-white hover:bg-[#006248] disabled:opacity-40 transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]">send</span>
          </button>
        </div>
      </form>
    </aside>
  );
}
