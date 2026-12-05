import { Router } from "express";
import {
  getDatabaseCatalog,
  demoCreateTaskFromMessage,
  demoAssignTask,
  demoChangeTaskStatus,
  demoFunctions,
  demoViewTaskSummary,
  demoViewMemberWorkload,
  demoViewRecentAudit,
  demoExplainCTE
} from "../controllers/adbms.controller.js";

const router = Router();

// 1. Catalog of all database objects
router.get("/overview", getDatabaseCatalog);

// 2. Stored Procedures
router.post("/procedures/create-task-from-message", demoCreateTaskFromMessage);
router.post("/procedures/assign-task", demoAssignTask);
router.post("/procedures/change-task-status", demoChangeTaskStatus);

// 3. Stored Functions
router.get("/functions/calculate", demoFunctions);

// 4. Views
router.get("/views/task-summary", demoViewTaskSummary);
router.get("/views/member-workload", demoViewMemberWorkload);
router.get("/views/recent-audit", demoViewRecentAudit);

// 5. Advanced SQL / CTE & EXPLAIN Execution Plan
router.get("/advanced-sql/explain-cte", demoExplainCTE);

export default router;
