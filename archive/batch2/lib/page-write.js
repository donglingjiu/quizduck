/**
 * lib/page-write.js —— 题库命中之后，把答案**勾到页面上**的那条写路径。
 *
 * 定位：读题（huawei-adapter）→ 查库（qbank-lite）→ **先落库** → 再调这里勾上。
 *   勾选只是替人省一次点击，答案本身早在上一步就写进题库了 —— 就算这里全失败，
 *   题库该记的也记下了。这是**先落库再点选**那条纪律在代码里的落点。
 *
 * ★ 这个文件里没有也不允许有：
 *   · **交卷 / 提交 / 下一题** —— 一个都不碰。它只会在选项的 label 上按，
 *     查询范围锁死在选项容器（div.answer）里，别处的按钮够不到。
 *   · 任何网络调用、任何读写题库的路径 —— 那些是 background.js 的事。
 *
 * ★ 为什么勾选函数必须整块自包含：
 *   `chrome.scripting.executeScript({ func })` 是把这个函数**序列化**后塞进页面执行的，
 *   它拿不到本模块的任何 import / 闭包变量。所以 writeAnswer() 里所有 helper 都写在函数体里，
 *   一个 `import` 都不能引用。外面那层模块壳只负责导出和给人看的工具函数。
 *
 * ★ 选中态怎么读：**和 huawei-adapter.js 用同一套** —— label 的 `checked` class
 *   （或里面那个被藏起来的 input:checked）。不抄早期版本那套更宽的 4 路读法：
 *   读宽了会把「没选」读成「选了」，于是跳过点击；读窄了只会多按一下。
 *   多按一下能被下一次回读抓到并升级手法，读宽了则悄无声息地不点 —— 后者难查得多。
 *   两处读法一致还有个好处：面板显示「页面已选」用的就是适配器那套，勾完能直接对上。
 *
 * 来源：点击手法（合成指针序列 + 回读校验 + 失败升级）参考早期版本的 lib/page.js。
 */

/**
 * 在页面里跑的那个函数（整块自包含，别在它里面引用外部名字）。
 *
 * @param {string[]} wanted 要勾上的选项**字母**，如 ['A','C']（单选题只给一个）。
 *   收到的是字母不是下标 —— 下标是「这一份题面」里的位置，字母是选项自己的名字，
 *   传字母进来、在这里按选项文本重新对号，换一份卷子也不会指错。
 * @param {{type?:string, allowBackground?:boolean, dryRun?:boolean}} [options]
 *   type 只用来判「该不该碰别的选项」：多选题要把多余的取消掉，单选/判断只点目标项。
 *   dryRun 只回报将要做什么，一个都不点（面板预览用）。
 * @returns {{
 *   ok: boolean, code: string, reason?: string,
 *   wanted?: string[], selected?: string[], changed?: {key:string,action:string}[],
 *   verified?: boolean, detail?: string, href?: string
 * }}
 *   `verified` = 能从页面上回读到一致的选中态。读不到不代表没点上（见文件头那段），
 *   只是这条得让人自己看一眼。
 */
export async function writeAnswer(wanted, options) {
	const opt = options && typeof options === 'object' ? options : {};
	const type = String(opt.type ?? '单选题');
	const allowBackground = opt.allowBackground === true;
	const dryRun = opt.dryRun === true;
	const goal = new Set(
		(Array.isArray(wanted) ? wanted : [])
			.join('')
			.replace(/\s+/g, '')
			.toUpperCase()
			.split('')
			.filter((c) => c >= 'A' && c <= 'Z')
	);

	if (typeof document === 'undefined') return { ok: false, code: 'NO_DOM', reason: '不在页面环境里，没法点选' };
	if (!goal.size) return { ok: false, code: 'EMPTY', reason: '没有要勾的选项' };
	// 合成点击在后台标签页不可靠：宁可明说没点，也别让人以为点上了。
	if (!allowBackground && document.visibilityState !== 'visible') {
		return { ok: false, code: 'NOT_VISIBLE', reason: '标签页不在前台，未点击（后台标签页的合成点击不可靠）。切到这个标签页再试。' };
	}
	if (type !== '多选题' && goal.size > 1) {
		return { ok: false, code: 'TYPE_MISMATCH', reason: `${type}只该有一个答案，收到 ${[...goal].sort().join('')}` };
	}

	// 选择器**和 huawei-adapter.readPage() 保持一致**，改一处就得改两处（两边漂移了还照样能跑，最难查）。
	const SEL = {
		scope: ['div.exam-item', '.exam-item'],
		answers: ['div.exam-item div.answer', 'div.answer'],
		label: ['div.answer label', '.answer label']
	};
	const pick = (root, list) => {
		for (const s of list) {
			let el = null;
			try {
				el = root.querySelector(s);
			} catch {
				continue;
			}
			if (el) return el;
		}
		return null;
	};
	const norm = (v) => String(v == null ? '' : v).replace(/[\s　]+/g, ' ').trim();
	/** 选项文本常带「A.」「A、」前缀；和适配器同一条正则，剥出来的 key 才对得上。 */
	const prefixRe = /^\s*([A-Za-z])\s*[.、．)）:：]\s*/;
	const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

	const scopeEl = pick(document, SEL.scope);
	const ansEl = pick(scopeEl ?? document, SEL.answers);
	if (!ansEl) return { ok: false, code: 'NO_OPTIONS', reason: '没找到选项容器（div.answer）—— 可能不在题目页，或页面还没渲染完' };
	const labels = [...ansEl.querySelectorAll('label')];
	if (!labels.length) return { ok: false, code: 'NO_OPTIONS', reason: '选项容器里没有 label —— 选项控件可能不是这套结构' };

	/** 站点可能在点击后重建选项节点，回读必须重新查询当前 DOM，不能只用旧引用。 */
	const pickAns = () => {
		const scope = scopeEl && scopeEl.isConnected ? scopeEl : document;
		return pick(scope, SEL.answers);
	};
	const liveLabels = () => {
		const box = pickAns();
		return box ? [...box.querySelectorAll('label')] : [];
	};
	/** 节点数量对不上（页面换题了 / 结构变了）就别拿旧引用硬对，宁可报找不到。 */
	const fresh = (i) => {
		const live = liveLabels();
		return live.length === labels.length ? live[i] : labels[i] ?? null;
	};
	const keyOf = (label, i) => {
		const m = prefixRe.exec(norm(label.textContent));
		return m ? m[1].toUpperCase() : String.fromCharCode(65 + i);
	};

	// ★ 与 huawei-adapter.js:102 逐字一致：这套 Angular 页面把 input 藏着，
	//   真实状态挂在 label 的 class 上（已实测）。读法一致，勾完的回读才对得上。
	const isChecked = (label) => !!label && (label.classList.contains('checked') || !!label.querySelector('input:checked'));

	/**
	 * 点一个选项，点完必须回读。
	 *
	 * 两种手法，都是**原生**路径，所以不会重复触发：
	 *   ① 点 label —— 原生 label 激活会把点击转发给里面那个 input；
	 *   ② 点里面那个被藏起来的 input —— ①被截胡时（比如 label 上 pointer-events:none）的退路。
	 * 两种都无效就**不再试了**，如实回报读不到选中态让人核对。
	 * （没有合成指针序列这一手：label 的原生激活只认 click 事件，补发 pointerdown 对它是空转，
	 *   而对「click 和 pointerdown 都绑了 toggle」的站点反倒会双击两次。少一手，少一个坑。）
	 */
	const applyOption = async (index, want) => {
		let label = fresh(index);
		if (!label) return { ok: false, reason: `第 ${index + 1} 个选项在页面上找不到了` };
		if (isChecked(label) === want) return { ok: true, done: true, verified: true };
		if (dryRun) return { ok: true, done: false, verified: true };

		try {
			label.click();
		} catch { /* 点不动就看下一手 */ }
		await pause(60);
		label = fresh(index);
		if (label && isChecked(label) === want) return { ok: true, done: true, verified: true };

		const box = label ? label.querySelector('input[type=radio],input[type=checkbox]') : null;
		if (box) {
			try {
				box.click();
			} catch { /* 同上 */ }
			await pause(60);
			label = fresh(index);
			if (label && isChecked(label) === want) return { ok: true, done: true, verified: true };
		}

		return { ok: true, done: false, verified: false, reason: '点了但页面读不到选中态，请人工核对这一项' };
	};

	const changed = [];
	let verified = true;
	let failure = null;

	for (let i = 0; i < labels.length; i++) {
		const key = keyOf(labels[i], i);
		const want = goal.has(key);
		// 单选/判断只点目标项：点了目标项，原来选中的那个会自己弹开，用不着去动它。
		if (!want && type !== '多选题') continue;
		if (isChecked(fresh(i)) === want) continue;

		const applied = await applyOption(i, want);
		if (!applied.ok) {
			failure = applied.reason;
			break;
		}
		changed.push({ key, action: want ? '勾' : '取消' });
		if (!applied.verified) verified = false;
	}

	// 收尾回读：把页面上此刻真正选中的读出来，和目标比一次。
	await pause(40);
	const live = liveLabels();
	const selected = live.map((label, i) => (isChecked(label) ? keyOf(label, i) : null)).filter(Boolean);
	const matched = live.length === labels.length && selected.length === goal.size && selected.every((k) => goal.has(k));

	if (failure) {
		return { ok: false, code: 'PARTIAL', reason: failure, wanted: [...goal].sort(), selected: selected.sort(), changed, verified: false, detail: '勾到一半就停了，请人工核对后面几项', href: location.href };
	}
	return {
		ok: true,
		code: matched ? 'OK' : 'UNVERIFIED',
		wanted: [...goal].sort(),
		selected: selected.sort(),
		changed,
		verified: matched || (!changed.length && verified),
		detail: matched
			? changed.length ? `已勾上 ${changed.map((c) => c.key).join('')}，并核对过页面实际选中状态` : '页面上本来就是这几个选项，没动'
			: '页面没有回读出一致的选中态，请人工核对',
		href: location.href
	};
}

/**
 * 把 writeAnswer() 的结果压成一行，给面板显示用。
 * `verified: false` 一定不能糊过去 —— 它是「这条得你自己看一眼」的唯一信号。
 */
export function writeSummary(result) {
	if (!result) return '还没勾';
	if (!result.ok) return `没勾上：${result.reason ?? result.code ?? '未知原因'}`;
	const bits = [
		result.changed?.length ? `勾了 ${result.changed.map((c) => c.key).join('')}` : '无需改动',
		result.selected?.length ? `页面已选 ${result.selected.join('')}` : null,
		result.verified ? '已核对' : '⚠ 读不到选中态，请人工核对'
	].filter(Boolean);
	return bits.join(' · ');
}
