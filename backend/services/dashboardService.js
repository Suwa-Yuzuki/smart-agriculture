// 2.0 首页概览服务（只读）。
// 用户端：按数据范围（普通用户仅本人农场；管理员按数据范围可见全部）；
// 管理端：仅管理员角色，聚合全平台审批、预警、报告与统计口径。
// 不读取任何前端演示数据，所有数字来自数据库；无数据返回 0 或空数组/null 结构。
const { QueryTypes } = require('sequelize')
const { sequelize } = require('../models')
const AppError = require('../utils/AppError')
const { isAdmin, userId: getUserId } = require('./scopeService')
const { getTodayDateString, shiftDateString } = require('../utils/timeRange')
const { toZonedIsoString } = require('../utils/datetime')
const environmentObservationService = require('./environmentObservationService')
const statisticsService = require('./statisticsService')

const USER_JUMP = {
  warnings: '/user/warnings',
  reports: '/user/reports',
  farms: '/user/farms',
  statistics: '/user/statistics',
  environmentObservations: '/user/environment-observations',
}

const ADMIN_JUMP = {
  approvals: '/admin/approvals',
  warnings: '/admin/warnings',
  reports: '/admin/reports',
  statistics: '/admin/statistics',
  farms: '/admin/farms',
}

function requireUserId(user) {
  const id = Number(getUserId(user))
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AppError(40101, '未登录或登录已失效，请重新登录', 401)
  }
  return id
}

function toCount(value) {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function nullableId(value) {
  return value === null || value === undefined ? null : Number(value)
}

function whereClause(conditions) {
  return conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
}

function mapRun(row) {
  return {
    id: Number(row.id),
    farmId: Number(row.farm_id),
    farmName: row.farm_name ?? null,
    mode: row.mode,
    status: row.status,
    baseDate: row.base_date ?? null,
    currentDate: row.currentDate ?? null,
    progressDays: toCount(row.progress_days),
    durationDays: row.duration_days === null || row.duration_days === undefined
      ? null
      : Number(row.duration_days),
    createdPortal: row.created_portal ?? null,
    startedAt: row.started_at ?? null,
    finishedAt: row.finished_at ?? null,
  }
}

function mapWarning(row, portal) {
  const id = Number(row.id)
  return {
    id,
    runId: nullableId(row.run_id),
    farmId: Number(row.farm_id),
    farmName: row.farm_name ?? null,
    regionId: nullableId(row.region_id),
    regionName: row.region_name ?? null,
    batchId: nullableId(row.batch_id),
    batchNo: row.batch_no ?? null,
    batchName: row.batch_name ?? null,
    warningType: row.warning_type,
    hazardType: row.hazard_type ?? null,
    metric: row.metric ?? null,
    direction: row.direction ?? null,
    severity: row.severity,
    status: row.status,
    leadDays: toCount(row.lead_days),
    eventDate: row.event_date ?? null,
    warningDate: row.warning_date ?? null,
    affectsYield: Boolean(Number(row.affects_yield)),
    reminderCount: toCount(row.reminder_count),
    handlingMode: row.handling_mode ?? null,
    handledBy: nullableId(row.handled_by),
    handlingAction: row.handling_action ?? null,
    handledAt: row.handled_at ?? null,
    lastRemindedAt: row.last_reminded_at ?? null,
    createdAt: row.created_at ?? null,
    targetType: 'simulation_warning',
    targetId: id,
    jump: {
      path: portal === 'admin' ? ADMIN_JUMP.warnings : USER_JUMP.warnings,
      query: { warningId: id },
    },
  }
}

function mapReport(row, portal) {
  const id = Number(row.id)
  return {
    id,
    reportNo: row.report_no ?? null,
    runId: nullableId(row.run_id),
    farmId: Number(row.farm_id),
    farmName: row.farm_name ?? null,
    status: row.status,
    totalExpectedYield: toNumberOrNull(row.total_expected_yield),
    totalAdjustedYield: toNumberOrNull(row.total_adjusted_yield),
    runStatus: row.run_status ?? null,
    createdAt: row.created_at ?? null,
    submittedAt: row.submitted_at ?? null,
    reviewedAt: row.reviewed_at ?? null,
    finishedAt: row.finished_at ?? null,
    lastRemindedAt: row.last_reminded_at ?? null,
    ownerUserId: nullableId(row.owner_user_id),
    ownerUsername: row.owner_username ?? null,
    ownerName: row.owner_real_name ?? null,
    targetType: 'simulation_report',
    targetId: id,
    jump: {
      path: portal === 'admin' ? ADMIN_JUMP.reports : USER_JUMP.reports,
      query: { reportId: id },
    },
  }
}

const RUN_SELECT = `
  SELECT run.id,
         run.farm_id,
         f.name AS farm_name,
         run.mode,
         run.status,
         run.progress_days,
         run.duration_days,
         run.created_portal,
         DATE_FORMAT(run.base_date, '%Y-%m-%d') AS base_date,
         DATE_FORMAT(run.current_date, '%Y-%m-%d') AS currentDate,
         DATE_FORMAT(run.started_at, '%Y-%m-%dT%H:%i:%s+08:00') AS started_at,
         DATE_FORMAT(run.finished_at, '%Y-%m-%dT%H:%i:%s+08:00') AS finished_at
    FROM simulation_runs run
    JOIN farms f ON f.id = run.farm_id
`

const WARNING_SELECT = `
  SELECT w.id,
         w.run_id,
         w.farm_id,
         f.name AS farm_name,
         w.region_id,
         r.display_name AS region_name,
         w.batch_id,
         b.batch_no,
         b.batch_name,
         w.warning_type,
         w.hazard_type,
         w.metric,
         w.direction,
         w.severity,
         w.status,
         w.lead_days,
         DATE_FORMAT(w.event_date, '%Y-%m-%d') AS event_date,
         DATE_FORMAT(w.warning_date, '%Y-%m-%d') AS warning_date,
         w.affects_yield,
         w.reminder_count,
         w.handling_mode,
         w.handled_by,
         w.handling_action,
         DATE_FORMAT(w.handled_at, '%Y-%m-%dT%H:%i:%s+08:00') AS handled_at,
         DATE_FORMAT(w.last_reminded_at, '%Y-%m-%dT%H:%i:%s+08:00') AS last_reminded_at,
         DATE_FORMAT(w.created_at, '%Y-%m-%dT%H:%i:%s+08:00') AS created_at
    FROM simulation_warnings w
    JOIN farms f ON f.id = w.farm_id
    LEFT JOIN farm_regions r ON r.id = w.region_id
    LEFT JOIN planting_batches b ON b.id = w.batch_id
`

const REPORT_SELECT = `
  SELECT sr.id,
         sr.report_no,
         sr.run_id,
         sr.farm_id,
         f.name AS farm_name,
         f.owner_user_id,
         u.username AS owner_username,
         u.real_name AS owner_real_name,
         sr.status,
         sr.total_expected_yield,
         sr.total_adjusted_yield,
         run.status AS run_status,
         DATE_FORMAT(sr.created_at, '%Y-%m-%dT%H:%i:%s+08:00') AS created_at,
         DATE_FORMAT(sr.submitted_at, '%Y-%m-%dT%H:%i:%s+08:00') AS submitted_at,
         DATE_FORMAT(sr.reviewed_at, '%Y-%m-%dT%H:%i:%s+08:00') AS reviewed_at,
         DATE_FORMAT(sr.last_reminded_at, '%Y-%m-%dT%H:%i:%s+08:00') AS last_reminded_at,
         DATE_FORMAT(run.finished_at, '%Y-%m-%dT%H:%i:%s+08:00') AS finished_at
    FROM simulation_reports sr
    JOIN farms f ON f.id = sr.farm_id
    JOIN simulation_runs run ON run.id = sr.run_id
    LEFT JOIN users u ON u.id = f.owner_user_id
`

// ---------------------------------------------------------------------------
// 用户端首页
// ---------------------------------------------------------------------------

/**
 * GET /dashboard/user-overview
 * 数据范围：普通用户仅本人农场；管理员按数据范围可见全部（与统计服务一致）。
 * @param {object} user 认证用户（req.user）
 */
async function getUserOverview(user) {
  const admin = isAdmin(user)
  const currentUserId = requireUserId(user)
  const ownerUserId = admin ? null : currentUserId
  const replacements = ownerUserId ? { ownerUserId } : {}
  const farmScope = ownerUserId ? ['f.owner_user_id = :ownerUserId'] : []
  const queryOptions = { replacements, type: QueryTypes.SELECT }

  const [
    farmRows,
    regionRows,
    batchRows,
    runAggRows,
    runningRunRows,
    latestRunRows,
    warningAggRows,
    reportAggRows,
    recentWarningRows,
    pendingSubmitRows,
    pendingReviewRows,
    latestObservations,
    overview,
  ] = await Promise.all([
    sequelize.query(
      `SELECT COUNT(*) AS farm_count,
              COALESCE(SUM(f.approval_status = 'approved'), 0) AS approved_farm_count,
              COALESCE(SUM(f.approval_status = 'pending'), 0) AS pending_farm_count,
              DATE_FORMAT(MAX(f.simulation_current_date), '%Y-%m-%d') AS current_simulation_date
         FROM farms f
         ${whereClause(farmScope)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS region_count
         FROM farm_regions r
         JOIN farms f ON f.id = r.farm_id
         ${whereClause(farmScope)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS batch_count,
              COALESCE(SUM(b.growth_status = 'planned'), 0) AS planned_batch_count,
              COALESCE(SUM(b.growth_status = 'growing'), 0) AS growing_batch_count,
              COALESCE(SUM(b.growth_status = 'harvestable'), 0) AS harvestable_batch_count,
              COALESCE(SUM(b.growth_status = 'harvested'), 0) AS harvested_batch_count
         FROM planting_batches b
         JOIN farms f ON f.id = b.farm_id
         ${whereClause(farmScope)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS running_count,
              COALESCE(SUM(run.mode = 'auto'), 0) AS auto_running_count
         FROM simulation_runs run
         JOIN farms f ON f.id = run.farm_id
         ${whereClause([...farmScope, "run.status = 'running'"])}`,
      queryOptions,
    ),
    sequelize.query(
      `${RUN_SELECT}
       ${whereClause([...farmScope, "run.status = 'running'"])}
       ORDER BY run.id DESC
       LIMIT 5`,
      queryOptions,
    ),
    sequelize.query(
      `${RUN_SELECT}
       ${whereClause(farmScope)}
       ORDER BY run.id DESC
       LIMIT 1`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS warning_count,
              COALESCE(SUM(w.status = 'pending'), 0) AS pending_count,
              COALESCE(SUM(w.status = 'handled'), 0) AS handled_count,
              COALESCE(SUM(w.status = 'unhandled'), 0) AS unhandled_count,
              COALESCE(SUM(w.reminder_count), 0) AS reminder_count
         FROM simulation_warnings w
         JOIN farms f ON f.id = w.farm_id
         ${whereClause(farmScope)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS report_count,
              COALESCE(SUM(sr.status = 'draft'), 0) AS draft_count,
              COALESCE(SUM(sr.status = 'pending_review'), 0) AS pending_review_count,
              COALESCE(SUM(sr.status = 'rejected'), 0) AS rejected_count,
              COALESCE(SUM(sr.status = 'approved'), 0) AS approved_count,
              COALESCE(SUM(sr.status = 'voided'), 0) AS voided_count
         FROM simulation_reports sr
         JOIN farms f ON f.id = sr.farm_id
         ${whereClause(farmScope)}`,
      queryOptions,
    ),
    sequelize.query(
      `${WARNING_SELECT}
       ${whereClause(farmScope)}
       ORDER BY w.warning_date DESC, w.id DESC
       LIMIT 5`,
      queryOptions,
    ),
    sequelize.query(
      `${REPORT_SELECT}
       ${whereClause([...farmScope, "sr.status = 'draft'", "run.status = 'completed'"])}
       ORDER BY sr.created_at DESC, sr.id DESC
       LIMIT 10`,
      queryOptions,
    ),
    sequelize.query(
      `${REPORT_SELECT}
       ${whereClause([...farmScope, "sr.status = 'pending_review'"])}
       ORDER BY sr.submitted_at DESC, sr.id DESC
       LIMIT 10`,
      queryOptions,
    ),
    environmentObservationService.getLatestEnvironmentObservations({}, user),
    statisticsService.getStatisticsOverview({}, user),
  ])

  // 模拟日期可能晚于真实日期，首页趋势以“最新模拟日期”为终点取最近 30 天；无数据时退回真实今日。
  const latestSimDate = latestObservations.list.reduce((latest, item) => {
    if (!item.simDate) return latest
    return !latest || item.simDate > latest ? item.simDate : latest
  }, null)
  const trendEndDate = latestSimDate || getTodayDateString()
  const observationTrend = await environmentObservationService.getEnvironmentObservationTrend(
    {
      metricKey: 'temperature',
      groupBy: 'day',
      startDate: shiftDateString(trendEndDate, -29),
      endDate: trendEndDate,
    },
    user,
  )

  const farmCount = toCount(farmRows[0]?.farm_count)
  const approvedFarmCount = toCount(farmRows[0]?.approved_farm_count)
  const pendingFarmCount = toCount(farmRows[0]?.pending_farm_count)
  const currentSimulationDate = farmRows[0]?.current_simulation_date ?? null
  const regionCount = toCount(regionRows[0]?.region_count)

  const batchCount = toCount(batchRows[0]?.batch_count)
  const plannedBatchCount = toCount(batchRows[0]?.planned_batch_count)
  const growingBatchCount = toCount(batchRows[0]?.growing_batch_count)
  const harvestableBatchCount = toCount(batchRows[0]?.harvestable_batch_count)
  const harvestedBatchCount = toCount(batchRows[0]?.harvested_batch_count)
  const activeBatchCount = plannedBatchCount + growingBatchCount + harvestableBatchCount

  const runningCount = toCount(runAggRows[0]?.running_count)
  const autoRunningCount = toCount(runAggRows[0]?.auto_running_count)
  const runningRuns = runningRunRows.map(mapRun)
  const latestRun = latestRunRows.length ? mapRun(latestRunRows[0]) : null
  const simulationStatus = runningCount > 0 ? 'running' : latestRun ? latestRun.status : 'idle'

  const warningTotalCount = toCount(warningAggRows[0]?.warning_count)
  const pendingWarningCount = toCount(warningAggRows[0]?.pending_count)
  const handledWarningCount = toCount(warningAggRows[0]?.handled_count)
  const unhandledWarningCount = toCount(warningAggRows[0]?.unhandled_count)
  const reminderCount = toCount(warningAggRows[0]?.reminder_count)

  const reportCount = toCount(reportAggRows[0]?.report_count)
  const draftReportCount = toCount(reportAggRows[0]?.draft_count)
  const pendingReviewReportCount = toCount(reportAggRows[0]?.pending_review_count)
  const rejectedReportCount = toCount(reportAggRows[0]?.rejected_count)
  const approvedReportCount = toCount(reportAggRows[0]?.approved_count)
  const voidedReportCount = toCount(reportAggRows[0]?.voided_count)

  const recentWarnings = recentWarningRows.map((row) => mapWarning(row, 'user'))
  const pendingSubmitList = pendingSubmitRows.map((row) => mapReport(row, 'user'))
  const pendingReviewList = pendingReviewRows.map((row) => mapReport(row, 'user'))

  const todoWarningCount = pendingWarningCount
  const todoReportCount = draftReportCount + pendingReviewReportCount

  return {
    generatedAt: toZonedIsoString(new Date()),
    scope: {
      type: admin ? 'all' : 'self',
      userId: ownerUserId,
    },
    // 扁平卡片字段
    farmCount,
    approvedFarmCount,
    pendingFarmCount,
    regionCount,
    batchCount,
    activeBatchCount,
    plannedBatchCount,
    growingBatchCount,
    harvestableBatchCount,
    harvestedBatchCount,
    currentSimulationDate,
    simulationStatus,
    runningSimulationCount: runningCount,
    pendingWarningCount,
    handledWarningCount,
    unhandledWarningCount,
    pendingSubmitReportCount: draftReportCount,
    pendingReviewReportCount,
    rejectedReportCount,
    // 结构化区块
    simulation: {
      currentSimulationDate,
      status: simulationStatus,
      runningCount,
      autoRunningCount,
      runningRuns,
      latestRun,
    },
    warnings: {
      totalCount: warningTotalCount,
      pendingCount: pendingWarningCount,
      handledCount: handledWarningCount,
      unhandledCount: unhandledWarningCount,
      reminderCount,
      recent: recentWarnings,
      jump: { path: USER_JUMP.warnings },
    },
    reports: {
      totalCount: reportCount,
      draftCount: draftReportCount,
      pendingSubmitCount: draftReportCount,
      pendingReviewCount: pendingReviewReportCount,
      rejectedCount: rejectedReportCount,
      approvedCount: approvedReportCount,
      voidedCount: voidedReportCount,
      pendingSubmitList,
      pendingReviewList,
      jump: { path: USER_JUMP.reports },
    },
    todo: {
      pendingWarningCount: todoWarningCount,
      pendingSubmitReportCount: draftReportCount,
      pendingReviewReportCount,
      total: todoWarningCount + todoReportCount,
    },
    latestObservations,
    latestEnvironment: latestObservations.list,
    observationTrend,
    recentWarnings,
    pendingReports: pendingSubmitList,
    pendingReviewReports: pendingReviewList,
    statistics: overview,
    jumps: {
      warnings: { path: USER_JUMP.warnings },
      reports: { path: USER_JUMP.reports },
      farms: { path: USER_JUMP.farms },
      statistics: { path: USER_JUMP.statistics },
      environmentObservations: { path: USER_JUMP.environmentObservations },
    },
  }
}

// ---------------------------------------------------------------------------
// 管理端首页
// ---------------------------------------------------------------------------

async function getReminderHours() {
  const rows = await sequelize.query(
    `SELECT config_value
       FROM system_configs
      WHERE config_key = 'warning_reminder_hours'
      LIMIT 1`,
    { type: QueryTypes.SELECT },
  )
  const hours = Number.parseInt(rows[0]?.config_value, 10)
  return Number.isInteger(hours) && hours > 0 ? hours : 48
}

/**
 * GET /dashboard/admin-overview
 * 仅管理员角色（路由 requireAdminPortal + dashboard:view；服务层再次校验）。
 * @param {object} user 认证用户（req.user）
 */
async function getAdminOverview(user) {
  if (!isAdmin(user)) {
    throw new AppError(40301, '无管理端访问权限', 403)
  }
  const reminderHours = await getReminderHours()
  const queryOptions = { type: QueryTypes.SELECT }

  const [
    userRows,
    farmRows,
    regionRows,
    batchRows,
    runRows,
    configRows,
    reportAggRows,
    warningAggRows,
    approvalRows,
    unsubmittedRows,
    recentWarningRows,
    overview,
  ] = await Promise.all([
    sequelize.query(
      `SELECT COUNT(*) AS user_count,
              COALESCE(SUM(status = 'active'), 0) AS active_user_count,
              COALESCE(SUM(status = 'disabled'), 0) AS disabled_user_count
         FROM users`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS farm_count,
              COALESCE(SUM(approval_status = 'approved'), 0) AS approved_farm_count,
              COALESCE(SUM(approval_status = 'pending'), 0) AS pending_farm_application_count,
              COALESCE(SUM(approval_status = 'draft'), 0) AS draft_farm_count,
              COALESCE(SUM(approval_status = 'rejected'), 0) AS rejected_farm_count,
              COALESCE(SUM(status = 'active'), 0) AS active_farm_count
         FROM farms`,
      queryOptions,
    ),
    sequelize.query('SELECT COUNT(*) AS region_count FROM farm_regions', queryOptions),
    sequelize.query(
      `SELECT COUNT(*) AS batch_count,
              COALESCE(SUM(growth_status = 'planned'), 0) AS planned_batch_count,
              COALESCE(SUM(growth_status = 'growing'), 0) AS growing_batch_count,
              COALESCE(SUM(growth_status = 'harvestable'), 0) AS harvestable_batch_count,
              COALESCE(SUM(growth_status = 'harvested'), 0) AS harvested_batch_count
         FROM planting_batches`,
      queryOptions,
    ),
    sequelize.query(
      "SELECT COUNT(*) AS running_count FROM simulation_runs WHERE status IN ('running', 'paused')",
      queryOptions,
    ),
    sequelize.query(
      "SELECT COUNT(*) AS pending_simulation_approval_count FROM approval_requests WHERE request_type = 'simulation_approval' AND status = 'pending'",
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS report_count,
              COALESCE(SUM(sr.status = 'draft'), 0) AS draft_count,
              COALESCE(SUM(sr.status = 'pending_review'), 0) AS pending_review_count,
              COALESCE(SUM(sr.status = 'rejected'), 0) AS rejected_count,
              COALESCE(SUM(sr.status = 'approved'), 0) AS approved_count,
              COALESCE(SUM(sr.status = 'voided'), 0) AS voided_count
         FROM simulation_reports sr`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS warning_count,
              COALESCE(SUM(w.status = 'pending'), 0) AS pending_count,
              COALESCE(SUM(w.status = 'handled'), 0) AS handled_count,
              COALESCE(SUM(w.status = 'unhandled'), 0) AS unhandled_count,
              COALESCE(SUM(w.reminder_count > 0), 0) AS reminded_warning_count,
              COALESCE(SUM(w.reminder_count), 0) AS reminder_count,
              COALESCE(SUM(CASE
                WHEN w.status IN ('pending', 'unhandled')
                 AND TIMESTAMPDIFF(HOUR, COALESCE(w.last_reminded_at, w.created_at), NOW()) >= :reminderHours
                THEN 1 ELSE 0
              END), 0) AS overdue_warning_count
         FROM simulation_warnings w`,
      { replacements: { reminderHours }, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT request_type, COUNT(*) AS pending_count
         FROM approval_requests
        WHERE status = 'pending'
        GROUP BY request_type`,
      queryOptions,
    ),
    sequelize.query(
      `${REPORT_SELECT}
       ${whereClause(["sr.status = 'draft'", "run.status = 'completed'"])}
       ORDER BY sr.created_at DESC, sr.id DESC
       LIMIT 20`,
      queryOptions,
    ),
    sequelize.query(
      `${WARNING_SELECT}
       ORDER BY w.warning_date DESC, w.id DESC
       LIMIT 10`,
      queryOptions,
    ),
    statisticsService.getStatisticsOverview({}, user),
  ])

  const userCount = toCount(userRows[0]?.user_count)
  const activeUserCount = toCount(userRows[0]?.active_user_count)
  const disabledUserCount = toCount(userRows[0]?.disabled_user_count)

  const farmCount = toCount(farmRows[0]?.farm_count)
  const approvedFarmCount = toCount(farmRows[0]?.approved_farm_count)
  const activeFarmCount = toCount(farmRows[0]?.active_farm_count)
  const pendingFarmApplicationCount = toCount(farmRows[0]?.pending_farm_application_count)
  const draftFarmCount = toCount(farmRows[0]?.draft_farm_count)
  const rejectedFarmCount = toCount(farmRows[0]?.rejected_farm_count)

  const regionCount = toCount(regionRows[0]?.region_count)
  const batchCount = toCount(batchRows[0]?.batch_count)
  const plannedBatchCount = toCount(batchRows[0]?.planned_batch_count)
  const growingBatchCount = toCount(batchRows[0]?.growing_batch_count)
  const harvestableBatchCount = toCount(batchRows[0]?.harvestable_batch_count)
  const harvestedBatchCount = toCount(batchRows[0]?.harvested_batch_count)
  const activeBatchCount = plannedBatchCount + growingBatchCount + harvestableBatchCount
  const runningSimulationCount = toCount(runRows[0]?.running_count)

  const pendingConfigVersionCount = 0
  const pendingSimulationApprovalCount = toCount(
    configRows[0]?.pending_simulation_approval_count,
  )

  const reportCount = toCount(reportAggRows[0]?.report_count)
  const draftReportCount = toCount(reportAggRows[0]?.draft_count)
  const pendingReviewReportCount = toCount(reportAggRows[0]?.pending_review_count)
  const rejectedReportCount = toCount(reportAggRows[0]?.rejected_count)
  const approvedReportCount = toCount(reportAggRows[0]?.approved_count)
  const voidedReportCount = toCount(reportAggRows[0]?.voided_count)

  const warningCount = toCount(warningAggRows[0]?.warning_count)
  const pendingWarningCount = toCount(warningAggRows[0]?.pending_count)
  const handledWarningCount = toCount(warningAggRows[0]?.handled_count)
  const unhandledWarningCount = toCount(warningAggRows[0]?.unhandled_count)
  const reminderCount = toCount(warningAggRows[0]?.reminder_count)
  const remindedWarningCount = toCount(warningAggRows[0]?.reminded_warning_count)
  const overdueWarningCount = toCount(warningAggRows[0]?.overdue_warning_count)

  const approvalByType = {
    farm_application: 0,
    farm_config: 0,
    simulation_approval: 0,
    report_review: 0,
  }
  for (const row of approvalRows) {
    if (Object.prototype.hasOwnProperty.call(approvalByType, row.request_type)) {
      approvalByType[row.request_type] = toCount(row.pending_count)
    }
  }
  const pendingApprovalCount =
    approvalByType.farm_application +
    approvalByType.simulation_approval +
    approvalByType.report_review

  const unsubmittedReports = unsubmittedRows.map((row) => mapReport(row, 'admin'))
  const recentWarnings = recentWarningRows.map((row) => mapWarning(row, 'admin'))
  const reportPassRate = overview.process.reportPassRate

  return {
    generatedAt: toZonedIsoString(new Date()),
    scope: { type: 'all', userId: null },
    // 扁平卡片字段
    userCount,
    activeUserCount,
    disabledUserCount,
    farmCount,
    approvedFarmCount,
    activeFarmCount,
    pendingFarmApplicationCount,
    pendingConfigVersionCount,
    pendingSimulationApprovalCount,
    pendingReportReviewCount: pendingReviewReportCount,
    pendingApprovalCount,
    regionCount,
    batchCount,
    activeBatchCount,
    harvestableBatchCount,
    runningSimulationCount,
    pendingWarningCount,
    handledWarningCount,
    unhandledWarningCount,
    reportPassRate,
    // 审批计数
    approvals: {
      pendingTotal: pendingApprovalCount,
      pendingFarmApplicationCount,
      pendingConfigVersionCount,
      pendingSimulationApprovalCount,
      pendingReportCount: pendingReviewReportCount,
      pendingRequestByType: approvalByType,
      farmsByApprovalStatus: {
        draft: draftFarmCount,
        pending: pendingFarmApplicationCount,
        approved: approvedFarmCount,
        rejected: rejectedFarmCount,
      },
      jump: { path: ADMIN_JUMP.approvals },
    },
    // 预警与催办
    warnings: {
      totalCount: warningCount,
      pendingCount: pendingWarningCount,
      handledCount: handledWarningCount,
      unhandledCount: unhandledWarningCount,
      reminderCount,
      remindedWarningCount,
      overdueWarningCount,
      reminderHours,
      recent: recentWarnings,
      jump: { path: ADMIN_JUMP.warnings },
    },
    reminders: {
      reminderHours,
      reminderCount,
      remindedWarningCount,
      overdueWarningCount,
    },
    // 报告
    reports: {
      totalCount: reportCount,
      draftCount: draftReportCount,
      unsubmittedCount: draftReportCount,
      pendingReviewCount: pendingReviewReportCount,
      rejectedCount: rejectedReportCount,
      approvedCount: approvedReportCount,
      voidedCount: voidedReportCount,
      passRate: reportPassRate,
      unsubmitted: unsubmittedReports,
      jump: { path: ADMIN_JUMP.reports },
    },
    // “已完成模拟但未提交报告”清单
    unsubmittedReports,
    unsubmittedReportCount: draftReportCount,
    recentWarnings,
    statistics: overview,
    yieldOverview: overview.base,
    jumps: {
      approvals: { path: ADMIN_JUMP.approvals },
      warnings: { path: ADMIN_JUMP.warnings },
      reports: { path: ADMIN_JUMP.reports },
      statistics: { path: ADMIN_JUMP.statistics },
      farms: { path: ADMIN_JUMP.farms },
    },
  }
}

module.exports = {
  getUserOverview,
  getAdminOverview,
}
