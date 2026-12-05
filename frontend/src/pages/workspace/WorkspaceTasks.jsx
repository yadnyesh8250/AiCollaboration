import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { api } from "../../services/api/client";
import { useUIStore } from "../../stores/uiStore";

/* ══════════════════════════════════════════════════════
   A-Collab Task Board & Kanban System
   Stitch Workspace OS Design System
   ══════════════════════════════════════════════════════ */
const COLUMNS = [
  { id: "TODO",        label: "TODO",        dot: "bg-secondary", accent: "bg-surface-container", border: "border-secondary" },
  { id: "IN_PROGRESS", label: "IN PROGRESS", dot: "bg-primary animate-pulse", accent: "bg-primary-container", border: "border-primary" },
  { id: "IN_REVIEW",   label: "IN REVIEW",   dot: "bg-tertiary-fixed-dim", accent: "bg-tertiary-container", border: "border-tertiary" },
  { id: "DONE",        label: "DONE",        dot: "bg-emerald-500", accent: "bg-emerald-500/10", border: "border-emerald-500" },
];

export default function WorkspaceTasks() {
  const { workspaceId } = useParams();
  const queryClient = useQueryClient();
  const { openCopilot } = useUIStore();

  const [activeFilter, setActiveFilter] = useState("all"); // 'all', 'mine', 'done'
  const [viewMode, setViewMode] = useState("board"); // 'board' or 'list'
  const [selectedTask, setSelectedTask] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Form states for creating / editing
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [statusVal, setStatusVal] = useState("TODO");
  const [priority, setPriority] = useState("MEDIUM");
  const [assignedTo, setAssignedTo] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [estimatedHours, setEstimatedHours] = useState("");
  const [commentText, setCommentText] = useState("");

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["workspaceTasks", workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/tasks`).then((r) => r.data.tasks),
    enabled: !!workspaceId,
  });

  const { data: members = [] } = useQuery({
    queryKey: ["workspaceMembers", workspaceId],
    queryFn: () => api.get(`/workspaces/${workspaceId}/members`).then((r) => r.data.members),
    enabled: !!workspaceId,
  });

  const { data: comments = [], refetch: refetchComments } = useQuery({
    queryKey: ["taskComments", selectedTask?.id],
    queryFn: () => api.get(`/tasks/${selectedTask?.id}/comments`).then((r) => r.data.comments),
    enabled: !!selectedTask?.id,
  });

  const createCommentMutation = useMutation({
    mutationFn: (content) => api.post(`/tasks/${selectedTask?.id}/comments`, { content }),
    onSuccess: () => {
      refetchComments();
      setCommentText("");
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: (taskId) => api.delete(`/tasks/${taskId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", workspaceId] });
      setSelectedTask(null);
      setIsModalOpen(false);
    },
  });

  const createTaskMutation = useMutation({
    mutationFn: (data) => api.post(`/workspaces/${workspaceId}/tasks`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", workspaceId] });
      closeModal();
    },
  });

  const updateTaskMutation = useMutation({
    mutationFn: ({ taskId, data }) => api.patch(`/tasks/${taskId}`, data),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", workspaceId] });
      if (selectedTask && res.data?.task) {
        setSelectedTask(res.data.task);
      }
    },
  });

  const toggleTaskStatus = (task, e) => {
    if (e) e.stopPropagation();
    const nextStatus = task.status === "DONE" ? "TODO" : "DONE";
    updateTaskMutation.mutate({
      taskId: task.id,
      data: { status: nextStatus }
    });
  };

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setStatusVal("TODO");
    setPriority("MEDIUM");
    setAssignedTo("");
    setDueDate("");
    setEstimatedHours("");
  };

  const closeModal = () => {
    setIsModalOpen(false);
    resetForm();
  };

  const openCreateModal = (defaultStatus = "TODO") => {
    resetForm();
    setStatusVal(defaultStatus);
    setIsModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      status: statusVal,
      priority,
      assignedTo: assignedTo || null,
      dueDate: dueDate ? new Date(dueDate).toISOString() : null,
      estimatedHours: estimatedHours ? parseFloat(estimatedHours) : null,
    };
    if (selectedTask) {
      updateTaskMutation.mutate({ taskId: selectedTask.id, data: payload });
      closeModal();
    } else {
      createTaskMutation.mutate(payload);
    }
  };

  const handleDrop = (e, status) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData("text/plain");
    if (!taskId) return;
    updateTaskMutation.mutate({ taskId, data: { status } });
  };

  // Filter tasks based on active filter tab
  const filteredTasks = tasks.filter((t) => {
    if (activeFilter === "mine") return t.assignedTo != null;
    if (activeFilter === "done") return t.status === "DONE";
    return true;
  });

  const getTasksByStatus = (status) => filteredTasks.filter((t) => t.status === status);

  const doneCount = tasks.filter((t) => t.status === "DONE").length;
  const velocity = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div className="flex flex-col h-full bg-surface-ws overflow-hidden select-none">
      
      {/* ══ Top Context & Action Strip ══ */}
      <div className="flex-none px-space-lg py-space-md border-b border-surface-container bg-surface-container-lowest shadow-xs flex flex-col gap-space-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-md">
            <div className="flex items-center gap-space-xs">
              <span className="font-headline-lg text-headline-lg text-on-surface font-semibold tracking-tight">
                My Tasks
              </span>
              <span className="font-label-sm text-label-sm px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-medium">
                Sprint Active
              </span>
            </div>

            <div className="h-4 w-px bg-outline-variant/30 hidden sm:block" />

            {/* Filter Pill Tabs */}
            <div className="hidden sm:flex items-center bg-surface-container-low p-0.5 rounded-lg shadow-xs">
              <button
                onClick={() => setActiveFilter("all")}
                className={`px-2.5 py-1 font-body-sm text-body-sm transition-all rounded-md ${
                  activeFilter === "all" ? "bg-surface-container-lowest text-primary font-semibold shadow-xs" : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                All Tasks ({tasks.length})
              </button>
              <button
                onClick={() => setActiveFilter("mine")}
                className={`px-2.5 py-1 font-body-sm text-body-sm transition-all rounded-md ${
                  activeFilter === "mine" ? "bg-surface-container-lowest text-primary font-semibold shadow-xs" : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                Assigned Tasks
              </button>
              <button
                onClick={() => setActiveFilter("done")}
                className={`px-2.5 py-1 font-body-sm text-body-sm transition-all rounded-md flex items-center gap-1 ${
                  activeFilter === "done" ? "bg-surface-container-lowest text-emerald-600 font-semibold shadow-xs" : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span className="material-symbols-outlined text-xs">check_circle</span>
                <span>Done ({doneCount})</span>
              </button>
            </div>
          </div>

          {/* Action Buttons & Board switcher */}
          <div className="flex items-center gap-space-sm self-start lg:self-auto">
            {/* Mode switch */}
            <div className="flex items-center bg-surface-container-low p-0.5 rounded-lg shadow-xs mr-1">
              <button
                onClick={() => setViewMode("list")}
                className={`flex items-center gap-1 px-2.5 py-1 font-body-sm text-body-sm rounded-md transition-colors ${
                  viewMode === "list" ? "bg-surface-container-lowest text-primary font-semibold shadow-xs" : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span className="material-symbols-outlined text-base">format_list_bulleted</span>
                <span className="hidden md:inline">List</span>
              </button>
              <button
                onClick={() => setViewMode("board")}
                className={`flex items-center gap-1 px-2.5 py-1 font-body-sm text-body-sm rounded-md transition-colors ${
                  viewMode === "board" ? "bg-surface-container-lowest text-primary font-semibold shadow-xs" : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span className="material-symbols-outlined text-base">view_kanban</span>
                <span className="hidden md:inline">Board</span>
              </button>
            </div>

            {/* AI Prioritize trigger */}
            <button
              onClick={() => openCopilot("Prioritize the current workspace tasks based on urgency and dependencies.")}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-high text-primary hover:bg-surface-container-highest transition-colors shadow-xs font-body-sm text-body-sm font-medium"
            >
              <span className="material-symbols-outlined text-base text-secondary">auto_awesome</span>
              <span>Auto-prioritize</span>
            </button>

            {/* New Task Button */}
            <button
              onClick={() => openCreateModal("TODO")}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container transition-all shadow-xs active:scale-95 font-body-sm text-body-sm font-medium"
            >
              <span className="material-symbols-outlined text-base">add</span>
              <span>New Task</span>
              <span className="font-label-sm text-label-sm px-1 py-0.2 rounded bg-black/20 text-on-primary font-mono ml-0.5">C</span>
            </button>
          </div>
        </div>

        {/* Telemetry Velocity Bar */}
        <div className="flex items-center justify-between text-on-surface-variant font-label-sm text-label-sm pt-1">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-sm text-emerald-500">trending_up</span>
            <span>Sprint Velocity: <strong className="text-on-surface">{velocity}%</strong></span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-outline font-mono">{doneCount} of {tasks.length} tasks completed</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
              <span className="material-symbols-outlined text-xs">database</span>
              Trigger timestamp active
            </span>
          </div>
        </div>
      </div>

      {/* ══ Main Workspace Area: Kanban Board or List + Detail Drawer ══ */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        
        {isLoading ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-primary text-3xl animate-spin">progress_activity</span>
              <span className="font-label-sm text-label-sm text-outline">Loading tasks...</span>
            </div>
          </div>
        ) : viewMode === "list" ? (
          /* ══ List / Table View ══ */
          <div className="flex-1 overflow-auto p-space-lg bg-surface">
            <div className="bg-surface-container-lowest rounded-xl border border-surface-container shadow-xs overflow-hidden">
              <table className="w-full text-left border-collapse text-body-sm">
                <thead>
                  <tr className="border-b border-surface-container bg-surface-container-low/70 text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                    <th className="py-3 px-4 w-12 text-center">Done</th>
                    <th className="py-3 px-4">Task</th>
                    <th className="py-3 px-4 w-32">Status</th>
                    <th className="py-3 px-4 w-28">Priority</th>
                    <th className="py-3 px-4 w-36">Assignee</th>
                    <th className="py-3 px-4 w-32">Due Date</th>
                    <th className="py-3 px-4 w-52">Completed At (DB Trigger)</th>
                    <th className="py-3 px-4 w-20 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {filteredTasks.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-12 text-outline">
                        No tasks found in this view.
                      </td>
                    </tr>
                  ) : (
                    filteredTasks.map((task) => {
                      const isDone = task.status === "DONE";
                      const isSelected = selectedTask?.id === task.id;

                      return (
                        <tr
                          key={task.id}
                          onClick={() => setSelectedTask(task)}
                          className={`cursor-pointer transition-colors hover:bg-surface-container-low/50 ${
                            isSelected ? "bg-primary-container/10" : ""
                          }`}
                        >
                          {/* Checkbox to Mark Done */}
                          <td className="py-3 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={(e) => toggleTaskStatus(task, e)}
                              title={isDone ? "Mark as Incomplete" : "Mark as Done"}
                              className={`w-5 h-5 mx-auto rounded border flex items-center justify-center transition-all ${
                                isDone
                                  ? "bg-emerald-500 border-emerald-500 text-white shadow-xs"
                                  : "border-outline-variant hover:border-emerald-500 hover:bg-emerald-50 text-transparent"
                              }`}
                            >
                              <span className="material-symbols-outlined text-xs">check</span>
                            </button>
                          </td>

                          {/* Title & Description */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-label-sm text-outline">
                                TSK-{task.id?.slice(0, 4) || "100"}
                              </span>
                              <span className={`font-medium text-on-surface ${isDone ? "line-through text-outline" : ""}`}>
                                {task.title}
                              </span>
                            </div>
                            {task.description && (
                              <p className="text-outline text-xs line-clamp-1 mt-0.5">{task.description}</p>
                            )}
                          </td>

                          {/* Status */}
                          <td className="py-3 px-4">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                              isDone ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" :
                              task.status === "IN_PROGRESS" ? "bg-primary/10 text-primary" :
                              task.status === "IN_REVIEW" ? "bg-tertiary-container/40 text-tertiary" :
                              "bg-surface-container-high text-on-surface-variant"
                            }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${
                                isDone ? "bg-emerald-500" :
                                task.status === "IN_PROGRESS" ? "bg-primary" :
                                task.status === "IN_REVIEW" ? "bg-tertiary" : "bg-outline"
                              }`} />
                              {task.status}
                            </span>
                          </td>

                          {/* Priority */}
                          <td className="py-3 px-4">
                            <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                              task.priority === "URGENT" ? "bg-error-container/40 text-error-stitch font-bold" :
                              task.priority === "HIGH" ? "bg-error-container/20 text-error-stitch" :
                              "bg-surface-container-high text-on-surface-variant"
                            }`}>
                              {task.priority || "MEDIUM"}
                            </span>
                          </td>

                          {/* Assignee */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              <div className="w-5 h-5 rounded-full bg-primary-container text-on-primary text-[10px] flex items-center justify-center font-bold">
                                {(task.assignee?.username || "U").charAt(0).toUpperCase()}
                              </div>
                              <span className="truncate max-w-[100px] text-xs text-on-surface">
                                {task.assignee?.username || "Unassigned"}
                              </span>
                            </div>
                          </td>

                          {/* Due Date */}
                          <td className="py-3 px-4 font-mono text-xs text-outline">
                            {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : "—"}
                          </td>

                          {/* Stored Completion Timestamp */}
                          <td className="py-3 px-4">
                            {task.completedAt ? (
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-mono text-xs font-semibold">
                                <span className="material-symbols-outlined text-xs text-emerald-500">verified</span>
                                {new Date(task.completedAt).toLocaleString([], {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  second: "2-digit"
                                })}
                              </span>
                            ) : isDone ? (
                              <span className="text-emerald-600 text-xs italic">Completed (saved in DB)</span>
                            ) : (
                              <span className="text-outline text-xs">—</span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => setSelectedTask(task)}
                              className="p-1 text-on-surface-variant hover:text-primary rounded"
                              title="View details"
                            >
                              <span className="material-symbols-outlined text-sm">open_in_new</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* ══ Kanban Board View ══ */
          <div className="flex-1 overflow-x-auto p-space-lg flex gap-space-md min-h-0 bg-surface">
            {COLUMNS.map((col) => {
              const colTasks = getTasksByStatus(col.id);

              return (
                <div
                  key={col.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDrop(e, col.id)}
                  className="w-72 sm:w-80 flex-shrink-0 flex flex-col gap-space-sm bg-surface-container-low/70 p-2 rounded-xl border border-surface-container"
                >
                  {/* Column Header */}
                  <div className="flex items-center justify-between px-2 py-1.5 flex-none">
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${col.dot}`} />
                      <span className="font-label-md text-label-md font-semibold tracking-wider text-on-surface">
                        {col.label}
                      </span>
                      <span className="font-label-sm text-label-sm px-1.5 py-0.2 rounded-full bg-surface-container-highest text-on-surface-variant font-mono">
                        {colTasks.length}
                      </span>
                    </div>

                    <button
                      onClick={() => openCreateModal(col.id)}
                      className="p-1 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                      title="Add task"
                    >
                      <span className="material-symbols-outlined text-sm">add</span>
                    </button>
                  </div>

                  {/* Cards Feed */}
                  <div className="flex-1 overflow-y-auto flex flex-col gap-space-xs pr-1">
                    {colTasks.length === 0 ? (
                      <div className="p-space-lg text-center border border-dashed border-outline-variant/40 rounded-lg my-auto">
                        <p className="font-body-sm text-body-sm text-outline">Drop tasks here</p>
                      </div>
                    ) : (
                      colTasks.map((task) => {
                        const isSelected = selectedTask?.id === task.id;
                        const isDone = task.status === "DONE";
                        const isUrgent = task.priority === "URGENT";
                        const isHigh = task.priority === "HIGH";

                        return (
                          <div
                            key={task.id}
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData("text/plain", task.id)}
                            onClick={() => setSelectedTask(task)}
                            className={`group bg-surface-container-lowest p-3 rounded-lg shadow-xs hover:shadow-md transition-all cursor-pointer border ${
                              isSelected ? "ring-2 ring-primary border-transparent" : "border-outline-variant/20 hover:border-primary/40"
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <div className="flex items-center gap-2">
                                {/* Fast Checkbox to Mark Done */}
                                <button
                                  type="button"
                                  onClick={(e) => toggleTaskStatus(task, e)}
                                  title={isDone ? "Mark as Incomplete" : "Mark as Done"}
                                  className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all ${
                                    isDone
                                      ? "bg-emerald-500 border-emerald-500 text-white shadow-xs"
                                      : "border-outline-variant hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950 text-transparent"
                                  }`}
                                >
                                  <span className="material-symbols-outlined" style={{ fontSize: 13 }}>check</span>
                                </button>
                                <span className={`font-label-sm text-label-sm font-mono ${isDone ? "line-through text-outline" : "text-outline"}`}>
                                  TSK-{task.id?.slice(0, 4) || "100"}
                                </span>
                              </div>

                              <span className={`flex items-center gap-1 font-label-sm text-label-sm px-1.5 py-0.5 rounded font-medium ${
                                isUrgent ? "bg-error-container/40 text-error-stitch" :
                                isHigh ? "bg-error-container/20 text-error-stitch" :
                                "bg-surface-container-high text-on-surface-variant"
                              }`}>
                                {isUrgent && <span className="material-symbols-outlined text-xs">local_fire_department</span>}
                                {task.priority || "Medium"}
                              </span>
                            </div>

                            <h4 className={`font-body-sm text-body-sm font-medium leading-snug group-hover:text-primary transition-colors ${
                              isDone ? "line-through text-on-surface-variant" : "text-on-surface"
                            }`}>
                              {task.title}
                            </h4>

                            {task.description && (
                              <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-2 mt-1">
                                {task.description}
                              </p>
                            )}

                            {/* Prominent Completion Timestamp Badge (Auto-recorded by DB Trigger) */}
                            {task.completedAt ? (
                              <div className="mt-2 flex items-center justify-between px-2 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-label-sm text-[11px]">
                                <div className="flex items-center gap-1">
                                  <span className="material-symbols-outlined text-xs text-emerald-500">verified</span>
                                  <span className="font-medium">Completed:</span>
                                </div>
                                <span className="font-mono font-semibold">
                                  {new Date(task.completedAt).toLocaleString([], {
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit"
                                  })}
                                </span>
                              </div>
                            ) : isDone && (
                              <div className="mt-2 flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                                <span className="material-symbols-outlined text-xs">check_circle</span>
                                <span>Completed (Database Trigger Stored)</span>
                              </div>
                            )}

                            <div className="flex items-center justify-between mt-3 pt-2 border-t border-surface-container text-on-surface-variant font-label-sm text-label-sm">
                              <div className="flex items-center gap-1 text-outline">
                                <span className="material-symbols-outlined text-xs">folder_open</span>
                                <span className="truncate max-w-[90px]">{task.type || "Engineering"}</span>
                              </div>

                              <div className="flex items-center gap-2">
                                <span className="text-outline font-mono">
                                  {task.dueDate ? new Date(task.dueDate).toLocaleDateString([], { month: "short", day: "numeric" }) : "No date"}
                                </span>
                                <div className="w-5 h-5 rounded-full bg-primary-container text-on-primary font-label-sm flex items-center justify-center font-bold text-[10px]">
                                  {(task.assignee?.username || "Y").charAt(0).toUpperCase()}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ══ Right Detail / Context Inspector Panel (Linear Style Flyout) ══ */}
        {selectedTask && (
          <aside className="w-96 flex-shrink-0 bg-surface-container-lowest border-l border-surface-container shadow-lg flex flex-col p-space-md gap-space-md z-20 overflow-y-auto">
            {/* Header & Fast Close */}
            <div className="flex items-center justify-between pb-2 border-b border-surface-container">
              <div className="flex items-center gap-2">
                <span className="font-label-md text-label-md font-mono text-primary font-bold">
                  TSK-{selectedTask.id?.slice(0, 4) || "101"}
                </span>
                <span className="font-label-sm text-label-sm px-1.5 py-0.5 rounded bg-primary-container/10 text-primary font-medium">
                  {selectedTask.type || "Task"}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => deleteTaskMutation.mutate(selectedTask.id)}
                  className="p-1 rounded text-outline hover:text-error-stitch hover:bg-error-container/20 transition-colors"
                  title="Delete task"
                >
                  <span className="material-symbols-outlined text-base">delete</span>
                </button>
                <button
                  onClick={() => setSelectedTask(null)}
                  className="p-1 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors"
                >
                  <span className="material-symbols-outlined text-base">close</span>
                </button>
              </div>
            </div>

            {/* Quick Action: Mark as Done / Reopen Toggle */}
            <div className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low border border-surface-container">
              <span className="font-body-sm text-body-sm font-medium text-on-surface">
                Status: <strong className={selectedTask.status === "DONE" ? "text-emerald-600" : "text-primary"}>{selectedTask.status}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  const nextStatus = selectedTask.status === "DONE" ? "TODO" : "DONE";
                  updateTaskMutation.mutate({
                    taskId: selectedTask.id,
                    data: { status: nextStatus }
                  });
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shadow-xs ${
                  selectedTask.status === "DONE"
                    ? "bg-surface-container-highest text-on-surface hover:bg-surface-container-high"
                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                }`}
              >
                <span className="material-symbols-outlined text-sm">
                  {selectedTask.status === "DONE" ? "replay" : "check_circle"}
                </span>
                <span>{selectedTask.status === "DONE" ? "Reopen Task" : "Mark as Done"}</span>
              </button>
            </div>

            {/* Task Title & Description */}
            <div>
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-semibold leading-tight mb-2">
                {selectedTask.title}
              </h3>
              <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
                {selectedTask.description || "No description provided."}
              </p>
            </div>

            {/* Linear-Style Compact Property Grid */}
            <div className="flex flex-col gap-2.5 bg-surface-container-low/60 p-3 rounded-lg text-on-surface font-body-sm text-body-sm border border-surface-container">
              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant font-label-md text-label-md">Status</span>
                <select
                  value={selectedTask.status}
                  onChange={(e) => updateTaskMutation.mutate({ taskId: selectedTask.id, data: { status: e.target.value } })}
                  className="px-2 py-1 rounded bg-surface-container-lowest text-on-surface border border-outline-variant/30 text-label-sm font-medium"
                >
                  <option value="TODO">TODO</option>
                  <option value="IN_PROGRESS">IN PROGRESS</option>
                  <option value="IN_REVIEW">IN REVIEW</option>
                  <option value="DONE">DONE</option>
                </select>
              </div>

              {/* Stored Completed Timestamp Details */}
              {selectedTask.completedAt ? (
                <div className="p-2.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-200 flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="font-label-sm text-label-sm font-semibold flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                      <span className="material-symbols-outlined text-sm">verified</span>
                      Completed At
                    </span>
                    <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[10px] font-mono uppercase font-bold tracking-wider">
                      DB Trigger
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-on-surface">
                    {new Date(selectedTask.completedAt).toLocaleString([], {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit"
                    })}
                  </span>
                  <span className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80">
                    Enforced by MySQL trigger: <code>trg_task_completed_timestamp</code>
                  </span>
                </div>
              ) : selectedTask.status === "DONE" ? (
                <div className="p-2 rounded bg-emerald-500/10 text-emerald-700 text-xs font-medium flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">check_circle</span>
                  <span>Completed just now (Trigger executed)</span>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant font-label-md text-label-md">Completed At</span>
                  <span className="font-mono text-label-sm text-outline italic">Pending completion</span>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant font-label-md text-label-md">Priority</span>
                <select
                  value={selectedTask.priority}
                  onChange={(e) => updateTaskMutation.mutate({ taskId: selectedTask.id, data: { priority: e.target.value } })}
                  className="px-2 py-1 rounded bg-surface-container-lowest text-on-surface border border-outline-variant/30 text-label-sm font-medium"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant font-label-md text-label-md">Assignee</span>
                <select
                  value={selectedTask.assignedTo || ""}
                  onChange={(e) => updateTaskMutation.mutate({ taskId: selectedTask.id, data: { assignedTo: e.target.value || null } })}
                  className="px-2 py-1 rounded bg-surface-container-lowest text-on-surface border border-outline-variant/30 text-label-sm font-medium"
                >
                  <option value="">Unassigned</option>
                  {members.map((m) => (
                    <option key={m.user?.id} value={m.user?.id}>
                      {m.user?.firstName ? `${m.user.firstName} ${m.user.lastName || ""}` : m.user?.username}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant font-label-md text-label-md">Due Date</span>
                <span className="font-mono text-label-sm text-outline">
                  {selectedTask.dueDate ? new Date(selectedTask.dueDate).toLocaleDateString() : "None"}
                </span>
              </div>
            </div>

            {/* Comments Stream */}
            <div className="flex-1 flex flex-col gap-2 pt-2 border-t border-surface-container">
              <span className="font-label-sm text-label-sm uppercase font-semibold text-outline">
                Activity &amp; Comments ({comments.length})
              </span>

              <div className="flex-1 overflow-y-auto space-y-2 max-h-48">
                {comments.map((c) => (
                  <div key={c.id} className="p-2 rounded bg-surface-container-low text-body-sm">
                    <div className="flex items-center justify-between text-outline font-label-sm text-label-sm mb-1">
                      <span>{c.user?.username || "Teammate"}</span>
                      <span>{new Date(c.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
                    </div>
                    <p className="text-on-surface">{c.content}</p>
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!commentText.trim()) return;
                  createCommentMutation.mutate(commentText.trim());
                }}
                className="flex items-center gap-2 pt-2"
              >
                <input
                  type="text"
                  placeholder="Add a comment..."
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-body-sm text-on-surface"
                />
                <button
                  type="submit"
                  disabled={!commentText.trim()}
                  className="px-2.5 h-8 bg-primary text-on-primary rounded-lg text-label-sm font-medium hover:bg-primary-container disabled:opacity-40 transition-colors"
                >
                  Send
                </button>
              </form>
            </div>
          </aside>
        )}
      </div>

      {/* ══ Create Task Modal ══ */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white rounded-2xl border border-zinc-200 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">add_task</span>
                <h3 className="text-sm font-semibold text-zinc-900">Create Task</h3>
              </div>
              <button
                onClick={closeModal}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Title</label>
                <input
                  className="ac-input"
                  placeholder="Task title..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Description <span className="text-zinc-400 font-normal">(optional)</span>
                </label>
                <textarea
                  className="ac-textarea min-h-[80px]"
                  placeholder="Describe the task..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Status</label>
                  <select
                    className="ac-select"
                    value={statusVal}
                    onChange={(e) => setStatusVal(e.target.value)}
                  >
                    <option value="TODO">TODO</option>
                    <option value="IN_PROGRESS">IN PROGRESS</option>
                    <option value="IN_REVIEW">IN REVIEW</option>
                    <option value="DONE">DONE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Priority</label>
                  <select
                    className="ac-select"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Assignee</label>
                  <select
                    className="ac-select"
                    value={assignedTo}
                    onChange={(e) => setAssignedTo(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.user?.id} value={m.user?.id}>
                        {m.user?.firstName ? `${m.user.firstName} ${m.user.lastName || ""}` : m.user?.username}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    className="ac-input"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createTaskMutation.isPending}
                  className="btn-primary flex-1"
                >
                  {createTaskMutation.isPending ? "Creating..." : "Create Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
