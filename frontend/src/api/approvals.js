import request from './request'

export async function listApprovals(params) {
  const { data } = await request.get('/approvals', { params })
  return data
}

export async function getApproval(id) {
  const { data } = await request.get(`/approvals/${id}`)
  return data
}

// payload: { decision: 'approve' | 'reject' | 'void', comment, harvestConflicts? }
export async function reviewApproval(id, payload) {
  const { data } = await request.post(`/approvals/${id}/review`, payload)
  return data
}
