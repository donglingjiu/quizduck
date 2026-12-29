/**
 * 扩展侧的匹配门面 —— 把「后端下发的 bank.jsonl 行」和「页面上读到的题」对上。
 *
 * 为什么不直接把下发行塞进 core/bank.js 的 Bank 类：下发行是 canonical wire 形状
 * （{id, type, question, options, assistant_answer, verified_answer}，见 server/db.js 的 bankRows），
 * 而 Bank 吃的是 makeEntry 的 {title, answer, status}。硬塞要过一层适配，而适配会丢掉
 * verified_answer === null 和 verified_answer 有值之间的区别（也就是「这条确认过没有」）。
 * 这里按指纹直接索引下发行，信任档用 statusOf() 现算，少一层翻译就少一处走样。
 *
 * ★ 答案一律走「字母 → 服务器卷面的选项文本 → 当前页面的选项文本」这条链：
 *   下发行里的 options 是**服务器那一卷**的顺序，跟眼前页面的选项顺序不一定一样。
 *   所以绝不把服务器给的字母 B 当成页面下标 —— 选项每次打乱（已确认 6 次），
 *   同样的 B 在不同卷次里指向不同的选项文本，直接当下标会把答案指到别的选项上。
 *
 * 这个文件里**没有也不允许有**任何写页面 / 点选的路径：suggest() 只返回「建议选哪几个」，
 * 实际勾选由 background.js 调 page-write.js 完成（自动勾选，但不交卷、不翻页）。
 */
import { CANDIDATE, VERIFIED, fingerprint, statusOf, titleKey } from './core/bank.js';
import { answerToText, normalizeType, toOptionObjects } from './core/merge.js';
import { resolveAnswers } from './core/matcher.js';
import { compareTwoStrings } from './core/string-similarity.js';

export { CANDIDATE, VERIFIED };

/**
 * 近似题的相似度门槛。与 src/merge.js 的 suggestPairs 默认值保持一致 —— 两边口径不同的话，
 * 审核端说「这两题像」，扩展端却说「没找到」，用户会以为是谁抽风了。
 */
export const NEAR_THRESHOLD = 0.9;

/** 页面读到的 reading、或下发行的 question 字段，都归一成同一个题指纹。 */
export function idOf(reading) {
	return fingerprint({ title: reading?.question, type: normalizeType(reading?.type) });
}

/** reading.options / 下发行的 options 都可能是 [{key,text}] 或 ['A. xx']，统一取文本。 */
function optionTexts(options) {
	return toOptionObjects(options).map((o) => o.text);
}

/** 一条下发行里「它自己的答案」（verified 优先），转成选项文本数组。 */
function answerTextsOf(row) {
	const raw = row?.verified_answer ?? row?.assistant_answer;
	if (raw === null || raw === undefined || raw === '') return [];
	return answerToText(raw, toOptionObjects(row.options ?? []));
}

export class BankLite {
	/** @param {object[]} rows GET /api/v1/bank.jsonl 的行 */
	constructor(rows = []) {
		/** @type {Map<string, object>} 指纹 → 下发行 */
		this.map = new Map();
		for (const row of rows ?? []) this.set(row);
	}

	static fromRows(rows) {
		return new BankLite(rows);
	}

	/** JSONL 里坏一行不该让整包失效：跳过那行，剩下的照常用。 */
	static fromJSONL(text) {
		const rows = [];
		for (const line of String(text ?? '').split('\n')) {
			const t = line.trim();
			if (!t) continue;
			try {
				rows.push(JSON.parse(t));
			} catch {
				/* 坏行跳过 */
			}
		}
		return new BankLite(rows);
	}

	/** 装入一行。同一指纹理论上后端已经合成一条了；真来了两条，verified 不能被 candidate 挤掉。 */
	set(row) {
		if (!row || typeof row !== 'object' || !row.question) return null;
		const id = idOf({ question: row.question, type: row.type });
		const prev = this.map.get(id);
		if (prev && statusOf(prev) === VERIFIED && statusOf(row) !== VERIFIED) return prev;
		this.map.set(id, row);
		return row;
	}

	get size() {
		return this.map.size;
	}

	get(id) {
		return this.map.get(id);
	}

	tier(id) {
		const row = this.map.get(id);
		return row ? statusOf(row) : null;
	}

	list(status) {
		return [...this.map.values()].filter((r) => (status ? statusOf(r) === status : true));
	}

	/**
	 * 查一道题，给「建议」。
	 *
	 * @param {{question:string, type:string, options:any}} reading 页面上读到的题
	 * @returns {{
	 *   id: string, status: 'verified'|'candidate'|'near'|'unknown', entry: object|null,
	 *   answer_texts: string[], picks: number[], texts: string[], score: number, note: string
	 * }} picks 是**当前页面选项数组**里的下标；点不点由人决定。
	 */
	suggest(reading, { near = true } = {}) {
		const id = idOf(reading);
		const type = normalizeType(reading?.type);
		const pageTexts = optionTexts(reading?.options);

		const hit = this.map.get(id);
		if (hit) return this.#verdict(hit, { id, type, pageTexts, score: 1, near: false });

		const best = near ? this.#nearest(reading?.question, type) : null;
		if (!best) {
			return { id, status: 'unknown', entry: null, answer_texts: [], picks: [], texts: [], score: 0, note: '没有这道题的记录' };
		}
		return this.#verdict(best.row, { id, type, pageTexts, score: best.score, near: true });
	}

	/**
	 * 只建议「永不自动合并」的那一类近似：另一条卷面的题干跟眼前这道高度相似。
	 * 题干被改写过的题（Q83/Q88 那类）指纹挡不住，靠这层兜。只出建议，不冒充同一题。
	 */
	#nearest(question, type) {
		const key = titleKey(question);
		if (key.length < 4) return null;
		let best = null;
		for (const row of this.map.values()) {
			if (normalizeType(row.type) !== type) continue;
			const score = compareTwoStrings(key, titleKey(row.question));
			if (score >= NEAR_THRESHOLD && (!best || score > best.score)) best = { row, score };
		}
		return best;
	}

	#verdict(row, { id, type, pageTexts, score, near }) {
		const status = statusOf(row);
		const texts = answerTextsOf(row);
		const resolved = texts.length ? resolveAnswers(type, [texts], pageTexts) : { picks: [], texts: [] };
		const picks = resolved.picks ?? [];

		const pct = Math.round(score * 100);
		let note;
		if (!texts.length) {
			note = '有这道题的记录，但没有任何答案（没人确认过，采集时也没记录作答）—— 只能算「见过」';
		} else if (!picks.length) {
			note = '库里的答案锚不到当前页面的选项上（两次的选项集对不上）—— 别照抄，请人工判断';
		} else if (near) {
			note = `库里没有一模一样的题；最接近的一条相似度 ${pct}%${status === VERIFIED ? '（已人工确认）' : '（未确认）'} —— 仅供参考`;
		} else if (status === VERIFIED) {
			note = '已人工确认过';
		} else {
			note = '别人采集的候选答案（尚未人工确认）—— 仅供参考';
		}

		return {
			id,
			status: near ? 'near' : status,
			entry: row,
			answer_texts: texts,
			picks,
			texts: resolved.texts ?? picks.map((i) => pageTexts[i]),
			score,
			note
		};
	}
}
