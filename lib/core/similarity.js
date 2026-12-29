/**
 * 字符串归一化与相似度匹配原语。
 *
 * 逐字移植自 ocsjs `packages/core/src/core/utils/string.ts`，行为保持不变：
 * 解决「多一个标点 / 全半角不同 / 选项带 A. 前缀 / 答案是字母还是全文」的匹配问题。
 */
import { findBestMatch } from './string-similarity.js';

/**
 * 删除特殊字符，全部转小写，只保留英文、数字、中文。
 * @param {string} str
 * @param {...string} exclude 额外保留的字符
 */
export function clearString(str, ...exclude) {
	exclude.push(...['①②③④⑤⑥⑦⑧⑨']);
	return String(str ?? '')
		.trim()
		.toLocaleLowerCase()
		.replace(RegExp(`[^\\u2E80-\\u9FFFA-Za-z0-9${exclude.join('')}]*`, 'g'), '');
}

/**
 * 归一化字符串：去除中英标点与空白、全角转半角后，再 clearString。
 * 用于精确匹配前的预处理，忽略空白和标点差异。
 * @param {string} str
 */
export function normalizeString(str) {
	return clearString(
		String(str ?? '')
			.replace(/[，。！？；：“”‘’、（）【】《》\s]/g, '') // 去除中文标点和空白
			.replace(/[,.\-!?;:'"()[\]<>]/g, '') // 去除英文标点
			.replace(/[ａ-ｚＡ-Ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)) // 全角→半角
			.replace(/％/g, '%')
	);
}

/**
 * 删除题目选项开头的冗余标签，两条规则依次执行：
 * 1. `A.` / `A、` / `A)` 等带分隔符的标签：字母 + 分隔符 + 内容
 * 2. `A选项` / `C男女平等` 等字母紧跟中文的标签：字母 + 中文内容
 *    （仅当字母后紧跟中文时剥离，故 "TCP协议"、"CPU" 等字母串不被误删）
 * @param {string} str
 */
export function removeRedundant(str) {
	return (
		String(str ?? '')
			.trim()
			.replace(/^[A-Z]{1}[^A-Za-z0-9⺀-鿿]+([A-Za-z0-9⺀-鿿]+)/, '$1')
			.replace(/^[A-Z]{1}([⺀-鿿][A-Za-z0-9⺀-鿿]*)/, '$1') || ''
	);
}

/**
 * 归一化精确匹配：对答案和选项归一化后比对，返回命中的选项（按匹配置信度降序）。
 *
 * 方向说明：仅取「答案 ⊇ 选项」或相等，不取「选项 ⊇ 答案」，
 * 避免 "TCP" 误选 "TCP/IP协议"、"相对论" 误选 "爱因斯坦的相对论" 等语义不一致的选项。
 *
 * @param {string[]} answers
 * @param {string[]} options
 * @returns {string[]} 命中的选项原文
 */
export function answerNormalizedMatch(answers, options) {
	const _answers = answers.map(removeRedundant).map(normalizeString);
	const _options = options.map(removeRedundant).map(normalizeString);

	return _answers.length !== 0
		? _options
				.map((opt, i) => {
					let level = 0;
					if (opt) {
						for (const ans of _answers) {
							if (ans === opt) {
								level = 2;
								break;
							} else if (ans.includes(opt)) {
								level = 1;
							}
						}
					}
					return { opt, original: options[i], level };
				})
				.filter(({ level }) => level > 0)
				.sort((a, b) => b.level - a.level)
				.map(({ original }) => original)
		: [];
}

/**
 * 相似度匹配：返回每个选项与答案列表的最高相似度。
 * @param {string[]} answers
 * @param {string[]} options
 * @returns {{target: string, rating: number}[]}
 */
export function answerSimilar(answers, options) {
	const _answers = answers.map(removeRedundant).map((a) => clearString(a));
	const _options = options.map(removeRedundant).map((o) => clearString(o));

	return _answers.length !== 0
		? _options.map((option) => {
				if (option.trim() === '') return { rating: 0, target: '' };
				return findBestMatch(option, _answers).bestMatch;
		  })
		: _options.map(() => ({ rating: 0, target: '' }));
}

/**
 * 带领先度（gap）的相似度匹配：最高分选项还附带与次高分的差（领先度）。
 * 用于解决「相似选项全选」问题。
 * @param {string[]} answers
 * @param {string[]} options
 * @returns {{target: string, rating: number, gap: number}[]}
 */
export function answerSimilarWithGap(answers, options) {
	const _answers = answers.map(removeRedundant).map((a) => clearString(a));
	const _options = options.map(removeRedundant).map((o) => clearString(o));

	if (_answers.length === 0) {
		return _options.map(() => ({ rating: 0, target: '', gap: 0 }));
	}

	const ratings = _options.map((option) => {
		if (option.trim() === '') return { rating: 0, target: '' };
		return findBestMatch(option, _answers).bestMatch;
	});

	const sortedRatings = [...ratings].sort((a, b) => b.rating - a.rating);
	const maxRating = sortedRatings[0]?.rating ?? 0;
	let secondRating = 0;
	for (let i = 1; i < sortedRatings.length; i++) {
		if (sortedRatings[i].rating < maxRating) {
			secondRating = sortedRatings[i].rating;
			break;
		}
	}

	return ratings.map((r) => ({
		...r,
		gap: r.rating === maxRating ? maxRating - secondRating : 0
	}));
}

/**
 * 精准匹配：返回文本完全一致的选项。
 * @param {string[]} answers
 * @param {string[]} options
 */
export function answerExactMatch(answers, options) {
	const _answers = answers.map(removeRedundant);
	const _options = options.map(removeRedundant);

	return _answers.length !== 0
		? _options.filter((option) => _answers.find((answer) => answer.trim() === option.trim()))
		: [];
}
