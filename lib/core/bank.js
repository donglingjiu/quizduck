/**
 * 本地题库：candidate（候选）→ verified（已验证）双档信任模型。
 *
 * 核心不变量（对应刷题协作规则）：
 *   - 只有人/平台的确认才能把条目提升为 verified；模型输出永远只能写 candidate；
 *   - candidate 永远不能覆盖或降级一个 verified 条目；
 *   - lookup 排序恒为 verified 优先，其次 candidate。
 *
 * 存储形态是 JSONL（一行一条），便于直接落盘成文件、也便于人工 diff 校对。
 */
import { normalizeString, clearString, removeRedundant } from './similarity.js';
import { compareTwoStrings } from './string-similarity.js';
import { resolveAnswers, answerGroupsOf } from './matcher.js';

/** 信任档位 */
export const CANDIDATE = 'candidate';
export const VERIFIED = 'verified';

/** 合法信任档位 */
export const STATUSES = [CANDIDATE, VERIFIED];

/** 题目标题 → 归一化 key（去标点/空白/大小写/全半角） */
export function titleKey(title) {
	return normalizeString(title);
}

/**
 * 选项集 → 归一化 key。
 *
 * 两条纪律，都是为了「同一道题在不同卷次里算出同一个 key」：
 * - 先 {@link removeRedundant} 剥掉 `A.` / `B、` 这类序号前缀 —— 选项顺序被打乱时，
 *   网站会按新顺序重新编号，序号是噪声，不是选项内容；
 * - 再排序 —— 选项顺序每次打乱（已确认 6 次），有序集合当键会让同一题算出两个不同的 key。
 *
 * 注意：key 已**不再**参与 {@link fingerprint}，这里只作「选项集是否一致」的冲突信号用
 * （见 tools/merge.js 与 Bank#lookup 的一致性加权）。
 */
export function optionKey(options = []) {
	return (options ?? [])
		.map((o) => clearString(removeRedundant(o)))
		.sort()
		.join('|');
}

/** FNV-1a 32 位哈希，零依赖且浏览器可用 */
export function hash(str) {
	let h = 0x811c9dc5;
	const s = String(str ?? '');
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return ('00000000' + h.toString(16)).slice(-8);
}

/**
 * 题目指纹：题型 + 归一化题干。**幂等键**。
 *
 * 刻意**不含选项集**：同一道题在不同卷次里选项顺序会被打乱（已确认 6 次），
 * 有序选项集当键会让同一题算出不同指纹、产生重复条目，正好毁掉「指纹即幂等键」这一点。
 * 选项集不一致不再表现为「两道题」，而是降级成一个需要人工看的冲突信号（见 tools/merge.js）。
 */
export function fingerprint({ title, type }) {
	return `${type ?? 'unknown'}::${titleKey(title)}`;
}

/**
 * 派生信任档位。
 *
 * canonical schema（`harmony-exam-bank/questions.jsonl`）没有 `status` 字段，
 * 用 `verified_answer != null` 表达「已验证」。这个函数是两套表达的桥：
 * 有 canonical 的答案字段就按它判，否则退回 qbank 自己的 `status`。
 *
 * @param {any} entry
 * @returns {string} VERIFIED | CANDIDATE
 */
export function statusOf(entry) {
	if (entry?.verified_answer !== undefined) return entry.verified_answer === null ? CANDIDATE : VERIFIED;
	return entry?.status === VERIFIED ? VERIFIED : CANDIDATE;
}

/**
 * 构造一个题库条目。缺省状态恒为 candidate —— 这是刻意的：
 * 任何调用方想写入 verified 都必须显式声明，并会在 {@link Bank.add} 中留痕。
 *
 * @param {{
 *   title: string,
 *   options?: string[],
 *   type?: string,
 *   answer: string|string[],
 *   status?: string,
 *   source?: string,
 *   confidence?: number,
 *   note?: string,
 *   id?: string,
 *   createdAt?: string,
 *   updatedAt?: string,
 * }} input
 */
export function makeEntry(input) {
	const {
		title,
		options = [],
		type = 'single',
		answer,
		status = CANDIDATE,
		source = 'unknown',
		confidence = 0,
		note = '',
		id,
		createdAt,
		updatedAt
	} = input ?? {};

	if (!title || !String(title).trim()) throw new Error('makeEntry: title 不能为空');
	if (answer === undefined || answer === null || answer === '') throw new Error('makeEntry: answer 不能为空');
	if (!STATUSES.includes(status)) throw new Error(`makeEntry: 非法 status: ${status}`);

	const now = createdAt ?? updatedAt ?? new Date().toISOString();

	return {
		id: id ?? hash(fingerprint({ title, options, type })),
		title: String(title).trim(),
		options: [...(options ?? [])],
		type,
		answer,
		status,
		source,
		confidence: Number(confidence) || 0,
		note: String(note ?? ''),
		createdAt: now,
		updatedAt: updatedAt ?? now,
		hits: 0,
		history: [{ at: now, action: 'created', status, source }]
	};
}

/** 本地题库 */
export class Bank {
	/** @param {object[]} [entries] */
	constructor(entries = []) {
		/** @type {Map<string, any>} */
		this.map = new Map();
		for (const e of entries) this.add(e, { silent: true });
	}

	get size() {
		return this.map.size;
	}

	/** @param {string} id */
	get(id) {
		return this.map.get(id);
	}

	/** 按信任档位筛选 */
	list(status) {
		const all = [...this.map.values()];
		return status ? all.filter((e) => e.status === status) : all;
	}

	/**
	 * 写入条目。
	 *
	 * 关键规则：
	 * - 已存在 verified 条目时，candidate 写入被忽略（返回既有条目，并在 history 留痕）；
	 * - 已存在 verified 条目时，另一条 verified 写入会覆盖答案（人工再次确认）；
	 * - 已存在 candidate 条目时，candidate 写入会更新答案但保留 createdAt。
	 *
	 * @param {object} entry
	 * @param {{silent?: boolean}} [opts]
	 */
	add(entry, opts = {}) {
		const e = entry?.id && entry?.history ? entry : makeEntry(entry);
		const prev = this.map.get(e.id);

		if (!prev) {
			this.map.set(e.id, e);
			return e;
		}

		const now = new Date().toISOString();

		if (prev.status === VERIFIED && e.status === CANDIDATE) {
			prev.history.push({ at: now, action: 'ignored', reason: 'verified 不被 candidate 覆盖', source: e.source });
			return prev;
		}

		if (prev.status === VERIFIED && e.status === VERIFIED) {
			prev.answer = e.answer;
			prev.source = e.source;
			prev.confidence = e.confidence;
			if (e.note) prev.note = e.note;
			prev.updatedAt = now;
			prev.history.push({ at: now, action: 'reverified', status: VERIFIED, source: e.source });
			return prev;
		}

		// candidate → candidate：更新答案，保留首次创建时间
		prev.answer = e.answer;
		prev.options = e.options.length ? e.options : prev.options;
		prev.type = e.type ?? prev.type;
		prev.source = e.source;
		prev.confidence = e.confidence;
		if (e.note) prev.note = e.note;
		prev.updatedAt = now;
		prev.history.push({ at: now, action: 'updated', status: CANDIDATE, source: e.source });
		return prev;
	}

	/**
	 * 提升为 verified —— 唯一一条通往 verified 的路径。
	 * 只对已存在的 candidate 生效；可同时修正答案。
	 *
	 * @param {string} id
	 * @param {{answer?: string|string[], source?: string, note?: string}} [patch]
	 */
	verify(id, patch = {}) {
		const e = this.map.get(id);
		if (!e) throw new Error(`verify: 条目不存在: ${id}`);

		const now = new Date().toISOString();
		if (patch.answer !== undefined) e.answer = patch.answer;
		if (patch.note !== undefined) e.note = patch.note;
		e.status = VERIFIED;
		e.source = patch.source ?? e.source;
		e.confidence = 1;
		e.updatedAt = now;
		e.history.push({ at: now, action: 'verified', status: VERIFIED, source: e.source });
		return e;
	}

	/** 删除条目 */
	remove(id) {
		return this.map.delete(id);
	}

	/** 记录一次命中（供 UI 统计使用） */
	hit(id) {
		const e = this.map.get(id);
		if (e) e.hits += 1;
		return e;
	}

	/**
	 * 按题干查找候选条目。
	 *
	 * @param {string} title
	 * @param {{type?: string, options?: string[], threshold?: number}} [opts]
	 * @returns {{entry: object, score: number}[]} verified 优先，其次按相似度降序
	 */
	lookup(title, opts = {}) {
		const { type, threshold = 0.8 } = opts;
		const key = titleKey(title);
		if (!key) return [];

		const scored = [];
		for (const e of this.map.values()) {
			if (type && e.type && e.type !== type) continue;
			const ek = titleKey(e.title);
			let score = 0;
			if (ek === key) score = 1;
			else {
				score = compareTwoStrings(key, ek);
				if (score < threshold) continue;
			}
			// 选项集完全一致时加权，避免同题干不同选项的题目串答案
			if (opts.options?.length && e.options?.length && optionKey(opts.options) === optionKey(e.options)) {
				score = Math.min(1, score + 0.05);
			}
			scored.push({ entry: e, score });
		}

		return scored.sort((a, b) => {
			const tier = (x) => (x.entry.status === VERIFIED ? 1 : 0);
			if (tier(b) !== tier(a)) return tier(b) - tier(a);
			return b.score - a.score;
		});
	}

	/**
	 * 查题并作答：题库 → 匹配算法 → 带信任标记的结果。
	 *
	 * @param {{title: string, options?: string[], type?: string}} question
	 * @param {{separators?: string[], threshold?: number, allowCandidate?: boolean}} [opts]
	 * @returns {{trust: 'verified'|'candidate'|'none', hits: object[], result: object}}
	 */
	answer(question, opts = {}) {
		const { separators, threshold = 0.8, allowCandidate = true } = opts;
		const hits = this.lookup(question.title, { type: question.type, options: question.options, threshold })
			.filter((h) => allowCandidate || h.entry.status === VERIFIED);

		if (hits.length === 0) {
			return {
				trust: 'none',
				hits: [],
				result: resolveAnswers(question.type, [], question.options ?? [], separators)
			};
		}

		const trust = hits[0].entry.status === VERIFIED ? VERIFIED : CANDIDATE;
		const result = resolveAnswers(
			question.type,
			answerGroupsOf(hits.map((h) => h.entry)),
			question.options ?? [],
			separators
		);

		return { trust, hits, result };
	}

	/** 导出为 JSONL 文本（verified 在前，便于人工先看已确认的） */
	toJSONL() {
		const order = { [VERIFIED]: 0, [CANDIDATE]: 1 };
		return [...this.map.values()]
			.sort((a, b) => (order[a.status] ?? 2) - (order[b.status] ?? 2))
			.map((e) => JSON.stringify(e))
			.join('\n');
	}

	/** 从 JSONL 文本载入 */
	static fromJSONL(text) {
		const bank = new Bank();
		const lines = String(text ?? '').split('\n');
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i].trim();
			if (!line) continue;
			let obj;
			try {
				obj = JSON.parse(line);
			} catch (err) {
				throw new Error(`fromJSONL: 第 ${i + 1} 行不是合法 JSON: ${err.message}`);
			}
			try {
				bank.add(obj);
			} catch (err) {
				throw new Error(`fromJSONL: 第 ${i + 1} 行条目非法: ${err.message}`);
			}
		}
		return bank;
	}

	/** 统计 */
	stats() {
		const all = [...this.map.values()];
		return {
			total: all.length,
			verified: all.filter((e) => e.status === VERIFIED).length,
			candidate: all.filter((e) => e.status === CANDIDATE).length,
			byType: all.reduce((acc, e) => ((acc[e.type] = (acc[e.type] || 0) + 1), acc), {})
		};
	}
}
