'use strict'

/**
 * 2.0 -> 2.1 数据库迁移。
 *
 * 变更：
 * - simulation_detectors：增加 config_version_id / detector_scope，允许 config_region_id、
 *   metric_key 为空；旧版“每区域每指标一行”的侦测器收口为每区域一行（全部指标）。
 * - simulation_runs.status 增加 paused。
 * - planting_batches / simulation_run_batches.growth_status 增加 harvestable。
 * - farming_records.source_type 增加 simulation，增加 simulation_run_id。
 * - approval_requests.request_type 增加 simulation_approval，增加 fingerprint。
 *
 * 本脚本可重复执行；执行前请备份数据库。
 */

const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '..', '.env') })
const { sequelize } = require('../models')
const { renameRegionSequences } = require('./migrate-2.1-region-names')

async function query(sql, replacements = {}) {
  const [rows] = await sequelize.query(sql, { replacements })
  return rows
}

async function columnExists(table, column) {
  const rows = await query(
    `SELECT COUNT(*) AS count
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND COLUMN_NAME = :column`,
    { table, column },
  )
  return Number(rows[0]?.count || 0) > 0
}

async function indexExists(table, indexName) {
  const rows = await query(
    `SELECT COUNT(*) AS count
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND INDEX_NAME = :indexName`,
    { table, indexName },
  )
  return Number(rows[0]?.count || 0) > 0
}

async function foreignKeyExists(table, constraintName) {
  const rows = await query(
    `SELECT COUNT(*) AS count
       FROM information_schema.TABLE_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE()
        AND TABLE_NAME = :table
        AND CONSTRAINT_NAME = :constraintName
        AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
    { table, constraintName },
  )
  return Number(rows[0]?.count || 0) > 0
}

async function main() {
  await sequelize.authenticate()
  console.log('已连接数据库，开始 2.0 -> 2.1 迁移')

  const changes = []

  // --- simulation_detectors -------------------------------------------------
  if (!(await columnExists('simulation_detectors', 'config_version_id'))) {
    await query(
      `ALTER TABLE simulation_detectors
         ADD COLUMN config_version_id BIGINT UNSIGNED NULL COMMENT '配置版本ID' AFTER id`,
    )
    changes.push('simulation_detectors.config_version_id 已添加')
  }
  if (!(await columnExists('simulation_detectors', 'detector_scope'))) {
    await query(
      `ALTER TABLE simulation_detectors
         ADD COLUMN detector_scope ENUM('region','external') NOT NULL DEFAULT 'region'
         COMMENT '侦测范围（区域/外部气候）' AFTER config_region_id`,
    )
    changes.push('simulation_detectors.detector_scope 已添加')
  }
  await query(
    `ALTER TABLE simulation_detectors
       MODIFY COLUMN config_region_id BIGINT UNSIGNED NULL COMMENT '配置区域快照ID（外部气候侦测器为空）'`,
  )
  await query(
    `ALTER TABLE simulation_detectors
       MODIFY COLUMN metric_key VARCHAR(30) NULL COMMENT '探测指标（2.1起为空表示全部指标）'`,
  )
  await query(
    `UPDATE simulation_detectors d
       JOIN farm_config_regions r ON r.id = d.config_region_id
        SET d.config_version_id = r.config_version_id
      WHERE d.config_version_id IS NULL`,
  )
  // 旧版同一区域每个指标各一行，收口为一行“全部监测指标”。
  await query(
    `DELETE older FROM simulation_detectors older
       JOIN simulation_detectors newer
         ON older.config_region_id = newer.config_region_id
        AND newer.config_region_id IS NOT NULL
        AND older.id > newer.id`,
  )
  await query(
    `UPDATE simulation_detectors
        SET metric_key = NULL,
            detector_scope = CASE WHEN config_region_id IS NULL THEN 'external' ELSE 'region' END
      WHERE metric_key IS NOT NULL`,
  )
  await query(
    `DELETE FROM simulation_detectors WHERE config_version_id IS NULL`,
  )
  await query(
    `ALTER TABLE simulation_detectors
       MODIFY COLUMN config_version_id BIGINT UNSIGNED NOT NULL COMMENT '配置版本ID'`,
  )
  if (!(await indexExists('simulation_detectors', 'uk_simulation_detectors_region'))) {
    await query(
      'ALTER TABLE simulation_detectors ADD UNIQUE KEY uk_simulation_detectors_region (config_region_id)',
    )
  }
  if (!(await indexExists('simulation_detectors', 'idx_simulation_detectors_version_scope'))) {
    await query(
      'ALTER TABLE simulation_detectors ADD KEY idx_simulation_detectors_version_scope (config_version_id, detector_scope)',
    )
  }
  if (!(await foreignKeyExists('simulation_detectors', 'fk_simulation_detectors_version'))) {
    await query(
      `ALTER TABLE simulation_detectors
         ADD CONSTRAINT fk_simulation_detectors_version
         FOREIGN KEY (config_version_id) REFERENCES farm_config_versions (id)
         ON DELETE CASCADE ON UPDATE RESTRICT`,
    )
  }
  changes.push('simulation_detectors 已收口为每区域一行/外部气候一行')

  // --- 状态枚举 -------------------------------------------------------------
  await query(
    `ALTER TABLE planting_batches
       MODIFY COLUMN growth_status ENUM('planned','growing','harvestable','harvested')
       NOT NULL DEFAULT 'planned' COMMENT '生长状态'`,
  )
  await query(
    `ALTER TABLE simulation_run_batches
       MODIFY COLUMN growth_status ENUM('planned','growing','harvestable','harvested')
       NOT NULL COMMENT '生长状态快照'`,
  )
  await query(
    `ALTER TABLE simulation_runs
       MODIFY COLUMN status ENUM('running','paused','completed','voided')
       NOT NULL DEFAULT 'running' COMMENT '状态'`,
  )
  changes.push('批次生长状态与模拟运行状态枚举已更新')

  // --- farming_records ------------------------------------------------------
  await query(
    `ALTER TABLE farming_records
       MODIFY COLUMN source_type ENUM('template','manual','simulation')
       NOT NULL DEFAULT 'manual' COMMENT '来源类型'`,
  )
  if (!(await columnExists('farming_records', 'simulation_run_id'))) {
    await query(
      `ALTER TABLE farming_records
         ADD COLUMN simulation_run_id BIGINT UNSIGNED NULL
         COMMENT '模拟自动填报来源运行ID' AFTER source_type`,
    )
  }
  if (!(await indexExists('farming_records', 'idx_farming_records_simulation_run'))) {
    await query(
      'ALTER TABLE farming_records ADD KEY idx_farming_records_simulation_run (simulation_run_id)',
    )
  }
  changes.push('farming_records 已支持 simulation 来源与运行关联')

  // --- approval_requests ----------------------------------------------------
  await query(
    `ALTER TABLE approval_requests
       MODIFY COLUMN request_type ENUM('farm_application','farm_config','simulation_approval','report_review')
       NOT NULL COMMENT '审批类型'`,
  )
  if (!(await columnExists('approval_requests', 'fingerprint'))) {
    await query(
      `ALTER TABLE approval_requests
         ADD COLUMN fingerprint VARCHAR(64) NULL
         COMMENT '模拟前置审批时的区域种植方案指纹' AFTER comment`,
    )
  }
  changes.push('approval_requests 已支持模拟前置审批')

  // --- 系统配置默认值 -------------------------------------------------------
  await query(
    `UPDATE system_configs
        SET config_value = '70',
            description = '存在未处理且影响产量的预警时单批最大减产比例（%）'
      WHERE config_key = 'unhandled_loss_max_pct' AND config_value = '60'`,
  )
  for (const [key, value, description] of [
    ['handled_loss_min_pct', '10', '处理预警后单批最小减产比例（%）'],
    ['handled_loss_max_pct', '30', '处理预警后单批最大减产比例（%）'],
  ]) {
    if (!(await columnExists('system_configs', 'config_key'))) break
    await query(
      `INSERT INTO system_configs (config_key, config_value, description)
       VALUES (:key, :value, :description)
       ON DUPLICATE KEY UPDATE config_key = VALUES(config_key)`,
      { key, value, description },
    )
  }
  changes.push('系统配置已补充已处理预警减产区间（10%-30%）')

  // --- 冗余配置版本清理 -----------------------------------------------------
  // 2.1 每农场仅保留当前唯一配置。历史版本仅在被已生成运行或旧配置审批引用时保留，
  // 其余（包括旧草稿）删除，避免“删除当前配置”后旧版本被重新激活。
  const farmRows = await query(
    'SELECT id, active_config_version_id FROM farms WHERE active_config_version_id IS NOT NULL',
  )
  let removedConfigVersions = 0
  for (const farm of farmRows) {
    const keepId = Number(farm.active_config_version_id)
    if (!Number.isInteger(keepId) || keepId <= 0) continue
    const obsoleteRows = await query(
      `SELECT v.id
         FROM farm_config_versions v
        WHERE v.farm_id = :farmId
          AND v.id <> :keepId
          AND NOT EXISTS (
            SELECT 1 FROM simulation_runs r WHERE r.config_version_id = v.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM approval_requests a
             WHERE a.request_type = 'farm_config'
               AND a.target_type = 'farm_config_version'
               AND a.target_id = v.id
          )`,
      { farmId: Number(farm.id), keepId },
    )
    if (obsoleteRows.length === 0) continue
    const ids = obsoleteRows.map((row) => Number(row.id))
    await query(
      `DELETE FROM farm_config_versions WHERE id IN (${ids.join(',')})`,
    )
    removedConfigVersions += ids.length
  }
  if (removedConfigVersions > 0) {
    changes.push(`已清理 ${removedConfigVersions} 个未被历史运行或审批引用的冗余配置版本`)
  }

  const renamedRegions = await renameRegionSequences()
  changes.push(`区域显示名已按 A区/B区/C区 顺序统一（${renamedRegions} 个区域，含配置快照同步）`)

  console.log('\n迁移完成：')
  for (const item of changes) console.log(` - ${item}`)
}

main()
  .catch((error) => {
    console.error('迁移失败：', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await sequelize.close()
  })
