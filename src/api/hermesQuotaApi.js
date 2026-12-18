import http from '@/utils/http'

// 查询各账号 Hermes token 用量与额度(仅 lbwcc),date 格式 yyyy-MM-dd,不传则为今天
export const getHermesUsageApi = (date) => {
  return http.get('/lb-api/api/hermes/admin/usage', {
    params: date ? { date } : {}
  })
}

// 设置账号每日额度:null 恢复默认,-1 不限,0 禁用,正整数为自定义额度
export const setHermesQuotaApi = (userId, dailyLimit) => {
  return http.put(`/lb-api/api/hermes/admin/quota/${userId}`, { dailyLimit })
}
