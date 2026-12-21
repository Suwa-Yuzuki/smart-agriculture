function parsePagination(query = {}, options = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1)
  const maxPageSize = Math.max(1, Number(options.maxPageSize) || 100)
  const pageSize = Math.min(
    maxPageSize,
    Math.max(1, Number.parseInt(query.pageSize, 10) || 10),
  )
  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    limit: pageSize,
  }
}

module.exports = {
  parsePagination,
}
