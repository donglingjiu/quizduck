/**
 * 零依赖的字符串相似度实现（Sørensen–Dice 二元组系数）。
 *
 * 移植自 npm 包 `string-similarity`，使其可直接运行于 Chrome 扩展 / Node，
 * 无需任何构建步骤或第三方依赖。算法与上游一致，故答案匹配结果与原 OCS 保持一致。
 */

/**
 * 计算两个字符串的相似度。
 * @param {string} first
 * @param {string} second
 * @returns {number} 0 ~ 1
 */
export function compareTwoStrings(first, second) {
	first = String(first).replace(/\s+/g, '');
	second = String(second).replace(/\s+/g, '');

	if (first === second) return 1;
	if (first.length < 2 || second.length < 2) return 0;

	/** @type {Map<string, number>} */
	const firstBigrams = new Map();
	for (let i = 0; i < first.length - 1; i++) {
		const bigram = first.substring(i, i + 2);
		firstBigrams.set(bigram, (firstBigrams.get(bigram) || 0) + 1);
	}

	let intersectionSize = 0;
	for (let i = 0; i < second.length - 1; i++) {
		const bigram = second.substring(i, i + 2);
		const count = firstBigrams.get(bigram) || 0;
		if (count > 0) {
			firstBigrams.set(bigram, count - 1);
			intersectionSize++;
		}
	}

	return (2.0 * intersectionSize) / (first.length + second.length - 2);
}

/**
 * 在候选列表中找出与主串最相似的一项。
 * @param {string} mainString
 * @param {string[]} targetStrings
 * @returns {{ ratings: {target: string, rating: number}[], bestMatch: {target: string, rating: number}, bestMatchIndex: number }}
 */
export function findBestMatch(mainString, targetStrings) {
	if (typeof mainString !== 'string') throw new Error('findBestMatch: 主串必须为字符串');
	if (!Array.isArray(targetStrings) || targetStrings.length === 0) {
		throw new Error('findBestMatch: 候选列表不能为空');
	}
	if (targetStrings.some((s) => typeof s !== 'string')) {
		throw new Error('findBestMatch: 候选列表元素必须为字符串');
	}

	const ratings = [];
	let bestMatchIndex = 0;
	for (let i = 0; i < targetStrings.length; i++) {
		const rating = compareTwoStrings(mainString, targetStrings[i]);
		ratings.push({ target: targetStrings[i], rating });
		if (rating > ratings[bestMatchIndex].rating) bestMatchIndex = i;
	}
	return { ratings, bestMatch: ratings[bestMatchIndex], bestMatchIndex };
}
