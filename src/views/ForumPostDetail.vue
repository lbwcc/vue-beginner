<template>
  <div ref="detailMotionRoot" class="detail-page">
    <div ref="topSentinelRef" class="detail-top-sentinel"></div>
    <header class="detail-topbar">
      <button class="back-btn" type="button" @click="goBack">返回</button>
      <!-- <div class="top-actions">
        <button class="follow-btn" type="button">+ 关注</button>
        <button class="share-btn" type="button">⤴</button>
      </div> -->
    </header>

    <main class="detail-content" :class="{ 'is-loading': !post }">
      <section class="post-main" v-if="post">
        <div class="author-row clickable" @click="goUserProfile(post.userId)">
          <img v-if="post.authorAvatarUrl" class="avatar-image" :src="post.authorAvatarUrl" alt="头像" />
          <div v-else class="avatar">{{ getNameInitial(post.authorName) }}</div>
          <div>
            <div class="author-name">{{ post.authorName || ('用户' + post.userId) }}</div>
            <div class="time-text">{{ formatTime(post.createTime) }}</div>
          </div>
        </div>

        <h1 class="post-title">{{ post.title }}</h1>

        <div
          v-if="post.imageItems && post.imageItems.length"
          class="media-grid"
          :class="{ 'single-image': post.imageItems.length === 1 }"
        >
          <div
            v-for="(imageItem, index) in post.imageItems"
            :key="`${post.id}-${index}`"
            class="media-item"
          >
            <el-image
              :src="imageItem.thumbnailUrl || imageItem.url"
              :preview-src-list="post.imageItems.map(i => i.url || i.thumbnailUrl).filter(Boolean)"
              preview-teleported
              :fit="post.imageItems.length === 1 ? 'contain' : 'cover'"
              lazy
              @error="onDetailImageError($event, imageItem)"
            />
          </div>
        </div>

        <div class="post-text"><RichTextViewer :content="post.content" /></div>

        <div class="post-tags">
          <span class="tag">{{ post.category || '默认分类' }}</span>
          <span class="tag subtle">{{ visibilityText(post.visibility) }}</span>
        </div>

        <div class="post-meta">浏览 {{ post.viewCount }} · 发布于 {{ formatTime(post.createTime) }}</div>
      </section>

      <section v-else class="post-main skeleton-panel">
        <div class="author-row">
          <div class="avatar skeleton-block"></div>
          <div class="skeleton-stack">
            <div class="skeleton-line skeleton-line-lg"></div>
            <div class="skeleton-line skeleton-line-sm"></div>
          </div>
        </div>
        <div class="skeleton-line skeleton-line-title"></div>
        <div class="media-grid single-image skeleton-media-grid">
          <div class="media-item skeleton-block"></div>
        </div>
        <div class="skeleton-copy">
          <div class="skeleton-line"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line skeleton-line-short"></div>
        </div>
        <div class="post-tags">
          <span class="tag skeleton-pill"></span>
          <span class="tag subtle skeleton-pill"></span>
        </div>
        <div class="post-meta skeleton-line skeleton-line-meta"></div>
      </section>

      <aside class="comment-sidebar">
        <section ref="commentSectionRef" class="comment-section">
        <h2>全部评论 {{ commentTotal }}</h2>

        <div v-for="comment in commentList" :key="comment.id" class="comment-card">
          <div class="comment-head">
            <div class="comment-user">
              <img
                v-if="comment.authorAvatarUrl"
                class="comment-avatar-image"
                :src="comment.authorAvatarUrl"
                alt="头像"
              />
              <div v-else class="comment-avatar">{{ getNameInitial(comment.authorName) }}</div>
              <div class="comment-user-text">
                <div class="comment-name">{{ comment.authorName || ('用户' + comment.userId) }}</div>
                <div class="comment-time">{{ formatTime(comment.createTime) }}</div>
              </div>
            </div>
            <div class="comment-head-right">
              <div class="comment-like-chip">👍 {{ comment.likeCount || 0 }}</div>
              <el-button v-if="comment.canDelete" link type="danger" @click="removeComment(comment)">删除</el-button>
            </div>
          </div>

          <div class="comment-body">{{ commentText(comment.content) }}</div>
          <div v-if="commentImages(comment.content).length" class="floating-comment-images">
            <el-image v-for="(url, index) in commentImages(comment.content)" :key="index" :src="url" :preview-src-list="commentImages(comment.content)" :initial-index="index" preview-teleported fit="cover" class="comment-attached-image" />
          </div>

          <div v-if="flattenReplies(comment.children || []).length" class="reply-preview">
            <div
              v-for="child in visibleReplies(comment)"
              :key="child.id"
              class="reply-item"
              :style="{ marginLeft: `${Math.min(child.depth * 12, 36)}px` }"
            >
              <div class="reply-line">
                <span class="reply-author">{{ child.authorName || ('用户' + child.userId) }}</span>
                <span>：{{ commentText(child.content) }}</span>
              </div>
              <div v-if="commentImages(child.content).length" class="floating-comment-images">
                <el-image v-for="(url, index) in commentImages(child.content)" :key="index" :src="url" :preview-src-list="commentImages(child.content)" :initial-index="index" preview-teleported fit="cover" class="comment-attached-image" />
              </div>
              <div class="reply-actions">
                <button class="mini-btn" type="button" @click="startReply(child)">回复</button>
                <button v-if="child.canDelete" class="mini-btn danger" type="button" @click="removeComment(child)">
                  删除
                </button>
              </div>
            </div>
            <button
              v-if="flattenReplies(comment.children || []).length > 2"
              class="reply-more"
              type="button"
              @click="toggleReplies(comment.id)"
            >
              {{ expandedReplyMap[comment.id] ? '收起回复' : `展开全部 ${flattenReplies(comment.children || []).length} 条回复` }}
            </button>
          </div>

          <div class="comment-actions">
            <button class="text-btn" type="button" @click="startReply(comment)">回复</button>
          </div>
        </div>

        <template v-if="post">
          <div v-if="!commentList.length" class="empty">暂无评论</div>
        </template>
        <template v-else>
          <div class="comment-card skeleton-comment-card" v-for="n in 2" :key="`comment-skeleton-${n}`">
            <div class="comment-head">
              <div class="comment-user">
                <div class="comment-avatar skeleton-block"></div>
                <div class="comment-user-text">
                  <div class="skeleton-line skeleton-line-lg"></div>
                  <div class="skeleton-line skeleton-line-sm"></div>
                </div>
              </div>
              <div class="comment-like-chip skeleton-chip"></div>
            </div>
            <div class="comment-body skeleton-body"></div>
            <div class="comment-actions">
              <button class="text-btn skeleton-btn" type="button" disabled>回复</button>
            </div>
          </div>
        </template>

        <div class="comment-pager" v-if="commentTotal > commentPageSize">
          <el-pagination
            small
            background
            layout="prev, pager, next"
            :current-page="commentPage"
            :page-size="commentPageSize"
            :total="commentTotal"
            @current-change="handleCommentPageChange"
          />
        </div>
        </section>

        <!-- 评论区下方的占位空间，用于悬浮按钮 -->
        <div class="comment-placeholder"></div>
      </aside>
      </main>

      <!-- 右下角悬浮按钮组 -->
      <div class="floating-actions">
        <button
          class="floating-btn like-action-btn"
          type="button"
          @click="handleLikeClick"
          @mouseenter="handleIconHover($event, true)"
          @mouseleave="handleIconHover($event, false)"
          :class="{ liked: post?.likedByMe }"
          :aria-label="post?.likedByMe ? '已点赞' : '点赞'"
          :title="post?.likedByMe ? '已点赞' : '点赞'"
        >
          <svg class="action-icon like-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path class="like-fill" d="M12 21.35 10.55 20.03C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 17.5 3 20.58 3 23 5.42 23 8.5c0 3.78-3.4 6.86-8.55 11.54Z"/>
            <path class="like-outline" d="M12 21.35 10.55 20.03C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 17.5 3 20.58 3 23 5.42 23 8.5c0 3.78-3.4 6.86-8.55 11.54Z"/>
            <path class="like-spark" d="M20 2.2 20.32 3.48 21.6 3.8 20.32 4.12 20 5.4 19.68 4.12 18.4 3.8 19.68 3.48Z"/>
          </svg>
        </button>

        <Transition name="comment-toggle" mode="out-in" @after-enter="focusCommentControl">
        <form
          v-if="post && showFloatingCommentInput"
          key="composer"
          class="floating-comment-panel"
          aria-label="评论输入框"
          @submit.prevent="submitComment"
          @keydown.esc="closeCommentInput"
        >
          <div class="floating-comment-header">
            <strong>{{ replyTarget ? '回复 ' + (replyTarget.authorName || '用户') : '发表评论' }}</strong>
            <button type="button" class="text-btn" @click="closeCommentInput">收起</button>
          </div>
          <button v-if="replyTarget" type="button" class="text-btn" @click="cancelReplyTarget">取消回复</button>
          <textarea ref="commentTextareaRef" v-model="commentDraft" class="floating-comment-textarea" aria-label="评论内容" placeholder="写下你的评论，也可以添加图片…" :disabled="submittingComment" />
          <div v-if="uploadedImages.length" class="floating-comment-images">
            <div v-for="(image, index) in uploadedImages" :key="image.previewUrl" class="floating-comment-image">
              <img :src="image.previewUrl" alt="待发送的评论图片" />
              <button type="button" :aria-label="`移除第 ${index + 1} 张图片`" :disabled="submittingComment || uploadingImages" @click="removeUploadedImage(index)">×</button>
            </div>
          </div>
          <div class="floating-comment-footer">
            <label class="floating-image-picker">
              {{ uploadingImages ? '上传中…' : `添加图片 ${uploadedImages.length}/9` }}
              <input type="file" accept="image/*" multiple :disabled="uploadingImages || submittingComment || uploadedImages.length >= 9" @change="handleImageUpload" />
            </label>
            <button class="floating-comment-submit" type="submit" :disabled="uploadingImages || submittingComment || (!commentDraft.trim() && !uploadedImages.length)">{{ submittingComment ? '发送中…' : '发送' }}</button>
          </div>
        </form>
        <button
          v-else-if="post"
          key="comment-button"
          ref="commentInputRef"
          class="floating-btn comment-action-btn"
          type="button"
          @click="scrollToCommentInput"
          :aria-label="replyTarget ? '编辑回复' : '发表评论'"
          :title="replyTarget ? '编辑回复' : '发表评论'"
        >
          <svg class="action-icon comment-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path class="comment-fill comment-outline" d="M7 4h10a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H9l-5 3v-5a4 4 0 0 1-1-2V8a4 4 0 0 1 4-4Z"/>
            <circle class="comment-dot" cx="8" cy="11" r="1"/>
            <circle class="comment-dot" cx="12" cy="11" r="1"/>
            <circle class="comment-dot" cx="16" cy="11" r="1"/>
          </svg>
          <span class="floating-badge" v-if="replyTarget">编辑</span>
        </button>
        </Transition>

        <button
          class="floating-btn back-to-top-btn"
          type="button"
          @click="backToTop"
          @mouseenter="animateBackToTopHover($event, true)"
          @mouseleave="animateBackToTopHover($event, false)"
          :class="{ 'visible': showBackToTop }"
          aria-label="返回顶部"
          title="返回顶部"
        >
          <svg class="action-icon back-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path class="back-fill" d="M12 4l-8 8h6v8h4v-8h6z"/>
          </svg>
        </button>
      </div>

  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import RichTextViewer from '@/components/RichTextViewer.vue'
import {
  addForumCommentApi,
  deleteForumCommentApi,
  getForumPostDetailApi,
  likeForumPostApi,
  listForumCommentsApi,
} from '@/api/forumApi'
import { normalizeFileUrl } from '@/utils/fileUrl'
import { parsePostMixedV2, POST_MIXED_V2_PREFIX } from '@/utils/postContent'
import { uploadFileApi } from '@/api/fileApi'
import { gsap, prefersReducedMotion } from '@/plugins/gsapMotion'

const route = useRoute()
const router = useRouter()
const detailMotionRoot = ref(null)
let detailMotionCtx = null

const postId = computed(() => Number(route.params.id))
const post = ref(null)

const commentList = ref([])
const commentTotal = ref(0)
const commentPage = ref(1)
const commentPageSize = ref(5)

const commentInputRef = ref(null)
const commentTextareaRef = ref(null)
const commentDraft = ref('')
const replyTarget = ref(null)
const uploadedImages = ref([])
const expandedReplyMap = ref({})
const commentSectionRef = ref(null)
const isMobile = ref(false)
const floatingActionsRef = ref(null)
const showFloatingCommentInput = ref(false)
const showBackToTop = ref(false)
const topSentinelRef = ref(null)

const backToTop = () => {
  // 尝试所有可能的滚动容器
  const containers = [document.documentElement, document.body, document.getElementById('app')]
  for (const el of containers) {
    if (el && el.scrollTop > 0) {
      el.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

let topSentinelObserver = null

const checkMobile = () => {
  isMobile.value = window.innerWidth <= 768
}

const uploadingImages = ref(false)
const submittingComment = ref(false)

const focusCommentControl = () => {
  const control = showFloatingCommentInput.value ? commentTextareaRef.value : commentInputRef.value
  control?.focus({ preventScroll: true })
}

const scrollToCommentInput = () => {
  if (showFloatingCommentInput.value) {
    nextTick(focusCommentControl)
  } else {
    showFloatingCommentInput.value = true
  }
}

const closeCommentInput = () => {
  showFloatingCommentInput.value = false
}

const resolveImageMeta = (item) => {
  if (typeof item === 'string') {
    const url = normalizeFileUrl(String(item || '').trim())
    return url ? { url, thumbnailUrl: url } : null
  }
  if (item && typeof item === 'object') {
    const url = normalizeFileUrl(String(item.url || item.originalUrl || item.src || '').trim())
    if (!url) {
      return null
    }
    const thumbnailUrl = normalizeFileUrl(String(item.thumbnailUrl || item.thumbUrl || '').trim()) || url
    return { url, thumbnailUrl }
  }
  return null
}

// 从HTML内容中提取纯文本
const extractPlainText = (content) => {
  if (!content) return ''
  // 移除HTML标签
  const plainText = String(content)
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim()
  return plainText
}

const parsePostContent = (rawContent) => {
  const source = String(rawContent || '')
  // V2 格式由 RichTextViewer 统一渲染图片，此处不提取 imageItems 避免重复
  const v2 = parsePostMixedV2(source)
  if (v2) {
    return { text: v2.textBlocks.join('\n'), imageItems: [] }
  }
  const imageItemsFromMarkdown = [...source.matchAll(/!\[[^\]]*\]\((?:<([^>]+)>|([^\s)]+))(?:\s+["'][^"']*["'])?\)/g)]
    .map((match) => resolveImageMeta(match?.[1] || match?.[2]))
    .filter(Boolean)

  const imageItems = imageItemsFromMarkdown.length
    ? imageItemsFromMarkdown
    : (source.match(/https?:\/\/[^\s)"',}\]]+/g) || [])
    .map((item) => resolveImageMeta(item))
    .filter(Boolean)
  const text = source
    .replace(/!\[[^\]]*\]\((?:<[^>]+>|[^\s)]+)(?:\s+["'][^"']*["'])?\)/g, ' ')
    .replace(/https?:\/\/[^\s)"',}\]]+/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { text, imageItems }
}

const displayContent = (content) => {
  const text = parsePostContent(content).text
  // 如果是HTML内容，提取纯文本；否则返回原文本
  return extractPlainText(text)
}

const getPostImageItems = (content) => {
  return parsePostContent(content).imageItems
}

const getPostImages = (content) => {
  return getPostImageItems(content).map((item) => item.url).filter(Boolean)
}

const onDetailImageError = (evt, item) => {
  try {
    const el = evt?.target
    if (!el) return
    const fallback = item?.thumbnailUrl || ''
    if (fallback && el.src !== fallback) {
      el.src = fallback
    } else {
      el.src = ''
    }
  } catch {}
}

// image preview handled by Element Plus `el-image`

const unwrap = (res) => {
  return res?.data?.data ?? res?.data ?? null
}

const loadPost = async () => {
  const data = unwrap(await getForumPostDetailApi(postId.value))
  post.value = data
    ? {
      ...data,
      authorAvatarUrl: normalizeFileUrl(data.authorAvatarUrl),
      imageItems: parsePostContent(data.content).imageItems || [],
    }
    : null
}

const loadComments = async (page = commentPage.value) => {
  const data = unwrap(await listForumCommentsApi(postId.value, { page, pageSize: commentPageSize.value }))
  const list = Array.isArray(data?.list) ? data.list : []
  commentList.value = list.map((item) => ({
    ...item,
    authorAvatarUrl: normalizeFileUrl(item?.authorAvatarUrl),
  }))
  commentTotal.value = Number(data?.total || 0)
  commentPage.value = Number(data?.page || page)
}

const goBack = () => {
  if (window.history.length > 1) {
    router.back()
    return
  }
  router.replace('/forum-square')
}

const goUserProfile = (userId) => {
  router.push(`/users/${userId}`)
}

const getActionSvg = (eventOrEl) => {
  const buttonEl = eventOrEl?.currentTarget || eventOrEl
  if (!(buttonEl instanceof Element)) {
    return null
  }
  return buttonEl.querySelector('svg.action-icon')
}

const animateBackToTopHover = (eventOrEl, entering) => {
  if (prefersReducedMotion()) return
  const svg = getActionSvg(eventOrEl)
  if (!svg) return
  gsap.killTweensOf(svg)
  gsap.to(svg, {
    scale: entering ? 1.2 : 1,
    duration: entering ? 0.2 : 0.15,
    ease: entering ? 'back.out(2)' : 'power2.out',
    transformOrigin: '50% 50%',
  })
}

const animateIconHover = (eventOrEl, entering) => {
  if (prefersReducedMotion()) return
  const svg = getActionSvg(eventOrEl)
  if (!svg) return
  gsap.killTweensOf(svg)
  gsap.to(svg, {
    scale: entering ? 1.18 : 1,
    duration: entering ? 0.22 : 0.18,
    ease: entering ? 'back.out(2)' : 'power2.out',
    transformOrigin: '50% 50%',
  })
}

const animateIconTap = (eventOrEl, { liked = false } = {}) => {
  if (prefersReducedMotion()) return
  const svg = getActionSvg(eventOrEl)
  if (!svg) return
  gsap.killTweensOf(svg)

  if (liked) {
    gsap.timeline({ defaults: { transformOrigin: '50% 50%' } })
      .fromTo(svg, { scale: 1 }, { scale: 1.4, duration: 0.13, ease: 'power3.out' })
      .to(svg, { scale: 0.84, duration: 0.1, ease: 'power2.in' })
      .to(svg, { scale: 1, duration: 0.46, ease: 'elastic.out(1.1, 0.42)' })
  } else {
    gsap.timeline({ defaults: { transformOrigin: '50% 50%' } })
      .fromTo(svg, { scale: 1 }, { scale: 1.22, duration: 0.12, ease: 'power2.out' })
      .to(svg, { scale: 1, duration: 0.26, ease: 'back.out(2.5)' })
  }
}

const handleIconHover = (event, entering) => {
  animateIconHover(event, entering)
}

const likePost = async () => {
  await likeForumPostApi(postId.value)
  await loadPost()
}

const handleLikeClick = async (event) => {
  if (post.value?.likedByMe) {
    animateIconTap(event, { liked: false })
    ElMessage.info('你已经点过赞了')
    return
  }
  animateIconTap(event, { liked: true })
  await likePost()
}


const startReply = (comment) => {
  replyTarget.value = comment
  scrollToCommentInput()
}

const flattenReplies = (children, depth = 1) => {
  const list = []
  for (const item of children || []) {
    list.push({ ...item, depth })
    if (Array.isArray(item.children) && item.children.length) {
      list.push(...flattenReplies(item.children, depth + 1))
    }
  }
  return list
}

const visibleReplies = (comment) => {
  const all = flattenReplies(comment.children || [])
  if (expandedReplyMap.value[comment.id]) {
    return all
  }
  return all.slice(0, 2)
}

const toggleReplies = (commentId) => {
  expandedReplyMap.value = {
    ...expandedReplyMap.value,
    [commentId]: !expandedReplyMap.value[commentId],
  }
}

const handleImageUpload = async (event) => {
  const files = event.target.files
  if (!files || files.length === 0) return

  const imageFiles = Array.from(files).filter(file => file.type.startsWith('image/'))
  if (imageFiles.length === 0) {
    ElMessage.warning('请选择图片文件')
    return
  }

  // 限制上传数量
  if (uploadedImages.value.length + imageFiles.length > 9) {
    ElMessage.warning('最多上传9张图片')
    return
  }

  uploadingImages.value = true
  const loading = ElMessage.info({
    message: `正在上传 ${imageFiles.length} 张图片...`,
    duration: 0,
  })

  try {
    const newImages = []
    for (const file of imageFiles) {
      const formData = new FormData()
      formData.append('file', file)

      const res = await uploadFileApi(formData)
      const url = res?.data?.url || res?.url || res?.data?.data?.url
      if (!url) throw new Error('上传接口未返回图片地址')
      uploadedImages.value.push({ url, previewUrl: URL.createObjectURL(file) })
      newImages.push(url)
    }
    ElMessage.success(`上传成功 ${newImages.length} 张图片`)
  } catch (err) {
    ElMessage.error('图片上传失败，请重试')
  } finally {
    loading.close()
    uploadingImages.value = false
    event.target.value = ''
  }
}

const cancelComment = () => {
  commentDraft.value = ''
  replyTarget.value = null
  uploadedImages.value.forEach(image => URL.revokeObjectURL(image.previewUrl))
  uploadedImages.value = []
}

const removeUploadedImage = (index) => {
  const img = uploadedImages.value[index]
  if (img.previewUrl) {
    URL.revokeObjectURL(img.previewUrl)
  }
  uploadedImages.value.splice(index, 1)
}

const commentText = (content) => parsePostMixedV2(content)?.textBlocks.join('\n') ?? content
const commentImages = (content) => (parsePostMixedV2(content)?.imageItems || []).map(item => normalizeFileUrl(item.url))

const cancelReplyTarget = () => {
  replyTarget.value = null
}

const submitComment = async () => {
  const content = String(commentDraft.value || '').trim()
  if (!content && uploadedImages.value.length === 0) {
    ElMessage.warning('请输入评论内容或上传图片')
    return
  }

  if (uploadingImages.value || submittingComment.value) return
  const images = uploadedImages.value.map(img => ({ type: 'image', url: img.url }))
  const savedContent = images.length
    ? POST_MIXED_V2_PREFIX + JSON.stringify([{ type: 'text', content }, ...images])
    : content
  const payload = { content: savedContent, ...(replyTarget.value ? { parentId: replyTarget.value.id } : {}) }

  submittingComment.value = true
  try {
    await addForumCommentApi(postId.value, payload)
    ElMessage.success('评论成功')
    cancelComment()
    closeCommentInput()
    await Promise.all([loadPost(), loadComments(1)])
  } finally {
    submittingComment.value = false
  }
}

const removeComment = async (comment) => {
  try {
    await ElMessageBox.confirm('确定删除这条评论吗？其回复会一并删除。', '删除评论', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }

  await deleteForumCommentApi(postId.value, comment.id)
  ElMessage.success('评论已删除')
  await Promise.all([loadPost(), loadComments(commentPage.value)])
}

const handleCommentPageChange = async (nextPage) => {
  await loadComments(nextPage)
}

const visibilityText = (visibility) => {
  if (visibility === 1) return '仅自己可见'
  if (visibility === 2) return '好友可见'
  return '公开'
}

const getNameInitial = (name) => {
  const text = String(name || '').trim()
  return text ? text.slice(0, 1).toUpperCase() : 'U'
}

const formatTime = (value) => {
  if (!value || value === 'null') {
    return '--'
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return String(value)
  }
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

onMounted(async () => {
  if (!Number.isFinite(postId.value) || postId.value <= 0) {
    ElMessage.error('帖子参数错误')
    router.replace('/forum-square')
    return
  }
  await Promise.all([loadPost(), loadComments(1)])

  await nextTick()
  if (!prefersReducedMotion() && detailMotionRoot.value) {
    detailMotionCtx = gsap.context(() => {
      const clearAll = 'transform,opacity,visibility,filter'
      gsap.timeline({ defaults: { ease: 'power2.out' } })
        .from('.detail-topbar', { autoAlpha: 0, y: -10, duration: 0.26, clearProps: clearAll })
        .from('.post-main', { autoAlpha: 0, y: 14, duration: 0.34, clearProps: clearAll }, '-=0.14')
        .from('.comment-card', { autoAlpha: 0, y: 10, stagger: 0.04, duration: 0.2, clearProps: clearAll }, '-=0.1')
    }, detailMotionRoot.value)
  }

  // 检测移动端
  checkMobile()
  window.addEventListener('resize', checkMobile)

  // 用 IntersectionObserver 监视顶部哨兵元素，哨兵不可见时显示返回顶部按钮
  if (topSentinelRef.value) {
    topSentinelObserver = new IntersectionObserver(
      ([entry]) => { showBackToTop.value = !entry.isIntersecting },
      { threshold: 0 }
    )
    topSentinelObserver.observe(topSentinelRef.value)
  }
})

onBeforeUnmount(() => {
  detailMotionCtx?.revert()
  detailMotionCtx = null
  window.removeEventListener('resize', checkMobile)
  topSentinelObserver?.disconnect()
  topSentinelObserver = null
})
</script>

<style scoped>
/* ============ 基础样式 ============ */
.detail-top-sentinel {
  height: 0;
  width: 0;
  pointer-events: none;
}

.detail-page {
  min-height: 100vh;
  background: #f8f5f0;
  color: #2f2623;
}

.detail-topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  height: 54px;
  background: #fdf8f3;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 0 16px;
  border-bottom: 1px solid rgba(210, 190, 178, 0.6);
}

.back-btn {
  border: 0;
  background: rgba(255, 252, 248, 0.9);
  border-radius: 10px;
  height: 34px;
  padding: 0 14px;
  font-size: 14px;
  color: #5a4b46;
  cursor: pointer;
  transition: all 0.2s ease;
}

.back-btn:hover {
  background: rgba(255, 240, 230, 1);
  transform: scale(1.05);
}

/* ============ 内容区域 ============ */
.detail-content {
  max-width: 1200px;
  margin: 0 auto;
  padding: 16px 12px;
  display: flex;
  gap: 20px;
}

.post-main {
  flex: 1;
  background: #fff;
  border: 1px solid rgba(210, 190, 178, 0.8);
  border-radius: 18px;
  padding: 24px 20px;
  box-shadow: 0 4px 20px rgba(166, 139, 117, 0.06);
}

.comment-sidebar {
  width: 360px;
  flex-shrink: 0;
}

.skeleton-panel {
  min-height: 420px;
  width: 100%;
}

.skeleton-block,
.skeleton-line,
.skeleton-pill,
.skeleton-chip,
.skeleton-body {
  background: linear-gradient(90deg, rgba(227, 214, 205, 0.52), rgba(241, 232, 225, 0.96), rgba(227, 214, 205, 0.52));
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.35s ease-in-out infinite;
}

.skeleton-stack {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 2px;
}

.skeleton-line {
  height: 12px;
  border-radius: 999px;
}

.skeleton-line-lg {
  width: 38%;
}

.skeleton-line-sm {
  width: 24%;
}

.skeleton-line-title {
  width: min(72%, 360px);
  height: 26px;
  margin: 14px 0 8px;
  border-radius: 12px;
}

.skeleton-media-grid {
  margin-top: 10px;
}

.skeleton-copy {
  display: grid;
  gap: 10px;
  margin-top: 10px;
}

.skeleton-copy .skeleton-line {
  width: 100%;
  height: 14px;
}

.skeleton-copy .skeleton-line-short {
  width: 64%;
}

.skeleton-pill {
  display: inline-flex;
  min-width: 72px;
  min-height: 20px;
}

.skeleton-line-meta {
  width: 58%;
  height: 13px;
  margin-top: 10px;
}

.skeleton-comment-card {
  min-height: 140px;
}

.skeleton-chip {
  width: 56px;
  height: 18px;
  border-radius: 999px;
}

.skeleton-body {
  height: 64px;
  border-radius: 12px;
  margin-top: 10px;
}

.skeleton-btn {
  pointer-events: none;
  opacity: 0.72;
}

@keyframes skeleton-shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

.author-row {
  display: flex;
  gap: 10px;
  align-items: center;
}

.clickable {
  cursor: pointer;
}

.avatar,
.comment-avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: linear-gradient(135deg, #e58a6a, #c86040);
  color: #fff;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.avatar-image,
.comment-avatar-image {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

.author-name {
  font-size: 18px;
  font-weight: 800;
  color: #2f2623;
}

.time-text {
  margin-top: 2px;
  color: #8e7d74;
  font-size: 12px;
}

.post-title {
  margin: 14px 0 8px;
  font-size: 24px;
  line-height: 1.3;
  color: #1e1713;
}

.media-grid {
  margin: 10px 0 12px;
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.media-item {
  width: 100%;
  border-radius: 14px;
  overflow: hidden;
  aspect-ratio: 1 / 1;
  cursor: zoom-in;
}

.media-item :deep(.el-image__inner) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.media-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.media-grid.single-image {
  grid-template-columns: minmax(0, 1fr);
}

.media-grid.single-image .media-item {
  aspect-ratio: auto;
}

.media-grid.single-image .media-item :deep(.el-image__inner) {
  height: auto;
  object-fit: contain;
}

.media-grid.single-image .media-item img {
  height: auto;
  object-fit: contain;
}

.post-text {
  margin: 0;
  line-height: 1.78;
  font-size: 16px;
  color: #3a2e29;
}

.post-tags {
  margin-top: 12px;
  display: flex;
  gap: 8px;
}

.tag {
  font-size: 12px;
  border-radius: 999px;
  padding: 2px 10px;
  background: #fff0e8;
  color: #c8603e;
}

.tag.subtle {
  background: rgba(226, 213, 202, 0.4);
  color: #7a6257;
}

.post-meta {
  margin-top: 10px;
  color: #8e7d74;
  font-size: 13px;
}

.comment-section {
  background: linear-gradient(180deg, rgba(255, 255, 253, 0.98), rgba(252, 248, 244, 0.98));
  border: 1px solid rgba(210, 190, 178, 0.95);
  border-radius: 22px;
  padding: 16px;
  margin-bottom: 16px;
}

.comment-section h2 {
  margin: 0 0 12px;
  font-size: 22px;
  color: #cb684d;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.comment-card {
  border-top: 1px solid rgba(226, 213, 202, 0.8);
  padding: 14px 0;
}

.comment-card:first-of-type {
  border-top: none;
  padding-top: 0;
}

.comment-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.comment-head-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.comment-like-chip {
  font-size: 12px;
  color: #b09e96;
  min-width: 56px;
  text-align: right;
}

.comment-user {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.comment-user-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.comment-name {
  font-weight: 700;
  color: #2f2623;
}

.comment-time {
  font-size: 12px;
  color: #8e7d74;
}

.comment-body {
  margin-top: 10px;
  line-height: 1.7;
  white-space: pre-wrap;
  font-size: 16px;
  background: rgba(255, 248, 243, 0.8);
  border-radius: 12px;
  padding: 10px;
}

.reply-preview {
  margin-top: 8px;
  background: rgba(255, 248, 243, 0.6);
  border-radius: 12px;
  padding: 8px;
}

.reply-item {
  font-size: 13px;
  color: #7a6257;
  line-height: 1.6;
}

.reply-line {
  white-space: pre-wrap;
}

.reply-author {
  color: #5a3e36;
  font-weight: 700;
}

.reply-actions {
  margin-top: 2px;
  display: flex;
  gap: 8px;
}

.mini-btn {
  border: 0;
  background: transparent;
  color: #cb684d;
  font-size: 12px;
  padding: 0;
  cursor: pointer;
}

.mini-btn.danger {
  color: #ef4444;
}

.reply-more {
  border: 0;
  background: transparent;
  margin-top: 6px;
  font-size: 12px;
  color: #cb684d;
  padding: 0;
  cursor: pointer;
}

.comment-actions {
  margin-top: 8px;
}

.text-btn {
  border: 0;
  background: transparent;
  color: #cb684d;
  padding: 0;
  font-size: 13px;
  cursor: pointer;
}

.empty {
  color: #b09e96;
  text-align: center;
  padding: 14px 0;
}

.loading {
  padding-top: 120px;
}

.comment-pager {
  margin-top: 6px;
  display: flex;
  justify-content: center;
}

/* 评论气泡图标 */
.comment-icon {
  overflow: visible;
}

.comment-outline {
  fill: #fef4ef;
  stroke: #8e756b;
  stroke-width: 1.8;
  stroke-linejoin: round;
  stroke-linecap: round;
  transition: stroke 0.22s ease, fill 0.22s ease;
}

.comment-dot {
  fill: #8e756b;
  stroke: none;
  transition: fill 0.22s ease;
}

.comment-action-btn:hover .comment-outline,
.comment-action-btn:focus-visible .comment-outline {
  fill: #eaf3ff;
  stroke: #0066cc;
}

.comment-action-btn:hover .comment-dot,
.comment-action-btn:focus-visible .comment-dot {
  fill: #0066cc;
}

.comment-action-btn:focus-visible {
  outline: 2px solid #0066cc;
  outline-offset: 3px;
}

/* 心形点赞图标 */
.like-icon {
  overflow: visible;
}

.like-fill {
  fill: #e8604a;
  opacity: 0;
  transition: opacity 0.32s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.like-outline {
  fill: none;
  stroke: #b8a49e;
  stroke-width: 1.85;
  stroke-linejoin: round;
  stroke-linecap: round;
  transition: stroke 0.28s ease, stroke-width 0.28s ease;
}

.like-spark {
  fill: #f9c74f;
  opacity: 0;
  transition: opacity 0.22s ease 0.14s;
}

/* 已点赞状态 */
.like-action-btn.liked .like-fill {
  opacity: 1;
}

.like-action-btn.liked .like-outline {
  stroke: #c03528;
  stroke-width: 1.6;
}

.like-action-btn.liked .like-spark {
  opacity: 1;
}

.like-action-btn.liked .like-icon {
  filter: drop-shadow(0 2px 10px rgba(232, 96, 74, 0.52));
}

.like-action-btn.liked {
  background: rgba(255, 228, 214, 0.9);
  box-shadow: inset 0 0 0 1.5px rgba(213, 106, 79, 0.34),
              0 8px 22px rgba(213, 106, 79, 0.22);
}

.reply-target-bar {
  margin-bottom: 8px;
  font-size: 12px;
  color: #8e7d74;
}

.video-thumb {
  position: relative;
  width: 100%;
  height: 100%;
  cursor: zoom-in;
  overflow: hidden;
}

.video-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.video-play {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  background: rgba(0, 0, 0, 0.48);
  color: #fff;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 18px;
}

.preview-video {
  width: 100%;
  max-height: 80vh;
  border-radius: 8px;
  background: #000;
}

.video-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
}

/* ============ 评论输入区域 ============ */
.comment-input-section {
  position: sticky;
  bottom: 0;
  background: linear-gradient(to top, rgba(255, 255, 255) 0%, rgba(255, 255, 255) 95%, rgba(255, 255, 255, 0) 100%);
  padding: 16px;
  border-top: 1px solid rgba(227, 227, 234, 0.6);
  z-index: 40;
}

.comment-input-section .input-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding-top: 8px;
}

.reply-target-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding: 8px 12px;
  background: rgba(245, 245, 247, 0.8);
  border-radius: 10px;
  font-size: 12px;
  color: #6e6e73;
  border: 1px solid rgba(227, 227, 234, 0.4);
}

.reply-target-bar .reply-to-label {
  font-weight: 500;
  color: #6e6e73;
}

.reply-target-bar .reply-user {
  color: #0066cc;
  font-weight: 600;
}

.reply-target-bar .cancel-reply-btn {
  margin-left: auto;
  background: none;
  border: 1px solid rgba(109, 110, 115, 0.2);
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
  color: #6e6e73;
  cursor: pointer;
  transition: all 0.2s ease;
}

.reply-target-bar .cancel-reply-btn:hover {
  background: rgba(0, 102, 204, 0.08);
  border-color: rgba(0, 102, 204, 0.3);
  color: #0066cc;
}

.comment-input-container {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.input-with-image {
  display: flex;
  gap: 12px;
  align-items: flex-end;
}

.comment-textarea {
  flex: 1;
  min-height: 48px;
  max-height: 120px;
  padding: 10px 44px 10px 14px;
  border-radius: 10px;
  border: 1px solid rgba(227, 227, 234, 0.6);
  background: rgba(255, 255, 255, 0.95);
  font-size: 14px;
  line-height: 1.6;
  resize: none;
  outline: none;
  color: #1d1d1f;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.comment-textarea::placeholder {
  color: #86868b;
}

.comment-textarea:focus {
  border-color: rgba(0, 102, 204, 0.4);
  box-shadow: 0 0 0 2px rgba(0, 102, 204, 0.1);
}

.image-upload-btn {
  position: relative;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid rgba(227, 227, 234, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s ease;
  overflow: hidden;
  flex-shrink: 0;
}

.image-upload-btn:hover {
  background: rgba(245, 245, 247, 1);
  border-color: rgba(0, 102, 204, 0.3);
}

.image-upload-btn .upload-icon {
  width: 20px;
  height: 20px;
  fill: #6e6e73;
  transition: fill 0.2s ease;
}

.image-upload-btn:hover .upload-icon {
  fill: #0066cc;
}

.image-upload-btn input[type="file"] {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.upload-preview-images {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.upload-preview-item {
  position: relative;
  width: 56px;
  height: 56px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid rgba(227, 227, 234, 0.6);
  background: #f5f5f7;
}

.upload-preview-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.upload-preview-item .remove-image {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #0066cc;
  color: #fff;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 102, 204, 0.3);
  transition: all 0.2s ease;
}

.upload-preview-item .remove-image:hover {
  background: #0052a3;
  transform: scale(1.1);
}

.input-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.cancel-reply-btn-small {
  padding: 10px 16px;
  border-radius: 10px;
  background: #f5f5f7;
  border: 1px solid rgba(227, 227, 234, 0.6);
  color: #6e6e73;
  font-size: 14px;
  cursor: pointer;
  transition: all 0.2s ease;
  font-weight: 500;
}

.cancel-reply-btn-small:hover {
  background: #e8e8ed;
  border-color: rgba(227, 227, 234, 1);
  color: #1d1d1f;
}

.primary-btn {
  padding: 10px 24px;
  border-radius: 10px;
  background: #0066cc;
  border: none;
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.25s ease;
  box-shadow: 0 4px 12px rgba(0, 102, 204, 0.2);
}

.primary-btn:hover {
  background: #0052a3;
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(0, 102, 204, 0.3);
}

.primary-btn:active {
  transform: translateY(0);
  box-shadow: 0 2px 8px rgba(0, 102, 204, 0.25);
}

.primary-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
  box-shadow: none;
}

.floating-comment-panel {
  pointer-events: auto;
  box-sizing: border-box;
  width: min(360px, calc(100vw - 32px));
  max-height: calc(100dvh - 180px);
  overflow-y: auto;
  padding: 16px;
  border: 1px solid #e3d6ce;
  border-radius: 20px;
  background: #fff;
  box-shadow: 0 12px 36px rgba(72, 47, 33, 0.16);
  transform-origin: bottom right;
}

.floating-comment-header,
.floating-comment-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.floating-comment-textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 100px;
  margin: 12px 0;
  padding: 10px;
  resize: vertical;
  border: 1px solid #e3d6ce;
  border-radius: 12px;
  font: inherit;
  background: #fffcfa;
}

.floating-comment-textarea:focus-visible {
  outline: 2px solid #0066cc;
  outline-offset: 1px;
}

.floating-comment-images {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.floating-comment-image {
  position: relative;
}

.floating-comment-image img,
.comment-attached-image {
  display: block;
  width: 72px;
  height: 72px;
  object-fit: cover;
  border-radius: 8px;
}

.floating-comment-image button {
  position: absolute;
  top: 0;
  right: 0;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  background: #fff;
  cursor: pointer;
}

.floating-image-picker {
  position: relative;
  color: #0066cc;
  font-size: 13px;
  cursor: pointer;
}

.floating-image-picker input {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  cursor: pointer;
}

.floating-image-picker:focus-within {
  outline: 2px solid #0066cc;
  outline-offset: 4px;
}

.floating-comment-submit {
  padding: 9px 20px;
  border: 0;
  border-radius: 10px;
  background: #0066cc;
  color: #fff;
  cursor: pointer;
}

.floating-comment-submit:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.comment-toggle-enter-active,
.comment-toggle-leave-active {
  transition: opacity 180ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  transform-origin: bottom right;
}

.comment-toggle-leave-active {
  pointer-events: none;
}

.comment-toggle-enter-from,
.comment-toggle-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.9);
}

.floating-btn.comment-toggle-enter-active,
.floating-btn.comment-toggle-leave-active {
  transition: opacity 140ms ease, transform 180ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .comment-toggle-enter-active,
  .comment-toggle-leave-active,
  .floating-btn.comment-toggle-enter-active,
  .floating-btn.comment-toggle-leave-active {
    transition: none;
  }
}

/* ============ 右下角悬浮按钮 ============ */
.floating-actions {
  position: fixed;
  right: 16px;
  bottom: 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  z-index: 50;
  pointer-events: none;
}

.floating-btn {
  pointer-events: auto;
  position: relative;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: #fff;
  border: 1px solid rgba(210, 190, 178, 0.6);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
  padding: 0;
}

.floating-btn:hover {
  transform: translateY(-4px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  background: rgba(255, 248, 243, 0.95);
  border-color: rgba(0, 102, 204, 0.3);
}

.floating-btn:active {
  transform: scale(0.96);
}

.floating-btn .action-icon {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: #b8a49e;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
  transition: stroke 0.22s ease, fill 0.22s ease;
}

/* 返回顶部按钮样式 */
.back-to-top-btn {
  opacity: 0;
  visibility: hidden;
  transform: translateY(12px);
  transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.back-to-top-btn.visible {
  opacity: 1;
  visibility: visible;
  transform: translateY(0);
}

.back-to-top-btn .back-fill {
  fill: none;
  stroke: #b8a49e;
  stroke-width: 2.2;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.back-to-top-btn:hover .back-fill {
  stroke: #0066cc;
}

.back-to-top-btn:hover {
  background: rgba(0, 102, 204, 0.08);
}

.floating-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 28px;
  height: 20px;
  background: #0066cc;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 6px;
  box-shadow: 0 2px 8px rgba(0, 102, 204, 0.4);
}

/* ============ 响应式布局 ============ */
@media (max-width: 768px) {
  .detail-content {
    flex-direction: column;
    padding: 12px 8px;
  }

  .post-main {
    width: 100%;
  }

  .comment-sidebar {
    width: 100%;
  }

  .detail-content {
    max-width: 100%;
  }

  /* 移动端评论输入区域优化 */
  .comment-input-section {
    padding: 12px 16px 16px;
  }

  .comment-textarea {
    font-size: 14px;
    padding: 10px 40px 10px 12px;
  }

  .image-upload-btn {
    width: 36px;
    height: 36px;
  }

  .image-upload-btn .upload-icon {
    width: 18px;
    height: 18px;
  }

  .upload-preview-item {
    width: 48px;
    height: 48px;
  }
}

/* 评论区占位空间，用于为悬浮按钮预留底部空间 */
.comment-placeholder {
  height: 100px;
}
</style>
