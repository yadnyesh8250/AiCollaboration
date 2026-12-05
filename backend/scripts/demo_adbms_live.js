import prisma from "../src/config/db.js";

async function runLiveDemo() {
  console.log("\n" + "=".repeat(75));
  console.log("       A-COLLAB ADVANCED DBMS (ADBMS) LIVE BACKEND DEMONSTRATION");
  console.log("=".repeat(75));

  const wsId = "c742e466-cbf0-472e-ac95-63bf1f6bb7bc";
  const user = await prisma.user.findFirst();
  const channel = await prisma.channel.findFirst({ where: { workspaceId: wsId } });

  // 1. SHOW CATALOG OF OBJECTS IN MYSQL
  console.log("\n[1] ACTIVE DATABASE ROUTINES & TRIGGERS IN MYSQL 8:");
  const routines = await prisma.$queryRaw`
    SELECT ROUTINE_NAME, ROUTINE_TYPE, DATA_TYPE 
    FROM information_schema.ROUTINES 
    WHERE ROUTINE_SCHEMA = DATABASE();
  `;
  console.table(routines.map(r => ({ Name: r.ROUTINE_NAME, Type: r.ROUTINE_TYPE, Returns: r.DATA_TYPE || "VOID" })));

  const triggers = await prisma.$queryRaw`
    SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_TIMING 
    FROM information_schema.TRIGGERS 
    WHERE TRIGGER_SCHEMA = DATABASE();
  `;
  console.table(triggers.map(t => ({ Trigger: t.TRIGGER_NAME, Table: t.EVENT_OBJECT_TABLE, Event: `${t.ACTION_TIMING} ${t.EVENT_MANIPULATION}` })));

  // Create a fresh message for the demo
  const testMsg = await prisma.message.create({
    data: {
      channelId: channel.id,
      senderId: user.id,
      content: "Urgent: Please optimize the database query execution plan before release!"
    }
  });

  // 2. PROCEDURE DEMO: sp_create_task_from_message
  console.log("\n" + "-".repeat(75));
  console.log("[2] DEMONSTRATING STORED PROCEDURE: sp_create_task_from_message");
  console.log("-".repeat(75));

  const demoTaskId = "adbms-demo-" + Date.now();
  console.log(`Input Parameters:`);
  console.log(`  - Task ID:        ${demoTaskId}`);
  console.log(`  - Workspace ID:   ${wsId}`);
  console.log(`  - Message ID:     ${testMsg.id} ("${testMsg.content}")`);
  console.log(`  - Priority:       URGENT`);

  // Call the procedure
  await prisma.$queryRawUnsafe(
    `CALL sp_create_task_from_message(?, ?, ?, ?, ?, ?, ?, ?, NULL, @status_code, @status_message);`,
    demoTaskId,
    wsId,
    testMsg.id,
    "Urgent Database Query Optimization",
    "Generated via Stored Procedure Live Demo",
    "URGENT",
    null,
    user.id
  );

  const [res1] = await prisma.$queryRawUnsafe(`SELECT @status_code AS code, @status_message AS msg;`);
  console.log(`\nProcedure Execution Output (OUT variables):`);
  console.log(`  @status_code:    ${res1.code}`);
  console.log(`  @status_message: "${res1.msg}"`);

  // Verify DB state
  const insertedTask = await prisma.task.findUnique({
    where: { id: demoTaskId },
    select: { id: true, title: true, status: true, priority: true, sourceMessageId: true, completedAt: true, createdAt: true }
  });
  console.log(`\nVerified Database Row in 'Task' Table:`);
  console.log(insertedTask);

  const auditRecord = await prisma.taskActivity.findFirst({
    where: { taskId: demoTaskId },
    select: { id: true, action: true, oldValue: true, newValue: true, createdAt: true }
  });
  console.log(`\nVerified Automatic Audit Row in 'TaskActivity' Table:`);
  console.log(auditRecord);

  // 3. IDEMPOTENCY / ERROR HANDLING CHECK
  console.log("\n" + "-".repeat(75));
  console.log("[3] DEMONSTRATING PROCEDURE IDEMPOTENCY (DUPLICATE DETECTION):");
  console.log("-".repeat(75));
  console.log("Calling sp_create_task_from_message AGAIN for the same message...");

  await prisma.$queryRawUnsafe(
    `CALL sp_create_task_from_message(?, ?, ?, ?, ?, ?, ?, ?, NULL, @status_code, @status_message);`,
    "dup-" + Date.now(),
    wsId,
    testMsg.id,
    "Duplicate Task",
    "Should be rejected",
    "LOW",
    null,
    user.id
  );
  const [resDup] = await prisma.$queryRawUnsafe(`SELECT @status_code AS code, @status_message AS msg;`);
  console.log(`Procedure Output:`);
  console.log(`  @status_code:    ${resDup.code} (Conflict Intercepted!)`);
  console.log(`  @status_message: "${resDup.msg}"`);

  // 4. TRIGGER DEMO: trg_task_completed_timestamp & trg_task_status_audit
  console.log("\n" + "-".repeat(75));
  console.log("[4] DEMONSTRATING TRIGGER EXECUTION: trg_task_completed_timestamp");
  console.log("-".repeat(75));
  console.log("BEFORE Status Update:");
  console.log(`  Task Status:       ${insertedTask.status}`);
  console.log(`  completedAt in DB: ${insertedTask.completedAt}`);

  console.log(`\nExecuting sp_change_task_status(taskId, 'DONE')...`);
  await prisma.$queryRawUnsafe(
    `CALL sp_change_task_status(?, 'DONE', ?, @status_code, @status_message);`,
    demoTaskId,
    user.id
  );

  const updatedTask = await prisma.task.findUnique({
    where: { id: demoTaskId },
    select: { id: true, status: true, completedAt: true, updatedAt: true }
  });
  console.log(`\nAFTER Status Update:`);
  console.log(`  Task Status:       ${updatedTask.status}`);
  console.log(`  completedAt in DB: ${updatedTask.completedAt}  <--- (AUTO-SET BY TRIGGER trg_task_completed_timestamp!)`);

  // 5. STORED FUNCTION DEMO: fn_project_completion
  console.log("\n" + "-".repeat(75));
  console.log("[5] DEMONSTRATING STORED FUNCTIONS: fn_project_completion & fn_open_task_count");
  console.log("-".repeat(75));
  const [fnResult] = await prisma.$queryRawUnsafe(`
    SELECT 
      fn_open_task_count(?) AS openTasks,
      fn_project_completion(?) AS completionRate;
  `, wsId, wsId);
  console.log(`SQL Executed: SELECT fn_open_task_count(?), fn_project_completion(?);`);
  console.log(`Output:`);
  console.log(`  Active Open Tasks:     ${fnResult.openTasks}`);
  console.log(`  Project Completion %:  ${fnResult.completionRate}%`);

  // 6. VIEW DEMO: vw_workspace_task_summary
  console.log("\n" + "-".repeat(75));
  console.log("[6] DEMONSTRATING DATABASE VIEW: vw_workspace_task_summary");
  console.log("-".repeat(75));
  const viewRows = await prisma.$queryRawUnsafe(`
    SELECT workspaceName, totalTasks, todoCount, inProgressCount, doneCount, urgentCount, completionPercentage
    FROM vw_workspace_task_summary 
    WHERE workspaceId = ?;
  `, wsId);
  console.table(viewRows.map(v => ({
    Workspace: v.workspaceName,
    Total: Number(v.totalTasks),
    TODO: Number(v.todoCount),
    InProgress: Number(v.inProgressCount),
    DONE: Number(v.doneCount),
    Urgent: Number(v.urgentCount),
    Completion: `${Number(v.completionPercentage)}%`
  })));

  // Clean up demo message & task
  await prisma.task.delete({ where: { id: demoTaskId } });
  await prisma.message.delete({ where: { id: testMsg.id } });
  console.log("\n[Clean-up] Temporary demonstration records cleanly removed.");
  console.log("=".repeat(75) + "\n");

  process.exit(0);
}

runLiveDemo().catch(err => {
  console.error(err);
  process.exit(1);
});
