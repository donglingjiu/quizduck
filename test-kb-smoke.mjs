import { kbAddDoc, kbSearch, kbStats } from './lib/kb/knowledge.js';
kbAddDoc('HCIA冒烟测试', 'OSPF是链路状态路由协议，使用Dijkstra算法计算最短路径，构建SPF树，划分区域Area0骨干区域');
console.log('检索结果:', JSON.stringify(kbSearch('OSPF 用什么算法')));
console.log('知识库规模:', JSON.stringify(kbStats()));
