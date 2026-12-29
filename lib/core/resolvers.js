/**
 * 四种题型的答案匹配算法。
 *
 * 逐字移植自 ocsjs `packages/core/src/core/worker/resolvers/*.ts`，
 * 去掉 TS 类型与 DOM 依赖，只保留纯函数逻辑，行为与原实现一致。
 */
import { splitAnswer, resolvePlainAnswer, nowrap } from './text.js';
import {
	removeRedundant,
	answerNormalizedMatch,
	answerSimilar,
	answerSimilarWithGap,
	normalizeString,
	clearString
} from './similarity.js';
import { findBestMatch } from './string-similarity.js';

/**
 * 单选题匹配算法（自适应）
 *
 * 四阶段自动匹配，无需手动选择模式：
 * 1. 归一化精确匹配 — 去除标点/空格/全角半角差异后精确比对
 * 2. 相似匹配 — 取所有选项中相似度最高且超过阈值的那个
 * 3. 纯ABCD答案兜底
 * 4. 多片段答案适配 — 题库答案被分隔符拆成多片段时，合并为一个答案后重新调用本算法
 *
 * @param {string[]} answers  所有题库返回的答案列表
 * @param {string[]} options  选项文本列表
 * @param {string[]} [separators] 答案分隔符
 * @returns {{finish: boolean, option?: string, ratings?: number[], allAnswer?: string[], options?: string[]}}
 */
export function resolveSingle(answers, options, separators) {
	const allAnswer = answers.map((a) => splitAnswer(a, separators)).flat();
	const optionStrings = options.map(removeRedundant);

	// ========== 阶段1: 归一化精确匹配 ==========
	const normalizedResult = answerNormalizedMatch(allAnswer, optionStrings);
	if (normalizedResult.length) {
		const index = optionStrings.findIndex((opt) => opt === normalizedResult[0]);
		if (index !== -1) {
			return { finish: true, option: options[index] };
		}
	}

	// ========== 阶段2: 相似匹配（取最优） ==========
	const ratings = answerSimilar(allAnswer, optionStrings);

	let bestIndex = -1;
	let bestRating = 0;
	ratings.forEach((r, i) => {
		if (r.rating > bestRating) {
			bestRating = r.rating;
			bestIndex = i;
		}
	});

	if (bestIndex !== -1 && bestRating > 0.6) {
		return {
			finish: true,
			option: options[bestIndex],
			ratings: ratings.map((r) => r.rating)
		};
	}

	// ========== 阶段3: 纯ABCD答案兜底 ==========
	for (const answer of allAnswer) {
		const ans = resolvePlainAnswer(nowrap(answer, '').trim());
		// 单选仅允许单字母答案（多字母视为多选答案，不在此处理）
		if (ans && ans.length === 1) {
			const index = ans.charCodeAt(0) - 65;
			if (optionStrings[index] !== undefined) {
				return { finish: true, option: options[index] };
			}
		}
	}

	// ========== 阶段4: 多片段答案适配（最后阶段） ==========
	// 当题库答案被分隔符拆成多个片段（如 "听党指挥 # 能打胜仗 # 作风优良"）时，
	// 单选的正确选项应是这些片段拼接后的整体。此处将所有片段合并为一个答案，
	// 再重新走一遍单选匹配流程：完整覆盖时阶段1即可精确命中；若仅覆盖部分片段，
	// 合并后的答案既无法精确匹配、相似度也达不到阈值，从而返回未命中。
	if (allAnswer.length > 1) {
		const merged = allAnswer.join('');
		const r = resolveSingle([merged], options, separators);
		if (r.finish) {
			return r;
		}
	}

	return { finish: false, allAnswer, options: optionStrings };
}

/**
 * 多选题匹配算法（自适应）
 *
 * 两阶段自动匹配，无需手动选择模式：
 * 1. 归一化匹配（单向 答案⊇选项）— 去除标点/空格差异后，仅当答案包含选项（或相等）才视为命中；
 *    不取"选项包含答案"方向，避免 "TCP" 误选 "TCP/IP协议" 等语义不一致的选项
 * 2. 相似匹配 + 领先度消歧 — 候选选项两两比较，文本相似时只保留匹配度更高的
 * 3. 纯ABCD答案兜底
 *
 * @param {string[]} resultAnswers  每个题库结果的原始答案字符串列表
 * @param {string[]} options         选项文本列表
 * @param {string[]} [separators]    答案分隔符
 * @returns {{finish: boolean, options?: string[], plainOptions?: string[], groups?: any[]}}
 */
export function resolveMultiple(resultAnswers, options, separators) {
	const optionStrings = options.map(removeRedundant);

	/** @type {any[]} */
	const groups = [];

	for (let i = 0; i < resultAnswers.length; i++) {
		const answers = splitAnswer(resultAnswers[i].trim(), separators);

		// 阶段1: 归一化匹配（包含式）
		const normalizedGroup = {
			options: [],
			answers: [],
			ratings: [],
			similarSum: 0,
			similarCount: 0
		};
		const normalizedOptions = answerNormalizedMatch(answers, optionStrings);
		for (const opt of normalizedOptions) {
			// answerNormalizedMatch 返回的是 optionStrings（已 removeRedundant）中的字符串，
			// 故在 optionStrings 中定位索引，再映射回原始 options，避免前缀剥离后查找不到
			const idx = optionStrings.indexOf(opt);
			if (idx !== -1) {
				// 严格方向：仅当 答案⊇选项（或归一化相等）时才视为命中，
				// 避免 "TCP" 误选 "TCP/IP协议" 等选项⊇答案的误匹配
				const matchedAns = answers.find((a) => {
					const na = normalizeString(removeRedundant(a));
					const no = normalizeString(removeRedundant(opt));
					return na === no || na.includes(no);
				});
				if (!matchedAns) continue;
				normalizedGroup.options.push(options[idx]);
				normalizedGroup.answers.push(matchedAns);
				// 归一化匹配中，答案与选项完全归一化相等的评分更高
				const na = normalizeString(removeRedundant(matchedAns));
				const no = normalizeString(removeRedundant(opt));
				const rating = na === no ? 1 : 0.8;
				normalizedGroup.ratings.push(rating);
				normalizedGroup.similarSum += rating;
				normalizedGroup.similarCount += 1;
			}
		}
		// 归一化匹配结果也需要消歧
		const normalizedDisambiguated = disambiguateSimilarOptions(normalizedGroup.options, normalizedGroup.ratings);
		const normalizedKeptIndices = normalizedDisambiguated.map((opt) => normalizedGroup.options.indexOf(opt));
		normalizedGroup.options = normalizedDisambiguated;
		normalizedGroup.answers = normalizedKeptIndices.map((idx) => normalizedGroup.answers[idx]);
		normalizedGroup.ratings = normalizedKeptIndices.map((idx) => normalizedGroup.ratings[idx]);
		normalizedGroup.similarCount = normalizedGroup.options.length;
		normalizedGroup.similarSum = normalizedGroup.ratings.reduce((a, b) => a + b, 0);

		// 相似度匹配
		const ratingGroup = { options: [], answers: [], ratings: [], similarSum: 0, similarCount: 0 };
		const ratings = answerSimilarWithGap(answers, optionStrings);
		for (let j = 0; j < ratings.length; j++) {
			if (ratings[j].rating > 0.6) {
				ratingGroup.options.push(options[j]);
				ratingGroup.answers.push(ratings[j].target);
				ratingGroup.ratings.push(ratings[j].rating);
				ratingGroup.similarSum += ratings[j].rating;
				ratingGroup.similarCount += 1;
			}
		}

		// 领先度消歧
		const disambiguated = disambiguateSimilarOptions(ratingGroup.options, ratingGroup.ratings);
		const keptIndices = disambiguated.map((opt) => ratingGroup.options.indexOf(opt));
		ratingGroup.options = disambiguated;
		ratingGroup.answers = keptIndices.map((idx) => ratingGroup.answers[idx]);
		ratingGroup.ratings = keptIndices.map((idx) => ratingGroup.ratings[idx]);
		ratingGroup.similarCount = ratingGroup.options.length;
		ratingGroup.similarSum = ratingGroup.ratings.reduce((a, b) => a + b, 0);

		// 选匹配度最高的
		const best = [normalizedGroup, ratingGroup].sort(
			(a, b) => b.similarCount * 100 + b.similarSum - a.similarCount * 100 - a.similarSum
		)[0];
		groups[i] = best;
	}

	const sorted = groups
		.filter((g) => g.similarCount !== 0)
		.sort((a, b) => {
			const bsc = b.similarCount * 100;
			const asc = a.similarCount * 100;
			return bsc + b.similarSum - asc - a.similarSum;
		});

	if (sorted[0]) {
		return { finish: true, options: sorted[0].options, groups: sorted };
	}

	// 纯ABCD答案兜底
	/** @type {string[]} */
	const plainOptions = [];
	for (const answer of resultAnswers) {
		const ans = nowrap(answer, '').trim();
		if (resolvePlainAnswer(ans)) {
			for (const char of ans) {
				const index = char.charCodeAt(0) - 65;
				if (options[index] !== undefined) {
					plainOptions.push(options[index]);
				}
			}
		}
	}

	if (plainOptions.length) {
		return { finish: true, plainOptions: [...new Set(plainOptions)] };
	}

	return { finish: false };
}

/**
 * 领先度消歧：候选选项两两比较文本相似度，如果非常相似则只保留与答案匹配度更高的
 * 解决多选题"一字之差的选项全选"问题
 *
 * 示例：
 *   选项A "计算机网络" rating=1.0，选项B "计算机网络原理" rating=0.8
 *   二者文本相似度 > 0.6 → 只保留 rating 更高的 A
 *
 * @param {string[]} options
 * @param {number[]} ratings
 * @param {number} [threshold]
 * @returns {string[]}
 */
export function disambiguateSimilarOptions(options, ratings, threshold = 0.6) {
	if (options.length <= 1) return options;

	const normalized = options.map((o) => normalizeString(removeRedundant(o)));
	const eliminated = new Set();

	for (let i = 0; i < options.length; i++) {
		if (eliminated.has(i)) continue;
		for (let j = i + 1; j < options.length; j++) {
			if (eliminated.has(j)) continue;
			const pairwise = findBestMatch(normalized[i], [normalized[j]]).bestMatch.rating;
			if (pairwise > threshold) {
				if (ratings[i] >= ratings[j]) {
					eliminated.add(j);
				} else {
					eliminated.add(i);
					break;
				}
			}
		}
	}

	return options.filter((_, i) => !eliminated.has(i));
}

const CORRECT_WORDS = ['是', '对', '正确', '确定', '√', '对的', '是的', '正确的', 'true', 'True', 'T', 'yes', '1'];

const INCORRECT_WORDS = [
	'非',
	'否',
	'错',
	'错误',
	'×',
	'X',
	'错的',
	'不对',
	'不正确的',
	'不正确',
	'不是',
	'不是的',
	'false',
	'False',
	'F',
	'no',
	'0'
];

/**
 * 判断题匹配算法
 *
 * 遍历题库答案，判断答案文本是否包含正确/错误关键词，
 * 然后在选项中匹配对应关键词的选项。
 *
 * @param {string[][]} answerGroups  每个题库的答案列表
 * @param {string[]} options         选项文本列表
 * @returns {{finish: boolean, option?: string}}
 */
export function resolveJudgement(answerGroups, options) {
	for (const answers of answerGroups) {
		const answerShowCorrect = answers.find((a) => matches(a, CORRECT_WORDS));
		const answerShowIncorrect = answers.find((a) => matches(a, INCORRECT_WORDS));

		if (answerShowCorrect || answerShowIncorrect) {
			for (const option of options) {
				const textShowCorrect = matches(option, CORRECT_WORDS);
				const textShowIncorrect = matches(option, INCORRECT_WORDS);

				if (answerShowCorrect && textShowCorrect) {
					return { finish: true, option };
				}
				if (answerShowIncorrect && textShowIncorrect) {
					return { finish: true, option };
				}
			}

			return { finish: false };
		}
	}

	return { finish: false };
}

function matches(target, words) {
	return words.some(
		(word) => clearString(removeRedundant(word), '√', '×') === clearString(removeRedundant(target), '√', '×')
	);
}

/** 检测选项是否为判断题性质（仅有两个选项，且分别为"对"和"错"性质） */
export function isJudgementOptions(options) {
	if (options.length !== 2) return false;
	const hasCorrect = options.some((opt) => matches(opt, CORRECT_WORDS));
	const hasIncorrect = options.some((opt) => matches(opt, INCORRECT_WORDS));
	return hasCorrect && hasIncorrect;
}

/**
 * 填空题匹配算法
 *
 * 遍历题库答案，找到答案数量与填空框数量一致的答案组，
 * 或者填空框只有一个时将所有答案合并。
 *
 * @param {string[][]} answerGroups  每个题库的答案列表
 * @param {number} blankCount        填空框数量
 * @param {string[]} [separators]    答案分隔符
 * @returns {{finish: boolean, answers?: string[]}}
 */
export function resolveCompletion(answerGroups, blankCount, separators) {
	for (const answers of answerGroups) {
		let ans = answers.filter((a) => a);
		if (ans.length === 1) {
			ans = splitAnswer(ans[0], separators);
		}

		if (ans.length !== 0 && (ans.length === blankCount || blankCount === 1)) {
			if (ans.length === blankCount) {
				return { finish: true, answers: ans };
			} else if (blankCount === 1) {
				return { finish: true, answers: [ans.join(' ')] };
			}
		}
	}

	return { finish: false };
}
