const { QueryTypes } = require('sequelize')
const sequelize = require('../config/database')

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/

async function findReferenceSources(id, references, options = {}) {
  if (!Array.isArray(references) || references.length === 0) return []

  const selects = references.map((reference) => {
    if (
      !IDENTIFIER.test(reference.table) ||
      !IDENTIFIER.test(reference.column)
    ) {
      throw new Error('Invalid reference check metadata')
    }
    const label = String(reference.label).replace(/'/g, "''")
    return `SELECT '${label}' AS source, COUNT(*) AS ref_count
              FROM \`${reference.table}\`
             WHERE \`${reference.column}\` = :id`
  })

  const rows = await sequelize.query(selects.join(' UNION ALL '), {
    replacements: { id },
    type: QueryTypes.SELECT,
    transaction: options.transaction,
  })
  return rows
    .filter((row) => Number(row.ref_count) > 0)
    .map((row) => row.source)
}

module.exports = {
  findReferenceSources,
}
