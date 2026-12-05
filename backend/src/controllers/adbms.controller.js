import prisma from "../config/db.js";

// ─────────────────────────────────────────────────────────────────────────────
// 1. GET /api/adbms/overview
// Live database catalog of all ADBMS objects in MySQL
// ─────────────────────────────────────────────────────────────────────────────
export const getDatabaseCatalog = async (req, res) => {
  try {
    const views = await prisma.$queryRaw`
      SELECT TABLE_NAME, VIEW_DEFINITION, CHECK_OPTION, IS_UPDATABLE 
      FROM information_schema.VIEWS 
      WHERE TABLE_SCHEMA = DATABASE();
    `;

    const routines = await prisma.$queryRaw`
      SELECT ROUTINE_NAME, ROUTINE_TYPE, DATA_TYPE, DTD_IDENTIFIER, ROUTINE_BODY, CREATED, LAST_ALTERED
      FROM information_schema.ROUTINES 
      WHERE ROUTINE_SCHEMA = DATABASE();
    `;

    const triggers = await prisma.$queryRaw`
      SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_TIMING, ACTION_STATEMENT
      FROM information_schema.TRIGGERS 
      WHERE TRIGGER_SCHEMA = DATABASE();
    `;

    return res.status(200).json({
      success: true,
      message: "MySQL Advanced DBMS Catalog retrieved successfully",
      database: "collabai",
      engine: "MySQL 8.0 Enterprise",
      summary: {
        totalViews: views.length,
        totalRoutines: routines.length,
        totalTriggers: triggers.length,
      },
      catalog: {
        views: views.map(v => ({ name: v.TABLE_NAME, isUpdatable: v.IS_UPDATABLE })),
        routines: routines.map(r => ({ name: r.ROUTINE_NAME, type: r.ROUTINE_TYPE, returnType: r.DATA_TYPE || "N/A" })),
        triggers: triggers.map(t => ({ name: t.TRIGGER_NAME, timing: t.ACTION_TIMING, event: t.EVENT_MANIPULATION, onTable: t.EVENT_OBJECT_TABLE }))
      }
    });
  } catch (err) {
    console.error("[getDatabaseCatalog]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 2. POST /api/adbms/procedures/create-task-from-message
// Demonstrates sp_create_task_from_message
// ─────────────────────────────────────────────────────────────────────────────
export const demoCreateTaskFromMessage = async (req, res) => {
  try {
    const { workspaceId, messageId, title, description, priority = "MEDIUM", assignedTo } = req.body;

    if (!workspaceId || !messageId || !title) {
      return res.status(400).json({
        success: false,
        message: "workspaceId, messageId, and title are required parameters."
      });
    }

    const taskId = "task-" + Date.now();
    const actorId = req.user?.id || (await prisma.user.findFirst()).id;

    // Execute stored procedure with session variables
    const query = `CALL sp_create_task_from_message(?, ?, ?, ?, ?, ?, ?, ?, NULL, @status_code, @status_message);`;
    await prisma.$queryRawUnsafe(
      query,
      taskId,
      workspaceId,
      messageId,
      title,
      description || "Generated via ADBMS Stored Procedure Demonstration",
      priority,
      assignedTo || null,
      actorId
    );

    const [outParams] = await prisma.$queryRawUnsafe(`SELECT @status_code AS statusCode, @status_message AS statusMessage;`);
    const code = Number(outParams.statusCode);

    let createdTask = null;
    let auditLog = null;

    if (code === 201) {
      createdTask = await prisma.task.findUnique({
        where: { id: taskId },
        include: { sourceMessage: true, creator: { select: { username: true } } }
      });
      auditLog = await prisma.taskActivity.findFirst({
        where: { taskId },
        orderBy: { createdAt: "desc" }
      });
    }

    return res.status(code === 201 ? 201 : 400).json({
      success: code === 201,
      plsqlDemonstration: {
        procedureName: "sp_create_task_from_message",
        sqlExecuted: query,
        inParameters: {
          p_task_id: taskId,
          p_workspace_id: workspaceId,
          p_message_id: messageId,
          p_title: title,
          p_priority: priority,
          p_assigned_to: assignedTo,
          p_creator_id: actorId
        },
        outParameters: {
          statusCode: code,
          statusMessage: outParams.statusMessage
        },
        databaseState: {
          taskInserted: !!createdTask,
          sourceMessageLinked: createdTask?.sourceMessageId === messageId,
          auditRecordCreated: !!auditLog,
          taskDetails: createdTask,
          auditDetails: auditLog
        }
      }
    });
  } catch (err) {
    console.error("[demoCreateTaskFromMessage]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 3. POST /api/adbms/procedures/assign-task
// Demonstrates sp_assign_task
// ─────────────────────────────────────────────────────────────────────────────
export const demoAssignTask = async (req, res) => {
  try {
    const { taskId, assignedTo } = req.body;

    if (!taskId) {
      return res.status(400).json({ success: false, message: "taskId is required." });
    }

    const actorId = req.user?.id || (await prisma.user.findFirst()).id;

    await prisma.$queryRawUnsafe(
      `CALL sp_assign_task(?, ?, ?, @status_code, @status_message);`,
      taskId,
      assignedTo || null,
      actorId
    );

    const [outParams] = await prisma.$queryRawUnsafe(`SELECT @status_code AS statusCode, @status_message AS statusMessage;`);
    const code = Number(outParams.statusCode);

    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: { assignee: { select: { id: true, username: true, email: true } } }
    });

    const latestAudit = await prisma.taskActivity.findFirst({
      where: { taskId, action: "ASSIGNED" },
      orderBy: { createdAt: "desc" }
    });

    return res.status(code === 200 ? 200 : 400).json({
      success: code === 200,
      plsqlDemonstration: {
        procedureName: "sp_assign_task",
        outParameters: {
          statusCode: code,
          statusMessage: outParams.statusMessage
        },
        taskState: task,
        auditTrail: latestAudit
      }
    });
  } catch (err) {
    console.error("[demoAssignTask]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 4. POST /api/adbms/procedures/change-task-status
// Demonstrates sp_change_task_status and Triggers
// ─────────────────────────────────────────────────────────────────────────────
export const demoChangeTaskStatus = async (req, res) => {
  try {
    const { taskId, newStatus } = req.body;

    if (!taskId || !newStatus) {
      return res.status(400).json({ success: false, message: "taskId and newStatus are required." });
    }

    const actorId = req.user?.id || (await prisma.user.findFirst()).id;

    await prisma.$queryRawUnsafe(
      `CALL sp_change_task_status(?, ?, ?, @status_code, @status_message);`,
      taskId,
      newStatus,
      actorId
    );

    const [outParams] = await prisma.$queryRawUnsafe(`SELECT @status_code AS statusCode, @status_message AS statusMessage;`);
    const code = Number(outParams.statusCode);

    const task = await prisma.task.findUnique({ where: { id: taskId } });
    const auditLogs = await prisma.taskActivity.findMany({
      where: { taskId },
      orderBy: { createdAt: "desc" },
      take: 3
    });

    return res.status(code === 200 ? 200 : 400).json({
      success: code === 200,
      plsqlDemonstration: {
        procedureName: "sp_change_task_status",
        triggerExecuted: "trg_task_completed_timestamp (auto-managed completedAt)",
        outParameters: {
          statusCode: code,
          statusMessage: outParams.statusMessage
        },
        verifiedTriggerOutcome: {
          currentStatus: task?.status,
          completedAtTimestamp: task?.completedAt,
          isCompletedTimestampSet: newStatus === "DONE" ? task?.completedAt !== null : task?.completedAt === null
        },
        recentAuditTrail: auditLogs
      }
    });
  } catch (err) {
    console.error("[demoChangeTaskStatus]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 5. GET /api/adbms/functions/calculate
// Demonstrates fn_project_completion and fn_open_task_count
// ─────────────────────────────────────────────────────────────────────────────
export const demoFunctions = async (req, res) => {
  try {
    const { workspaceId } = req.query;

    let targetWorkspaceId = workspaceId;
    if (!targetWorkspaceId) {
      const firstWs = await prisma.workspace.findFirst();
      targetWorkspaceId = firstWs?.id;
    }

    const [results] = await prisma.$queryRawUnsafe(`
      SELECT 
        ? AS workspaceId,
        fn_open_task_count(?) AS openTasksCount,
        fn_project_completion(?) AS projectCompletionPercentage;
    `, targetWorkspaceId, targetWorkspaceId, targetWorkspaceId);

    return res.status(200).json({
      success: true,
      plsqlDemonstration: {
        functionsExecuted: ["fn_open_task_count", "fn_project_completion"],
        sqlQuery: "SELECT fn_open_task_count(?), fn_project_completion(?);",
        computedOutputs: {
          workspaceId: targetWorkspaceId,
          openTasksCount: Number(results.openTasksCount),
          completionRate: `${Number(results.projectCompletionPercentage)}%`
        },
        algorithm: "Deterministic aggregation with zero-division protection"
      }
    });
  } catch (err) {
    console.error("[demoFunctions]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 6. GET /api/adbms/views/task-summary
// Demonstrates vw_workspace_task_summary
// ─────────────────────────────────────────────────────────────────────────────
export const demoViewTaskSummary = async (req, res) => {
  try {
    const { workspaceId } = req.query;

    const rows = workspaceId
      ? await prisma.$queryRawUnsafe(`SELECT * FROM vw_workspace_task_summary WHERE workspaceId = ?;`, workspaceId)
      : await prisma.$queryRawUnsafe(`SELECT * FROM vw_workspace_task_summary LIMIT 10;`);

    // Convert bigints to numbers for JSON serialization
    const sanitized = rows.map(r => ({
      ...r,
      totalTasks: Number(r.totalTasks),
      todoCount: Number(r.todoCount),
      inProgressCount: Number(r.inProgressCount),
      inReviewCount: Number(r.inReviewCount),
      doneCount: Number(r.doneCount),
      blockedCount: Number(r.blockedCount),
      urgentCount: Number(r.urgentCount),
      highPriorityCount: Number(r.highPriorityCount),
      tasksFromMessagesCount: Number(r.tasksFromMessagesCount),
      completionPercentage: Number(r.completionPercentage)
    }));

    return res.status(200).json({
      success: true,
      viewName: "vw_workspace_task_summary",
      rowCount: sanitized.length,
      data: sanitized
    });
  } catch (err) {
    console.error("[demoViewTaskSummary]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 7. GET /api/adbms/views/member-workload
// Demonstrates vw_member_workload
// ─────────────────────────────────────────────────────────────────────────────
export const demoViewMemberWorkload = async (req, res) => {
  try {
    const { workspaceId } = req.query;

    const rows = workspaceId
      ? await prisma.$queryRawUnsafe(`SELECT * FROM vw_member_workload WHERE workspaceId = ? ORDER BY workloadScore DESC;`, workspaceId)
      : await prisma.$queryRawUnsafe(`SELECT * FROM vw_member_workload ORDER BY workloadScore DESC LIMIT 10;`);

    const sanitized = rows.map(r => ({
      ...r,
      assignedTaskCount: Number(r.assignedTaskCount),
      activeTaskCount: Number(r.activeTaskCount),
      completedTaskCount: Number(r.completedTaskCount),
      urgentPendingCount: Number(r.urgentPendingCount),
      workloadScore: Number(r.workloadScore)
    }));

    return res.status(200).json({
      success: true,
      viewName: "vw_member_workload",
      description: "Priority-weighted workload calculation (URGENT=5, HIGH=3, MEDIUM=2, LOW=1)",
      rowCount: sanitized.length,
      data: sanitized
    });
  } catch (err) {
    console.error("[demoViewMemberWorkload]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 8. GET /api/adbms/views/recent-audit
// Demonstrates vw_recent_audit_activity with Window Functions
// ─────────────────────────────────────────────────────────────────────────────
export const demoViewRecentAudit = async (req, res) => {
  try {
    const { workspaceId } = req.query;

    const rows = workspaceId
      ? await prisma.$queryRawUnsafe(`SELECT * FROM vw_recent_audit_activity WHERE workspaceId = ? LIMIT 15;`, workspaceId)
      : await prisma.$queryRawUnsafe(`SELECT * FROM vw_recent_audit_activity LIMIT 15;`);

    const sanitized = rows.map(r => ({
      ...r,
      workspaceAuditRank: Number(r.workspaceAuditRank)
    }));

    return res.status(200).json({
      success: true,
      viewName: "vw_recent_audit_activity",
      windowFunctionUsed: "ROW_NUMBER() OVER (PARTITION BY workspaceId ORDER BY createdAt DESC)",
      rowCount: sanitized.length,
      data: sanitized
    });
  } catch (err) {
    console.error("[demoViewRecentAudit]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 9. GET /api/adbms/advanced-sql/explain-cte
// Demonstrates CTEs, Window Functions & EXPLAIN Query Plan
// ─────────────────────────────────────────────────────────────────────────────
export const demoExplainCTE = async (req, res) => {
  try {
    const { workspaceId } = req.query;

    const sqlCTE = `
      WITH WorkspaceStats AS (
        SELECT 
          workspaceId,
          COUNT(id) AS totalTasks,
          SUM(CASE WHEN status = 'DONE' THEN 1 ELSE 0 END) AS doneTasks
        FROM Task
        GROUP BY workspaceId
      ),
      RankedTasks AS (
        SELECT 
          t.id,
          t.workspaceId,
          t.title,
          t.status,
          t.priority,
          t.position,
          ws.totalTasks,
          DENSE_RANK() OVER (PARTITION BY t.workspaceId, t.status ORDER BY t.position ASC) AS rankInColumn
        FROM Task t
        JOIN WorkspaceStats ws ON t.workspaceId = ws.workspaceId
      )
      SELECT * FROM RankedTasks
      ${workspaceId ? "WHERE workspaceId = ?" : ""}
      ORDER BY workspaceId, status, rankInColumn
      LIMIT 20;
    `;

    const explainQuery = `EXPLAIN FORMAT=JSON ${sqlCTE}`;

    const explainPlan = workspaceId
      ? await prisma.$queryRawUnsafe(explainQuery, workspaceId)
      : await prisma.$queryRawUnsafe(explainQuery);

    const queryData = workspaceId
      ? await prisma.$queryRawUnsafe(sqlCTE, workspaceId)
      : await prisma.$queryRawUnsafe(sqlCTE);

    return res.status(200).json({
      success: true,
      demonstration: "Advanced SQL: CTE (Common Table Expression), Window Functions (DENSE_RANK) & Query Plan",
      sqlStatement: sqlCTE,
      explainExecutionPlan: explainPlan[0] ? JSON.parse(Object.values(explainPlan[0])[0]) : explainPlan,
      sampleResults: queryData.map(q => ({
        ...q,
        totalTasks: Number(q.totalTasks),
        rankInColumn: Number(q.rankInColumn)
      }))
    });
  } catch (err) {
    console.error("[demoExplainCTE]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};
