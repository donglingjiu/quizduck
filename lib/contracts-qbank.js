/**
 * 采集条目的 schema 校验 —— 扩展侧的最后一道闸。
 *
 * 为什么扩展也要校验：服务端 `assertNoVerifiedFields()` 会 400 拒绝带 `verified_answer` 的写入，
 * 但那是**事后拒绝**。扩展这里先挡一遍，等于「不发出越界的请求」，出问题时日志干净得多。
 * 两边共用同一份字段名，改一处要改两处 —— 这份是从 `server/db.js` 的 FORBIDDEN 抄来的。
 *
 * 这个文件本身不调大模型，但它接收 `reading.assistant_answer` / `reading.confidence` ——
 * 那两个字段可能来自 `lib/llm.js`（AI 解题），也可能来自 `huawei-adapter.js`（页面选中态）。
 * 显式值优先于 `selected` 兜底，所以模型答案喂进来时会自动覆盖页面现状。
 */
import { normalizeType, TYPE_LABELS } from './core/merge.js';

/** 服务端 `server/db.js` 的同一份红线。贡献者 token 写这两个字段一律被 400 拒。 */
export const FORBIDDEN_FIELDS = ['verified_answer', 'verified_source', 'status'];

/** 判断/单选/多选/填空 —— 与 `src/merge.js` 的 TYPE_LABELS 同键。 */
export const CANONICAL_TYPES = Object.values(TYPE_LABELS);

/**
 * 采集来源标记。区分「正式考试」与「练习/模拟」与「AI 解题」，审核时你一眼能看出这条是哪来的。
 * 注意这只是**标注**，不代表权限差异 —— 服务端不区分来源。
 */
export const SOURCES = {
	exam: 'extension-exam',
	practice: 'extension-practice',
	manual: 'extension-manual',
	ai: 'extension-ai'
};

export class ContractError extends Error {
	constructor(message) {
		super(message);
		this.name = 'ContractError';
	}
}

/** 非空字符串；空白归一化掉，避免同一题因空格差异算出两个指纹。 */
function str(value, field, { required = true } = {}) {
	if (value === undefined || value === null) {
		if (required) throw new ContractError(`缺字段：${field}`);
		return '';
	}
	const s = String(value).replace(/[\s　]+/g, ' ').trim();
	if (required && !s) throw new ContractError(`字段为空：${field}`);
	return s;
}

/**
 * 把页面读到的原始结构转成 canonical 采集条目。
 *
 * @param {object} reading  `lib/huawei-adapter.js` 的 read 结果
 * @param {object} meta     本次会话的定位信息
 * @returns {object} 可直接 POST /api/v1/capture 的对象
 */
export function makeCapture(reading, meta = {}) {
	if (!reading || typeof reading !== 'object') throw new ContractError('reading 必须是对象');

	const type = normalizeType(reading.type);
	if (!TYPE_LABELS[type]) {
		throw new ContractError(`题型无法归一：${JSON.stringify(reading.type)}（识别到 ${type}）`);
	}

	const question = str(reading.question, 'question');
	const options = Array.isArray(reading.options) ? reading.options : [];
	if (!options.length && type !== 'completion') {
		throw new ContractError('选项为空 —— 页面可能还没渲染完，或选择器失效');
	}

	const entry = {
		type: TYPE_LABELS[type],
		question,
		options: options.map((o, i) => ({
			key: str(o?.key, `options[${i}].key`, { required: false }) || String.fromCharCode(65 + i),
			text: str(o?.text, `options[${i}].text`)
		})),
		// assistant_answer 是「采集时页面上是什么状态」，可能是空的 —— 空就留空，
		// 绝不用任何推测值填充。空着不丢人，猜一个填进去才是污染题库。
		//
		// ★ 读题端（huawei-adapter.js）把选中态放在 `selected`（选项**字母**数组），
		//   采集条目里这个字段却叫 `assistant_answer` —— 两个名字不一样，中间得有人接一下。
		//   没接的版本里「人点完再采集」记下来的答案恒为 null（e2e 里 fixture 明明选了 B），
		//   于是「作答分歧」这条冲突信号从真实采集里永远发不出来。
		//   这里回落一次；两条都给时以显式的 assistant_answer 为准。
		assistant_answer:
			str(reading.assistant_answer ?? (Array.isArray(reading.selected) ? reading.selected.join('') : ''), 'assistant_answer', { required: false }) ||
			null,
		confidence: str(reading.confidence ?? '', 'confidence', { required: false }) || null,
		idx: Number.isFinite(reading.idx) ? reading.idx : null,
		total: Number.isFinite(reading.total) ? reading.total : null,
		score: Number.isFinite(reading.score) ? reading.score : null,
		session_id: str(meta.sessionId, 'session_id', { required: false }) || null,
		source: str(meta.source, 'source') || SOURCES.exam,
		page_url: str(meta.pageUrl, 'page_url', { required: false }) || null
	};

	assertCapture(entry);
	return entry;
}

/**
 * 独立校验一条**已经成型**的条目（上传前再走一遍，兜住手工塞进来的东西）。
 * 抛 ContractError，调用方负责转成 UI 上的红字。
 */
export function assertCapture(entry) {
	if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new ContractError('条目必须是对象');

	for (const f of FORBIDDEN_FIELDS) {
		if (f in entry) {
			throw new ContractError(`采集条目不得含 ${f} —— 这个字段只能由人工核对（curator）写入，扩展无权提交`);
		}
	}

	if (!CANONICAL_TYPES.includes(entry.type)) throw new ContractError(`题型不合法：${entry.type}`);
	str(entry.question, 'question');
	if (!Array.isArray(entry.options)) throw new ContractError('options 必须是数组');

	const keys = new Set();
	entry.options.forEach((o, i) => {
		const key = str(o?.key, `options[${i}].key`);
		str(o?.text, `options[${i}].text`);
		if (keys.has(key)) throw new ContractError(`选项 key 重复：${key}`);
		keys.add(key);
	});

	if (entry.assistant_answer !== null && entry.assistant_answer !== undefined) {
		const letters = String(entry.assistant_answer)
			.split(/[,，;；\s]+/)
			.filter(Boolean)
			// 单选题只能有一个字母；多选题允许多个。判断题在页面上也是两个选项、单选行为。
			.join('');
		if (!/^[A-Z]+$/.test(letters)) {
			throw new ContractError(`assistant_answer 只接受选项字母（如 "A" / "AB"），收到 ${JSON.stringify(entry.assistant_answer)}`);
		}
		if (entry.type !== '多选题' && letters.length > 1) {
			throw new ContractError(`${entry.type} 不该有多个答案：${entry.assistant_answer}`);
		}
		const known = [...letters].every((L) => keys.has(L));
		if (!known) throw new ContractError(`assistant_answer 引用了不存在的选项：${entry.assistant_answer}`);
	}

	return entry;
}

/**
 * 上传前把条目削成服务端要的形状 —— 去掉 `page_url` 这类只对本地有用的定位信息。
 * 保留 session_id / source：审核时要看这条是谁、在哪种场景下采的。
 */
export function toWire(entry) {
	assertCapture(entry);
	const { page_url: _drop, ...wire } = entry;
	return wire;
}
