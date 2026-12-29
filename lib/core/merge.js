/**
 * 归并引擎：把多人采集来的条目合流成一份，并挑出需要人工看的冲突。
 *
 * 三道工序，彼此独立：
 *   1. merged      —— 按指纹（归一化题型::归一化题干）归并，同题合流成一条；
 *   2. conflicts   —— 同指纹但「选项集不同 / 作答分歧 / 已验证答案互斥」的组；
 *   3. suggestions —— 题干被改写过的近似题（指纹挡不住），只建议，**永不自动合并**。
 *
 * 纯函数、零依赖（只用本仓库自己的模块），server/ 与 tools/ 共用同一份。
 *
 * ⚠ 答案一律**锚定在选项文本上**，不锚定字母。选项顺序每次打乱（已确认 6 次），
 * 字母 A 在不同卷次里指向不同选项文本；按字母投票会把「一致」误判成「冲突」。
 */
import { titleKey, optionKey, fingerprint, statusOf, VERIFIED } from './bank.js';
import { splitAnswer, resolvePlainAnswer } from './text.js';
import { removeRedundant, clearString } from './similarity.js';
import { compareTwoStrings } from './string-similarity.js';

// ---------------------------------------------------------------- 题型归一化

/**
 * 题型别名 → 规范题型。
 *
 * canonical schema（questions.jsonl）写中文（`单选题`），qbank 写英文（`single`），
 * 两边混用时指纹会分裂成两条 ⇒ 归并之前必须先归一。
 */
export const TYPE_ALIASES = {
	single: 'single', '单选': 'single', '单选题': 'single',
	multiple: 'multiple', '多选': 'multiple', '多选题': 'multiple',
	judgement: 'judgement', judge: 'judgement', boolean: 'judgement', '判断': 'judgement', '判断题': 'judgement',
	completion: 'completion', fill: 'completion', '填空': 'completion', '填空题': 'completion'
};

/** 规范题型 → canonical schema 用的中文标签（写回 questions.jsonl 时保持原样） */
export const TYPE_LABELS = { single: '单选题', multiple: '多选题', judgement: '判断题', completion: '填空题' };

/** @param {string} type @returns {string} 规范题型 */
export function normalizeType(type) {
	const t = String(type ?? '').trim();
	if (!t) return 'unknown';
	return TYPE_ALIASES[t] ?? TYPE_ALIASES[t.toLowerCase()] ?? t;
}

// ---------------------------------------------------------------- 选项 / 答案锚定

/** 下标 → 字母（0→A）；超过 26 个选项时退回数字串，避免出现 `[` 之类的怪字符 */
export function letterOf(i) {
	return i < 26 ? String.fromCharCode(65 + i) : String(i + 1);
}

/**
 * 选项统一成 `{key, text}`。
 *
 * 兼容两种来源：canonical 的 `[{key:'A',text:'…'}]` 与 qbank 的 `['A. TCP']`。
 * 缺 key 时按下标补，`text` 永远保留原文（去掉序号前缀的版本另存 `clean`）。
 */
export function toOptionObjects(options = []) {
	return (options ?? []).map((o, i) => {
		if (o && typeof o === 'object') {
			const text = String(o.text ?? o.label ?? o.value ?? '').trim();
			return { key: String(o.key ?? o.letter ?? letterOf(i)), text, clean: clearString(removeRedundant(text)) };
		}
		const text = String(o ?? '').trim();
		const m = /^([A-Za-z])[.、．)）:：\s]+(.+)$/.exec(text);
		return {
			key: m ? m[1].toUpperCase() : letterOf(i),
			text: m ? m[2].trim() : text,
			clean: clearString(removeRedundant(m ? m[2].trim() : text))
		};
	});
}

/** 选项集归一化 key（与 {@link optionKey} 同口径，但接受 `{key,text}` 对象） */
export function optionKeyOf(options = []) {
	return toOptionObjects(options).map((o) => o.clean).sort().join('|');
}

/** 判断题的肯定/否定标记词（比 resolvers 的精确匹配宽松：允许「正确(True)」这类带后缀的写法） */
const JUDGE_POS = ['正确', '对', '是', '√', 'true', 't', 'yes', '1'];
const JUDGE_NEG = ['错误', '错', '不对', '不是', '否', '×', 'x', 'false', 'f', 'no', '0'];

/** @returns {1|-1|0} 1=肯定侧，-1=否定侧，0=与判断题无关 */
export function judgeSide(text) {
	const s = clearString(removeRedundant(text));
	if (!s || s.length > 12) return 0;
	const pos = JUDGE_POS.some((w) => s.includes(w));
	const neg = JUDGE_NEG.some((w) => s.includes(w));
	if (pos && !neg) return 1;
	if (neg && !pos) return -1;
	return 0;
}

/** 选项集是否为「一正一反」的判断题（2 项，分别落在肯定/否定侧） */
export function isJudgementOptionSet(options = []) {
	const opts = toOptionObjects(options);
	if (opts.length !== 2) return false;
	const sides = opts.map((o) => judgeSide(o.text));
	return sides.includes(1) && sides.includes(-1);
}

import { answerNormalizedMatch } from './similarity.js';

/**
 * 单个答案片段 → 选项原文。
 *
 * 三条路径，按可靠性排序：
 *   1. 单字母 → 查**该条目自己**的选项 key（canonical 里答案就是 `"B"` 这种字母）；
 *   2. 归一化方向严格匹配（答案 ⊇ 选项）→ 命中的选项原文，兜住「答案是全文」的情况；
 *   3. 判断题别名 → 传到肯定/否定侧的选项。
 */
export function labelize(part, options = []) {
	const opts = toOptionObjects(options);
	const p = String(part ?? '').trim();
	if (!p) return '';

	if (/^[A-Za-z]$/.test(p)) {
		const byKey = opts.find((o) => o.key.toUpperCase() === p.toUpperCase());
		if (byKey) return byKey.text;
	}

	if (opts.length) {
		const hit = answerNormalizedMatch([p], opts.map((o) => o.text));
		if (hit.length) return hit[0];
		if (isJudgementOptionSet(opts)) {
			const side = judgeSide(p);
			if (side !== 0) {
				const bySide = opts.find((o) => judgeSide(o.text) === side);
				if (bySide) return bySide.text;
			}
		}
	}
	return p;
}

/**
 * 答案 → 选项文本数组。**归并比较一律用这个，不用字母**。
 *
 * 选项顺序每次打乱（已确认 6 次）：字母 `B` 在不同卷次里指向不同的选项文本，
 * 按字母投票会把「一致」误判成「冲突」。锚定到文本之后，同一题无论卷次如何都是同一个值。
 */
export function answerToText(answer, options = []) {
	const raw = (Array.isArray(answer) ? answer.join(';') : String(answer ?? '')).trim();
	if (!raw) return [];
	const plain = resolvePlainAnswer(raw); // 先剥 `A,B` / `A、B` 这类分隔符（逗号不是默认分隔符！）
	const parts = plain ? plain.split('') : splitAnswer(raw);
	return parts.map((part) => labelize(part, options)).filter((t) => t !== '');
}

/**
 * 选项文本数组 → 字母串。写回 canonical schema 的 `verified_answer` 用的是字母。
 *
 * @returns {{ok: boolean, value: string|null}} 任一文本对不上选项时 `ok:false`（填空题就是这种情况）
 */
export function textToLetters(texts, options = []) {
	const opts = toOptionObjects(options);
	const list = (texts ?? []).map((t) => String(t ?? '').trim()).filter(Boolean);
	if (!opts.length || !list.length) return { ok: false, value: null };

	const letters = [];
	for (const t of list) {
		const clean = clearString(removeRedundant(t));
		let idx = opts.findIndex((o) => o.clean === clean);
		if (idx < 0) idx = opts.findIndex((o) => o.clean && (o.clean.includes(clean) || clean.includes(o.clean)));
		if (idx < 0) return { ok: false, value: null };
		if (!letters.includes(opts[idx].key)) letters.push(opts[idx].key);
	}
	return { ok: true, value: letters.join('') };
}

/**
 * 选项文本数组 → 写进条目的答案值。
 * 有选项且能对上就写字母串；否则（填空题）写 `#` 连接的原文；空则 null。
 */
export function toAnswer(texts, options = []) {
	const list = (texts ?? []).map((t) => String(t ?? '').trim()).filter(Boolean);
	if (!list.length) return null;
	const letters = textToLetters(list, options);
	if (letters.ok) return letters.value;
	return list.join('#');
}

/** 计数并按「次数降序、首次出现顺序」排序 —— 纯函数，不依赖 Map 迭代顺序之外的任何东西 */
export function tally(values = []) {
	const counts = new Map();
	for (const v of values) {
		const k = String(v ?? '');
		counts.set(k, (counts.get(k) ?? 0) + 1);
	}
	return [...counts.entries()]
		.map(([value, count]) => ({ value, count }))
		.sort((a, b) => b.count - a.count || values.findIndex((v) => String(v) === a.value) - values.findIndex((v) => String(v) === b.value));
}

// ---------------------------------------------------------------- 条目归一化

/**
 * 任意来源的条目 → 归并内部统一形态。
 *
 * 桥接 canonical schema（`question`/`assistant_answer`/`verified_answer`）与
 * qbank schema（`title`/`answer`/`status`），并把答案一律换算成**选项文本**。
 */
export function normalizeEntry(raw) {
	const title = String(raw?.title ?? raw?.question ?? '').trim();
	const type = normalizeType(raw?.type);
	const options = toOptionObjects(raw?.options ?? []);
	const status = statusOf(raw);

	const assistantRaw = raw?.assistant_answer ?? raw?.answer ?? null;
	const verifiedRaw = raw?.verified_answer ?? (status === VERIFIED ? assistantRaw : null);

	return {
		id: raw?.id ?? null,
		title,
		type,
		options,
		optKey: optionKeyOf(options),
		key: fingerprint({ title, type }),
		status,
		assistantRaw,
		assistantText: answerToText(assistantRaw, options),
		verifiedRaw,
		verifiedText: verifiedRaw == null ? null : answerToText(verifiedRaw, options),
		source: raw?.source ?? 'unknown',
		confidence: raw?.confidence ?? 0,
		sessionId: raw?.session_id ?? null,
		idx: raw?.idx ?? null,
		total: raw?.total ?? null,
		score: raw?.score ?? null,
		note: raw?.note ?? ''
	};
}

/**
 * 一组同题条目里挑出「主选项集」。
 * 多数派优先；平手时取更长的列表（更可能是完整卷面）；再平手取字典序最小的 key（保证确定性）。
 */
export function pickOptions(group) {
	const votes = tally(group.map((e) => e.optKey));
	if (votes.length <= 1) return group[0].options;
	const top = votes[0].count;
	const tied = votes.filter((v) => v.count === top).map((v) => v.value);
	if (tied.length === 1) return group.find((e) => e.optKey === tied[0]).options;
	return tied
		.sort((a, b) => b.length - a.length || (a < b ? -1 : 1))
		.map((k) => group.find((e) => e.optKey === k).options)[0];
}

/** 一组同题条目里挑出主条目：优先已验证的，其次最早出现的 */
export function pickPrimary(group) {
	return group.find((e) => e.verifiedText) ?? group[0];
}

/**
 * 归并同一指纹下的一组条目 → 一条 merged + 可选的一条 conflict。
 *
 * 三条冲突信号（可同时成立）：
 *   `options`  —— 选项集不一致（同题干不同卷面）；
 *   `answers`  —— 作答分歧（按**选项文本**投票，不是字母）；
 *   `verified` —— 已验证答案互斥 ← 最高危，绝不自动择一。
 */
export function analyzeGroup(key, group) {
	const options = pickOptions(group);
	const texts = group.map((e) => e.assistantText.join('#'));
	const votes = tally(texts);
	const verifiedTexts = group.map((e) => (e.verifiedText ? e.verifiedText.join('#') : null)).filter(Boolean);
	const verifiedSet = new Set(verifiedTexts);
	const verifiedList = [...verifiedSet]; // 去重后的顺序，报告与字母表共用同一份，避免两处各 spread 一次跑偏

	const reasons = [];
	if (new Set(group.map((e) => e.optKey)).size > 1) reasons.push('options');
	if (votes.length > 1) reasons.push('answers');
	if (verifiedSet.size > 1) reasons.push('verified');

	const winner = votes.length ? votes[0].value.split('#').filter(Boolean) : [];
	const primary = pickPrimary(group);
	const nums = group.map((e) => Number(e.confidence)).filter((n) => !Number.isNaN(n) && n > 0);

	const entry = {
		id: primary.id,
		type: TYPE_LABELS[primary.type] ?? primary.type,
		question: primary.title,
		options: options.map((o) => ({ key: o.key, text: o.text })),
		assistant_answer: toAnswer(winner, options),
		confidence: nums.length ? Math.max(...nums) : tally(group.map((e) => String(e.confidence)))[0].value,
		verified_answer: verifiedSet.size === 1 ? toAnswer(verifiedTexts[0].split('#').filter(Boolean), options) : null,
		session_id: primary.sessionId,
		source: primary.source,
		fingerprint: key,
		merged_from: group.map((e) => e.id).filter(Boolean),
		sources: [...new Set(group.map((e) => e.source))],
		session_ids: [...new Set(group.map((e) => e.sessionId).filter(Boolean))],
		idx: primary.idx,
		total: primary.total,
		score: primary.score,
		merge_notes: []
	};
	if (entry.verified_answer !== null && verifiedSet.size === 1) {
		entry.verified_source = group.find((e) => e.verifiedText)?.source;
	}
	if (reasons.includes('options')) entry.merge_notes.push(`选项集不一致（${new Set(group.map((e) => e.optKey)).size} 种）`);
	if (reasons.includes('answers')) entry.merge_notes.push(`作答分歧：${votes.map((v) => `${v.value}×${v.count}`).join(' / ')}`);
	if (reasons.includes('verified')) entry.merge_notes.push(`⚠ 已验证答案互斥：${verifiedList.join(' / ')}`);

	const conflict = reasons.length
		? {
				key,
				type: entry.type,
				question: primary.title,
				reasons,
				answerVariants: votes.map((v) => ({ answer: toAnswer(v.value.split('#').filter(Boolean), options), texts: v.value, count: v.count })),
				optionVariants: tally(group.map((e) => e.optKey)).map((v) => ({
					count: v.count,
					options: (group.find((e) => e.optKey === v.value)?.options ?? []).map((o) => o.text)
				})),
				verifiedVariants: verifiedList,
				// 并行给一份字母，纯为对齐报告的 `B（蓝）` 写法；**判据仍是文本**（见 test/run.js）。
				verifiedLetters: verifiedList.map((t) => toAnswer(t.split('#').filter(Boolean), options)),
				entries: group
			}
		: null;

	return { entry, conflict };
}

// ---------------------------------------------------------------- 近似题建议

/**
 * 题干被改写过的题（指纹挡不住）→ 只产出**建议合并**，永不自动合并。
 *
 * 先用 Dice 系数的上界 `2·min(n,m)/(n+m)` 剪枝（n/m 是 bigram 数），
 * 只有上界够得着阈值才真算相似度，避免 O(n²) 次全量比较。
 */
export function suggestPairs(groups, { threshold = 0.9, minTitleLength = 4 } = {}) {
	const out = [];
	for (let i = 0; i < groups.length; i++) {
		for (let j = i + 1; j < groups.length; j++) {
			const [keyA, groupA] = groups[i];
			const [keyB, groupB] = groups[j];
			if (groupA[0].type !== groupB[0].type) continue;

			const a = titleKey(groupA[0].title);
			const b = titleKey(groupB[0].title);
			const n = a.length - 1;
			const m = b.length - 1;
			if (n < minTitleLength - 1 || m < minTitleLength - 1) continue;
			if ((2 * Math.min(n, m)) / (n + m) < threshold) continue;

			const score = compareTwoStrings(a, b);
			if (score < threshold) continue;
			out.push({
				score,
				type: TYPE_LABELS[groupA[0].type] ?? groupA[0].type,
				titleA: groupA[0].title,
				titleB: groupB[0].title,
				keyA,
				keyB,
				answerA: groupA[0].assistantText.join('#'),
				answerB: groupB[0].assistantText.join('#')
			});
		}
	}
	return out.sort((x, y) => y.score - x.score);
}

/**
 * 归并入口。
 *
 * @param {object[]} entries 任意来源的条目（canonical 或 qbank schema 都吃）
 * @param {{suggestionThreshold?: number, minTitleLength?: number}} [opts]
 * @returns {{merged: object[], conflicts: object[], suggestions: object[], stats: object}}
 */
export function merge(entries = [], opts = {}) {
	const { suggestionThreshold = 0.9, minTitleLength = 4 } = opts;
	const list = entries.map(normalizeEntry).filter((e) => e.title);

	const groups = new Map();
	for (const e of list) {
		if (!groups.has(e.key)) groups.set(e.key, []);
		groups.get(e.key).push(e);
	}

	const merged = [];
	const conflicts = [];
	for (const [key, group] of groups) {
		const { entry, conflict } = analyzeGroup(key, group);
		merged.push(entry);
		if (conflict) conflicts.push(conflict);
	}

	const suggestions = suggestPairs([...groups.entries()], { threshold: suggestionThreshold, minTitleLength });

	return {
		merged,
		conflicts,
		suggestions,
		stats: {
			input: list.length,
			entries: groups.size,
			duplicates: list.length - groups.size,
			verified: merged.filter((e) => e.verified_answer !== null).length,
			candidate: merged.filter((e) => e.verified_answer === null).length,
			conflicts: conflicts.length,
			suggestions: suggestions.length
		}
	};
}

// ---------------------------------------------------------------- 冲突报告

/** 表格单元格转义：`|` 会毁掉 markdown 表的列结构，换行同理 */
function cell(s) {
	return String(s ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
}

/**
 * 候选答案一律渲染成 `B（蓝）`，**不写裸字母**。
 * 选项顺序每卷都重排（已确认 6 次），同一个 `B` 在不同卷次指向不同选项 ——
 * 报告里只出现字母，等于把「按文本锚定」这件事又还给读者手工对一遍。
 * 手工的 答案核对报告.md 就是这个写法（`C（@Styles）`、`A（@Extend）`）。
 * @param {string|null} answer 字母串（填空题时本身就是原文）
 * @param {string} texts `#` 连接的选项文本
 */
function withText(answer, texts) {
	const t = String(texts ?? '').split('#').filter(Boolean).join('、');
	const a = answer == null ? '' : String(answer).trim();
	if (!a && !t) return '(未作答)';
	if (!a || a === t) return t || a; // 填空题：字母位本来就是原文，别写两遍
	return t ? `${a}（${t}）` : a;
}

/**
 * 冲突报告（markdown）。行文对齐 `答案核对报告.md` 的表格样式，
 * 直接落到 `harmony-exam-bank/` 里就能接着人工核对。
 *
 * @param {object[]} conflicts
 * @param {{generatedAt?: string|null}} [opts] 时间戳由调用方传入，保持本模块是纯函数
 */
export function toConflictsMarkdown(conflicts = [], { generatedAt = null } = {}) {
	const REASON_LABEL = { options: '选项集不一致', answers: '作答分歧', verified: '⚠ 已验证答案互斥' };
	const lines = [];

	lines.push('# 题库归并冲突报告');
	lines.push('');
	if (generatedAt) lines.push(`生成时间：${generatedAt}`);
	lines.push(`冲突条目：${conflicts.length} 条`);
	lines.push('');
	lines.push('> 本报告只列**需要人工判断**的题目。归并引擎不会自动择一，');
	lines.push('> 尤其 `verified` 一类：两个已验证答案互斥时，`verified_answer` 一律留空。');
	lines.push('');

	if (!conflicts.length) {
		lines.push('没有冲突。');
		return lines.join('\n');
	}

	lines.push('## 一、冲突清单');
	lines.push('');
	lines.push('| # | 题型 | 冲突类型 | 作答分歧 | 题干 |');
	lines.push('| --- | --- | --- | --- | --- |');
	conflicts.forEach((c, i) => {
		const variants = c.answerVariants.map((v) => `${withText(v.answer, v.texts)}×${v.count}`).join(' / ');
		lines.push(`| ${i + 1} | ${cell(c.type)} | ${c.reasons.map((r) => REASON_LABEL[r] ?? r).join('、')} | ${cell(variants)} | ${cell(c.question)} |`);
	});
	lines.push('');

	lines.push('## 二、逐条详情');
	lines.push('');
	conflicts.forEach((c, i) => {
		lines.push(`### ${i + 1}. ${c.question.slice(0, 40)}${c.question.length > 40 ? '…' : ''}`);
		lines.push('');
		lines.push(`- 指纹：\`${c.key}\``);
		lines.push(`- 题型：${cell(c.type)}`);
		lines.push(`- 采集条目：${c.entries.length} 条（${[...new Set(c.entries.map((e) => e.source))].join('、')}）`);
		lines.push('');

		lines.push('| 候选答案 | 票数 | 来源 |');
		lines.push('| --- | --- | --- |');
		for (const v of c.answerVariants) {
			const srcs = c.entries.filter((e) => e.assistantText.join('#') === v.texts).map((e) => `${e.source}${e.sessionId ? `@${e.sessionId}` : ''}`);
			lines.push(`| ${cell(withText(v.answer, v.texts))} | ${v.count} | ${cell([...new Set(srcs)].join('、'))} |`);
		}
		lines.push('');

		if (c.reasons.includes('options')) {
			lines.push('**选项集不一致**（同一题干在不同卷次里选项不同，需要确认是否同一道题）：');
			lines.push('');
			c.optionVariants.forEach((v, vi) => {
				lines.push(`${vi + 1}. ×${v.count}：${v.options.map(cell).join(' / ')}`);
			});
			lines.push('');
		}
		if (c.reasons.includes('verified')) {
			lines.push(`**⚠ 已验证答案互斥**：${c.verifiedVariants.map((t, i) => cell(withText(c.verifiedLetters?.[i], t))).join(' / ')}`);
			lines.push('');
			lines.push('两个及以上人工确认过的答案不一致 —— 说明其中至少一条的确认依据有问题，**必须回查依据**，不能投票决定。');
			lines.push('');
		}
	});

	return lines.join('\n');
}
