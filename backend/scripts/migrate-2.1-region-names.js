'use strict'

/**
 * 2.1 数据结构迁移：区域显示名统一为 [A区]、[B区]、[C区]……
 * 同步更新 farm_regions 与所有版本的 farm_config_regions 快照。
 * 可重复执行。
 */

const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '..', '.env') })
const { Op } = require('sequelize')
const { sequelize, Farm, FarmRegion, FarmConfigRegion } = require('../models')

function indexToLetters(index) {
  let number = Number(index)
  let result = ''
  while (number > 0) {
    number -= 1
    result = String.fromCharCode(65 + (number % 26)) + result
    number = Math.floor(number / 26)
  }
  return result || 'A'
}

function fitName(base, suffix, maxLength = 150) {
  const available = maxLength - Array.from(suffix).length
  return `${Array.from(base).slice(0, Math.max(1, available)).join('')}${suffix}`
}

async function renameRegionSequences(options = {}) {
  const ownTransaction = !options.transaction
  const transaction = options.transaction || (await sequelize.transaction())
  let renamed = 0
  try {
    const farms = await Farm.findAll({ attributes: ['id'], transaction })
    for (const farm of farms) {
      const regions = await FarmRegion.findAll({
        where: { farmId: farm.id },
        order: [
          ['id', 'ASC'],
        ],
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      if (!regions.length) continue
      const finals = regions.map((region, index) => {
        const raw = String(region.displayName || '').trim()
        const base = raw.replace(/\s*\[[A-Z]+区\]\s*$/i, '').trim() || raw
        return fitName(base, `[${indexToLetters(index + 1)}区]`)
      })
      const finalByRegionId = new Map(
        regions.map((region, index) => [Number(region.id), finals[index]]),
      )
      const regionIds = regions.map((region) => Number(region.id))
      const snapshots = await FarmConfigRegion.findAll({
        where: { sourceRegionId: { [Op.in]: regionIds } },
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      for (const region of regions) {
        await region.update(
          { displayName: `__2_1_tmp_region_${region.id}` },
          { transaction },
        )
      }
      for (const snapshot of snapshots) {
        await snapshot.update(
          { displayName: `__2_1_tmp_snapshot_${snapshot.id}` },
          { transaction },
        )
      }
      for (const region of regions) {
        await region.update(
          { displayName: finalByRegionId.get(Number(region.id)) },
          { transaction },
        )
      }
      for (const snapshot of snapshots) {
        const finalName = finalByRegionId.get(Number(snapshot.sourceRegionId))
        if (finalName) {
          await snapshot.update({ displayName: finalName }, { transaction })
        }
      }
      renamed += regions.length
    }
    if (ownTransaction) await transaction.commit()
    return renamed
  } catch (error) {
    if (ownTransaction) await transaction.rollback()
    throw error
  }
}

async function main() {
  await sequelize.authenticate()
  const renamed = await renameRegionSequences()
  console.log(`区域显示名已统一：${renamed} 个区域（含配置快照同步）`)
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error('区域显示名迁移失败：', error)
      process.exitCode = 1
    })
    .finally(async () => {
      await sequelize.close()
    })
}

module.exports = { renameRegionSequences }
