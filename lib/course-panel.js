import { COURSE_SETTINGS, COURSE_PLATFORMS, courseSession, coursePlatform, validateCourseSettings } from './course-platforms.js';
import { createTaskLog } from './panel-log.js';
// 课程识别视图：只读取课程结构、章节目录与随堂题；不自动播放、不切换章节、不代替用户操作页面。
export function createCoursePanel({ onPractice, onChange = () => {}, onInvalid = () => {} }) {
  const $ = (id) => document.getElementById(id);
  const log = createTaskLog({ list: $('course-log'), count: $('course-log-count'), jump: $('course-log-latest') });
  let state = courseSession(), pending = false, practiceBusy = false, accepted = false, savedSettings = COURSE_SETTINGS, failure = '', operationEpoch = 0;
  const labels = {
    idle: '尚未识别', ready: '已识别，可查看', starting: '课程任务进行中', playing: '课程任务进行中',
    readingDocument: '课程任务进行中', paused: '任务已暂停', blocked: '等待人工处理',
    awaitingQuiz: '发现随堂练习', navigating: '课程任务进行中', complete: '已到目录末尾',
    error: '需要处理', stopped: '已停止', interrupted: '任务已中断'
  };
  const time = (seconds) => { const value = Math.max(0, Math.floor(seconds || 0)); return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`; };
  const tell = (message) => { $('course-error').textContent = message || ''; $('course-error').hidden = !message; };
  async function command(action, data = {}) {
    const response = await chrome.runtime.sendMessage({ type: 'course-command', action, ...data });
    if (!response?.ok) throw new Error(response?.error || '课程后台暂不可用，请重新加载扩展后再试');
    return response.data;
  }
  function render() {
    const snapshot = state.snapshot, busy = pending || Boolean(state.operation), active = state.running || busy;
    $('course-status').textContent = labels[state.phase] || state.phase || '等待操作';
    $('course-status').dataset.phase = state.phase;
    $('course-message').textContent = state.message;
    $('course-empty').hidden = Boolean(snapshot);
    $('course-current').hidden = !snapshot;
    $('course-scan').disabled = active || practiceBusy;
    $('course-focus').disabled = state.tabId == null;
    $('course-clear').disabled = active || practiceBusy;
    if (snapshot) {
      $('course-platform').textContent = COURSE_PLATFORMS.find((item) => item.id === state.platformId)?.name || '已识别平台';
      $('course-name').textContent = snapshot.title || '当前课程';
      const current = snapshot.chapters.filter((item) => item.current);
      $('course-chapter').textContent = current.length === 1 ? current[0].title : '当前章节尚未唯一确认，仅展示目录供阅读';
      const media = snapshot.media, documentView = !media.count && snapshot.document?.available;
      $('course-progress').setAttribute('aria-label', documentView ? '当前文档滚动进度（仅识别展示）' : '当前视频位置（仅识别展示）');
      $('course-progress').value = documentView ? snapshot.document.progress * 100 : media.duration > 0 ? Math.min(100, media.currentTime / media.duration * 100) : 0;
      $('course-progress-label').textContent = media.count === 1 ? `${time(media.currentTime)} / ${time(media.duration)}` : documentView ? `HTML 文档 · 已滚动 ${Math.round(snapshot.document.progress * 100)}%` : snapshot.questions.length ? '已识别随堂练习题' : '页面暂无视频或文档进度信息';
    }
    $('course-directory-empty').textContent = '尚未读到目录。可在原页面展开章节列表后重新识别；目录只做展示，不会切换章节。';
    $('course-chapter-count').textContent = `${snapshot?.chapters.length || 0} 项`;
    const chapters = snapshot?.chapters || [], signature = JSON.stringify([chapters, active, practiceBusy]);
    if ($('course-chapters').dataset.signature !== signature) {
      $('course-chapters').dataset.signature = signature;
      const fragment = document.createDocumentFragment();
      for (const item of chapters) {
        const row = document.createElement('li'), mark = document.createElement('span'), title = document.createElement('span'), tag = document.createElement('small');
        row.className = 'course-chapter-row';
        if (item.current) row.setAttribute('aria-current', 'step');
        mark.className = 'course-chapter-mark';
        mark.textContent = item.locked ? '锁定' : item.current ? '当前' : String(item.index + 1);
        title.textContent = item.title;
        tag.textContent = item.kind === 'quiz' ? '练习' : item.kind === 'document' ? '阅读' : '章节';
        row.append(mark, title, tag);
        fragment.append(row);
      }
      $('course-chapters').replaceChildren(fragment);
    }
    $('course-directory-empty').hidden = chapters.length > 0;
    filterChapters();
    $('course-locate').disabled = !chapters.some((item) => item.current);
    const questions = snapshot?.questions || [], multiple = questions.length > 1;
    $('course-quiz').hidden = !questions.length;
    $('course-question-count').textContent = multiple ? `当前页共 ${questions.length} 道题，将按页面顺序依次给出参考。` : '已识别当前题目，可预览参考答案。';
    $('course-preview').textContent = multiple ? '仅预览首题' : '仅预览答案';
    $('course-fill').textContent = multiple ? '解题并填写本页' : '解题并填写';
    for (const id of ['course-preview', 'course-fill']) $(id).disabled = active || practiceBusy || !accepted;
    $('course-ai-hint').textContent = !accepted ? '先到作答区阅读并同意 AI 数据使用说明。' : practiceBusy ? 'AI 任务运行中，请到作答区查看；提交与交卷始终由你确认。' : '题目逐题发送给你配置的 AI，置信度达标才填写；完成本页后停止，不翻页、不自动提交。';
    log(state.log || []);
    if (!pending) tell(state.error || failure);
  }
  async function perform(action, data = {}) {
    if (pending) return;
    const expected = ++operationEpoch;
    pending = true;
    failure = '';
    tell('');
    render();
    onChange();
    try {
      const result = await command(action, data);
      if (expected !== operationEpoch) return;
      state = result;
      if (['previewQuiz', 'fillQuiz'].includes(action)) onPractice();
    } catch (error) {
      if (expected === operationEpoch) { failure = error.message; tell(failure); }
    } finally {
      if (expected === operationEpoch) { pending = false; render(); onChange(); }
    }
  }
  function filterChapters() {
    const term = $('course-directory-search').value.trim().toLocaleLowerCase();
    let shown = 0;
    for (const row of $('course-chapters').querySelectorAll('li')) {
      row.hidden = !row.textContent.toLocaleLowerCase().includes(term);
      if (!row.hidden) shown++;
    }
    $('course-filter-empty').hidden = !term || shown > 0 || !state.snapshot?.chapters.length;
  }
  $('course-directory-search').addEventListener('input', filterChapters);
  $('course-locate').addEventListener('click', () => {
    $('course-directory-search').value = '';
    filterChapters();
    const current = $('course-chapters').querySelector('[aria-current="step"]');
    current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });
  $('course-scan').addEventListener('click', () => perform('scan'));
  $('course-focus').addEventListener('click', () => perform('focus'));
  $('course-preview').addEventListener('click', () => perform('previewQuiz'));
  $('course-fill').addEventListener('click', () => perform('fillQuiz'));
  $('course-show-answer').addEventListener('click', onPractice);
  $('course-clear').addEventListener('click', () => { if (confirm('清除课程识别记录与目录缓存？不会修改平台页面。')) void perform('clear'); });
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id || message?.type !== 'course-state') return;
    if ((message.state.revision || 0) < (state.revision || 0)) return;
    state = message.state;
    render();
    onChange();
  });
  return {
    get state() { return state; },
    scan: () => perform('scan'),
    get busy() { return state.running || Boolean(state.operation) || pending; },
    updatePractice(busy, consent) { practiceBusy = Boolean(busy); accepted = consent; render(); },
    setSettingsDisabled() {},
    settings() { return validateCourseSettings(savedSettings); },
    async init() {
      const { courseSettings } = await chrome.storage.local.get('courseSettings');
      try { savedSettings = validateCourseSettings(courseSettings === undefined ? COURSE_SETTINGS : courseSettings); } catch { savedSettings = COURSE_SETTINGS; }
      try {
        const current = await command('state');
        if (typeof current?.platformId === 'string' && (current.revision || 0) >= (state.revision || 0)) state = current;
      } catch {}
      render();
    },
    async activate() {
      try {
        const current = await command('state');
        if (typeof current?.platformId === 'string' && (current.revision || 0) >= (state.revision || 0)) state = current;
        if (state.tabId == null) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (coursePlatform(tab?.url)) state = await command('scan');
        }
        render();
      } catch (error) { tell(error.message); }
    }
  };
}
