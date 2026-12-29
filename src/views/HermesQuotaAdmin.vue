<template>
  <AppShell
    title="Hermes 额度管理"
    eyebrow="管理员"
    subtitle="查看各账号当日输出 token 用量，并定制每日额度。"
    active-section="tools"
  >
    <template #header-actions>
      <el-date-picker
        v-model="queryDate"
        type="date"
        value-format="YYYY-MM-DD"
        format="YYYY-MM-DD"
        placeholder="选择日期"
        :disabled-date="isFutureDate"
        :clearable="false"
        @change="loadUsage()"
      />
      <el-button :loading="loading" @click="loadUsage()">刷新</el-button>
    </template>

    <template v-if="isAdmin">
      <section class="summary-grid" v-reveal="{ y: 14, duration: 0.4 }">
        <div v-for="item in summaryItems" :key="item.label" class="summary-item">
          <div class="summary-label">{{ item.label }}</div>
          <div class="summary-value">{{ item.value }}</div>
          <div class="summary-sub">{{ item.sub }}</div>
        </div>
      </section>

      <section class="panel-card" v-reveal="{ y: 14, duration: 0.42, delay: 0.06 }">
        <div class="section-title">账号用量（{{ usage.date || '--' }}）</div>
        <p v-if="errorMsg" class="error-text">{{ errorMsg }}</p>

        <el-table :data="usage.list" v-loading="loading" stripe empty-text="暂无数据" style="width: 100%">
          <el-table-column label="账号" min-width="160">
            <template #default="{ row }">
              <div class="user-cell">
                <span class="user-name">{{ row.username }}</span>
                <el-tag v-if="row.owner" size="small" type="success">所有者</el-tag>
              </div>
              <div v-if="row.nickname" class="user-nick">{{ row.nickname }}</div>
            </template>
          </el-table-column>
          <el-table-column label="已用 token" min-width="130" align="right">
            <template #default="{ row }">{{ formatTokens(row.usedTokens) }}</template>
          </el-table-column>
          <el-table-column label="请求次数" min-width="90" align="right">
            <template #default="{ row }">{{ row.requestCount || 0 }}</template>
          </el-table-column>
          <el-table-column label="生效额度" min-width="130" align="right">
            <template #default="{ row }">{{ limitText(row) }}</template>
          </el-table-column>
          <el-table-column label="用量占比" min-width="180">
            <template #default="{ row }">
              <el-progress
                v-if="row.dailyLimit > 0"
                :percentage="percentOf(row)"
                :status="progressStatus(row)"
                :stroke-width="10"
                :format="(p) => formatPercent(p)"
              />
              <span v-else class="muted">{{ row.dailyLimit === 0 ? '已禁用' : '不限' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="额度来源" min-width="100">
            <template #default="{ row }">
              <el-tag v-if="row.owner" size="small" type="info">所有者</el-tag>
              <el-tag v-else-if="row.customLimit != null" size="small" type="warning">自定义</el-tag>
              <el-tag v-else size="small">默认</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="100" fixed="right">
            <template #default="{ row }">
              <el-button size="small" :disabled="row.owner" @click="openEdit(row)">设置额度</el-button>
            </template>
          </el-table-column>
        </el-table>
      </section>
    </template>

    <el-dialog
      v-model="dialogVisible"
      :title="`设置额度：${editTarget?.username || ''}`"
      width="460px"
      :close-on-click-modal="false"
    >
      <el-form label-width="90px" @submit.prevent>
        <el-form-item label="额度模式">
          <el-radio-group v-model="form.mode">
            <el-radio value="default">默认（{{ formatTokens(usage.defaultDailyLimit) }}）</el-radio>
            <el-radio value="custom">自定义</el-radio>
            <el-radio value="unlimited">不限</el-radio>
            <el-radio value="disabled">禁用</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="form.mode === 'custom'" label="每日额度">
          <div class="custom-limit">
            <el-input-number v-model="form.value" :min="1" :step="100000" :precision="0" controls-position="right" />
            <div class="preset-row">
              <el-button size="small" @click="form.value = 500000">500K</el-button>
              <el-button size="small" @click="form.value = 1000000">1M</el-button>
              <el-button size="small" @click="form.value = 5000000">5M</el-button>
            </div>
          </div>
        </el-form-item>
        <p class="dialog-tip">额度按每日输出 token 计，数值为本地估算；已用量达到额度后下一次请求会被拒绝。</p>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitQuota">保存</el-button>
      </template>
    </el-dialog>
  </AppShell>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import AppShell from '@/components/AppShell.vue'
import { isFrontendAdmin } from '@/utils/auth'
import { getHermesUsageApi, setHermesQuotaApi } from '@/api/hermesQuotaApi'

const router = useRouter()

// 仅 lbwcc 可用,路由守卫之外页面内再校验一次
const isAdmin = isFrontendAdmin()

const loading = ref(false)
const saving = ref(false)
const errorMsg = ref('')
const queryDate = ref('')
const usage = reactive({ date: '', defaultDailyLimit: 1000000, list: [] })

const dialogVisible = ref(false)
const editTarget = ref(null)
const form = reactive({ mode: 'default', value: 1000000 })

const isFutureDate = (date) => date.getTime() > Date.now()

const formatTokens = (n) => {
  const num = Number(n) || 0
  if (num >= 1000000) return `${(num / 1000000).toFixed(2)}M`
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`
  return String(num)
}

const limitText = (row) => {
  if (row.owner || row.dailyLimit === -1) return '不限'
  if (row.dailyLimit === 0) return '已禁用'
  return formatTokens(row.dailyLimit)
}

const percentOf = (row) => {
  const limit = Number(row.dailyLimit) || 0
  const used = Number(row.usedTokens) || 0
  if (!(limit > 0) || !(used > 0)) return 0
  // 保留两位小数，避免小用量/大额度（如 6K/1M=0.6%）被 Math.round 抹成 0
  return Math.min(100, Math.round((used / limit) * 10000) / 100)
}

const formatPercent = (p) => {
  const num = Number(p) || 0
  if (num === 0) return '0%'
  if (num < 0.1) return '<0.1%'
  return `${Number(num.toFixed(1))}%`
}

const progressStatus = (row) => {
  const percent = percentOf(row)
  if (percent >= 100) return 'exception'
  if (percent >= 80) return 'warning'
  return ''
}

const summaryItems = computed(() => {
  const list = usage.list
  const totalUsed = list.reduce((sum, row) => sum + (row.usedTokens || 0), 0)
  const totalRequests = list.reduce((sum, row) => sum + (row.requestCount || 0), 0)
  const activeCount = list.filter((row) => (row.usedTokens || 0) > 0 || (row.requestCount || 0) > 0).length
  const overCount = list.filter((row) => row.dailyLimit >= 0 && (row.usedTokens || 0) >= row.dailyLimit && !row.owner).length
  return [
    { label: '默认每日额度', value: formatTokens(usage.defaultDailyLimit), sub: '未自定义账号适用' },
    { label: '当日总输出', value: formatTokens(totalUsed), sub: `${totalRequests} 次请求` },
    { label: '活跃账号', value: String(activeCount), sub: `共 ${list.length} 个账号` },
    { label: '已超额账号', value: String(overCount), sub: '再次请求将被拒绝' }
  ]
})

const loadUsage = async () => {
  errorMsg.value = ''
  loading.value = true
  try {
    const res = await getHermesUsageApi(queryDate.value)
    if (res?.data?.code === 200 && res.data.data) {
      const data = res.data.data
      usage.date = data.date || ''
      usage.defaultDailyLimit = data.defaultDailyLimit ?? 1000000
      usage.list = Array.isArray(data.list) ? data.list : []
      queryDate.value = usage.date
      return
    }
    errorMsg.value = res?.data?.message || '获取用量失败'
  } catch (error) {
    errorMsg.value = error?.response?.data?.message || '获取用量失败'
  } finally {
    loading.value = false
  }
}

const openEdit = (row) => {
  editTarget.value = row
  form.value = usage.defaultDailyLimit || 1000000
  if (row.customLimit == null) {
    form.mode = 'default'
  } else if (row.customLimit === -1) {
    form.mode = 'unlimited'
  } else if (row.customLimit === 0) {
    form.mode = 'disabled'
  } else {
    form.mode = 'custom'
    form.value = row.customLimit
  }
  dialogVisible.value = true
}

const submitQuota = async () => {
  if (!editTarget.value) return

  // 默认 -> null,不限 -> -1,禁用 -> 0,自定义 -> 正整数
  let dailyLimit = null
  if (form.mode === 'unlimited') {
    dailyLimit = -1
  } else if (form.mode === 'disabled') {
    dailyLimit = 0
  } else if (form.mode === 'custom') {
    if (!Number.isInteger(form.value) || form.value < 1) {
      ElMessage.warning('请输入大于 0 的整数额度')
      return
    }
    dailyLimit = form.value
  }

  saving.value = true
  try {
    const res = await setHermesQuotaApi(editTarget.value.userId, dailyLimit)
    if (res?.data?.code !== 200) {
      ElMessage.error(res?.data?.message || '保存失败')
      return
    }
    ElMessage.success('额度已更新')
    dialogVisible.value = false
    await loadUsage()
  } catch (error) {
    ElMessage.error(error?.response?.data?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  if (!isAdmin) {
    ElMessage.error('仅 lbwcc 账号可访问 Hermes 额度管理')
    router.replace('/tools')
    return
  }
  loadUsage()
})
</script>

<style scoped>
.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.summary-item {
  background: var(--canvas, #fff);
  border: 1px solid var(--hairline, #e0e0e0);
  border-radius: 14px;
  padding: 14px 16px;
}

.summary-label {
  color: #6e6e73;
  font-size: 13px;
}

.summary-value {
  margin-top: 6px;
  color: #1d1d1f;
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.3px;
}

.summary-sub {
  margin-top: 2px;
  color: #86868b;
  font-size: 12px;
}

.panel-card {
  background: var(--canvas, #fff);
  border: 1px solid var(--hairline, #e0e0e0);
  border-radius: 18px;
  padding: 20px;
  box-shadow: 0 8px 26px rgba(0, 0, 0, 0.08);
}

.section-title {
  margin-bottom: 12px;
  color: var(--primary, #0066cc);
  font-size: 15px;
  font-weight: 600;
}

.user-cell {
  display: flex;
  align-items: center;
  gap: 6px;
}

.user-name {
  font-weight: 600;
  color: #1d1d1f;
}

.user-nick {
  margin-top: 2px;
  color: #86868b;
  font-size: 12px;
}

.muted {
  color: #86868b;
}

.error-text {
  margin: 0 0 10px;
  color: #b84040;
}

.custom-limit {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.preset-row {
  display: flex;
  gap: 8px;
}

.dialog-tip {
  margin: 4px 0 0;
  color: #86868b;
  font-size: 12px;
  line-height: 1.5;
}

@media (max-width: 900px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
