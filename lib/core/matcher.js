/**
 * 题型分派层：把「一个题目 + 一组题库候选答案」收敛成一个统一结果。
 *
 * 对应 ocsjs `core/worker/question.resolver.ts` 里的 `createDefaultQuestionResolver`，
 * 但剥离 DOM：输入是纯字符串（选项文本），输出是选项下标 / 文本，
 * 由调用方决定怎么点、怎么填。
 */
import {
	resolveSingle,
	resolveMultiple,
	resolveJudgement,
	resolveCompletion,
	isJudgementOptions
} from './resolvers.js';

/** 题目类型 */
export const QUESTION_TYPES = ['single', 'multiple', 'judgement', 'completion'];

/**
 * 统一作答结果。
 * @typedef {{
 *   finish: boolean,
 *   type: string,
 *   picks: number[],   // 命中的选项下标（多选题为多个；填空题为填空框下标）
 *   texts: string[],   // 命中的文本（选项原文 / 填空内容）
 *   detail: any        // 底层 resolver 的原始结果，便于排查
 * }} ResolveResult
 */

/**
 * 对一道题作答。
 *
 * @param {'single'|'multiple'|'judgement'|'completion'} type 题型
 * @param {string[][]} answerGroups 题库候选答案，按可信度降序传入（verified 在前）
 * @param {string[]} optionTexts 选项文本（判断题/单选题）或填空框占位（填空题）
 * @param {string[]} [separators] 答案分隔符，默认见 text.js
 * @returns {ResolveResult}
 */
export function resolveAnswers(type, answerGroups, optionTexts = [], separators) {
	/** @type {ResolveResult} */
	const base = { finish: false, type, picks: [], texts: [], detail: undefined };

	if (!Array.isArray(answerGroups) || answerGroups.length === 0) return base;
	const groups = answerGroups
		.map((g) => (Array.isArray(g) ? g : [g]).map((a) => String(a ?? '')).filter((a) => a.length > 0))
		.filter((g) => g.length > 0);
	if (groups.length === 0) return base;

	const flat = groups.flat();
	const indexOfOption = (text) => optionTexts.indexOf(text);

	switch (type) {
		case 'single': {
			// 选项本身具备判断题性质时，直接走判断题逻辑（与 ocsjs 一致）
			if (isJudgementOptions(optionTexts.map((o) => String(o).trim()))) {
				const judged = resolveJudgement(groups, optionTexts);
				const picks = judged.finish && judged.option !== undefined ? [indexOfOption(judged.option)].filter((i) => i !== -1) : [];
				return {
					finish: judged.finish,
					type: judged.finish ? 'judgement' : 'single',
					picks,
					texts: judgingTexts(picks, optionTexts),
					detail: judged
				};
			}

			const r = resolveSingle(flat, optionTexts, separators);
			const picks = r.finish && r.option !== undefined ? [indexOfOption(r.option)].filter((i) => i !== -1) : [];
			return {
				finish: r.finish,
				type: 'single',
				picks,
				texts: judgingTexts(picks, optionTexts),
				detail: r
			};
		}

		case 'multiple': {
			const r = resolveMultiple(flat, optionTexts, separators);
			// 纯 ABCD 答案兜底走 plainOptions，普通匹配走 options
			const resolved = r.finish ? r.options ?? r.plainOptions : undefined;
			const picks = (resolved ?? []).map(indexOfOption).filter((i) => i !== -1);
			return {
				finish: r.finish && picks.length > 0,
				type: 'multiple',
				picks,
				texts: judgingTexts(picks, optionTexts),
				detail: r
			};
		}

		case 'judgement': {
			const r = resolveJudgement(groups, optionTexts);
			const picks = r.finish && r.option !== undefined ? [indexOfOption(r.option)].filter((i) => i !== -1) : [];
			return {
				finish: r.finish,
				type: 'judgement',
				picks,
				texts: judgingTexts(picks, optionTexts),
				detail: r
			};
		}

		case 'completion': {
			// 填空题：optionTexts 只用于提供填空框数量（其内容无意义）
			const r = resolveCompletion(groups, optionTexts.length, separators);
			if (!r.finish || !r.answers) return { ...base, type: 'completion', detail: r };
			return {
				finish: true,
				type: 'completion',
				picks: r.answers.map((_, i) => i),
				texts: r.answers,
				detail: r
			};
		}

		default:
			return { ...base, detail: { error: `未知题型: ${type}` } };
	}
}

function judgingTexts(picks, optionTexts) {
	return picks.map((i) => optionTexts[i]);
}

/**
 * 从一组题库命中结果推导出答案组，供 {@link resolveAnswers} 使用。
 * @param {{answer: string|string[]}[]} hits
 * @returns {string[][]}
 */
export function answerGroupsOf(hits) {
	return hits
		.filter(Boolean)
		.map((h) => (Array.isArray(h.answer) ? h.answer : [h.answer]))
		.map((g) => g.map((a) => String(a ?? '')).filter((a) => a.length > 0))
		.filter((g) => g.length > 0);
}
