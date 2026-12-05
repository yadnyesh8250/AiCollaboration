-- ══════════════════════════════════════════════════════════════════════════════
-- A-COLLAB ADVANCED DBMS IMPLEMENTATION
-- University ADBMS: Stored Procedures, Functions, Triggers, Views & Windowing
-- ══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. VIEWS
-- ─────────────────────────────────────────────────────────────────────────────

-- View 1: Workspace Task Aggregation Summary
CREATE OR REPLACE VIEW vw_workspace_task_summary AS
SELECT 
    w.id AS workspaceId,
    w.name AS workspaceName,
    w.organizationId,
    COUNT(t.id) AS totalTasks,
    SUM(CASE WHEN t.status = 'TODO' THEN 1 ELSE 0 END) AS todoCount,
    SUM(CASE WHEN t.status = 'IN_PROGRESS' THEN 1 ELSE 0 END) AS inProgressCount,
    SUM(CASE WHEN t.status = 'IN_REVIEW' THEN 1 ELSE 0 END) AS inReviewCount,
    SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END) AS doneCount,
    SUM(CASE WHEN t.status = 'BLOCKED' THEN 1 ELSE 0 END) AS blockedCount,
    SUM(CASE WHEN t.priority = 'URGENT' THEN 1 ELSE 0 END) AS urgentCount,
    SUM(CASE WHEN t.priority = 'HIGH' THEN 1 ELSE 0 END) AS highPriorityCount,
    SUM(CASE WHEN t.sourceMessageId IS NOT NULL THEN 1 ELSE 0 END) AS tasksFromMessagesCount,
    CASE 
        WHEN COUNT(t.id) = 0 THEN 0.00 
        ELSE ROUND((SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END) / COUNT(t.id)) * 100, 2)
    END AS completionPercentage
FROM Workspace w
LEFT JOIN Task t ON w.id = t.workspaceId
GROUP BY w.id, w.name, w.organizationId;

-- View 2: Member Workload & Priority Weighting
CREATE OR REPLACE VIEW vw_member_workload AS
SELECT 
    wm.workspaceId,
    u.id AS userId,
    u.username,
    u.email,
    CONCAT(COALESCE(u.firstName, ''), ' ', COALESCE(u.lastName, '')) AS fullName,
    wm.role AS workspaceRole,
    COUNT(t.id) AS assignedTaskCount,
    SUM(CASE WHEN t.status != 'DONE' AND t.status != 'CANCELLED' THEN 1 ELSE 0 END) AS activeTaskCount,
    SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END) AS completedTaskCount,
    SUM(CASE WHEN t.priority = 'URGENT' AND t.status != 'DONE' THEN 1 ELSE 0 END) AS urgentPendingCount,
    -- Weighted workload score: LOW=1, MEDIUM=2, HIGH=3, URGENT=5
    SUM(CASE 
        WHEN t.status = 'DONE' OR t.status = 'CANCELLED' THEN 0
        WHEN t.priority = 'URGENT' THEN 5
        WHEN t.priority = 'HIGH' THEN 3
        WHEN t.priority = 'MEDIUM' THEN 2
        ELSE 1
    END) AS workloadScore
FROM WorkspaceMember wm
JOIN User u ON wm.userId = u.id
LEFT JOIN Task t ON wm.userId = t.assignedTo AND wm.workspaceId = t.workspaceId
GROUP BY wm.workspaceId, u.id, u.username, u.email, fullName, wm.role;

-- View 3: Sprint Progress & Velocity
CREATE OR REPLACE VIEW vw_sprint_progress AS
SELECT 
    s.id AS sprintId,
    s.workspaceId,
    s.name AS sprintName,
    s.status AS sprintStatus,
    s.startDate,
    s.endDate,
    COUNT(st.taskId) AS totalSprintTasks,
    SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END) AS completedSprintTasks,
    SUM(CASE WHEN t.status != 'DONE' THEN 1 ELSE 0 END) AS openSprintTasks,
    CASE 
        WHEN COUNT(st.taskId) = 0 THEN 0.00
        ELSE ROUND((SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END) / COUNT(st.taskId)) * 100, 2)
    END AS sprintProgressPercent
FROM Sprint s
LEFT JOIN SprintTask st ON s.id = st.sprintId
LEFT JOIN Task t ON st.taskId = t.id
GROUP BY s.id, s.workspaceId, s.name, s.status, s.startDate, s.endDate;

-- View 4: Recent Task Audit Trail with Multi-table Join
CREATE OR REPLACE VIEW vw_recent_audit_activity AS
SELECT 
    ta.id AS activityId,
    ta.taskId,
    t.title AS taskTitle,
    t.workspaceId,
    ta.actorId,
    u.username AS actorUsername,
    u.email AS actorEmail,
    ta.action,
    ta.oldValue,
    ta.newValue,
    ta.createdAt,
    ROW_NUMBER() OVER (PARTITION BY t.workspaceId ORDER BY ta.createdAt DESC) AS workspaceAuditRank
FROM TaskActivity ta
JOIN Task t ON ta.taskId = t.id
JOIN User u ON ta.actorId = u.id;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. STORED FUNCTIONS
-- ─────────────────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS fn_open_task_count;
DELIMITER //
CREATE FUNCTION fn_open_task_count(p_workspace_id VARCHAR(36))
RETURNS INT
DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE v_count INT DEFAULT 0;
    SELECT COUNT(*) INTO v_count
    FROM Task
    WHERE workspaceId = p_workspace_id
      AND status NOT IN ('DONE', 'CANCELLED');
    RETURN v_count;
END //
DELIMITER ;

DROP FUNCTION IF EXISTS fn_project_completion;
DELIMITER //
CREATE FUNCTION fn_project_completion(p_workspace_id VARCHAR(36))
RETURNS DECIMAL(5,2)
DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE v_total INT DEFAULT 0;
    DECLARE v_done INT DEFAULT 0;
    SELECT COUNT(*), SUM(CASE WHEN status = 'DONE' THEN 1 ELSE 0 END)
    INTO v_total, v_done
    FROM Task
    WHERE workspaceId = p_workspace_id;
    
    IF v_total = 0 THEN
        RETURN 0.00;
    END IF;
    RETURN ROUND((v_done / v_total) * 100, 2);
END //
DELIMITER ;

DROP FUNCTION IF EXISTS fn_sprint_completion;
DELIMITER //
CREATE FUNCTION fn_sprint_completion(p_sprint_id VARCHAR(36))
RETURNS DECIMAL(5,2)
DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE v_total INT DEFAULT 0;
    DECLARE v_done INT DEFAULT 0;
    SELECT COUNT(st.taskId), SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END)
    INTO v_total, v_done
    FROM SprintTask st
    JOIN Task t ON st.taskId = t.id
    WHERE st.sprintId = p_sprint_id;
    
    IF v_total = 0 THEN
        RETURN 0.00;
    END IF;
    RETURN ROUND((v_done / v_total) * 100, 2);
END //
DELIMITER ;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. STORED PROCEDURES
-- ─────────────────────────────────────────────────────────────────────────────

-- Procedure 1: Atomic Message-to-Task Conversion
DROP PROCEDURE IF EXISTS sp_create_task_from_message;
DELIMITER //
CREATE PROCEDURE sp_create_task_from_message(
    IN p_task_id VARCHAR(36),
    IN p_workspace_id VARCHAR(36),
    IN p_message_id VARCHAR(36),
    IN p_title VARCHAR(255),
    IN p_description TEXT,
    IN p_priority VARCHAR(20),
    IN p_assigned_to VARCHAR(36),
    IN p_creator_id VARCHAR(36),
    IN p_due_date DATETIME,
    OUT p_status_code INT,
    OUT p_status_message VARCHAR(255)
)
proc_label: BEGIN
    DECLARE v_msg_workspace_id VARCHAR(36);
    DECLARE v_assignee_count INT DEFAULT 0;
    DECLARE v_existing_task_count INT DEFAULT 0;
    DECLARE v_position DOUBLE DEFAULT 1000.0;
    DECLARE v_max_pos DOUBLE;

    -- Handlers for error safety
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SET p_status_code = 500;
        SET p_status_message = 'Database transaction failed during task creation.';
    END;

    START TRANSACTION;

    -- 1. Validate that the message exists and belongs to a channel in THIS workspace
    SELECT c.workspaceId INTO v_msg_workspace_id
    FROM Message m
    JOIN Channel c ON m.channelId = c.id
    WHERE m.id = p_message_id;

    IF v_msg_workspace_id IS NULL THEN
        ROLLBACK;
        SET p_status_code = 404;
        SET p_status_message = 'Source message does not exist.';
        LEAVE proc_label;
    END IF;

    IF v_msg_workspace_id != p_workspace_id THEN
        ROLLBACK;
        SET p_status_code = 403;
        SET p_status_message = 'Cross-workspace violation: message does not belong to target workspace.';
        LEAVE proc_label;
    END IF;

    -- 2. Validate Assignee is an active member of this workspace (if provided)
    IF p_assigned_to IS NOT NULL THEN
        SELECT COUNT(*) INTO v_assignee_count
        FROM WorkspaceMember
        WHERE workspaceId = p_workspace_id AND userId = p_assigned_to;

        IF v_assignee_count = 0 THEN
            ROLLBACK;
            SET p_status_code = 400;
            SET p_status_message = 'Assignee is not a member of this workspace.';
            LEAVE proc_label;
        END IF;
    END IF;

    -- 3. Idempotency control: check if an active task already references this message
    SELECT COUNT(*) INTO v_existing_task_count
    FROM Task
    WHERE workspaceId = p_workspace_id
      AND sourceMessageId = p_message_id
      AND status != 'CANCELLED';

    IF v_existing_task_count > 0 THEN
        ROLLBACK;
        SET p_status_code = 409;
        SET p_status_message = 'A task has already been created from this message.';
        LEAVE proc_label;
    END IF;

    -- 4. Calculate position
    SELECT MAX(position) INTO v_max_pos
    FROM Task
    WHERE workspaceId = p_workspace_id AND status = 'TODO';

    IF v_max_pos IS NOT NULL THEN
        SET v_position = v_max_pos + 1000.0;
    END IF;

    -- 5. Insert Task
    INSERT INTO Task (
        id, workspaceId, title, description, status, priority, type,
        createdBy, assignedTo, sourceMessageId, dueDate, position,
        createdAt, updatedAt
    ) VALUES (
        p_task_id, p_workspace_id, p_title, p_description, 'TODO',
        COALESCE(p_priority, 'MEDIUM'), 'TASK',
        p_creator_id, p_assigned_to, p_message_id, p_due_date, v_position,
        NOW(), NOW()
    );

    -- 6. Insert TaskActivity Audit record
    INSERT INTO TaskActivity (
        id, taskId, actorId, action, oldValue, newValue, createdAt
    ) VALUES (
        UUID(), p_task_id, p_creator_id, 'CREATE_FROM_MESSAGE', NULL, p_title, NOW()
    );

    COMMIT;
    SET p_status_code = 201;
    SET p_status_message = 'Task created from message successfully.';
END //
DELIMITER ;

-- Procedure 2: Assign Task with Workspace Validation
DROP PROCEDURE IF EXISTS sp_assign_task;
DELIMITER //
CREATE PROCEDURE sp_assign_task(
    IN p_task_id VARCHAR(36),
    IN p_assigned_to VARCHAR(36),
    IN p_actor_id VARCHAR(36),
    OUT p_status_code INT,
    OUT p_status_message VARCHAR(255)
)
proc_label: BEGIN
    DECLARE v_workspace_id VARCHAR(36);
    DECLARE v_old_assignee VARCHAR(36);
    DECLARE v_is_member INT DEFAULT 0;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SET p_status_code = 500;
        SET p_status_message = 'Database transaction failed during assignment.';
    END;

    START TRANSACTION;

    SELECT workspaceId, assignedTo INTO v_workspace_id, v_old_assignee
    FROM Task
    WHERE id = p_task_id;

    IF v_workspace_id IS NULL THEN
        ROLLBACK;
        SET p_status_code = 404;
        SET p_status_message = 'Task not found.';
        LEAVE proc_label;
    END IF;

    IF p_assigned_to IS NOT NULL THEN
        SELECT COUNT(*) INTO v_is_member
        FROM WorkspaceMember
        WHERE workspaceId = v_workspace_id AND userId = p_assigned_to;

        IF v_is_member = 0 THEN
            ROLLBACK;
            SET p_status_code = 400;
            SET p_status_message = 'Target assignee is not a member of the workspace.';
            LEAVE proc_label;
        END IF;
    END IF;

    UPDATE Task 
    SET assignedTo = p_assigned_to, updatedAt = NOW()
    WHERE id = p_task_id;

    INSERT INTO TaskActivity (
        id, taskId, actorId, action, oldValue, newValue, createdAt
    ) VALUES (
        UUID(), p_task_id, p_actor_id, 'ASSIGNED', v_old_assignee, p_assigned_to, NOW()
    );

    COMMIT;
    SET p_status_code = 200;
    SET p_status_message = 'Task assigned successfully.';
END //
DELIMITER ;

-- Procedure 3: Change Task Status with Timestamp & Audit
DROP PROCEDURE IF EXISTS sp_change_task_status;
DELIMITER //
CREATE PROCEDURE sp_change_task_status(
    IN p_task_id VARCHAR(36),
    IN p_new_status VARCHAR(20),
    IN p_actor_id VARCHAR(36),
    OUT p_status_code INT,
    OUT p_status_message VARCHAR(255)
)
proc_label: BEGIN
    DECLARE v_old_status VARCHAR(20);
    DECLARE v_completed_at DATETIME DEFAULT NULL;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SET p_status_code = 500;
        SET p_status_message = 'Database error updating task status.';
    END;

    -- Validate Status Enum
    IF p_new_status NOT IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'BLOCKED', 'CANCELLED') THEN
        SET p_status_code = 400;
        SET p_status_message = 'Invalid task status.';
        LEAVE proc_label;
    END IF;

    START TRANSACTION;

    SELECT status INTO v_old_status
    FROM Task
    WHERE id = p_task_id;

    IF v_old_status IS NULL THEN
        ROLLBACK;
        SET p_status_code = 404;
        SET p_status_message = 'Task not found.';
        LEAVE proc_label;
    END IF;

    IF p_new_status = 'DONE' THEN
        SET v_completed_at = NOW();
    END IF;

    UPDATE Task
    SET status = p_new_status,
        completedAt = v_completed_at,
        updatedAt = NOW()
    WHERE id = p_task_id;

    INSERT INTO TaskActivity (
        id, taskId, actorId, action, oldValue, newValue, createdAt
    ) VALUES (
        UUID(), p_task_id, p_actor_id, 'STATUS', v_old_status, p_new_status, NOW()
    );

    COMMIT;
    SET p_status_code = 200;
    SET p_status_message = 'Task status updated successfully.';
END //
DELIMITER ;

-- Procedure 4: Comprehensive Workspace Report
DROP PROCEDURE IF EXISTS sp_get_workspace_report;
DELIMITER //
CREATE PROCEDURE sp_get_workspace_report(
    IN p_workspace_id VARCHAR(36)
)
BEGIN
    -- Result Set 1: Overall Workspace Summary
    SELECT * FROM vw_workspace_task_summary WHERE workspaceId = p_workspace_id;

    -- Result Set 2: Member Workload Breakdown
    SELECT * FROM vw_member_workload WHERE workspaceId = p_workspace_id ORDER BY workloadScore DESC;

    -- Result Set 3: Active Sprint Metrics
    SELECT * FROM vw_sprint_progress WHERE workspaceId = p_workspace_id;
END //
DELIMITER ;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. TRIGGERS
-- ─────────────────────────────────────────────────────────────────────────────

-- Trigger 1: Automatic completion timestamp management
DROP TRIGGER IF EXISTS trg_task_completed_timestamp;
DELIMITER //
CREATE TRIGGER trg_task_completed_timestamp
BEFORE UPDATE ON Task
FOR EACH ROW
BEGIN
    IF NEW.status = 'DONE' AND OLD.status != 'DONE' THEN
        SET NEW.completedAt = NOW();
    ELSEIF OLD.status = 'DONE' AND NEW.status != 'DONE' THEN
        SET NEW.completedAt = NULL;
    END IF;
END //
DELIMITER ;

-- Trigger 2: Fallback Audit Trigger for Direct SQL Status Changes
DROP TRIGGER IF EXISTS trg_task_status_audit;
DELIMITER //
CREATE TRIGGER trg_task_status_audit
AFTER UPDATE ON Task
FOR EACH ROW
BEGIN
    -- Only log if status changed and no TaskActivity was recorded for this task within the last 1 second
    IF OLD.status != NEW.status THEN
        IF NOT EXISTS (
            SELECT 1 FROM TaskActivity 
            WHERE taskId = NEW.id 
              AND action = 'STATUS' 
              AND createdAt >= NOW() - INTERVAL 2 SECOND
        ) THEN
            INSERT INTO TaskActivity (
                id, taskId, actorId, action, oldValue, newValue, createdAt
            ) VALUES (
                UUID(), NEW.id, NEW.createdBy, 'STATUS', OLD.status, NEW.status, NOW()
            );
        END IF;
    END IF;
END //
DELIMITER ;
