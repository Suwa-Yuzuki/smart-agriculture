const approvalService = require('../services/approvalService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listApprovals(req, res) {
  const data = await approvalService.listApprovals(req.user, req.query)
  sendSuccess(res, data)
}

async function getApprovalDetail(req, res) {
  const data = await approvalService.getApprovalDetail(req.params.id, req.user)
  sendSuccess(res, data)
}

async function reviewApproval(req, res) {
  const approval = await approvalService.reviewApproval(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '审批中心',
    action: `审核${approval.requestTypeLabel || approval.requestType}`,
    targetType: 'approval_request',
    targetId: approval.id,
    detail: `审批目标 ${approval.targetType}:${approval.targetId}，结果：${approval.statusLabel || approval.status}${approval.comment ? `，意见：${approval.comment}` : ''}`,
    result: 'success',
  })
  sendSuccess(res, approval)
}

module.exports = {
  listApprovals,
  getApprovalDetail,
  reviewApproval,
}
