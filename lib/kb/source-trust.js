// source trust classifier
const OFFICIAL=['aliyun.com','alibabacloud.com','alibaba-inc.com','taobao.com','tmall.com',
 'huawei.com','harmonyos.com','opengauss.org','openharmony.cn','hiascend.com',
 'gov.cn','edu.cn','org.cn','microsoft.com','learn.microsoft.com','apple.com',
 'pytorch.org','tensorflow.org','kubernetes.io','debian.org','ubuntu.com'];
const CSDN=['csdn.net'];
const COMMUNITY=['zhihu.com','juejin.cn','cnblogs.com','segmentfault.com','jianshu.com',
 '51cto.com','oschina.net','infoq.cn','cloud.tencent.com','stackoverflow.com',
 'github.io','github.com','gitee.com','bilibili.com','nowcoder.com','w3cschool.cn',
 'bianchengbaodian.com','runoob.com','woailinux.com','devpress.csdn.net'];
const LOW=['tieba.baidu.com','tieba.baidu.cn'];
export function classifySource(src){
  let host='';
  try{host=new URL(String(src)).hostname.toLowerCase();}catch(e){return{tier:3,label:'社区',lowTrust:false};}
  const hit=list=>list.some(d=>host===d||host.endsWith('.'+d));
  if(hit(LOW))return{tier:4,label:'贴吧',lowTrust:true};
  if(hit(OFFICIAL))return{tier:1,label:'官网',lowTrust:false};
  if(hit(CSDN))return{tier:2,label:'CSDN',lowTrust:false};
  if(hit(COMMUNITY))return{tier:3,label:'社区',lowTrust:false};
  return{tier:3,label:'社区',lowTrust:false};
}