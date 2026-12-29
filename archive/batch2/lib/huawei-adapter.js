/**
 * 华为认证考试/练习页面的**只读**适配器。
 *
 * ★ 这个文件里没有也不允许有：点击「下一题」、点「交卷」、调 tiny.save()。
 *   读题是只读的；勾选选项由 page-write.js 负责（自动勾选，但不交卷、不翻页）。
 *   它只做一件事 —— 把当前页面上这一道题读成一个普通对象交出去。
 *
 * ★ 为什么读题函数必须整块自包含：
 *   `chrome.scripting.executeScript({ func })` 是把这个函数**序列化**后塞进页面执行的，
 *   它拿不到本模块的任何 import / 闭包变量。所以 readPage() 内部所有 helper 都写在函数体里，
 *   一个 `import` 都不能引用。外面这层模块壳只负责导出和给人看的工具函数。
 *
 * ★ 选择器来源：都是在这套页面上实测过的。标「已验证」的是亲眼确认过的；
 *   标「待确认」的是按同一套 DOM 习惯推的，第一次在真实页面跑时用 inspectRead() 看一眼匹配到了哪个，
 *   不对就改 readPage() 里 SEL 的那一条 —— 改一处即可，不用动逻辑。
 */
// 选择器表**只有一份**，在下面 readPage() 的函数体里（序列化要求，见文件头）。
// 这里不再抄一份 —— 抄一份就会两边漂移，而漂移了还照样能跑，最难查。

/**
 * 在页面里跑的那个函数（整块自包含，别在它里面引用外部名字）。
 *
 * @returns {{
 *   ok: boolean, reason?: string,
 *   question?: string, type?: string, type_source?: 'declared'|'inferred',
 *   options?: {key:string,text:string}[], selected?: string[],
 *   idx?: number|null, total?: number|null, questionId?: string,
 *   matched?: object, href?: string
 * }}
 *   `selected` 是**页面上此刻已经选中的选项字母** —— 也就是「采集时页面上是什么状态」，
 *   它可能是空的（人还没点），空就空着，绝不用任何推测值填充。
 */
export function readPage() {
	const SEL = {
		stem: ['div.exam-item div.item-content', 'div.item-content', '.exam-item .item-content'],
		answers: ['div.exam-item div.answer', 'div.answer'],
		label: ['div.answer label', '.answer label'],
		inputs: ['div.exam-item input[type=text]', 'div.exam-item textarea', '.exam-item input[type=text]'],
		pager: ['div.exam-item .item-idx', 'div.item-idx', '.pager', '.question-idx', 'div.exam-item']
	};

	/** 按候选顺序取第一个命中的，同时回报命中的是哪一条（好让 inspectRead 显示出来）。 */
	const pick = (root, list) => {
		for (const s of list) {
			let el = null;
			try {
				el = root.querySelector(s);
			} catch {
				continue;
			}
			if (el) return { el, sel: s };
		}
		return { el: null, sel: null };
	};

	const norm = (v) => String(v == null ? '' : v).replace(/[\s　]+/g, ' ').trim();

	/** FNV-1a 32 位，跟 src/bank.js 的 hash 同款。用来给「这一道题」一个可比的 id。 */
	const hash = (v) => {
		let h = 0x811c9dc5;
		const s = String(v);
		for (let i = 0; i < s.length; i++) {
			h ^= s.charCodeAt(i);
			h = Math.imul(h, 0x01000193) >>> 0;
		}
		return h.toString(16).padStart(8, '0');
	};

	const matched = {};
	const out = { matched, href: location.href };

	// ---- 题干 ----
	const stemHit = pick(document, SEL.stem);
	matched.stem = stemHit.sel;
	if (!stemHit.el) return { ok: false, reason: '没找到题干元素（div.exam-item div.item-content）—— 可能不在题目页，或页面还没渲染完', href: location.href };
	const question = norm(stemHit.el.textContent).replace(/^\s*\d+\s*[.、．)）]\s*/, '');
	if (!question) return { ok: false, reason: '题干元素是空的 —— 页面可能还没渲染完', href: location.href };
	out.question = question;
	out.questionId = hash(question);

	// ---- 选项 ----
	const ansHit = pick(document, SEL.answers);
	matched.answers = ansHit.sel;
	const labels = ansHit.el ? [...ansHit.el.querySelectorAll('label')] : [];
	if (ansHit.el && !labels.length) {
		// 容器在，但里面不是 label —— 选择器可能变了。直接说清楚，别装作读到了。
		matched.label = null;
	}

	const options = [];
	const selected = [];
	labels.forEach((label, i) => {
		const raw = norm(label.textContent);
		if (!raw) return;
		// 选项文本常常带一个「A.」「A、」「A．」前缀；剥掉它，字母单独留着。
		const m = raw.match(/^\s*([A-Za-z])\s*[.、．)）:：]\s*/);
		const key = m ? m[1].toUpperCase() : String.fromCharCode(65 + i);
		const text = norm(m ? raw.slice(m[0].length) : raw);

		// ★ 选中态读的是 wrapper 的 `checked` class，**不是** input.checked ——
		//   这套 Angular 页面把 input 藏着，真实状态挂在 label 的 class 上（已实测）。
		const isChecked = label.classList.contains('checked') || !!label.querySelector('input:checked');
		options.push({ key, text });
		if (isChecked) selected.push(key);
	});
	if (labels.length) matched.label = SEL.label[0];

	// ---- 填空 ----
	const insHit = pick(document, SEL.inputs);
	const blanks = insHit.el ? [...document.querySelectorAll(SEL.inputs[0])] : [];
	if (!options.length && blanks.length) {
		blanks.forEach((el, i) => {
			const v = norm(el.value);
			options.push({ key: String.fromCharCode(65 + i), text: v || `第 ${i + 1} 空` });
			if (v) selected.push(String.fromCharCode(65 + i));
		});
		matched.inputs = insHit.sel;
	}

	// ---- 题型 ----
	// 顺序：页面自己声明的 > DOM 结构推的。声明的更可信，但声明元素类名没记死，所以是候选制。
	const scope = ansHit.el ?? document;
	const hasCheckbox = !!scope.querySelector('input[type=checkbox]');
	const hasRadio = !!scope.querySelector('input[type=radio]');
	let type = null;
	let typeSource = 'inferred';
	const declaredText = norm((document.querySelector('div.exam-item') ?? document).textContent);
	const decl = declaredText.match(/(单选题|多选题|判断题|填空题)/);
	if (decl && declaredText.indexOf(decl[1]) < Math.max(declaredText.indexOf(question), 0) + question.length + 40) {
		// 题型字样出现在题干附近才认，否则整页别处飘来一个「单选题」就把这道判错了。
		type = decl[1];
		typeSource = 'declared';
	}
	if (!type) {
		if (hasCheckbox) type = '多选题';
		// ★ 判据是「有没有选项 label」，不是「options 空不空」——
		//   上面填空那段已经把每个空 push 进 options 了，`!options.length` 永远是 false，
		//   于是填空题会被最后一条 else 判成单选题（fixture blank.html 实测踩到）。
		else if (blanks.length && !labels.length) type = '填空题';
		else if (hasRadio && options.length === 2 && options.every((o) => /^(对|错|正确|错误|是|否|√|×|T|F)$/.test(o.text))) type = '判断题';
		else if (options.length) type = '单选题';
	}
	out.type = type ?? '单选题';
	out.type_source = typeSource;
	out.options = options;
	out.selected = selected;

	// ---- 页码（尽力而为；解析不出来就是 null，不编） ----
	let idx = null;
	let total = null;
	for (const s of SEL.pager) {
		let el = null;
		try {
			el = document.querySelector(s);
		} catch {
			continue;
		}
		if (!el) continue;
		const t = norm(el.textContent);
		let m = t.match(/(\d+)\s*[／/]\s*(\d+)/) || t.match(/第\s*(\d+)\s*题[\s\S]{0,8}?共\s*(\d+)\s*题/);
		if (!m) m = t.match(/共\s*(\d+)\s*题[\s\S]{0,8}?第\s*(\d+)\s*题/);
		if (m) {
			if (/共/.test(m[0]) && m[0].indexOf('共') < m[0].indexOf('第')) {
				total = Number(m[1]);
				idx = Number(m[2]);
			} else {
				idx = Number(m[1]);
				total = Number(m[2]);
			}
			matched.pager = s;
			break;
		}
	}
	out.idx = Number.isFinite(idx) ? idx : null;
	out.total = Number.isFinite(total) ? total : null;

	out.ok = true;
	return out;
}


/**
 * 这个 URL 像不像华为认证的做题页。
 *
 * 只看路径形状，不判断域名 —— 具体域名没记在库里（140 条里 source 统一是 chrome-devtools-dom，
 * hostname 一处都没有），所以这里是「像就试」而不是「是才试」。
 * 真正的判据是 readPage() 能不能读到题干；这个函数只负责别在随便一个页面上白注入一次。
 */
const EXAM_PATH_RE = /\/(training|exam|course|study)\b/i;

export function looksLikeExamPage(url) {
	try {
		const u = new URL(url);
		return EXAM_PATH_RE.test(u.pathname);
	} catch {
		return false;
	}
}

/**
 * 把 readPage() 的结果压成一行，给面板显示用。
 * `matched` 里那几条选择器名在页面上对不上时，看这一行最快。
 */
export function readSummary(reading) {
	if (!reading) return '还没读';
	if (!reading.ok) return `读不到：${reading.reason ?? '未知原因'}`;
	const sel = reading.matched ?? {};
	const hit = Object.entries(sel)
		.filter(([, v]) => v)
		.map(([k]) => k)
		.join('/');
	const bits = [
		reading.type ?? '?',
		reading.idx && reading.total ? `${reading.idx}/${reading.total}` : null,
		reading.options?.length ? `${reading.options.length} 个选项` : null,
		reading.selected?.length ? `页面已选 ${reading.selected.join('')}` : '页面尚未选',
		hit ? `命中 ${hit}` : null
	].filter(Boolean);
	return bits.join(' · ');
}
