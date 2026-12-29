/**
 * qbank —— 本地题库 + 答案匹配核心。
 *
 * 零依赖 ESM，可直接用于 Chrome MV3 扩展（无构建步骤）与 Node。
 *
 *   import { Bank, resolveAnswers } from './src/index.js';
 *
 *   const bank = Bank.fromJSONL(await (await fetch(chrome.runtime.getURL('bank.jsonl'))).text());
 *   const { trust, result } = bank.answer({ title: '...', options: ['A...', 'B...'], type: 'single' });
 */
export * from './string-similarity.js';
export * from './similarity.js';
export * from './text.js';
export * from './resolvers.js';
export * from './matcher.js';
export * from './bank.js';
