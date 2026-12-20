<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <div class="page-head">
        <div>
          <strong>{{ isAdmin ? '模拟报告审核' : '模拟报告' }}</strong>
          <small v-if="isAdmin">
            审核待审核报告（通过/驳回/作废），处理采收冲突；可对管理员来源的草稿执行物理销毁，对待提交报告发送提醒。
          </small>
          <small v-else>
            查看模拟运行生成的报告，补充摘要并提交审核；已通过/已作废报告为终态，已提交报告内容冻结。
          </small>
        </div>
        <div class="head-actions">
          <el-button size="small" :loading="loading" @click="refreshCurrent">刷新</el-button>
        </div>
      </div>

      <el-tabs v-if="isAdmin" v-model="activeTab" class="report-tabs">
        <el-tab-pane label="报告列表" name="list" />
        <el-tab-pane :label="`未提交报告（${unsubmittedTotal}）`" name="unsubmitted" />
      </el-tabs>

      <template v-if="activeTab === 'list'">
        <div class="toolbar-left">
          <el-input
            v-model="filters.keyword"
            clearable
            placeholder="报告编号 / 关键字"
            class="keyword-input"
            @keyup.enter="handleSearch"
          >
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <el-select v-model="filters.status" clearable placeholder="报告状态" class="filter-select">
            <el-option
              v-for="option in REPORT_STATUS_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-select
            v-model="filters.farmId"
            clearable
            filterable
            placeholder="农场"
            class="filter-select wide"
          >
            <el-option v-for="farm in farmOptions" :key="farm.id" :label="farm.name" :value="farm.id" />
          </el-select>
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
        </div>

        <el-table v-loading="loading" :data="reports" stripe empty-text="暂无模拟报告">
          <el-table-column label="报告" min-width="170">
            <template #default="{ row }">
              <div class="cell-stack">
                <strong>{{ row.reportNo || `报告#${row.id}` }}</strong>
                <small>{{ row.farmName || '-' }}</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="reportStatusTag(row.status)" size="small">
                {{ reportStatusLabel(row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="预计 / 调整产量（kg）" width="175">
            <template #default="{ row }">
              <div class="cell-stack">
                <span>{{ formatNumber(row.totalExpectedYield) }} / {{ formatNumber(row.totalAdjustedYield) }}</span>
                <small v-if="row.totalAdjustedYield !== null && row.totalAdjustedYield !== undefined">
                  减产 {{ reductionPct(row) }}
                </small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="提交人 / 提交时间" min-width="160">
            <template #default="{ row }">
              <div class="cell-stack">
                <span>{{ row.submittedByName || row.submitterName || row.submittedBy || '-' }}</span>
                <small>{{ formatDateTimeShort(row.submittedAt) }}</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="审核人 / 审核时间" min-width="160">
            <template #default="{ row }">
              <div class="cell-stack">
                <span>{{ row.reviewedByName || row.reviewerName || row.reviewedBy || '-' }}</span>
                <small>{{ formatDateTimeShort(row.reviewedAt) }}</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="审核意见" min-width="150" show-overflow-tooltip>
            <template #default="{ row }">{{ row.reviewComment || '-' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="250" fixed="right">
            <template #default="{ row }">
              <div class="row-actions">
                <el-button link type="primary" @click="openDetail(row)">详情</el-button>
                <el-button
                  v-if="canEditReport && canEditStatus(row)"
                  link
                  type="primary"
                  @click="openSummaryDialog(row)"
                >
                  编辑摘要
                </el-button>
                <el-button
                  v-if="canSubmitReport && canEditStatus(row) && canSubmitRow(row)"
                  link
                  type="primary"
                  @click="submitReport(row)"
                >
                  提交审核
                </el-button>
                <el-button
                  v-if="isAdmin && canReview && row.status === 'pending_review'"
                  link
                  type="primary"
                  @click="openReview(row)"
                >
                  审核
                </el-button>
                <el-button
                  v-if="isAdmin && canRemind && row.status === 'draft'"
                  link
                  type="warning"
                  @click="remindReport(row)"
                >
                  提醒
                </el-button>
                <el-button
                  v-if="isAdmin && canDestroy && row.status === 'draft'"
                  link
                  type="danger"
                  @click="destroyReport(row)"
                >
                  销毁
                </el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination-bar">
          <el-pagination
            v-model:current-page="pagination.page"
            v-model:page-size="pagination.pageSize"
            :page-sizes="[10, 20, 50]"
            :total="total"
            layout="total, sizes, prev, pager, next, jumper"
            @size-change="handleSizeChange"
            @current-change="loadReports"
          />
        </div>
      </template>

      <template v-else>
        <p class="page-tip">
          以下为已完成模拟但尚未提交审核的报告草稿，可向负责人发送未提交提醒。
        </p>
        <el-table v-loading="unsubmittedLoading" :data="unsubmitted" stripe empty-text="暂无未提交报告">
          <el-table-column label="报告" min-width="180">
            <template #default="{ row }">
              <div class="cell-stack">
                <strong>{{ row.reportNo || `报告#${row.id}` }}</strong>
                <small>{{ row.farmName || '-' }} · 负责人 {{ row.ownerName || row.submittedByName || '-' }}</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="reportStatusTag(row.status)" size="small">
                {{ reportStatusLabel(row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="运行结束" width="150">
            <template #default="{ row }">{{ formatDateTimeShort(row.finishedAt || row.runFinishedAt || row.run?.finishedAt || row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="最近提醒" width="150">
            <template #default="{ row }">{{ formatDateTimeShort(row.lastRemindedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="170" fixed="right">
            <template #default="{ row }">
              <div class="row-actions">
                <el-button link type="primary" @click="openDetail(row)">详情</el-button>
                <el-button v-if="canRemind" link type="warning" @click="remindReport(row)">发送提醒</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
        <div class="pagination-bar">
          <el-pagination
            v-model:current-page="unsubmittedPagination.page"
            v-model:page-size="unsubmittedPagination.pageSize"
            :page-sizes="[10, 20, 50]"
            :total="unsubmittedTotal"
            layout="total, sizes, prev, pager, next, jumper"
            @size-change="handleUnsubmittedSizeChange"
            @current-change="loadUnsubmitted"
          />
        </div>
      </template>
    </el-card>

    <el-drawer v-model="detailVisible" title="模拟报告详情" size="760px" destroy-on-close>
      <div v-loading="detailLoading" class="detail-body">
        <template v-if="detailReport">
          <div class="detail-head">
            <div>
              <span class="eyebrow">模拟报告 #{{ detailReport.id }}</span>
              <h3>{{ detailReport.reportNo || `报告#${detailReport.id}` }}</h3>
              <p>
                {{ detailReport.farmName || '-' }} · {{ detailReport.climateName || detailRun.climateName || '-' }}
              </p>
            </div>
            <el-tag :type="reportStatusTag(detailReport.status)" effect="plain">
              {{ reportStatusLabel(detailReport.status) }}
            </el-tag>
          </div>

          <el-alert
            v-if="detailReport.status === 'rejected'"
            type="error"
            :closable="false"
            show-icon
            title="报告已被驳回"
            :description="detailReport.reviewComment || '请补充摘要后重新提交审核。'"
            class="detail-alert"
          />
          <el-alert
            v-if="detailReport.status === 'voided'"
            type="info"
            :closable="false"
            show-icon
            title="报告已作废"
            :description="detailReport.reviewComment || '作废报告不写统计、不生成自动采收。'"
            class="detail-alert"
          />
          <el-alert
            v-if="detailConflicts.length > 0 && detailReport.status === 'pending_review'"
            type="warning"
            :closable="false"
            show-icon
            :title="`存在 ${detailConflicts.length} 个批次采收冲突，通过审核时需逐批选择合并或追加`"
            class="detail-alert"
          />

          <div class="detail-actions">
            <el-button
              v-if="canEditReport && canEditStatus(detailReport)"
              size="small"
              @click="openSummaryDialog(detailReport)"
            >
              编辑摘要
            </el-button>
            <el-button
              v-if="canSubmitReport && canEditStatus(detailReport)"
              size="small"
              type="primary"
              @click="submitReport(detailReport)"
            >
              提交审核
            </el-button>
            <el-button
              v-if="isAdmin && canReview && detailReport.status === 'pending_review'"
              size="small"
              type="primary"
              @click="openReview(detailReport)"
            >
              审核报告
            </el-button>
            <el-button
              v-if="isAdmin && canRemind && detailReport.status === 'draft'"
              size="small"
              type="warning"
              plain
              @click="remindReport(detailReport)"
            >
              发送未提交提醒
            </el-button>
            <el-button
              v-if="isAdmin && canDestroy && detailReport.status === 'draft'"
              size="small"
              type="danger"
              plain
              @click="destroyReport(detailReport)"
            >
              销毁草稿
            </el-button>
          </div>

          <div class="summary-grid">
            <div>
              <span>预计总产量（kg）</span>
              <strong>{{ formatNumber(detailReport.totalExpectedYield) }}</strong>
            </div>
            <div>
              <span>调整总产量（kg）</span>
              <strong>{{ formatNumber(detailReport.totalAdjustedYield) }}</strong>
            </div>
            <div>
              <span>减产幅度</span>
              <strong>{{ reductionPct(detailReport) }}</strong>
            </div>
            <div>
              <span>随机种子</span>
              <strong>{{ detailRun.randomSeed ?? '-' }}</strong>
            </div>
            <div>
              <span>算法版本</span>
              <strong>{{ detailRun.algorithmVersion || '-' }}</strong>
            </div>
            <div>
              <span>推进模式</span>
              <strong>{{ simulationModeLabel(detailRun.mode) || '-' }}</strong>
            </div>
          </div>

          <section class="detail-section">
            <h4>报告摘要</h4>
            <p class="summary-text">{{ detailReport.summary || '暂无摘要，可在草稿/已驳回状态补充说明。' }}</p>
          </section>

          <section class="detail-section">
            <h4>基本信息</h4>
            <el-descriptions :column="2" border size="small">
              <el-descriptions-item label="关联运行">#{{ detailReport.runId ?? detailRun.id ?? '-' }}</el-descriptions-item>
              <el-descriptions-item label="配置版本">#{{ detailRun.configVersionId ?? detailReport.configVersionId ?? '-' }}</el-descriptions-item>
              <el-descriptions-item label="时间范围">
                {{ detailRun.baseDate || '-' }} ~ {{ detailRun.currentDate || '-' }}
              </el-descriptions-item>
              <el-descriptions-item label="推进进度">
                {{ detailRun.progressDays ?? 0 }} 天
                <template v-if="detailRun.durationDays">/ {{ detailRun.durationDays }} 天</template>
              </el-descriptions-item>
              <el-descriptions-item label="气候环境">
                {{ detailReport.climateName || detailRun.climateName || climateSnapshotText(detailRun) || '-' }}
              </el-descriptions-item>
              <el-descriptions-item label="提交人 / 时间">
                {{ detailReport.submittedByName || detailReport.submitterName || detailReport.submittedBy || '-' }} ·
                {{ formatDateTimeShort(detailReport.submittedAt) }}
              </el-descriptions-item>
              <el-descriptions-item label="审核人 / 时间">
                {{ detailReport.reviewedByName || detailReport.reviewerName || detailReport.reviewedBy || '-' }} ·
                {{ formatDateTimeShort(detailReport.reviewedAt) }}
              </el-descriptions-item>
              <el-descriptions-item label="最近提醒">
                {{ formatDateTimeShort(detailReport.lastRemindedAt) }}
              </el-descriptions-item>
              <el-descriptions-item label="审核意见" :span="2">
                {{ detailReport.reviewComment || '-' }}
              </el-descriptions-item>
            </el-descriptions>
          </section>

          <section class="detail-section">
            <h4>批次状态与产量</h4>
            <el-table :data="detailBatches" size="small" border empty-text="暂无批次快照">
              <el-table-column label="批次" min-width="150">
                <template #default="{ row }">
                  <div class="cell-stack">
                    <strong>{{ row.batchNo || row.batch?.batchNo || `批次#${row.batchId}` }}</strong>
                    <small>{{ row.batchName || row.batch?.batchName || row.cropName || '' }}</small>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="面积（亩）" width="90">
                <template #default="{ row }">{{ formatNumber(row.area) }}</template>
              </el-table-column>
              <el-table-column label="预计采收" width="102">
                <template #default="{ row }">{{ row.expectedHarvestDate || '-' }}</template>
              </el-table-column>
              <el-table-column label="生长状态" width="90">
                <template #default="{ row }">
                  <el-tag :type="growthStatusTag(row.growthStatus)" size="small">
                    {{ growthStatusLabel(row.growthStatus) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="风险状态" width="88">
                <template #default="{ row }">
                  <el-tag :type="riskStatusTag(row.riskStatus)" size="small">
                    {{ riskStatusLabel(row.riskStatus) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="预计产量(kg)" width="112">
                <template #default="{ row }">{{ formatNumber(row.expectedYield) }}</template>
              </el-table-column>
              <el-table-column label="调整产量(kg)" width="112">
                <template #default="{ row }">{{ formatNumber(row.adjustedYield) }}</template>
              </el-table-column>
              <el-table-column label="未处理预警" width="92">
                <template #default="{ row }">{{ row.unhandledWarningCount ?? '-' }}</template>
              </el-table-column>
            </el-table>
          </section>

          <section class="detail-section">
            <h4>预警事件与处理记录（{{ detailWarnings.length }}）</h4>
            <el-table :data="detailWarnings" size="small" border empty-text="本次运行没有预警记录">
              <el-table-column label="预警日期" width="100" prop="warningDate" />
              <el-table-column label="类型" width="95">
                <template #default="{ row }">
                  <el-tag :type="warningTypeTag(row.warningType)" size="small">
                    {{ warningTypeLabel(row.warningType) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="事件 / 指标" min-width="110">
                <template #default="{ row }">
                  {{
                    row.warningType === 'natural_hazard'
                      ? hazardLabel(row.hazardType)
                      : envMetricLabel(row.metric || row.metricKey)
                  }}
                </template>
              </el-table-column>
              <el-table-column label="状态" width="85">
                <template #default="{ row }">
                  <el-tag :type="warningStatusTag(row.status)" size="small">
                    {{ warningStatusLabel(row.status) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="影响产量" width="80">
                <template #default="{ row }">{{ row.affectsYield ? '是' : '否' }}</template>
              </el-table-column>
              <el-table-column label="处理方式 / 措施" min-width="150">
                <template #default="{ row }">
                  <div class="cell-stack">
                    <span>{{ row.handlingMode ? handlingModeLabel(row.handlingMode) : '-' }}</span>
                    <small>{{ row.handlingAction || '-' }}</small>
                  </div>
                </template>
              </el-table-column>
            </el-table>
          </section>

          <section class="detail-section">
            <h4>环境观测摘要（模拟）</h4>
            <template v-if="detailObservationSummary && detailObservationSummary.metrics.length > 0">
              <p class="page-tip">
                共 {{ detailObservationSummary.total ?? 0 }} 条模拟观测，按指标汇总如下（只读，由模拟运行生成）。
              </p>
              <el-table :data="detailObservationSummary.metrics" size="small" border>
                <el-table-column label="指标" width="100">
                  <template #default="{ row }">{{ envMetricLabel(row.metricKey) }}</template>
                </el-table-column>
                <el-table-column label="单位" width="80">
                  <template #default="{ row }">{{ row.unit || envMetricUnit(row.metricKey) }}</template>
                </el-table-column>
                <el-table-column label="观测条数" width="95">
                  <template #default="{ row }">{{ row.count }}</template>
                </el-table-column>
                <el-table-column label="最小值" width="105">
                  <template #default="{ row }">{{ formatNumber(row.min) }}</template>
                </el-table-column>
                <el-table-column label="最大值" width="105">
                  <template #default="{ row }">{{ formatNumber(row.max) }}</template>
                </el-table-column>
                <el-table-column label="平均值" min-width="105">
                  <template #default="{ row }">{{ formatNumber(row.avg) }}</template>
                </el-table-column>
              </el-table>
            </template>
            <el-table
              v-else-if="detailObservations.length > 0"
              :data="detailObservations.slice(0, 20)"
              size="small"
              border
            >
              <el-table-column label="模拟日期" width="105">
                <template #default="{ row }">{{ row.simDate || row.date || '-' }}</template>
              </el-table-column>
              <el-table-column label="区域" min-width="120">
                <template #default="{ row }">{{ row.regionName || row.regionDisplayName || '-' }}</template>
              </el-table-column>
              <el-table-column label="指标" width="95">
                <template #default="{ row }">{{ envMetricLabel(row.metricKey || row.metric) }}</template>
              </el-table-column>
              <el-table-column label="数值" width="120">
                <template #default="{ row }">
                  {{ formatNumber(row.value) }} {{ row.unit || envMetricUnit(row.metricKey || row.metric) }}
                </template>
              </el-table-column>
            </el-table>
            <el-empty
              v-else
              description="暂无环境观测摘要（可在“环境监测数据管理”查看完整观测）"
              :image-size="64"
            />
            <p v-if="detailObservations.length > 20" class="page-tip">
              仅展示前 20 条，共 {{ detailObservations.length }} 条。
            </p>
          </section>

          <section v-if="detailApprovals.length > 0" class="detail-section">
            <h4>审核记录</h4>
            <el-timeline>
              <el-timeline-item
                v-for="item in detailApprovals"
                :key="item.id || `${item.createdAt}-${item.status}`"
                :timestamp="formatDateTimeShort(item.reviewedAt || item.createdAt || item.submittedAt)"
                placement="top"
              >
                <div class="cell-stack">
                  <span>
                    <el-tag :type="approvalReviewStatusTag(item.status)" size="small">
                      {{ approvalReviewStatusLabel(item.status) }}
                    </el-tag>
                    {{ item.reviewerName || item.reviewedByName || item.submittedByName || '' }}
                  </span>
                  <small>{{ item.comment || item.reviewComment || '无意见' }}</small>
                </div>
              </el-timeline-item>
            </el-timeline>
          </section>
        </template>
        <el-empty v-else-if="!detailLoading" description="暂无报告信息" :image-size="80" />
      </div>
    </el-drawer>

    <el-dialog v-model="summaryVisible" title="编辑报告摘要" width="620px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="报告摘要">
          <el-input
            v-model="summaryForm.summary"
            type="textarea"
            :rows="6"
            maxlength="2000"
            show-word-limit
            placeholder="补充说明模拟结果、风险与处理情况；模拟数值结果已由运行冻结，不可修改。"
          />
        </el-form-item>
        <p class="form-tip">仅草稿或已驳回状态可补充摘要，并在下一次提交前完成。</p>
      </el-form>
      <template #footer>
        <el-button @click="summaryVisible = false">取消</el-button>
        <el-button type="primary" :loading="summarySaving" @click="saveSummary">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="reviewVisible" title="审核模拟报告" width="680px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="报告">
          <el-input :model-value="reviewTarget ? `${reviewTarget.reportNo || '报告#' + reviewTarget.id} · ${reviewTarget.farmName || ''}` : ''" disabled />
        </el-form-item>
        <el-form-item label="审核结论">
          <el-radio-group v-model="reviewForm.decision">
            <el-radio-button value="approve">通过</el-radio-button>
            <el-radio-button value="reject">驳回</el-radio-button>
            <el-radio-button value="void">作废</el-radio-button>
          </el-radio-group>
          <p class="field-hint">
            通过：生成/更新自动采收、写回统计、批次更新为已采收；驳回：退回用户补充后重新提交；作废：保留报告但运行置作废，不写统计、不生成自动采收。
          </p>
        </el-form-item>
        <el-form-item :label="reviewForm.decision === 'approve' ? '审核意见（选填）' : '驳回 / 作废原因（必填）'">
          <el-input
            v-model="reviewForm.comment"
            type="textarea"
            :rows="3"
            maxlength="1000"
            show-word-limit
            :placeholder="reviewForm.decision === 'approve' ? '选填' : '请填写原因，将通知提交人'"
          />
        </el-form-item>

        <template v-if="reviewForm.decision === 'approve'">
          <el-alert
            v-if="reviewConflicts.length > 0"
            type="warning"
            :closable="false"
            show-icon
            :title="`发现 ${reviewConflicts.length} 个批次存在采收冲突，通过前需逐批选择合并或追加`"
            class="review-alert"
          />
          <el-table v-if="reviewConflicts.length > 0" :data="reviewConflicts" size="small" border>
            <el-table-column label="批次" min-width="150">
              <template #default="{ row }">
                <div class="cell-stack">
                  <strong>{{ row.batchNo || row.batch?.batchNo || `批次#${row.batchId}` }}</strong>
                  <small>{{ row.batchName || row.cropName || '' }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="现有采收" width="110">
              <template #default="{ row }">
                <el-tag :type="harvestSourceTag(row.existingSource || row.source)" size="small">
                  {{ harvestSourceLabel(row.existingSource || row.source) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="现产量(kg)" width="100">
              <template #default="{ row }">{{ formatNumber(row.existingYield ?? row.yield) }}</template>
            </el-table-column>
            <el-table-column label="处理策略" width="150">
              <template #default="{ row }">
                <el-select v-model="row.resolution" size="small" style="width: 100%">
                  <el-option
                    v-for="option in resolutionOptions(row)"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                  />
                </el-select>
              </template>
            </el-table-column>
          </el-table>
          <p v-if="reviewConflicts.length > 0" class="field-hint">
            合并：更新现有最新采收记录为报告值；追加：保留现有记录并新增一条来源为模拟的自动采收记录；两种策略均不重复计量。
          </p>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button type="primary" :loading="reviewing" @click="submitReview">提交审核</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import * as simulationReportsApi from '@/api/simulationReports'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'
import { formatNumber, listOf, pageOf } from '@/utils/list'
import { loadFarmOptions } from '@/utils/options'
import {
  REPORT_STATUS_OPTIONS,
  approvalReviewStatusLabel,
  approvalReviewStatusTag,
  envMetricLabel,
  envMetricUnit,
  growthStatusLabel,
  growthStatusTag,
  handlingModeLabel,
  harvestSourceLabel,
  harvestSourceTag,
  hazardLabel,
  reportStatusLabel,
  reportStatusTag,
  riskStatusLabel,
  riskStatusTag,
  simulationModeLabel,
  warningStatusLabel,
  warningStatusTag,
  warningTypeLabel,
  warningTypeTag,
} from '@/utils/v2'
import { getSocket } from '@/utils/socket'

const route = useRoute()
const authStore = useAuthStore()
const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')
const menuPermission = computed(() => (isAdmin.value ? 'admin:reports' : 'user:reports'))

const activeTab = ref('list')
const loading = ref(false)
const reports = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({ keyword: '', status: '', farmId: null })
const farmOptions = ref([])

const unsubmittedLoading = ref(false)
const unsubmitted = ref([])
const unsubmittedTotal = ref(0)
const unsubmittedPagination = reactive({ page: 1, pageSize: 10 })

const detailVisible = ref(false)
const detailLoading = ref(false)
const detailRaw = ref(null)

const summaryVisible = ref(false)
const summarySaving = ref(false)
const summaryForm = reactive({ id: null, summary: '' })

const reviewVisible = ref(false)
const reviewing = ref(false)
const reviewTarget = ref(null)
const reviewForm = reactive({ decision: 'approve', comment: '' })
const reviewConflicts = ref([])

let socket = null
let reloadTimer = null

const canEditReport = computed(
  () => authStore.can('report:edit') || authStore.canAny([menuPermission.value]),
)
const canSubmitReport = computed(
  () => authStore.can('report:submit') || authStore.canAny([menuPermission.value]),
)
const canReview = computed(
  () => isAdmin.value && (authStore.can('report:review') || authStore.canAny([menuPermission.value])),
)
const canDestroy = computed(
  () => isAdmin.value && (authStore.can('report:destroy') || authStore.canAny([menuPermission.value])),
)
const canRemind = computed(
  () => isAdmin.value && (authStore.can('report:remind') || authStore.canAny([menuPermission.value])),
)

const detailReport = computed(() => {
  const raw = detailRaw.value
  if (!raw) return null
  return raw.report || raw.simulationReport || raw
})
const detailBundle = computed(() => {
  const raw = detailRaw.value || {}
  const report = detailReport.value || {}
  return {
    run: raw.run || raw.simulationRun || report.run || {},
    batches: listOf(raw.batches || raw.runBatches || report.batches || report.runBatches),
    warnings: listOf(raw.warnings || raw.simulationWarnings || report.warnings),
    observations: listOf(
      raw.observations || raw.environmentObservations || report.observations || raw.latestObservations,
    ),
    observationSummary: raw.observationsSummary || report.observationsSummary || null,
    approvals: listOf(raw.approvals || raw.approvalRequests || raw.approvalHistory || report.approvals),
    conflicts: listOf(
      raw.harvestConflicts || raw.conflicts || raw.harvestConflictBatches || report.harvestConflicts,
    ),
  }
})
const detailRun = computed(() => detailBundle.value.run || {})
const detailBatches = computed(() => detailBundle.value.batches)
const detailWarnings = computed(() => detailBundle.value.warnings)
const detailObservations = computed(() => detailBundle.value.observations)
const detailObservationSummary = computed(() => {
  const summary = detailBundle.value.observationSummary
  if (!summary) return null
  const metrics = listOf(summary.metrics || summary.items)
  return { ...summary, metrics }
})
const detailApprovals = computed(() => detailBundle.value.approvals)
const detailConflicts = computed(() => detailBundle.value.conflicts)

function canEditStatus(row) {
  return ['draft', 'rejected'].includes(row?.status)
}

function canSubmitRow(row) {
  return ['draft', 'rejected'].includes(row?.status)
}

function reductionPct(row) {
  const expected = Number(row.totalExpectedYield)
  const adjusted = Number(row.totalAdjustedYield)
  if (!Number.isFinite(expected) || expected <= 0) return '-'
  if (!Number.isFinite(adjusted)) return '-'
  return `${(((expected - adjusted) / expected) * 100).toFixed(2)}%`
}

function climateSnapshotText(run) {
  const snapshot = run?.climateSnapshot
  if (!snapshot) return ''
  if (typeof snapshot === 'string') {
    try {
      const parsed = JSON.parse(snapshot)
      return (
        parsed.name ||
        parsed.climateName ||
        parsed.locationName ||
        parsed.location?.name ||
        parsed.climate?.name ||
        snapshot.slice(0, 40)
      )
    } catch {
      return snapshot.slice(0, 40)
    }
  }
  return (
    snapshot.name ||
    snapshot.climateName ||
    snapshot.locationName ||
    snapshot.location?.name ||
    snapshot.climate?.name ||
    ''
  )
}

function buildParams() {
  const params = { page: pagination.page, pageSize: pagination.pageSize }
  if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
  if (filters.status) params.status = filters.status
  if (filters.farmId) params.farmId = filters.farmId
  return params
}

async function loadReports() {
  loading.value = true
  try {
    const data = await simulationReportsApi.listSimulationReports(buildParams())
    const page = pageOf(data, pagination.page, pagination.pageSize)
    reports.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载模拟报告失败')
  } finally {
    loading.value = false
  }
}

async function loadUnsubmitted() {
  if (!isAdmin.value) return
  unsubmittedLoading.value = true
  try {
    const data = await simulationReportsApi.listUnsubmittedReports({
      page: unsubmittedPagination.page,
      pageSize: unsubmittedPagination.pageSize,
    })
    const page = pageOf(data, unsubmittedPagination.page, unsubmittedPagination.pageSize)
    unsubmitted.value = page.list
    unsubmittedTotal.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载未提交报告失败')
  } finally {
    unsubmittedLoading.value = false
  }
}

async function refreshCurrent() {
  await Promise.all([
    loadReports(),
    isAdmin.value ? loadUnsubmitted() : Promise.resolve(),
  ])
}

function handleSearch() {
  pagination.page = 1
  loadReports()
}

function handleReset() {
  Object.assign(filters, { keyword: '', status: '', farmId: null })
  pagination.page = 1
  loadReports()
}

function handleSizeChange() {
  pagination.page = 1
  loadReports()
}

function handleUnsubmittedSizeChange() {
  unsubmittedPagination.page = 1
  loadUnsubmitted()
}

async function loadDetail(id) {
  detailLoading.value = true
  try {
    const data = await simulationReportsApi.getSimulationReport(id)
    detailRaw.value = data
    return data
  } catch (error) {
    ElMessage.error(error.message || '加载报告详情失败')
    return null
  } finally {
    detailLoading.value = false
  }
}

async function openDetail(row) {
  detailRaw.value = { report: row }
  detailVisible.value = true
  await loadDetail(row.id)
}

function openSummaryDialog(row) {
  summaryForm.id = row.id
  summaryForm.summary = detailReport.value?.id === row.id ? detailReport.value.summary || '' : row.summary || ''
  summaryVisible.value = true
}

async function saveSummary() {
  if (!summaryForm.id) return
  summarySaving.value = true
  try {
    await simulationReportsApi.updateSimulationReport(summaryForm.id, {
      summary: summaryForm.summary.trim(),
    })
    ElMessage.success('报告摘要已保存')
    summaryVisible.value = false
    await refreshCurrent()
    if (detailVisible.value && detailReport.value?.id === summaryForm.id) {
      await loadDetail(summaryForm.id)
    }
  } catch (error) {
    ElMessage.error(error.message || '保存摘要失败')
  } finally {
    summarySaving.value = false
  }
}

async function submitReport(row) {
  try {
    await ElMessageBox.confirm(
      `确定提交报告“${row.reportNo || '报告#' + row.id}”审核吗？提交后内容冻结，需管理员审核；驳回后可补充摘要重新提交。`,
      '提交报告审核',
      { type: 'warning', confirmButtonText: '提交审核', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await simulationReportsApi.submitSimulationReport(row.id)
    ElMessage.success('报告已提交审核')
    await refreshCurrent()
    if (detailVisible.value && detailReport.value?.id === row.id) {
      await loadDetail(row.id)
    }
  } catch (error) {
    ElMessage.error(error.message || '提交审核失败')
  }
}

function normalizeConflictRows(source) {
  return listOf(source).map((item) => {
    const records = listOf(item.records || item.existingRecords || item.harvestRecords)
    const first = records[0] || item.existingRecord || {}
    const allowed = Array.isArray(item.allowedResolutions) && item.allowedResolutions.length > 0
      ? item.allowedResolutions.filter((value) => ['merge', 'append'].includes(value))
      : ['merge', 'append']
    const usable = allowed.length > 0 ? allowed : ['merge', 'append']
    const preferred = usable.includes(item.resolution)
      ? item.resolution
      : usable[0]
    return {
      ...item,
      batchId: item.batchId ?? item.batch?.id ?? item.id,
      batchNo: item.batchNo || item.batch?.batchNo || '',
      batchName: item.batchName || item.batch?.batchName || item.cropName || '',
      existingSource: item.existingSource || first.source || item.source || '',
      existingYield: item.existingYield ?? first.yield ?? item.yield,
      existingCount: records.length,
      allowedResolutions: usable,
      resolution: preferred,
    }
  })
}

function resolutionOptions(row) {
  const labels = { merge: '合并（merge）', append: '追加（append）' }
  const allowed =
    Array.isArray(row.allowedResolutions) && row.allowedResolutions.length > 0
      ? row.allowedResolutions
      : ['merge', 'append']
  return allowed.map((value) => ({ value, label: labels[value] || value }))
}

function openReview(row) {
  reviewTarget.value = row
  reviewForm.decision = 'approve'
  reviewForm.comment = ''
  reviewConflicts.value =
    detailReport.value?.id === row.id ? normalizeConflictRows(detailConflicts.value) : []
  reviewVisible.value = true
}

function extractConflictList(error) {
  const data = error?.data || {}
  const candidates = [
    data.harvestConflicts,
    data.conflicts,
    data.harvestConflictBatches,
    data.batchConflicts,
    data.items,
    data.list,
  ]
  for (const candidate of candidates) {
    const rows = listOf(candidate)
    if (rows.length > 0) return rows
  }
  return []
}

async function submitReview() {
  if (!reviewTarget.value) return
  if (reviewForm.decision !== 'approve' && !reviewForm.comment.trim()) {
    ElMessage.warning('驳回或作废必须填写原因')
    return
  }
  if (
    reviewForm.decision === 'approve' &&
    reviewConflicts.value.some((item) => !['merge', 'append'].includes(item.resolution))
  ) {
    ElMessage.warning('请为每个冲突批次选择合并或追加策略')
    return
  }
  reviewing.value = true
  try {
    const payload = {
      decision: reviewForm.decision,
      comment: reviewForm.comment.trim(),
    }
    if (reviewForm.decision === 'approve' && reviewConflicts.value.length > 0) {
      payload.harvestConflicts = reviewConflicts.value.map((item) => ({
        batchId: item.batchId,
        resolution: item.resolution,
      }))
    }
    await simulationReportsApi.reviewSimulationReport(reviewTarget.value.id, payload)
    ElMessage.success(
      reviewForm.decision === 'approve'
        ? '报告已通过，自动采收已生成/更新'
        : reviewForm.decision === 'reject'
          ? '报告已驳回'
          : '报告已作废',
    )
    reviewVisible.value = false
    await refreshCurrent()
    if (detailVisible.value && detailReport.value?.id === reviewTarget.value.id) {
      await loadDetail(reviewTarget.value.id)
    }
  } catch (error) {
    if (
      reviewForm.decision === 'approve' &&
      (error.status === 409 || error.code === 40901 || error.code === '40901')
    ) {
      const conflicts = normalizeConflictRows(extractConflictList(error))
      if (conflicts.length > 0) {
        reviewConflicts.value = conflicts
        ElMessage.warning('检测到采收冲突，请逐批选择合并或追加后重新提交')
        return
      }
    }
    ElMessage.error(error.message || '审核失败，请稍后重试')
  } finally {
    reviewing.value = false
  }
}

async function remindReport(row) {
  try {
    await ElMessageBox.confirm(
      `确定向负责人发送报告“${row.reportNo || '报告#' + row.id}”的未提交提醒吗？`,
      '发送未提交提醒',
      { type: 'warning', confirmButtonText: '发送提醒', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await simulationReportsApi.remindSimulationReport(row.id)
    ElMessage.success('提醒已发送')
    await refreshCurrent()
    if (detailVisible.value && detailReport.value?.id === row.id) {
      await loadDetail(row.id)
    }
  } catch (error) {
    ElMessage.error(error.message || '发送提醒失败')
  }
}

async function destroyReport(row) {
  try {
    await ElMessageBox.confirm(
      `确定物理销毁报告草稿“${row.reportNo || '报告#' + row.id}”吗？仅管理员本人或管理端发起的草稿可销毁，销毁后报告删除且关联运行置作废，操作不可恢复。`,
      '销毁报告草稿',
      { type: 'warning', confirmButtonText: '确认销毁', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await simulationReportsApi.destroySimulationReport(row.id)
    ElMessage.success('报告草稿已销毁')
    await refreshCurrent()
    if (detailVisible.value && detailReport.value?.id === row.id) {
      detailVisible.value = false
      detailRaw.value = null
    }
  } catch (error) {
    ElMessage.error(error.message || '销毁失败，请稍后重试')
  }
}

function applyRealtimeRefresh() {
  if (reloadTimer) return
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    refreshCurrent()
    if (detailVisible.value && detailReport.value?.id) loadDetail(detailReport.value.id)
  }, 400)
}

watch(activeTab, (tab) => {
  if (tab === 'unsubmitted') loadUnsubmitted()
})

onMounted(async () => {
  if (route.query.status) filters.status = String(route.query.status)
  if (route.query.farmId) filters.farmId = Number(route.query.farmId)
  farmOptions.value = await loadFarmOptions().catch(() => [])
  await Promise.all([loadReports(), isAdmin.value ? loadUnsubmitted() : Promise.resolve()])
  if (route.query.reportId) {
    const reportId = Number(route.query.reportId)
    await openDetail({ id: reportId })
    if (route.query.action === 'review' && isAdmin.value && canReview.value) {
      const report = detailReport.value
      if (report?.status === 'pending_review') openReview(report)
    }
  }
  socket = getSocket()
  if (socket) {
    socket.on('report:submitted', applyRealtimeRefresh)
    socket.on('report:reviewed', applyRealtimeRefresh)
    socket.on('simulation:completed', applyRealtimeRefresh)
    socket.on('approval:update', applyRealtimeRefresh)
    socket.on('connect', applyRealtimeRefresh)
  }
})

onBeforeUnmount(() => {
  if (reloadTimer) {
    clearTimeout(reloadTimer)
    reloadTimer = null
  }
  if (socket) {
    socket.off('report:submitted', applyRealtimeRefresh)
    socket.off('report:reviewed', applyRealtimeRefresh)
    socket.off('simulation:completed', applyRealtimeRefresh)
    socket.off('approval:update', applyRealtimeRefresh)
    socket.off('connect', applyRealtimeRefresh)
  }
})
</script>

<style scoped>
.page-stack {
  display: grid;
  gap: 16px;
}

.page-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
}

.page-head strong {
  display: block;
  color: #204434;
  font-size: 15px;
}

.page-head small {
  display: block;
  margin-top: 4px;
  max-width: 760px;
  color: #91a197;
  font-size: 12px;
  line-height: 1.6;
}

.head-actions {
  display: flex;
  gap: 8px;
}

.report-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
}

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.keyword-input {
  width: 200px;
}

.filter-select {
  width: 130px;
}

.filter-select.wide {
  width: 170px;
}

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cell-stack strong,
.cell-stack span {
  color: #274836;
  font-size: 13px;
}

.cell-stack small {
  color: #91a197;
  font-size: 12px;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

.page-tip {
  margin: 8px 0 12px;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.7;
}

.detail-body {
  min-height: 240px;
  padding: 0 4px 18px;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid #edf2ee;
}

.eyebrow {
  color: #93a49a;
  font-size: 12px;
}

.detail-head h3 {
  margin: 6px 0 4px;
  color: #214330;
  font-size: 20px;
}

.detail-head p {
  margin: 0;
  color: #6d8275;
  font-size: 13px;
}

.detail-alert {
  margin-top: 12px;
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin: 14px 0;
}

.summary-grid > div {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 13px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f7faf7;
}

.summary-grid span {
  color: #8a9c91;
  font-size: 12px;
}

.summary-grid strong {
  color: #2b5a3e;
  font-size: 15px;
}

.detail-section {
  margin-top: 18px;
}

.detail-section h4 {
  margin: 0 0 10px;
  color: #254736;
  font-size: 14px;
  font-weight: 600;
}

.summary-text {
  margin: 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: #f7faf8;
  color: #53685c;
  font-size: 13px;
  line-height: 1.8;
  white-space: pre-wrap;
}

.form-tip,
.field-hint {
  margin: 6px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

.review-alert {
  margin-bottom: 10px;
}

@media (max-width: 900px) {
  .keyword-input,
  .filter-select,
  .filter-select.wide {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
